import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { CalendarClient, CalendarEvent } from '@/lib/calendar/client'
import { syncCalendar } from '@/lib/calendar/sync'
import { db } from '@/lib/db'

/**
 * The calendar sync against real Postgres, with a stand-in for Microsoft.
 * Assertions look only at this run's person: other suites' approved leave may
 * be on the same database.
 */

const RUN = `caltest-${Date.now().toString(36)}`
const events = new Map<string, CalendarEvent>()
let refuse = false
let n = 0
const client: CalendarClient = {
  find: async () => '/calendar',
  create: async (_calendar, event) => {
    if (refuse) throw new Error('refused')
    const id = `${RUN}-${++n}`
    events.set(id, event)
    return id
  },
  remove: async (_mailbox, id) => {
    events.delete(id)
  },
}
const mine = () => [...events.values()].filter((e) => e.title.startsWith(RUN))
const d = (iso: string) => new Date(`${iso}T00:00:00Z`)

let employeeId: string
let leaveTypeId: string
let requestId: string
let original: {
  calendarMailbox: string | null
  calendarName: string | null
  calendarPostFrom: Date | null
  alertEmail: string | null
}

beforeAll(async () => {
  original = await db.orgSettings.findUniqueOrThrow({
    where: { id: 1 },
    select: {
      calendarMailbox: true,
      calendarName: true,
      calendarPostFrom: true,
      alertEmail: true,
    },
  })
  await db.orgSettings.update({
    where: { id: 1 },
    data: {
      calendarMailbox: 'cal@example.test',
      calendarName: null,
      calendarPostFrom: d('2090-01-01'),
      alertEmail: 'watcher@example.test',
    },
  })
  leaveTypeId = (
    await db.leaveType.create({ data: { code: RUN.toUpperCase(), name: 'Vacation' } })
  ).id
  employeeId = (
    await db.employee.create({
      data: {
        email: `${RUN}@example.test`,
        firstName: RUN,
        lastName: 'Person',
        employmentType: 'SALARIED_EXEMPT',
        hireDate: d('2015-01-01'),
        standardMinutesPerDay: 480,
      },
    })
  ).id
  requestId = (
    await db.leaveRequest.create({
      data: {
        employeeId,
        leaveTypeId,
        status: 'APPROVED',
      resolvedAt: new Date(),
        totalMinutes: 960,
        days: {
          create: [
            { date: d('2090-03-06'), minutes: 480 },
            { date: d('2090-03-07'), minutes: 480 },
          ],
        },
      },
    })
  ).id
})

afterAll(async () => {
  await db.calendarPost.deleteMany()
  await db.problem.deleteMany({ where: { key: 'calendar' } })
  await db.leaveRequest.deleteMany({ where: { employeeId } })
  await db.employee.delete({ where: { id: employeeId } })
  await db.leaveType.delete({ where: { id: leaveTypeId } })
  await db.orgSettings.update({ where: { id: 1 }, data: original })
})

describe('the shared calendar', () => {
  it('retries what was refused, posts once, and takes it down on cancellation', async () => {
    const mail: string[] = []
    const send = async (m: { to: string }) => void mail.push(m.to)

    refuse = true
    expect((await syncCalendar(client, send)).failures.length).toBeGreaterThan(0)
    await syncCalendar(client, send)
    expect(mine()).toEqual([])
    // Told once, not on every retry.
    expect(mail).toEqual(['watcher@example.test'])

    refuse = false
    await syncCalendar(client, send)
    await syncCalendar(client, send)
    expect(mine()).toMatchObject([
      { title: `${RUN} Person - Vacation`, start: '2090-03-06', endExclusive: '2090-03-08' },
    ])

    await db.leaveRequest.update({ where: { id: requestId }, data: { status: 'CANCELLED' } })
    await syncCalendar(client)
    expect(mine()).toEqual([])
    expect(await db.calendarPost.count({ where: { leaveRequestId: requestId } })).toBe(0)
  })
})
