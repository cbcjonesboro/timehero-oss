/**
 * The daily accrual job.
 *
 * It does three things, because all answer the same question — does this
 * employee have everything they are owed as of today?
 *
 *  1. **Lump grants due.** One `LUMP_GRANT` per employee, leave type and
 *     benefit year, on `max(benefitYearStart, hireDate + waitingPeriodDays)`.
 *     The rollover job writes these for everyone on the first day of the year,
 *     but it cannot know about someone hired in March, so the daily run picks
 *     them up on the day their waiting period ends.
 *  2. **The month's share**, for a monthly policy, from the first of the month.
 *  3. **Pay periods closing today.** The cumulative-target accrual for every
 *     period whose end date is `asOf`.
 *
 * Both are idempotent on their period key, so a retry, a manual trigger during
 * a scheduled run, or a backfill for a past date grants nothing twice.
 *
 * A run missed on a pay day costs nothing within the year — the next period's
 * cumulative target catches it up. The year's last period is the exception,
 * and the rollover job settles it before it reads the closing balance (see
 * `lib/jobs/rollover.ts`), so this job never writes into a year that has
 * already been closed.
 *
 * Each employee is written separately and a failure is collected rather than
 * thrown, so one person's bad configuration cannot cost everyone else their
 * accrual; the run is failed at the end if anyone was left out.
 */

import { benefitYearContaining } from '@/lib/accrual/dates'
import { grantLump } from '@/lib/accrual/grant'
import { accrueMonth } from '@/lib/accrual/monthly'
import { accruePayPeriod } from '@/lib/accrual/period'
import { balanceOf } from '@/lib/accrual/balance'
import type { ProposedEntry } from '@/lib/accrual/types'
import { db } from '@/lib/db'
import { formatDuration } from '@/lib/duration'
import { entriesByLeaveType, writeEntries } from '@/lib/ledger/entries'
import { orgSettingsOrThrow, subjectsForAccrual } from '@/lib/ledger/policies'
import { createNotifications, type NotificationDraft } from '@/lib/notifications/notify'
import type { PayScheduleInput } from '@/lib/payperiods/generate'
import { sendDueSummaries } from '@/lib/year-summary/service'

import { postDueCompGrants } from '@/lib/comp-grants/service'

import { awardHolidayComp } from './holiday-comp'
import { describeFailure, throwIfFailures, type JobOutcome, type JobRunContext } from './runner'

export async function runAccrual(asOf: Date, run: JobRunContext): Promise<JobOutcome> {
  const org = await orgSettingsOrThrow()
  const subjects = await subjectsForAccrual(asOf)

  // Periods that close today. The job is written against the end date because
  // a period is earned by being completed.
  const closingPeriods = await db.payPeriod.findMany({
    where: { endDate: asOf },
    select: {
      id: true,
      startDate: true,
      endDate: true,
      payScheduleId: true,
      paySchedule: { select: { type: true, anchorDate: true, payDateOffsetDays: true } },
    },
  })

  let entriesCreated = 0
  let lumpGrants = 0
  let periodAccruals = 0
  const unscheduled = new Set<string>()
  const leaveTypeNames = new Map(
    (await db.leaveType.findMany({ select: { id: true, name: true } })).map((t) => [t.id, t.name]),
  )
  const failures: string[] = []

  for (const subject of subjects) {
    const { employee, policies } = subject
    if (policies.length === 0) continue

    try {
      const proposed: ProposedEntry[] = []
      const notices: NotificationDraft[] = []
      let lumps = 0
      let accruals = 0

      const ledger = await entriesByLeaveType(employee.id)

      for (const { policy } of policies) {
        const entries = ledger.get(policy.leaveTypeId) ?? []

        if (policy.method === 'ANNUAL_LUMP') {
          const year = benefitYearContaining(
            asOf,
            org.benefitYearStartMonth,
            org.benefitYearStartDay,
          )
          const grant = grantLump(employee, policy, year)
          // Only once it is actually due. A future-dated grant written by the
          // rollover job is fine — a balance ignores entries dated ahead — but
          // this job has no reason to write one early.
          if (grant && grant.effectiveDate <= asOf) {
            proposed.push(grant)
            lumps += 1
          }
          continue
        }

        if (policy.method === 'MONTHLY') {
          // Asked every day rather than only on the first, so a missed run is
          // made up the next morning.
          const accrual = accrueMonth({
            employee,
            policy,
            benefitYear: benefitYearContaining(
              asOf,
              org.benefitYearStartMonth,
              org.benefitYearStartDay,
            ),
            asOf,
            entries,
          })
          if (accrual) {
            proposed.push(accrual)
            accruals += 1
            const year = benefitYearContaining(
              asOf,
              org.benefitYearStartMonth,
              org.benefitYearStartDay,
            )
            // The year's first share is in the start-of-year summary instead.
            const isFirst = accrual.effectiveDate.getTime() === year.start.getTime()
            if (org.accrualNoticesEnabled && !isFirst) {
              const show = (minutes: number) =>
                formatDuration(minutes, {
                  unit: org.displayUnit,
                  minutesPerDay: employee.standardMinutesPerDay,
                })
              const name = leaveTypeNames.get(accrual.leaveTypeId) ?? 'leave'
              const balance = balanceOf(entries, asOf) + accrual.minutes
              notices.push({
                recipientId: employee.id,
                type: 'ACCRUAL_ADDED',
                key: `accrual:${accrual.leaveTypeId}:${accrual.periodKey}`,
                title: `${name} time added`,
                body: `${show(accrual.minutes)} of ${name} was added. You now have ${show(balance)}.`,
                url: '/',
              })
            }
          }
          continue
        }

        // A per-pay-period policy needs a pay schedule to divide the year by.
        // Without one nothing would ever accrue, silently, so it is counted and
        // reported rather than skipped quietly.
        if (!subject.payScheduleId) {
          unscheduled.add(employee.id)
          continue
        }

        for (const period of closingPeriods) {
          if (period.payScheduleId !== subject.payScheduleId) continue

          const schedule: PayScheduleInput = {
            type: period.paySchedule.type,
            anchorDate: period.paySchedule.anchorDate,
            payDateOffsetDays: period.paySchedule.payDateOffsetDays,
          }

          const accrual = accruePayPeriod({
            employee,
            policy,
            // A period belongs to the benefit year containing its end date.
            benefitYear: benefitYearContaining(
              period.endDate,
              org.benefitYearStartMonth,
              org.benefitYearStartDay,
            ),
            schedule,
            period: { startDate: period.startDate, endDate: period.endDate },
            entries,
          })

          if (accrual) {
            proposed.push(accrual)
            accruals += 1
          }
        }
      }

      entriesCreated += await writeEntries(proposed, { jobRunId: run.jobRunId })
      await createNotifications(notices)
      lumpGrants += lumps
      periodAccruals += accruals
    } catch (error) {
      failures.push(describeFailure(employee.id, error))
    }
  }

  const holidayComp = await awardHolidayComp(asOf, run)
  entriesCreated += holidayComp.created
  failures.push(...holidayComp.failures)

  const compGrants = await postDueCompGrants(asOf, { jobRunId: run.jobRunId })
  entriesCreated += compGrants.created
  failures.push(...compGrants.failures)

  // Before failing the run: one person's bad setup must not hold back the rest.
  const yearSummaries = await sendDueSummaries()

  throwIfFailures('employee accrual(s)', failures)

  return {
    entriesCreated,
    detail: {
      employeesConsidered: subjects.length,
      periodsClosing: closingPeriods.length,
      lumpGrantsProposed: lumpGrants,
      periodAccrualsProposed: periodAccruals,
      employeesOnAPerPeriodPolicyWithNoPaySchedule: unscheduled.size,
      // A gap between proposed and created is the idempotency key doing its
      // job, not a failure — it is what a second run looks like.
      holidayCompGranted: holidayComp.created,
      compGrantsPosted: compGrants.created,
      yearSummariesQueued: yearSummaries,
      skippedAsAlreadyWritten: lumpGrants + periodAccruals + holidayComp.created + compGrants.created - entriesCreated,
    },
  }
}
