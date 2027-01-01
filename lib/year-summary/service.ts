/**
 * Building the start-of-year summary from the ledger, and sending it.
 *
 * One notification per person per benefit year (`year-summary:<year>`), so the
 * automatic send and an administrator's button can never send it twice.
 */

import { balanceOf } from '@/lib/accrual/balance'
import { benefitYearContaining, todayIn, toUtcDay, type BenefitYear } from '@/lib/accrual/dates'
import { db } from '@/lib/db'
import { orgSettingsOrThrow, subjectsForAccrual } from '@/lib/ledger/policies'
import { entriesByLeaveType } from '@/lib/ledger/entries'
import { createNotifications, type NotificationDraft } from '@/lib/notifications/notify'

import { summaryBody, type CarryLimit, type SummaryType } from './summary'

type Org = Awaited<ReturnType<typeof orgSettingsOrThrow>>

export function currentBenefitYear(org: Org): BenefitYear {
  return benefitYearContaining(
    todayIn(org.timezone),
    org.benefitYearStartMonth,
    org.benefitYearStartDay,
  )
}

export function summaryKey(year: number): string {
  return `year-summary:${year}`
}

export const summaryTitle = (year: number) => `Your time off for ${year}`

/** A rollover cap as this person reads it, in minutes. */
function limit(basis: string, value: number, minutesPerDay: number): CarryLimit {
  if (basis === 'UNLIMITED') return { kind: 'ALL' }
  if (basis === 'EMPLOYEE_DAYS') return { kind: 'UP_TO', minutes: value * minutesPerDay }
  if (basis === 'FIXED_MINUTES') return { kind: 'UP_TO', minutes: value }
  return { kind: 'NONE' }
}

/** Each active person's summary text, or only those asked for. */
export async function buildSummaries(
  employeeIds?: readonly string[],
): Promise<{ year: number; drafts: NotificationDraft[] }> {
  const org = await orgSettingsOrThrow()
  const year = currentBenefitYear(org)
  const today = todayIn(org.timezone)

  const employees = await db.employee.findMany({
    where: { isActive: true, ...(employeeIds ? { id: { in: [...employeeIds] } } : {}) },
    select: { id: true, standardMinutesPerDay: true },
  })
  const subjects = new Map((await subjectsForAccrual(today)).map((s) => [s.employee.id, s]))
  const leaveTypes = await db.leaveType.findMany({
    where: { isActive: true, trackedOnly: false },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      countsTowardRollover: true,
      rolloverRule: { select: { capBasis: true, capValue: true } },
      carryoverWindows: { where: { isActive: true }, orderBy: { name: 'asc' } },
    },
  })

  const drafts: NotificationDraft[] = []
  for (const employee of employees) {
    const ledger = await entriesByLeaveType(employee.id)
    const policies = subjects.get(employee.id)?.policies ?? []
    const types: SummaryType[] = []

    for (const type of leaveTypes) {
      const entries = (ledger.get(type.id) ?? []).filter(
        (e) => toUtcDay(e.effectiveDate) <= toUtcDay(today),
      )
      const ahead = (ledger.get(type.id) ?? []).filter(
        (e) =>
          e.kind === 'LUMP_GRANT' &&
          toUtcDay(e.effectiveDate) > toUtcDay(today) &&
          toUtcDay(e.effectiveDate) <= toUtcDay(year.end),
      )
      const policy = policies.find((p) => p.policy.leaveTypeId === type.id)?.policy
      const thisYear = entries.filter((e) => toUtcDay(e.effectiveDate) >= toUtcDay(year.start))
      const rolled = thisYear.filter((e) => e.periodKey?.startsWith(`${year.label}-ROLLOVER`))
      const sum = (rows: typeof entries) => rows.reduce((total, e) => total + e.minutes, 0)

      const carried = rolled.filter((e) => e.kind === 'ROLLOVER_IN')
      // An adjustment dated the year's first day corrects what came over, so it
      // is told as part of that. The forfeit was worked out before it, and
      // would no longer be a true figure.
      const corrections = thisYear.filter(
        (e) => e.kind === 'ADJUSTMENT' && toUtcDay(e.effectiveDate) === toUtcDay(year.start),
      )
      const carriedMinutes = sum(carried) + sum(corrections)
      const forfeited = -sum(rolled.filter((e) => e.kind === 'FORFEIT'))
      const availableMinutes = balanceOf(entries, today)

      // A type this person neither has nor had says nothing worth reading.
      if (!policy && availableMinutes === 0 && carriedMinutes === 0 && forfeited === 0) continue

      const rule = type.countsTowardRollover ? type.rolloverRule : null
      const expiries = carried
        .map((e) => e.expiresOn)
        .filter((d): d is Date => d !== null)
        .sort((a, b) => toUtcDay(a) - toUtcDay(b))

      types.push({
        name: type.name,
        availableMinutes,
        carriedMinutes,
        upcoming:
          ahead.length > 0 ? { minutes: sum(ahead), from: ahead[0].effectiveDate } : null,
        notCarriedMinutes: corrections.length > 0 ? 0 : Math.max(0, forfeited - carriedMinutes),
        newMinutes: sum(
          thisYear.filter((e) =>
            ['LUMP_GRANT', 'PERIOD_ACCRUAL', 'COMP_EARNED'].includes(e.kind),
          ),
        ),
        adjustedMinutes: sum(
          thisYear.filter((e) => e.kind === 'ADJUSTMENT' && !corrections.includes(e)),
        ),
        carriedExpiresOn: expiries[0] ?? null,
        allotment: policy
          ? { annualMinutes: policy.annualMinutes, method: policy.method }
          : null,
        expiresInPart: expiries.length < carried.length,
        carryLimit: rule
          ? limit(rule.capBasis, rule.capValue, employee.standardMinutesPerDay)
          : { kind: 'NONE' },
        // A window rescues time even from a type the ordinary rule keeps nothing of.
        windows: type.carryoverWindows.map((w) => ({
          from: { month: w.earnedFromMonth, day: w.earnedFromDay },
          to: { month: w.earnedToMonth, day: w.earnedToDay },
          limit: limit(w.capBasis, w.capValue, employee.standardMinutesPerDay),
        })),
      })
    }

    if (types.length === 0) continue
    drafts.push({
      recipientId: employee.id,
      type: 'YEAR_SUMMARY',
      key: summaryKey(year.label),
      title: summaryTitle(year.label),
      body: summaryBody({
        year: year.label,
        types,
        unit: org.displayUnit,
        minutesPerDay: employee.standardMinutesPerDay,
      }),
      url: '/',
    })
  }

  return { year: year.label, drafts }
}

/** Queues this year's summary for everyone who has not had it. */
export async function sendSummaries(): Promise<number> {
  const { drafts } = await buildSummaries()
  return createNotifications(drafts)
}

/**
 * The automatic send, called once the day's accruals are written so the first
 * month's share is in the figures. Nothing goes by itself until an
 * administrator has sent an earlier year's by hand: the first time, balances
 * want checking before anyone is told what they are.
 */
export async function sendDueSummaries(): Promise<number> {
  const org = await orgSettingsOrThrow()
  if (!org.yearSummaryEnabled) return 0
  const year = currentBenefitYear(org)
  const sentBefore = await db.notification.findFirst({
    where: { type: 'YEAR_SUMMARY', key: { not: summaryKey(year.label) } },
    select: { id: true },
  })
  if (!sentBefore) return 0
  const asked = await db.jobRun.findFirst({
    where: {
      jobName: 'benefit-year-rollover',
      status: 'SUCCEEDED',
      AND: [
        { detail: { path: ['newYear'], equals: year.label } },
        { detail: { path: ['announceYearSummary'], equals: true } },
      ],
    },
    select: { id: true },
  })
  return asked ? sendSummaries() : 0
}
