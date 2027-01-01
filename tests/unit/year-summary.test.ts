import { describe, expect, it } from 'vitest'

import { summaryBody, type SummaryType } from '@/lib/year-summary/summary'

const vacation: SummaryType = {
  name: 'Vacation',
  availableMinutes: 20 * 480,
  carriedMinutes: 5 * 480,
  notCarriedMinutes: 15 * 480,
  newMinutes: 15 * 480,
  upcoming: null,
  adjustedMinutes: 0,
  carriedExpiresOn: null,
  allotment: { annualMinutes: 15 * 480, method: 'ANNUAL_LUMP' },
  carryLimit: { kind: 'UP_TO', minutes: 5 * 480 },
  windows: [],
  expiresInPart: false,
}

const body = (types: SummaryType[]) =>
  summaryBody({ year: 2027, types, unit: 'DAYS', minutesPerDay: 480 })

describe('summaryBody', () => {
  it('says what someone has, what carried, what did not, and the rule', () => {
    expect(body([vacation])).toBe(
      [
        'Here is where your time off stands for 2027.',
        '',
        'Vacation: 20 days available',
        'Carried over from last year: 5 days; not carried over: 15 days; new in 2027: 15 days',
        '15 days a year, all at once. Unused time carries over, up to 5 days.',
      ].join('\n'),
    )
  })

  it('names the window when only that carries', () => {
    const text = body([
      {
        ...vacation,
        carryLimit: { kind: 'NONE' },
        windows: [
          { from: { month: 11, day: 15 }, to: { month: 12, day: 31 }, limit: { kind: 'ALL' } },
        ],
      },
    ])
    expect(text).toContain('Unused time earned November 15 through December 31 carries over.')
    expect(text).not.toContain('does not carry over')
  })

  it('says when a new hire’s time arrives', () => {
    const text = body([
      {
        ...vacation,
        availableMinutes: 0,
        carriedMinutes: 0,
        notCarriedMinutes: 0,
        newMinutes: 0,
        upcoming: { minutes: 9 * 480, from: new Date('2027-02-06T00:00:00Z') },
      },
    ])
    expect(text).toContain('Vacation: 9 days, available starting February 6, 2027\n')
    expect(text).not.toContain('a year')
  })

  it('shows a correction and when carried time runs out', () => {
    const text = body([
      {
        ...vacation,
        adjustedMinutes: 240,
        carriedExpiresOn: new Date('2027-12-31T00:00:00Z'),
        allotment: null,
        carryLimit: { kind: 'ALL' },
      },
    ])
    expect(text).toContain('adjusted: +4 hours')
    expect(text).toContain('Carried time is usable through December 31, 2027.')
  })
})
