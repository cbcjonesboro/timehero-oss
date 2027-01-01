/**
 * What one person is told about their time off when a benefit year opens:
 * for each leave type, what they have, how much came over from last year and
 * how much did not, and the rule that decided it.
 *
 * Pure. No church-specific numbers: every figure is passed in.
 */

import { formatDuration, type DisplayUnit } from '@/lib/duration'

export type SummaryType = {
  name: string
  availableMinutes: number
  carriedMinutes: number
  notCarriedMinutes: number
  /** Granted, accrued or earned in the new year so far. */
  newMinutes: number
  /** A grant dated later in the year, such as after a new hire's waiting period. */
  upcoming: { minutes: number; from: Date } | null
  /** Manual corrections dated in the new year. */
  adjustedMinutes: number
  /** When the carried time stops being usable, if it does. */
  carriedExpiresOn: Date | null
  allotment: { annualMinutes: number; method: 'ANNUAL_LUMP' | 'PER_PAY_PERIOD' | 'MONTHLY' } | null
  carryLimit: CarryLimit
  /** Exceptions that carry time earned between two days of the year. */
  windows: { from: MonthDay; to: MonthDay; limit: CarryLimit }[]
  /** Whether only part of the carried time has the expiry above. */
  expiresInPart: boolean
}

export type CarryLimit = { kind: 'ALL' } | { kind: 'NONE' } | { kind: 'UP_TO'; minutes: number }

export type MonthDay = { month: number; day: number }

const HOW: Record<'ANNUAL_LUMP' | 'PER_PAY_PERIOD' | 'MONTHLY', string> = {
  ANNUAL_LUMP: 'all at once',
  PER_PAY_PERIOD: 'added each pay period',
  MONTHLY: 'added monthly',
}

const date = (d: Date) =>
  d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })

const monthDay = ({ month, day }: MonthDay) =>
  new Date(Date.UTC(2000, month - 1, day)).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })

function carryRules(t: SummaryType, show: (minutes: number) => string): string[] {
  const windows = t.windows.filter((w) => w.limit.kind !== 'NONE')
  const rules: string[] = []
  if (t.carryLimit.kind === 'ALL') return ['Unused time carries over.']
  if (t.carryLimit.kind === 'UP_TO') {
    rules.push(`Unused time carries over, up to ${show(t.carryLimit.minutes)}.`)
  } else if (windows.length === 0) {
    return ['Unused time does not carry over.']
  }
  for (const w of windows) {
    const cap = w.limit.kind === 'UP_TO' ? `, up to ${show(w.limit.minutes)}` : ''
    rules.push(
      `Unused time earned ${monthDay(w.from)} through ${monthDay(w.to)} carries over${cap}.`,
    )
  }
  return rules
}

export function summaryBody(args: {
  year: number
  types: readonly SummaryType[]
  unit: DisplayUnit
  minutesPerDay: number
}): string {
  const show = (minutes: number) =>
    formatDuration(minutes, { unit: args.unit, minutesPerDay: args.minutesPerDay })

  const blocks = args.types.map((t) => {
    const later = t.upcoming
      ? `${show(t.upcoming.minutes)}, available starting ${date(t.upcoming.from)}`
      : null
    // Nothing yet: say when it arrives, without a yearly figure that a
    // prorated first grant would seem to contradict.
    if (later && t.availableMinutes === 0 && t.carriedMinutes === 0) {
      return [`${t.name}: ${later}`, carryRules(t, show).join(' ')].join('\n')
    }

    const parts = [
      `Carried over from last year: ${show(t.carriedMinutes)}`,
      t.notCarriedMinutes > 0 ? `not carried over: ${show(t.notCarriedMinutes)}` : null,
      `new in ${args.year}: ${show(t.newMinutes)}`,
      t.adjustedMinutes !== 0
        ? `adjusted: ${t.adjustedMinutes > 0 ? '+' : ''}${show(t.adjustedMinutes)}`
        : null,
    ].filter(Boolean)

    const rules = [
      t.allotment
        ? `${show(t.allotment.annualMinutes)} a year, ${HOW[t.allotment.method]}.`
        : null,
      ...carryRules(t, show),
      t.carriedExpiresOn && t.carriedMinutes > 0
        ? `${t.expiresInPart ? 'Some carried' : 'Carried'} time is usable through ${date(t.carriedExpiresOn)}.`
        : null,
    ].filter(Boolean)

    return [
      `${t.name}: ${show(t.availableMinutes)} available`,
      later ? `Also ${later}.` : null,
      parts.join('; '),
      rules.join(' '),
    ]
      .filter(Boolean)
      .join('\n')
  })

  return [`Here is where your time off stands for ${args.year}.`, ...blocks].join('\n\n')
}
