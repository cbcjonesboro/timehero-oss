/**
 * Monthly accrual: a twelfth of the annual allotment on the first of each month.
 *
 * Someone who becomes eligible part-way through a month earns their first share
 * on the first of the next one, unless the policy prorates a first year: then
 * they also earn, at once, the fraction of that month still to come. Unlike a per-pay-period policy, a mid-year hire
 * does not have the year's allotment squeezed into the months that are left:
 * every month is worth the same.
 *
 * Pure. Persisting the result is `lib/ledger/`'s job.
 */

import { balanceOf, sumOfKind } from './balance'
import { daysInMonth, isOnOrAfter, toUtcDay, type BenefitYear } from './dates'
import { entitlementForYear } from './grant'
import type { EmployeeInput, ExistingEntry, PolicyInput, ProposedEntry } from './types'

const MONTHS = 12

/** The first of each month falling inside the benefit year, in order. */
export function monthStarts(benefitYear: BenefitYear): Date[] {
  const year = benefitYear.start.getUTCFullYear()
  const month = benefitYear.start.getUTCMonth()
  const first = benefitYear.start.getUTCDate() === 1 ? month : month + 1
  return Array.from({ length: MONTHS }, (_, i) => new Date(Date.UTC(year, first + i, 1)))
}

export type AccrueMonthArgs = {
  employee: EmployeeInput
  policy: PolicyInput
  benefitYear: BenefitYear
  /** Any day in the benefit year: the latest month begun by then is accrued. */
  asOf: Date
  /** Every ledger entry for this employee and leave type. */
  entries: readonly ExistingEntry[]
}

/**
 * The accrual due by `asOf` — the latest month begun, or a new hire's prorated
 * part month — or null when nothing is.
 *
 * The amount is what the year should stand at less what it has been given, so a
 * month whose run was missed is caught up by the next. A lump grant counts as
 * given: a policy switched to monthly after this year's grant adds nothing
 * until the new year.
 */
export function accrueMonth(args: AccrueMonthArgs): ProposedEntry | null {
  const { employee, policy, benefitYear, asOf, entries } = args
  if (policy.method !== 'MONTHLY') return null

  const entitlement = entitlementForYear(employee, policy, benefitYear)
  if (!entitlement) return null
  const eligible = entitlement.date

  const months = monthStarts(benefitYear)
  const index = months.findLastIndex((m) => toUtcDay(m) <= toUtcDay(asOf))
  const wholeMonth = index !== -1 && isOnOrAfter(months[index], eligible)
  const partMonth =
    policy.firstYearGrant === 'PRORATE' &&
    entitlement.deferred &&
    eligible.getUTCDate() !== 1 &&
    isOnOrAfter(asOf, eligible)
  if (!wholeMonth && !partMonth) return null

  const date = wholeMonth ? months[index] : eligible
  if (employee.terminationDate && isOnOrAfter(date, employee.terminationDate)) return null

  const share = (count: number) => Math.round((policy.annualMinutes * count) / MONTHS)
  const firstWhole = months.findIndex((m) => isOnOrAfter(m, eligible))
  let target = wholeMonth ? share(index + 1) - share(firstWhole) : 0
  if (partMonth) {
    const length = daysInMonth(eligible.getUTCFullYear(), eligible.getUTCMonth() + 1)
    const remaining = length - eligible.getUTCDate() + 1
    target += Math.round((policy.annualMinutes * remaining) / (MONTHS * length))
  }

  const range = { from: benefitYear.start, through: benefitYear.end }
  let minutes =
    target -
    sumOfKind(entries, 'PERIOD_ACCRUAL', range) -
    sumOfKind(entries, 'LUMP_GRANT', range)
  if (policy.maxBalanceMinutes !== null) {
    minutes = Math.min(minutes, policy.maxBalanceMinutes - balanceOf(entries, date))
  }
  if (minutes <= 0) return null

  const suffix = wholeMonth ? `M${String(index + 1).padStart(2, '0')}` : 'PART'
  return {
    employeeId: employee.id,
    leaveTypeId: policy.leaveTypeId,
    effectiveDate: date,
    minutes,
    kind: 'PERIOD_ACCRUAL',
    expiresOn: null,
    periodKey: `${benefitYear.label}-${suffix}`,
    sourceType: 'LeavePolicy',
    sourceId: policy.id,
  }
}
