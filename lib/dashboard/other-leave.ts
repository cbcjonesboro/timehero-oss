/**
 * Time away on tracked-only leave types, totalled for the dashboard. These
 * have no balance, so what there is to show is what has been taken, what is
 * booked and what is still waiting, by the benefit year the days fall in.
 */

import { toUtcDay } from '@/lib/accrual/dates'

export type OtherLeaveDay = {
  date: Date
  minutes: number
  approved: boolean
  type: { id: string; name: string; colorHex: string; sortOrder: number }
}

export type OtherLeaveRow = {
  typeId: string
  name: string
  colorHex: string
  takenMinutes: number
  scheduledMinutes: number
  pendingMinutes: number
}

export type OtherLeaveYear = { year: number; rows: OtherLeaveRow[] }

export function summariseOtherLeave(
  days: readonly OtherLeaveDay[],
  today: Date,
  yearOf: (date: Date) => number,
): OtherLeaveYear[] {
  const years = new Map<number, Map<string, OtherLeaveRow & { sortOrder: number }>>()

  for (const day of days) {
    const year = yearOf(day.date)
    const rows = years.get(year) ?? new Map()
    years.set(year, rows)

    const row = rows.get(day.type.id) ?? {
      typeId: day.type.id,
      name: day.type.name,
      colorHex: day.type.colorHex,
      sortOrder: day.type.sortOrder,
      takenMinutes: 0,
      scheduledMinutes: 0,
      pendingMinutes: 0,
    }
    rows.set(day.type.id, row)

    if (!day.approved) row.pendingMinutes += day.minutes
    else if (toUtcDay(day.date) <= toUtcDay(today)) row.takenMinutes += day.minutes
    else row.scheduledMinutes += day.minutes
  }

  return [...years.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, rows]) => ({
      year,
      rows: [...rows.values()]
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map(({ sortOrder: _sortOrder, ...row }) => row),
    }))
}
