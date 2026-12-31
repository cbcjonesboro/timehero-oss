/**
 * Banking holiday comp and telling the people it was banked for. Run by the
 * daily accrual job.
 */

import { benefitYearContaining } from '@/lib/accrual/dates'
import { writeAudit } from '@/lib/audit'
import { db } from '@/lib/db'
import { formatDuration } from '@/lib/duration'
import { planHolidayComp } from '@/lib/holidays/comp'
import { writeEntries } from '@/lib/ledger/entries'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { createNotifications } from '@/lib/notifications/notify'
import { formatLeaveDate } from '@/lib/requests/format'

import { describeFailure, type JobRunContext } from './runner'

export async function awardHolidayComp(asOf: Date, run: JobRunContext) {
  const result = { created: 0, failures: [] as string[] }

  const org = await orgSettingsOrThrow()
  if (!org.holidayCompFrom || !org.compLeaveTypeId) return result
  const type = await db.leaveType.findUnique({ where: { id: org.compLeaveTypeId } })
  if (!type?.isActive || type.accruableBy !== 'EXEMPT_ONLY') return result

  const holidays = await db.holiday.findMany({
    where: { date: { gte: org.holidayCompFrom, lte: asOf } },
    orderBy: { date: 'asc' },
  })
  if (holidays.length === 0) return result

  const employees = await db.employee.findMany({
    where: { isActive: true, employmentType: 'SALARIED_EXEMPT', hireDate: { lte: asOf } },
    include: { workWeek: { select: { days: true } } },
  })
  const benefitYear = benefitYearContaining(
    asOf,
    org.benefitYearStartMonth,
    org.benefitYearStartDay,
  )

  for (const employee of employees) {
    try {
      const due = planHolidayComp({
        employee,
        workDays: employee.workWeek?.days ?? org.workWeekDays,
        holidays,
        from: org.holidayCompFrom,
        asOf,
        benefitYear,
        leaveTypeId: type.id,
        expiresAfterDays: org.compExpiresAfterDays,
      })
      if (due.length === 0) continue

      result.created += await db.$transaction(async (tx) => {
        const written = await tx.ledgerEntry.findMany({
          where: {
            employeeId: employee.id,
            leaveTypeId: type.id,
            kind: 'COMP_EARNED',
            periodKey: { in: due.map((e) => e.periodKey as string) },
          },
          select: { periodKey: true },
        })
        const have = new Set(written.map((e) => e.periodKey))
        const fresh = due.filter((e) => !have.has(e.periodKey))
        if (fresh.length === 0) return 0

        const count = await writeEntries(fresh, { jobRunId: run.jobRunId }, tx)
        for (const entry of fresh) {
          await writeAudit(
            {
              actorId: null,
              action: 'holidayComp.award',
              entityType: 'Employee',
              entityId: employee.id,
              after: { date: entry.periodKey, minutes: entry.minutes },
            },
            tx,
          )
        }
        await createNotifications(
          fresh.map((entry) => {
            const amount = formatDuration(entry.minutes, {
              unit: org.displayUnit,
              minutesPerDay: employee.standardMinutesPerDay,
            })
            return {
              recipientId: employee.id,
              type: 'HOLIDAY_COMP' as const,
              key: `holiday-comp:${entry.periodKey}`,
              title: 'Holiday comp time added',
              body: `${amount} of ${type.name} was added automatically for ${entry.note?.replace('Holiday comp: ', '')} (${formatLeaveDate(entry.effectiveDate)}), which falls outside your work week.`,
              url: '/',
            }
          }),
          tx,
        )
        return count
      })
    } catch (error) {
      result.failures.push(describeFailure(employee.id, error))
    }
  }

  return result
}
