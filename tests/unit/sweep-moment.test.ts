import { describe, expect, it } from 'vitest'

import { sweepMoment } from '@/lib/notifications/schedule'

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

describe('sweepMoment', () => {
  // 21:24 on 30 December in New York, already the 31st in UTC.
  const evening = new Date('2026-12-31T02:24:00.000Z')

  it('is now for today, after UTC has moved on to tomorrow', () => {
    expect(sweepMoment(day('2026-12-30'), evening, 'America/New_York')).toEqual(evening)
  })

  it('is now for today where the date is ahead of UTC', () => {
    expect(sweepMoment(day('2026-12-31'), evening, 'Asia/Tokyo')).toEqual(evening)
  })

  it('is the end of a past date', () => {
    expect(sweepMoment(day('2026-12-28'), evening, 'America/New_York')).toEqual(
      new Date('2026-12-28T23:59:59.999Z'),
    )
  })

  it('is never later than now', () => {
    // 08:00 on the 31st in Tokyo: the 30th is past there, but not over in UTC.
    const morning = new Date('2026-12-30T23:00:00.000Z')
    expect(sweepMoment(day('2026-12-30'), morning, 'Asia/Tokyo')).toEqual(morning)
  })
})
