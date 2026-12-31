/**
 * Which entries the shared calendar should hold, and what has to change.
 *
 * Pure. An entry is a run of consecutive days; a part day stands alone and
 * says how much of the day it is.
 */

import { addDays } from '@/lib/accrual/dates'
import { formatDuration } from '@/lib/duration'

export type ApprovedLeave = {
  requestId: string
  name: string
  leaveType: string
  standardMinutesPerDay: number
  days: readonly { date: Date; minutes: number }[]
}

export type Entry = {
  leaveRequestId: string
  startDate: Date
  /** The last day off, inclusive. */
  endDate: Date
  title: string
}

export type Target = { mailbox: string; calendarName: string | null }

export type Posted = Entry & Target & { id: string; eventId: string | null }

export function entriesFor(leave: ApprovedLeave): Entry[] {
  const title = `${leave.name} - ${leave.leaveType}`
  const entries: (Entry & { full: boolean })[] = []
  const days = [...leave.days].sort((a, b) => a.date.getTime() - b.date.getTime())

  for (const day of days) {
    const full = day.minutes >= leave.standardMinutesPerDay
    const last = entries.at(-1)
    if (full && last?.full && addDays(last.endDate, 1).getTime() === day.date.getTime()) {
      last.endDate = day.date
      continue
    }
    const part =
      day.minutes * 2 === leave.standardMinutesPerDay
        ? 'half day'
        : formatDuration(day.minutes, { unit: 'HOURS', minutesPerDay: leave.standardMinutesPerDay })
    entries.push({
      leaveRequestId: leave.requestId,
      startDate: day.date,
      endDate: day.date,
      title: full ? title : `${title} (${part})`,
      full,
    })
  }

  return entries.map(({ full: _full, ...entry }) => entry)
}

const keyOf = (e: Entry) => `${e.leaveRequestId}/${e.startDate.toISOString().slice(0, 10)}`

/**
 * What to take off and what to put on. A row with no event id is one whose
 * posting failed; it is tried again under the same id.
 */
export function planCalendar(
  desired: readonly Entry[],
  posted: readonly Posted[],
  target: Target,
): { remove: Posted[]; create: (Entry & { existingId?: string })[] } {
  const wanted = new Map(desired.map((e) => [keyOf(e), e]))
  const remove: Posted[] = []
  const create: (Entry & { existingId?: string })[] = []

  for (const row of posted) {
    const entry = wanted.get(keyOf(row))
    const same =
      entry !== undefined &&
      entry.title === row.title &&
      entry.endDate.getTime() === row.endDate.getTime() &&
      row.mailbox === target.mailbox &&
      row.calendarName === target.calendarName
    if (!same) {
      remove.push(row)
      continue
    }
    wanted.delete(keyOf(row))
    if (row.eventId === null) create.push({ ...entry, existingId: row.id })
  }

  create.push(...wanted.values())
  return { remove, create }
}
