import { describe, expect, it } from 'vitest'

import { entriesFor, planCalendar, type ApprovedLeave, type Posted } from '@/lib/calendar/plan'

const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
const leave = (days: [string, number][]): ApprovedLeave => ({
  requestId: 'r1',
  name: 'Jane Doe',
  leaveType: 'Vacation',
  standardMinutesPerDay: 480,
  days: days.map(([date, minutes]) => ({ date: d(date), minutes })),
})
const target = { mailbox: 'cal@example.test', calendarName: 'Personnel' }
const posted = (over: Partial<Posted> = {}): Posted => ({
  ...entriesFor(leave([['2027-03-01', 480]]))[0],
  ...target,
  id: 'p1',
  eventId: 'e1',
  ...over,
})

describe('entriesFor', () => {
  it('joins consecutive full days and keeps a part day on its own', () => {
    const entries = entriesFor(
      leave([
        ['2027-03-02', 480],
        ['2027-03-01', 480],
        ['2027-03-03', 240],
        ['2027-03-08', 120],
      ]),
    )
    expect(entries.map((e) => [e.title, e.startDate, e.endDate])).toEqual([
      ['Jane Doe - Vacation', d('2027-03-01'), d('2027-03-02')],
      ['Jane Doe - Vacation (half day)', d('2027-03-03'), d('2027-03-03')],
      [expect.stringMatching(/^Jane Doe - Vacation \(2.*\)$/), d('2027-03-08'), d('2027-03-08')],
    ])
  })
})

describe('planCalendar', () => {
  const wanted = entriesFor(leave([['2027-03-01', 480]]))

  it('leaves a matching entry alone', () => {
    expect(planCalendar(wanted, [posted()], target)).toEqual({ remove: [], create: [] })
  })

  it('removes what is no longer approved', () => {
    expect(planCalendar([], [posted()], target)).toEqual({ remove: [posted()], create: [] })
  })

  it('replaces an entry whose days, wording or calendar changed', () => {
    const longer = entriesFor(leave([['2027-03-01', 480], ['2027-03-02', 480]]))
    expect(planCalendar(longer, [posted()], target)).toEqual({
      remove: [posted()],
      create: longer,
    })
    const moved = { ...target, calendarName: null }
    expect(planCalendar(wanted, [posted()], moved).remove).toHaveLength(1)
  })

  it('retries a failed posting under the same row', () => {
    expect(planCalendar(wanted, [posted({ eventId: null })], target).create).toEqual([
      { ...wanted[0], existingId: 'p1' },
    ])
  })
})
