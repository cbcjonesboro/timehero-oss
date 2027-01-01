import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addDays, benefitYearContaining, todayIn } from '@/lib/accrual/dates'
import { leaveSummariesFor, otherLeaveFor } from '@/lib/dashboard/queries'
import { db } from '@/lib/db'
import type { Actor } from '@/lib/requests/chain'
import { leaveFormProps } from '@/lib/requests/form-props'
import {
  amendLeaveRequest,
  cancelLeaveRequest,
  decideLeaveRequest,
  submitLeaveRequest,
} from '@/lib/requests/service'

import { accessRoleId, permissionsFor } from './legacy-roles'

/**
 * Leave that is only recorded: no balance is checked, nothing reaches the
 * ledger, and a date in a closed benefit year can still be entered.
 */

const RUN = `tracked-${Date.now().toString(36)}`
const DAY = 480

let conference: string
let other: string
let balanceType: string
let today: Date
let yearStart: Date
const employeeIds: string[] = []

const iso = (date: Date) => date.toISOString().slice(0, 10)

async function person(key: string, role: 'ADMIN' | 'EMPLOYEE' = 'EMPLOYEE'): Promise<Actor> {
  const employee = await db.employee.create({
    data: {
      email: `${RUN}-${key}@example.test`,
      firstName: RUN,
      lastName: key,
      role,
      accessRoleId: await accessRoleId(role),
      employmentType: 'SALARIED_EXEMPT',
      hireDate: new Date('2015-01-01'),
      standardMinutesPerDay: DAY,
    },
  })
  employeeIds.push(employee.id)
  return { id: employee.id, permissions: await permissionsFor(role) }
}

const form = (leaveTypeId: string, date: Date, note?: string) => ({
  leaveTypeId,
  note,
  days: [{ date: iso(date), minutes: String(DAY) }],
})

const ledger = (employeeId: string) => db.ledgerEntry.count({ where: { employeeId } })

beforeAll(async () => {
  const org = await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })
  today = todayIn(org.timezone)
  yearStart = benefitYearContaining(
    today,
    org.benefitYearStartMonth,
    org.benefitYearStartDay,
  ).start

  const make = (code: string, data: object) =>
    db.leaveType.create({ data: { code: `${RUN}-${code}`, name: `${RUN} ${code}`, ...data } })
  conference = (await make('CONF', { trackedOnly: true })).id
  other = (await make('OTHER', { trackedOnly: true, requiresDescription: true })).id
  balanceType = (await make('PTO', {})).id
})

afterAll(async () => {
  const requests = await db.leaveRequest.findMany({
    where: { employeeId: { in: employeeIds } },
    select: { id: true },
  })
  await db.auditLog.deleteMany({
    where: { entityType: 'LeaveRequest', entityId: { in: requests.map((r) => r.id) } },
  })
  await db.leaveRequest.deleteMany({ where: { employeeId: { in: employeeIds } } })
  await db.ledgerEntry.deleteMany({ where: { employeeId: { in: employeeIds } } })
  await db.approvalChainStep.deleteMany({ where: { employeeId: { in: employeeIds } } })
  await db.employee.deleteMany({ where: { id: { in: employeeIds } } })
  await db.leaveType.deleteMany({ where: { id: { in: [conference, other, balanceType] } } })
})

describe('tracked-only leave', () => {
  it('is approved without a balance and writes nothing to the ledger', async () => {
    const approver = await person('approver')
    const requester = await person('requester')
    await db.approvalChainStep.create({
      data: { employeeId: requester.id, step: 1, approverId: approver.id },
    })

    // Yesterday relative to the year's start: a year that has already closed.
    const lastYear = addDays(yearStart, -3)
    const { id, status } = await submitLeaveRequest(requester, form(conference, lastYear))
    expect(status).toBe('PENDING')
    expect(await decideLeaveRequest(approver, { requestId: id, decision: 'APPROVE' })).toBe(
      'APPROVED',
    )
    expect(await ledger(requester.id)).toBe(0)

    const admin = await person('admin', 'ADMIN')
    await cancelLeaveRequest(admin, { requestId: id, reason: 'Did not go after all' })
    expect(await ledger(requester.id)).toBe(0)
  })

  it('still refuses a balance type in a closed year', async () => {
    const requester = await person('closed')
    await expect(
      submitLeaveRequest(requester, form(balanceType, addDays(yearStart, -3))),
    ).rejects.toThrow(/already closed/)
  })

  it('needs a description where the type asks for one', async () => {
    const requester = await person('describe')
    await expect(submitLeaveRequest(requester, form(other, today))).rejects.toMatchObject({
      fieldErrors: { note: expect.any(Array) },
    })
    await expect(
      submitLeaveRequest(requester, form(other, today, 'Voting as an election judge')),
    ).resolves.toBeDefined()
  })

  it('moves the ledger correctly when amended to or from a balance type', async () => {
    const requester = await person('amend')
    const admin = await person('amender', 'ADMIN')
    await db.ledgerEntry.create({
      data: {
        employeeId: requester.id,
        leaveTypeId: balanceType,
        effectiveDate: yearStart,
        minutes: DAY * 5,
        kind: 'ADJUSTMENT',
        note: 'test balance',
      },
    })
    await db.leaveType.update({
      where: { id: balanceType },
      data: { allowsNegativeBalance: true },
    })
    const balance = async () =>
      (
        await db.ledgerEntry.aggregate({
          where: { employeeId: requester.id },
          _sum: { minutes: true },
        })
      )._sum.minutes

    const { id } = await submitLeaveRequest(admin, form(balanceType, today), {
      employeeId: requester.id,
      reason: 'Recorded for them',
      approveNow: true,
      allowOverdraw: false,
    })
    expect(await balance()).toBe(DAY * 4)

    const amend = (type: string) =>
      amendLeaveRequest(admin, {
        requestId: id,
        values: form(type, today),
        reason: 'Wrong type chosen',
        allowOverdraw: false,
      })
    await amend(conference)
    expect(await balance()).toBe(DAY * 5)
    await amend(balanceType)
    expect(await balance()).toBe(DAY * 4)
  })

  it('is offered with no balance, kept off the balance cards and totalled apart', async () => {
    const requester = await person('views')
    const admin = await person('views-admin', 'ADMIN')
    await submitLeaveRequest(admin, form(conference, today), {
      employeeId: requester.id,
      reason: 'Recorded for them',
      approveNow: true,
      allowOverdraw: false,
    })
    const org = await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })
    const employee = {
      id: requester.id,
      employmentType: 'SALARIED_EXEMPT' as const,
      standardMinutesPerDay: DAY,
    }

    const summaries = await leaveSummariesFor(employee, org, today)
    expect(summaries.map((s) => s.id)).not.toContain(conference)

    const props = await leaveFormProps(employee)
    expect(props.leaveTypes.find((t) => t.id === conference)).toMatchObject({
      balanceMinutes: null,
      requiresDescription: false,
    })

    const years = await otherLeaveFor(requester.id, org, today)
    expect(years.flatMap((y) => y.rows)).toEqual([
      expect.objectContaining({ typeId: conference, takenMinutes: DAY }),
    ])
  })
})
