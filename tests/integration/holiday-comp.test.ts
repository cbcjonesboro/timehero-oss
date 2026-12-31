import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addDays, todayIn } from '@/lib/accrual/dates'
import { db } from '@/lib/db'
import { isoWeekday } from '@/lib/holidays/comp'
import { awardHolidayComp } from '@/lib/jobs/holiday-comp'

/**
 * Holiday comp against real Postgres: banked once, only for the exempt, and
 * announced. The comp type, holiday and people are made here and removed after.
 */

const RUN = `htest-${Date.now().toString(36)}`
const ids: string[] = []
let typeId: string
let holidayId: string
let original: { compLeaveTypeId: string | null; holidayCompFrom: Date | null }
let day: Date

async function person(key: string, employmentType: 'HOURLY' | 'SALARIED_EXEMPT') {
  const e = await db.employee.create({
    data: {
      email: `${RUN}-${key}@example.test`,
      firstName: RUN,
      lastName: key,
      employmentType,
      hireDate: new Date('2015-01-01'),
    },
  })
  ids.push(e.id)
  return e.id
}

beforeAll(async () => {
  const org = await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })
  original = { compLeaveTypeId: org.compLeaveTypeId, holidayCompFrom: org.holidayCompFrom }
  const type = await db.leaveType.create({
    data: { code: RUN, name: `${RUN} comp`, accruableBy: 'EXEMPT_ONLY' },
  })
  typeId = type.id

  // The latest day up to today that nobody's work week includes, or today with
  // that weekday taken out of the default week.
  day = todayIn(org.timezone)
  while (org.workWeekDays.includes(isoWeekday(day))) day = addDays(day, -1)
  await db.holiday.deleteMany({ where: { date: day } })
  holidayId = (await db.holiday.create({ data: { date: day, name: RUN, minutes: 240 } })).id
  await db.orgSettings.update({
    where: { id: 1 },
    data: { compLeaveTypeId: typeId, holidayCompFrom: day },
  })
})

afterAll(async () => {
  await db.orgSettings.update({ where: { id: 1 }, data: original })
  await db.holiday.delete({ where: { id: holidayId } })
  await db.notification.deleteMany({ where: { key: { startsWith: 'holiday-comp:' } } })
  await db.ledgerEntry.deleteMany({ where: { leaveTypeId: typeId } })
  await db.employee.deleteMany({ where: { id: { in: ids } } })
  await db.leaveType.delete({ where: { id: typeId } })
})

describe('awardHolidayComp', () => {
  it('banks the holiday once for exempt staff and tells them', async () => {
    const exempt = await person('exempt', 'SALARIED_EXEMPT')
    const hourly = await person('hourly', 'HOURLY')
    const run = { jobRunId: null } as unknown as Parameters<typeof awardHolidayComp>[1]

    const first = await awardHolidayComp(day, run)
    const second = await awardHolidayComp(day, run)

    expect(first.failures).toEqual([])
    expect(second.created).toBe(0)
    const entries = await db.ledgerEntry.findMany({
      where: { leaveTypeId: typeId, employeeId: { in: [exempt, hourly] } },
      select: { employeeId: true, minutes: true },
    })
    expect(entries).toEqual([{ employeeId: exempt, minutes: 240 }])
    expect(
      await db.notification.count({ where: { recipientId: exempt, type: 'HOLIDAY_COMP' } }),
    ).toBe(1)
  })
})
