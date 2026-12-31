/**
 * Bringing the shared calendar into line with approved leave.
 *
 * Rather than each approval, cancellation and amendment posting for itself,
 * this compares what should be there with what was posted and fixes the
 * difference. It runs after each request action and again hourly, so anything
 * Microsoft refused is retried.
 */

import { addDays } from '@/lib/accrual/dates'
import { clearProblem, reportProblem, type Send } from '@/lib/alerts'
import { db } from '@/lib/db'

import { calendarClient, type CalendarClient } from './client'
import { entriesFor, planCalendar } from './plan'

/** Stop starting new calls after this, so the lock is never outlived. */
const BUDGET_MS = 90_000

export type CalendarSync = {
  posted: number
  removed: number
  failures: string[]
}

const iso = (date: Date) => date.toISOString().slice(0, 10)

export async function syncCalendar(
  client: CalendarClient | null = calendarClient(),
  send?: Send,
): Promise<CalendarSync> {
  const result: CalendarSync = { posted: 0, removed: 0, failures: [] }
  const org = await db.orgSettings.findUnique({
    where: { id: 1 },
    select: {
      timezone: true,
      calendarMailbox: true,
      calendarName: true,
      calendarPostFrom: true,
    },
  })
  if (!client || !org?.calendarMailbox || !org.calendarPostFrom) return result
  const target = { mailbox: org.calendarMailbox, calendarName: org.calendarName }
  const from = org.calendarPostFrom
  let ran = false

  // One sync at a time: two would each post the same entry. The transaction
  // only holds the lock — each row is saved as soon as its call returns.
  await db.$transaction(
    async (tx) => {
      const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`
        SELECT pg_try_advisory_xact_lock(hashtext('timehero.calendar')) AS locked`
      if (!lock?.locked) return
      ran = true

      const posted = await db.calendarPost.findMany()
      // Anything already posted is followed to the end, however old.
      const requests = await db.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          OR: [
            { days: { some: { date: { gte: from } } } },
            { id: { in: [...new Set(posted.map((p) => p.leaveRequestId))] } },
          ],
        },
        select: {
          id: true,
          days: { select: { date: true, minutes: true } },
          leaveType: { select: { name: true } },
          employee: {
            select: { firstName: true, lastName: true, standardMinutesPerDay: true },
          },
        },
      })
      const desired = requests.flatMap((r) =>
        entriesFor({
          requestId: r.id,
          name: `${r.employee.firstName} ${r.employee.lastName}`,
          leaveType: r.leaveType.name,
          standardMinutesPerDay: r.employee.standardMinutesPerDay,
          days: r.days,
        }),
      )
      const plan = planCalendar(desired, posted, target)
      const started = Date.now()
      const inTime = () => Date.now() - started < BUDGET_MS
      const stuck = new Set<string>()

      for (const row of plan.remove) {
        if (!inTime()) return
        try {
          if (row.eventId) await client.remove(row.mailbox, row.eventId)
          await db.calendarPost.delete({ where: { id: row.id } })
          result.removed += 1
        } catch (error) {
          stuck.add(`${row.leaveRequestId}/${iso(row.startDate)}`)
          result.failures.push(`${row.title}, ${iso(row.startDate)}: ${message(error)}`)
        }
      }

      if (plan.create.length === 0) return
      let calendar: string
      try {
        calendar = await client.find(target.mailbox, target.calendarName)
      } catch (error) {
        result.failures.push(message(error))
        return
      }

      for (const { existingId, ...entry } of plan.create) {
        if (!inTime()) return
        // Its predecessor is still on the calendar; replace it next time.
        if (stuck.has(`${entry.leaveRequestId}/${iso(entry.startDate)}`)) continue
        try {
          const id =
            existingId ??
            (await db.calendarPost.create({ data: { ...entry, ...target }, select: { id: true } }))
              .id
          const eventId = await client.create(calendar, {
            transactionId: id,
            title: entry.title,
            start: iso(entry.startDate),
            endExclusive: iso(addDays(entry.endDate, 1)),
            timeZone: org.timezone,
          })
          await db.calendarPost.update({ where: { id }, data: { eventId } })
          result.posted += 1
        } catch (error) {
          result.failures.push(`${entry.title}, ${iso(entry.startDate)}: ${message(error)}`)
        }
      }
    },
    { timeout: 180_000 },
  )

  if (ran && result.failures.length === 0) await clearProblem('calendar')
  if (result.failures.length > 0) {
    await reportProblem(
      'calendar',
      'the shared calendar could not be updated',
      `These changes did not reach it, and are tried again every hour:\n\n${result.failures.slice(0, 20).join('\n')}`,
      send,
    )
  }
  return result
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
