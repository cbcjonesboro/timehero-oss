/**
 * The calendar entries are written to, through Microsoft Graph. Needs the
 * application permission `Calendars.ReadWrite` (docs/ENTRA-SETUP.md).
 */

import { env } from '@/lib/env'
import { graphTenant } from '@/lib/mail'
import { createCalendarEvent, deleteCalendarEvent, findCalendar } from '@/lib/microsoft/graph'

export type CalendarEvent = {
  /** Lets Microsoft recognise a retry as the same event. */
  transactionId: string
  title: string
  /** `YYYY-MM-DD`. `endExclusive` is the day after the last one. */
  start: string
  endExclusive: string
  timeZone: string
}

export type CalendarClient = {
  /** Where to post. Throws when the mailbox or calendar cannot be reached. */
  find(mailbox: string, calendarName: string | null): Promise<string>
  create(calendar: string, event: CalendarEvent): Promise<string>
  /** Succeeds when the event is already gone. */
  remove(mailbox: string, eventId: string): Promise<void>
}

/** Null when this deployment has no Microsoft app to post with. */
export function calendarClient(): CalendarClient | null {
  if (!env.AUTH_MICROSOFT_ENTRA_ID_ID || !env.AUTH_MICROSOFT_ENTRA_ID_SECRET) return null
  return {
    find: async (mailbox, name) => findCalendar(await graphTenant(), mailbox, name),
    create: async (calendar, event) => createCalendarEvent(await graphTenant(), calendar, event),
    remove: async (mailbox, eventId) => deleteCalendarEvent(await graphTenant(), mailbox, eventId),
  }
}
