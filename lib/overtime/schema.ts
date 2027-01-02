import { z } from 'zod'

import { isValidIncrement } from '@/lib/duration'

/**
 * Validation for overtime logs.
 *
 * Overtime is time actually worked, so it is measured in the *timesheet*
 * increment (15 minutes at the church's settings), not the leave increment —
 * docs/SPEC.md "Comp time". The increment is data (rule 1), so the schema is
 * built from it rather than fixed.
 *
 * Decisions on a log reuse the leave request's decision, override and reroute
 * schemas, under a `logId` instead of a `requestId`.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** A real calendar date, so `2026-02-30` is refused rather than read as 2 March. */
function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Sanity bounds, not policy: what one date and one submission can hold. */
export const MAX_DAYS_PER_DATE = 2
export const MAX_DATES = 31

export type OvertimeRules = {
  /** Comp is banked in the leave increment — half days at the usual setting. */
  incrementMinutes: number
  /** The employee's standard day. */
  minutesPerDay: number
}

export function overtimeLogInput(rules: OvertimeRules) {
  const day = z.object({
    date: z.string().refine(isRealDate, 'Enter a real date.'),
    minutes: z.coerce
      .number()
      .int()
      .min(0)
      .max(MAX_DAYS_PER_DATE * rules.minutesPerDay, `At most ${MAX_DAYS_PER_DATE} days for one date.`)
      .refine(
        (m) => m === 0 || isValidIncrement(m, rules.incrementMinutes),
        `Bank comp time in steps of ${rules.incrementMinutes} minutes.`,
      ),
  })

  return z.object({
    days: z
      .array(day)
      .max(MAX_DATES, `At most ${MAX_DATES} dates at a time.`)
      // A date left at "none" is not part of the entry.
      .transform((days) => days.filter((d) => d.minutes > 0))
      .refine((days) => days.length > 0, 'Choose how much comp time for at least one date.')
      .refine(
        (days) => new Set(days.map((d) => d.date)).size === days.length,
        'Each date can only appear once.',
      )
      .transform((days) => [...days].sort((a, b) => a.date.localeCompare(b.date))),
    note: z
      .string()
      .trim()
      .min(1, 'Say what the time was for.')
      .max(500, 'Keep the note under 500 characters.'),
  })
}

export type OvertimeLogInput = z.infer<ReturnType<typeof overtimeLogInput>>

const comment = z
  .string()
  .trim()
  .max(500, 'Keep the comment under 500 characters.')
  .optional()
  .transform((v) => (v ? v : undefined))

const reason = z
  .string()
  .trim()
  .min(5, 'Say why.')
  .max(500, 'Keep the reason under 500 characters.')

const logId = z.string().min(1)

/** The administrator's half of banking comp time for someone. */
export const overtimeOnBehalfInput = z.object({ employeeId: z.string().min(1), reason })

export const overtimeDecisionInput = z.object({ logId, comment })

export const overtimeCancelInput = z.object({
  logId,
  /** Required when an administrator cancels someone else's log. */
  reason: comment,
})

export const overtimeOverrideInput = z.object({ logId, reason })

export const overtimeRerouteInput = z.object({
  logId,
  approverId: z.string().min(1, 'Choose who it should go to.'),
  reason,
})
