import { describe, expect, it } from 'vitest'

import { summariseOtherLeave, type OtherLeaveDay } from '@/lib/dashboard/other-leave'

const type = (id: string, sortOrder: number) => ({ id, name: id, colorHex: '#000000', sortOrder })
const day = (date: string, approved: boolean, t = type('Conference', 2)): OtherLeaveDay => ({
  date: new Date(`${date}T00:00:00Z`),
  minutes: 480,
  approved,
  type: t,
})
const yearOf = (date: Date) => date.getUTCFullYear()
const today = new Date('2027-03-10T00:00:00Z')

describe('summariseOtherLeave', () => {
  it('splits taken, scheduled and pending, counting today as taken', () => {
    const [year] = summariseOtherLeave(
      [day('2027-03-10', true), day('2027-03-11', true), day('2027-01-05', false)],
      today,
      yearOf,
    )
    expect(year.rows).toEqual([
      expect.objectContaining({ takenMinutes: 480, scheduledMinutes: 480, pendingMinutes: 480 }),
    ])
  })

  it('puts a booking for next year under that year, and orders types', () => {
    const years = summariseOtherLeave(
      [day('2028-02-01', true), day('2027-02-01', true), day('2027-02-02', true, type('Camp', 1))],
      today,
      yearOf,
    )
    expect(years.map((y) => y.year)).toEqual([2027, 2028])
    expect(years[0].rows.map((r) => r.name)).toEqual(['Camp', 'Conference'])
  })

  it('is empty when there is nothing', () => {
    expect(summariseOtherLeave([], today, yearOf)).toEqual([])
  })
})
