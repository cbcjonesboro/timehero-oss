import { describe, expect, it } from 'vitest'

import { benefitYearStartingIn } from '@/lib/accrual/dates'
import type { EmployeeInput } from '@/lib/accrual/types'
import { planHolidayComp } from '@/lib/holidays/comp'

const day = (s: string) => new Date(`${s}T00:00:00Z`)

const staff: EmployeeInput = {
  id: 'e',
  hireDate: day('2020-01-06'),
  terminationDate: null,
  standardMinutesPerDay: 480,
  employmentType: 'SALARIED_EXEMPT',
}

const SUN_TO_THU = [7, 1, 2, 3, 4]
const MON_TO_FRI = [1, 2, 3, 4, 5]

// Friday 1 January 2027 and Sunday 4 July 2027.
const holidays = [
  { id: 'n', date: day('2027-01-01'), name: "New Year's Day", minutes: 480 },
  { id: 'i', date: day('2027-07-04'), name: 'Independence Day', minutes: 240 },
]

const plan = (workDays: number[], over: Partial<EmployeeInput> = {}, asOf = '2027-07-04') =>
  planHolidayComp({
    employee: { ...staff, ...over },
    workDays,
    holidays,
    from: day('2027-01-01'),
    asOf: day(asOf),
    benefitYear: benefitYearStartingIn(2027, 1, 1),
    leaveTypeId: 'comp',
    expiresAfterDays: null,
  }).map((e) => [e.periodKey, e.minutes])

describe('planHolidayComp', () => {
  it('follows each work week', () => {
    expect(plan(SUN_TO_THU)).toEqual([['HOL-2027-01-01', 480]])
    expect(plan(MON_TO_FRI)).toEqual([['HOL-2027-07-04', 240]])
  })

  it('gives hourly staff nothing', () => {
    expect(plan(SUN_TO_THU, { employmentType: 'HOURLY' })).toEqual([])
  })

  it('waits for the day, and skips holidays before the hire date', () => {
    expect(plan(MON_TO_FRI, {}, '2027-07-03')).toEqual([])
    expect(plan(SUN_TO_THU, { hireDate: day('2027-02-01') })).toEqual([])
  })
})
