import { z } from 'zod'

import { isValidIncrement, parseDuration } from '@/lib/duration'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export type CompGrantRules = { incrementMinutes: number; minutesPerDay: number }

export function compGrantInput(rules: CompGrantRules) {
  return z.object({
    name: z.string().trim().min(1, 'Name the event.').max(100, 'Keep the name under 100 characters.'),
    date: z.string().refine(isRealDate, 'Enter the date of the event.'),
    amount: z
      .string()
      .trim()
      .transform((value, ctx) => {
        const minutes = parseDuration(value, { minutesPerDay: rules.minutesPerDay })
        if (minutes === null || minutes <= 0 || minutes > 7 * rules.minutesPerDay) {
          ctx.addIssue({ code: 'custom', message: 'Enter an amount such as 1d or 4h.' })
          return z.NEVER
        }
        return minutes
      })
      .refine(
        (m) => isValidIncrement(m, rules.incrementMinutes),
        `Use steps of ${rules.incrementMinutes} minutes.`,
      ),
    employeeIds: z.array(z.string().min(1)).min(1, 'Choose at least one person.'),
  })
}
