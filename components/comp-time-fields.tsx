'use client'

import { useState } from 'react'

import { Field } from '@/components/form'
import { formatDuration, type IncrementOption } from '@/lib/duration'

const MS_PER_DAY = 86_400_000

function eachDay(first: string, last: string, max: number): string[] {
  const from = Date.parse(`${first}T00:00:00Z`)
  const to = Date.parse(`${last || first}T00:00:00Z`)
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return []
  const count = Math.min((to - from) / MS_PER_DAY + 1, max)
  return Array.from({ length: count }, (_, i) =>
    new Date(from + i * MS_PER_DAY).toISOString().slice(0, 10),
  )
}

const label = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })

/** The dates being banked and how much comp time for each. */
export function CompTimeFields({
  options,
  minutesPerDay,
  earliest,
  today,
  maxDates,
  hint,
}: {
  options: IncrementOption[]
  minutesPerDay: number
  earliest: string
  today: string
  maxDates: number
  hint: string | null
}) {
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [chosen, setChosen] = useState<Record<string, number>>({})

  // A full day unless they say otherwise.
  const usual = (options.find((o) => o.minutes === minutesPerDay) ?? options[0])?.minutes ?? 0
  const dates = first ? eachDay(first, last, maxDates) : []
  const total = dates.reduce((sum, d) => sum + (chosen[d] ?? usual), 0)

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First date" name="first">
          <input
            id="first"
            type="date"
            required
            min={earliest}
            max={today}
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            className="th-input"
          />
        </Field>
        <Field label="Last date" name="last" hint="Leave blank for a single day.">
          <input
            id="last"
            type="date"
            min={first || earliest}
            max={today}
            value={last}
            onChange={(e) => setLast(e.target.value)}
            className="th-input"
          />
        </Field>
      </div>

      <Field label="How much comp time are you banking?" name="days" id="comp-days" hint={hint ?? undefined}>
        <div id="comp-days" className="th-card mt-1 divide-y divide-border">
          {dates.length === 0 && <p className="px-3 py-2 text-sm text-muted">Choose a date first.</p>}
          {dates.map((date) => (
            <div key={date} className="flex items-center justify-between gap-3 px-3 py-2">
              <label htmlFor={`day.${date}`} className="text-sm">
                {label(date)}
              </label>
              <select
                id={`day.${date}`}
                name={`day.${date}`}
                value={chosen[date] ?? usual}
                onChange={(e) => setChosen({ ...chosen, [date]: Number(e.target.value) })}
                className="th-input w-auto"
              >
                <option value={0}>None</option>
                {options.map((o) => (
                  <option key={o.minutes} value={o.minutes}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </Field>
      {dates.length > 0 && (
        <p aria-live="polite" className="text-sm font-medium">
          Total: {formatDuration(total, { minutesPerDay })}
        </p>
      )}
    </>
  )
}
