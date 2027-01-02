import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addDays, todayIn } from '@/lib/accrual/dates'
import {
  cancelCompGrant,
  createCompGrant,
  postDueCompGrants,
  updateCompGrant,
} from '@/lib/comp-grants/service'
import { db } from '@/lib/db'
import { submitOvertimeLog } from '@/lib/overtime/service'
import type { Actor } from '@/lib/requests/chain'
import { RequestError } from '@/lib/requests/service'

import { accessRoleId, permissionsFor } from './legacy-roles'

/** Comp grants against real Postgres: nothing before the day, once on it. */

const RUN = `cgrant-${Date.now().toString(36)}`
const DAY = 480

let compTypeId: string
let originalType: string | null
let today: Date
const employeeIds: string[] = []
const grantIds: string[] = []

const iso = (date: Date) => date.toISOString().slice(0, 10)

async function person(
  key: string,
  opts: { role?: 'ADMIN' | 'EMPLOYEE'; type?: 'HOURLY' | 'SALARIED_EXEMPT' } = {},
): Promise<Actor> {
  const employee = await db.employee.create({
    data: {
      email: `${RUN}-${key}@example.test`,
      firstName: RUN,
      lastName: key,
      role: opts.role ?? 'EMPLOYEE',
      accessRoleId: await accessRoleId(opts.role),
      employmentType: opts.type ?? 'SALARIED_EXEMPT',
      hireDate: new Date('2015-01-01'),
      standardMinutesPerDay: DAY,
    },
  })
  employeeIds.push(employee.id)
  return { id: employee.id, permissions: await permissionsFor(opts.role) }
}

async function grant(admin: Actor, who: Actor[], date: Date, amount = '1d') {
  const created = await createCompGrant(admin, {
    name: 'Special service',
    date: iso(date),
    amount,
    employeeIds: who.map((w) => w.id),
  })
  grantIds.push(created.id)
  return created.id
}

const entries = (employeeId: string) =>
  db.ledgerEntry.findMany({ where: { employeeId, leaveTypeId: compTypeId } })

beforeAll(async () => {
  const org = await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })
  originalType = org.compLeaveTypeId
  today = todayIn(org.timezone)
  const type = await db.leaveType.create({
    data: {
      code: `${RUN}-COMP`,
      name: `${RUN} Comp`,
      countsTowardRollover: false,
      accruableBy: 'EXEMPT_ONLY',
      rolloverRule: { create: { capBasis: 'NONE' } },
    },
  })
  compTypeId = type.id
  await db.orgSettings.update({ where: { id: 1 }, data: { compLeaveTypeId: compTypeId } })
})

afterAll(async () => {
  await db.orgSettings.update({ where: { id: 1 }, data: { compLeaveTypeId: originalType } })
  await db.compGrant.deleteMany({ where: { id: { in: grantIds } } })
  await db.auditLog.deleteMany({ where: { entityId: { in: [...grantIds, ...employeeIds] } } })
  await db.ledgerEntry.deleteMany({ where: { leaveTypeId: compTypeId } })
  await db.employee.deleteMany({ where: { id: { in: employeeIds } } })
  await db.leaveType.deleteMany({ where: { id: compTypeId } })
})

describe('comp grants', () => {
  it('posts nothing before the day, and once on it', async () => {
    const admin = await person('admin', { role: 'ADMIN' })
    const [a, b] = [await person('a'), await person('b')]
    const day = addDays(today, 30)
    const id = await grant(admin, [a, b], day)
    expect(await entries(a.id)).toEqual([])

    expect((await postDueCompGrants(addDays(day, -1), { grantId: id })).created).toBe(0)
    expect((await postDueCompGrants(day, { grantId: id })).created).toBe(2)
    expect((await postDueCompGrants(day, { grantId: id })).created).toBe(0)
    expect((await entries(a.id)).map((e) => [e.minutes, e.kind, iso(e.effectiveDate)])).toEqual([
      [DAY, 'COMP_EARNED', iso(day)],
    ])

    await expect(cancelCompGrant(admin, id)).rejects.toThrow(RequestError)
  })

  it('posts at once for a day that has arrived', async () => {
    const admin = await person('admin2', { role: 'ADMIN' })
    const a = await person('now')
    await grant(admin, [a], today, '4h')
    expect((await entries(a.id)).map((e) => e.minutes)).toEqual([240])
  })

  it('can be changed or cancelled before the day', async () => {
    const admin = await person('admin3', { role: 'ADMIN' })
    const [a, b] = [await person('c'), await person('d')]
    const day = addDays(today, 40)
    const id = await grant(admin, [a, b], day)

    await updateCompGrant(admin, id, {
      name: 'Special service',
      date: iso(day),
      amount: '4h',
      employeeIds: [b.id],
    })
    await cancelCompGrant(admin, id)
    expect((await postDueCompGrants(day, { grantId: id })).created).toBe(0)
  })

  it('stops the same day being banked twice', async () => {
    const admin = await person('admin4', { role: 'ADMIN' })
    const a = await person('twice')
    await grant(admin, [a], today)

    await expect(grant(admin, [a], today)).rejects.toThrow('Already has comp time')
    await expect(
      submitOvertimeLog(a, { days: [{ date: iso(today), minutes: DAY / 2 }], note: 'Same service' }),
    ).rejects.toThrow('already being given')
  })

  it('refuses the unpermitted, oneself and hourly staff', async () => {
    const admin = await person('admin5', { role: 'ADMIN' })
    const other = await person('e')
    const hourly = await person('hourly', { type: 'HOURLY' })
    const day = addDays(today, 50)

    await expect(grant(other, [admin], day)).rejects.toThrow(RequestError)
    await expect(grant(admin, [admin], day)).rejects.toThrow('yourself')
    await expect(grant(admin, [hourly], day)).rejects.toThrow('exempt')
  })
})
