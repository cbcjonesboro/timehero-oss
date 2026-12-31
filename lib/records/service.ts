/**
 * Deleting unused configuration records, and renaming departments. Each delete
 * checks what uses the record, deletes and writes its audit row in one
 * transaction. The foreign keys are `Restrict`, so a use that lands between
 * the check and the delete is refused by the database.
 *
 * Callers authorize first (the server actions); tests call these directly.
 */

import type { Prisma } from '@prisma/client'

import { writeAudit } from '@/lib/audit'
import { db } from '@/lib/db'

import {
  departmentBlocker,
  employeeTypeBlocker,
  leavePolicyBlocker,
  leaveTypeBlocker,
} from './usage'

type Tx = Prisma.TransactionClient

export type RecordResult = { ok: true } | { ok: false; error: string }

const gone = (what: string): RecordResult => ({ ok: false, error: `That ${what} no longer exists.` })

export async function updateDepartment(
  actorId: string,
  id: string,
  data: { name: string; isActive: boolean },
): Promise<RecordResult> {
  return db.$transaction(async (tx: Tx): Promise<RecordResult> => {
    const before = await tx.department.findUnique({ where: { id } })
    if (!before) return gone('department')

    const after = await tx.department.update({ where: { id }, data })
    await writeAudit(
      { actorId, action: 'department.update', entityType: 'Department', entityId: id, before, after },
      tx,
    )
    return { ok: true }
  })
}

export async function removeDepartment(actorId: string, id: string): Promise<RecordResult> {
  return db.$transaction(async (tx: Tx): Promise<RecordResult> => {
    const found = await tx.department.findUnique({
      where: { id },
      include: { _count: { select: { employees: true } } },
    })
    if (!found) return gone('department')

    const { _count, ...before } = found
    const blocker = departmentBlocker(_count)
    if (blocker) return { ok: false, error: blocker }

    await tx.department.delete({ where: { id } })
    await writeAudit(
      { actorId, action: 'department.delete', entityType: 'Department', entityId: id, before },
      tx,
    )
    return { ok: true }
  })
}

export async function removeEmployeeType(actorId: string, id: string): Promise<RecordResult> {
  return db.$transaction(async (tx: Tx): Promise<RecordResult> => {
    const found = await tx.employeeType.findUnique({
      where: { id },
      include: {
        policies: { select: { leaveTypeId: true, leavePolicyId: true } },
        _count: { select: { employees: true } },
      },
    })
    if (!found) return gone('employee type')

    // Its default policies belong to it and go with it, so they are audited.
    const { _count, ...before } = found
    const blocker = employeeTypeBlocker(_count)
    if (blocker) return { ok: false, error: blocker }

    await tx.employeeType.delete({ where: { id } })
    await writeAudit(
      { actorId, action: 'employeeType.delete', entityType: 'EmployeeType', entityId: id, before },
      tx,
    )
    return { ok: true }
  })
}

export async function removeLeavePolicy(actorId: string, id: string): Promise<RecordResult> {
  return db.$transaction(async (tx: Tx): Promise<RecordResult> => {
    const found = await tx.leavePolicy.findUnique({
      where: { id },
      include: {
        assignments: { distinct: ['employeeId'], select: { employeeId: true } },
        _count: { select: { typeDefaults: true } },
      },
    })
    if (!found) return gone('policy')

    const { _count, assignments, ...before } = found
    const blocker = leavePolicyBlocker({
      employees: assignments.length,
      typeDefaults: _count.typeDefaults,
    })
    if (blocker) return { ok: false, error: blocker }

    await tx.leavePolicy.delete({ where: { id } })
    await writeAudit(
      { actorId, action: 'leavePolicy.delete', entityType: 'LeavePolicy', entityId: id, before },
      tx,
    )
    return { ok: true }
  })
}

export async function removeLeaveType(actorId: string, id: string): Promise<RecordResult> {
  return db.$transaction(async (tx: Tx): Promise<RecordResult> => {
    const found = await tx.leaveType.findUnique({
      where: { id },
      include: {
        rolloverRule: true,
        carryoverWindows: true,
        _count: {
          select: {
            policies: true,
            ledgerEntries: true,
            leaveRequests: true,
            timeEntries: true,
            typeDefaults: true,
            compFor: true,
          },
        },
      },
    })
    if (!found) return gone('leave type')

    // The rollover rule and carryover windows are the type's own settings and
    // are deleted with it, so the audit row keeps them.
    const { _count, ...before } = found
    const blocker = leaveTypeBlocker(_count)
    if (blocker) return { ok: false, error: blocker }

    await tx.leaveType.delete({ where: { id } })
    await writeAudit(
      { actorId, action: 'leaveType.delete', entityType: 'LeaveType', entityId: id, before },
      tx,
    )
    return { ok: true }
  })
}
