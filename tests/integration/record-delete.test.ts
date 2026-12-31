import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db } from '@/lib/db'
import {
  removeDepartment,
  removeEmployeeType,
  removeLeavePolicy,
  removeLeaveType,
  updateDepartment,
} from '@/lib/records/service'
import { holdersWhere } from '@/lib/permissions'

/**
 * Deleting configuration records against real Postgres: an unused one goes and
 * leaves an audit row; one in use is refused, by the service with the reason
 * and by the database whatever the code does. Namespaced by a run id.
 */

const RUN = `rdtest-${Date.now().toString(36)}`
let actorId: string
let n = 0

const department = () => db.department.create({ data: { name: `${RUN}-dept-${n++}` } })
const employeeType = () =>
  db.employeeType.create({ data: { name: `${RUN}-type-${n++}`, employmentType: 'HOURLY' } })
const leaveType = () =>
  db.leaveType.create({ data: { code: `${RUN}-${n++}`, name: `${RUN}-leave-${n}` } })
const leavePolicy = (leaveTypeId: string) =>
  db.leavePolicy.create({
    data: {
      name: `${RUN}-policy-${n++}`,
      leaveTypeId,
      method: 'ANNUAL_LUMP',
      annualMinutes: 480,
    },
  })
const employee = (data: { departmentId?: string; employeeTypeId?: string }) =>
  db.employee.create({
    data: {
      email: `${RUN}-${n++}@example.test`,
      firstName: RUN,
      lastName: 'person',
      employmentType: 'HOURLY',
      hireDate: new Date('2020-01-01'),
      isActive: false,
      ...data,
    },
  })

const audited = (action: string, entityId: string) =>
  db.auditLog.count({ where: { action, entityId, actorId } })

beforeAll(async () => {
  const admin = await db.employee.findFirst({
    where: { ...holdersWhere(['MANAGE_EMPLOYEES']), isActive: true },
  })
  if (!admin) throw new Error('Run `npm run db:seed` before the integration tests.')
  actorId = admin.id
})

afterAll(async () => {
  await db.employee.deleteMany({ where: { firstName: RUN } })
  await db.employeeType.deleteMany({ where: { name: { startsWith: RUN } } })
  await db.leavePolicy.deleteMany({ where: { name: { startsWith: RUN } } })
  await db.leaveType.deleteMany({ where: { code: { startsWith: RUN } } })
  await db.department.deleteMany({ where: { name: { startsWith: RUN } } })
  await db.$disconnect()
})

describe('departments', () => {
  it('renames and retires, keeping its employees', async () => {
    const { id } = await department()
    const person = await employee({ departmentId: id })

    const data = { name: `${RUN}-renamed`, isActive: false }
    expect(await updateDepartment(actorId, id, data)).toEqual({ ok: true })

    expect(await db.department.findUnique({ where: { id } })).toMatchObject(data)
    expect(await db.employee.findUnique({ where: { id: person.id } })).toMatchObject({
      departmentId: id,
    })
    expect(await audited('department.update', id)).toBe(1)
  })

  it('deletes an unused one and audits it', async () => {
    const { id } = await department()

    expect(await removeDepartment(actorId, id)).toEqual({ ok: true })
    expect(await db.department.findUnique({ where: { id } })).toBeNull()
    expect(await audited('department.delete', id)).toBe(1)
  })

  it('keeps one with an employee, even a retired one', async () => {
    const { id } = await department()
    await employee({ departmentId: id })

    expect(await removeDepartment(actorId, id)).toMatchObject({
      ok: false,
      error: expect.stringContaining('1 employee is in this department'),
    })
    await expect(db.department.delete({ where: { id } })).rejects.toThrow()
    expect(await audited('department.delete', id)).toBe(0)
  })
})

describe('employee types', () => {
  it('deletes an unused one with its default policies', async () => {
    const type = await employeeType()
    const leave = await leaveType()
    const policy = await leavePolicy(leave.id)
    await db.employeeTypePolicy.create({
      data: { employeeTypeId: type.id, leaveTypeId: leave.id, leavePolicyId: policy.id },
    })

    expect(await removeEmployeeType(actorId, type.id)).toEqual({ ok: true })
    expect(await db.employeeTypePolicy.count({ where: { employeeTypeId: type.id } })).toBe(0)
    expect(await audited('employeeType.delete', type.id)).toBe(1)
  })

  it('keeps one an employee has', async () => {
    const { id } = await employeeType()
    await employee({ employeeTypeId: id })

    expect(await removeEmployeeType(actorId, id)).toMatchObject({
      ok: false,
      error: expect.stringContaining('1 employee has this employee type'),
    })
    await expect(db.employeeType.delete({ where: { id } })).rejects.toThrow()
  })
})

describe('leave policies', () => {
  it('deletes an unused one and audits it', async () => {
    const policy = await leavePolicy((await leaveType()).id)

    expect(await removeLeavePolicy(actorId, policy.id)).toEqual({ ok: true })
    expect(await audited('leavePolicy.delete', policy.id)).toBe(1)
  })

  it('counts the employees assigned, not the assignments', async () => {
    const policy = await leavePolicy((await leaveType()).id)
    const person = await employee({})
    for (const year of [2024, 2025]) {
      await db.employeeLeavePolicy.create({
        data: {
          employeeId: person.id,
          leavePolicyId: policy.id,
          effectiveFrom: new Date(`${year}-01-01`),
          effectiveTo: new Date(`${year}-12-31`),
        },
      })
    }

    expect(await removeLeavePolicy(actorId, policy.id)).toMatchObject({
      ok: false,
      error: expect.stringContaining('1 employee is or was assigned'),
    })
    await expect(db.leavePolicy.delete({ where: { id: policy.id } })).rejects.toThrow()
  })
})

describe('leave types', () => {
  it('deletes an unused one and audits it', async () => {
    const { id } = await leaveType()

    expect(await removeLeaveType(actorId, id)).toEqual({ ok: true })
    expect(await audited('leaveType.delete', id)).toBe(1)
  })

  it('keeps one with a policy', async () => {
    const { id } = await leaveType()
    await leavePolicy(id)

    expect(await removeLeaveType(actorId, id)).toMatchObject({
      ok: false,
      error: expect.stringContaining('In use by 1 policy'),
    })
    await expect(db.leaveType.delete({ where: { id } })).rejects.toThrow()
  })

  it('keeps one with a ledger entry', async () => {
    const { id } = await leaveType()
    const person = await employee({})
    await db.ledgerEntry.create({
      data: {
        employeeId: person.id,
        leaveTypeId: id,
        effectiveDate: new Date('2026-01-01'),
        minutes: 480,
        kind: 'ADJUSTMENT',
        note: RUN,
      },
    })

    expect(await removeLeaveType(actorId, id)).toMatchObject({
      ok: false,
      error: expect.stringContaining('1 ledger entry'),
    })
    // Deleting the person takes their ledger rows with them (cascade).
    await db.employee.delete({ where: { id: person.id } })
  })

  it('keeps the comp time type', async () => {
    const { id } = await leaveType()
    const before = await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })
    await db.orgSettings.update({ where: { id: 1 }, data: { compLeaveTypeId: id } })

    try {
      expect(await removeLeaveType(actorId, id)).toMatchObject({
        ok: false,
        error: expect.stringContaining('comp time type'),
      })
      await expect(db.leaveType.delete({ where: { id } })).rejects.toThrow()
    } finally {
      await db.orgSettings.update({
        where: { id: 1 },
        data: { compLeaveTypeId: before.compLeaveTypeId },
      })
    }
  })
})
