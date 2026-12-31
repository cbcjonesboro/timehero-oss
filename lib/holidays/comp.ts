/**
 * Holiday comp: a holiday that falls outside someone's work week is banked as
 * comp time, for the hours on the holiday. Exempt staff only (CLAUDE.md rule 4).
 *
 * Pure. `lib/jobs/holiday-comp.ts` writes the result.
 */

import { addDays, isOnOrAfter, toUtcDay, type BenefitYear } from '@/lib/accrual/dates'
import type { EmployeeInput, ProposedEntry } from '@/lib/accrual/types'

export type HolidayRef = { id: string; date: Date; name: string; minutes: number }

export const HOLIDAY_SOURCE = 'Holiday'

/** 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: Date): number {
  return date.getUTCDay() || 7
}

export type HolidayCompArgs = {
  employee: EmployeeInput
  workDays: readonly number[]
  holidays: readonly HolidayRef[]
  /** The first holiday date that counts. */
  from: Date
  asOf: Date
  benefitYear: BenefitYear
  leaveTypeId: string
  /** `OrgSettings.compExpiresAfterDays`. */
  expiresAfterDays: number | null
}

/**
 * The comp due as of `asOf`. Keyed by the holiday's date, so deleting a holiday
 * and adding it again grants nothing twice.
 */
export function planHolidayComp(args: HolidayCompArgs): ProposedEntry[] {
  const { employee, holidays, asOf, expiresAfterDays } = args
  if (employee.employmentType !== 'SALARIED_EXEMPT') return []

  const entries: ProposedEntry[] = []
  for (const holiday of holidays) {
    const { date } = holiday
    if (holiday.minutes <= 0 || args.workDays.includes(isoWeekday(date))) continue
    if (!isOnOrAfter(date, args.from) || !isOnOrAfter(asOf, date)) continue
    // A closed year has had its rollover; writing into it would slip past it.
    if (!isOnOrAfter(date, args.benefitYear.start)) continue
    if (!isOnOrAfter(date, employee.hireDate)) continue
    if (employee.terminationDate && isOnOrAfter(date, employee.terminationDate)) continue

    const expiresOn = expiresAfterDays === null ? null : addDays(date, expiresAfterDays)
    // Already lapsed, after a long outage: nothing anyone could spend.
    if (expiresOn && toUtcDay(expiresOn) < toUtcDay(asOf)) continue

    entries.push({
      employeeId: employee.id,
      leaveTypeId: args.leaveTypeId,
      effectiveDate: date,
      minutes: holiday.minutes,
      kind: 'COMP_EARNED',
      expiresOn,
      periodKey: `HOL-${date.toISOString().slice(0, 10)}`,
      note: `Holiday comp: ${holiday.name}`,
      sourceType: HOLIDAY_SOURCE,
      sourceId: holiday.id,
    })
  }
  return entries
}
