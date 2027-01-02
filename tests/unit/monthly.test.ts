import { describe, expect, it } from 'vitest'

import { benefitYearStartingIn } from '@/lib/accrual/dates'
import { accrueMonth } from '@/lib/accrual/monthly'
import type { EmployeeInput, ExistingEntry, PolicyInput, ProposedEntry } from '@/lib/accrual/types'

const day = (s: string) => new Date(`${s}T00:00:00Z`)
const year = benefitYearStartingIn(2027, 1, 1)

const employee = (hired: string, left: string | null = null): EmployeeInput => ({
  id: 'e',
  hireDate: day(hired),
  terminationDate: left ? day(left) : null,
  standardMinutesPerDay: 480,
  employmentType: 'HOURLY',
})

/** Twelve 8-hour days a year. */
const policy: PolicyInput = {
  id: 'p',
  leaveTypeId: 'sick',
  method: 'MONTHLY',
  annualMinutes: 5760,
  maxBalanceMinutes: null,
  waitingPeriodDays: 0,
  firstYearGrant: 'FULL_AFTER_WAITING',
  roundProratedToDays: false,
}

const row = (e: ProposedEntry): ExistingEntry => ({ ...e, id: e.periodKey ?? '' })
const due = (who: EmployeeInput, asOf: string, entries: ExistingEntry[] = []) =>
  accrueMonth({ employee: who, policy, benefitYear: year, asOf: day(asOf), entries })

/** Runs the job on each date, keeping what it writes. */
function run(who: EmployeeInput, dates: string[]) {
  const ledger: ExistingEntry[] = []
  for (const date of dates) {
    const entry = due(who, date, ledger)
    if (entry) ledger.push(row(entry))
  }
  return ledger
}

const firsts = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}-01`)

describe('accrueMonth', () => {
  it('gives one day at the start of each month', () => {
    const ledger = run(employee('2020-05-04'), firsts)
    expect(ledger.map((e) => e.minutes)).toEqual(Array(12).fill(480))
  })

  it('starts a mid-month hire the following month', () => {
    const hire = employee('2027-03-15')
    expect(due(hire, '2027-03-31')).toBeNull()
    expect(due(hire, '2027-04-01')?.minutes).toBe(480)
    expect(run(hire, firsts).map((e) => e.minutes)).toEqual(Array(9).fill(480))
  })

  it('counts someone hired on the first from that day', () => {
    expect(due(employee('2027-03-01'), '2027-03-01')?.minutes).toBe(480)
  })

  it('makes up a missed month and grants nothing twice', () => {
    const ledger = run(employee('2020-05-04'), ['2027-01-01', '2027-03-09', '2027-03-10'])
    expect(ledger.map((e) => e.minutes)).toEqual([480, 960])
  })

  it('stops when someone leaves', () => {
    expect(due(employee('2020-05-04', '2027-02-01'), '2027-02-01')).toBeNull()
  })

  it('adds nothing on top of a lump grant already made this year', () => {
    const lump: ExistingEntry = {
      id: 'l',
      effectiveDate: day('2027-01-01'),
      minutes: 5760,
      kind: 'LUMP_GRANT',
      expiresOn: null,
    }
    expect(due(employee('2020-05-04'), '2027-06-01', [lump])).toBeNull()
  })

  it('gives a mid-month hire a share of that month when the policy prorates', () => {
    const prorated: PolicyInput = { ...policy, firstYearGrant: 'PRORATE' }
    const ledger: ExistingEntry[] = []
    for (const date of ['2027-04-16', '2027-04-17', '2027-05-01']) {
      const entry = accrueMonth({
        employee: employee('2027-04-16'),
        policy: prorated,
        benefitYear: year,
        asOf: day(date),
        entries: ledger,
      })
      if (entry) ledger.push(row(entry))
    }
    // Fifteen of April's thirty days, then a whole day in May.
    expect(ledger.map((e) => [e.periodKey, e.minutes])).toEqual([
      ['2027-PART', 240],
      ['2027-M05', 480],
    ])
  })
})
