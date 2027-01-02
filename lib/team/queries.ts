/**
 * What an approver may see about the people they approve for.
 *
 * "Their people" are the active employees whose configured approval chain names
 * them, at any step. Every read here starts from that list, so taking someone
 * out of a chain takes the view away (rule 8).
 *
 * Request and overtime notes are deliberately never selected: they can hold
 * medical or family details, and an approver already sees them on what they
 * are asked to decide.
 */

import { db } from '@/lib/db'

const PERSON = {
  id: true,
  firstName: true,
  lastName: true,
  employmentType: true,
  standardMinutesPerDay: true,
} as const

const among = (viewerId: string) => ({
  isActive: true,
  id: { not: viewerId },
  approvalChain: { some: { approverId: viewerId } },
})

export async function hasTeam(viewerId: string): Promise<boolean> {
  return (await db.employee.count({ where: among(viewerId) })) > 0
}

export async function teamFor(viewerId: string) {
  return db.employee.findMany({
    where: among(viewerId),
    select: PERSON,
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  })
}

/** Null when there is no such person on this viewer's team. */
export async function teamMember(viewerId: string, employeeId: string) {
  return db.employee.findFirst({
    where: { AND: [{ id: employeeId }, among(viewerId)] },
    select: PERSON,
  })
}

/** Approved and pending requests with a day on or after `from`, soonest first. */
export async function timeOffFrom(employeeIds: string[], from: Date) {
  const requests = await db.leaveRequest.findMany({
    where: {
      employeeId: { in: employeeIds },
      status: { in: ['PENDING', 'APPROVED'] },
      days: { some: { date: { gte: from } } },
    },
    select: {
      id: true,
      status: true,
      employeeId: true,
      totalMinutes: true,
      leaveType: { select: { name: true, colorHex: true } },
      days: { select: { date: true }, orderBy: { date: 'asc' } },
    },
  })
  return requests.sort((a, b) => (a.days[0]?.date.getTime() ?? 0) - (b.days[0]?.date.getTime() ?? 0))
}

export type TeamRequest = Awaited<ReturnType<typeof timeOffFrom>>[number]

/** Comp time added since `from`, and overtime since then still awaiting approval. */
export async function compSince(employeeId: string, from: Date) {
  const [added, pending] = await Promise.all([
    db.ledgerEntry.findMany({
      where: { employeeId, kind: 'COMP_EARNED', effectiveDate: { gte: from } },
      select: { id: true, effectiveDate: true, minutes: true, sourceType: true },
    }),
    db.overtimeLog.findMany({
      where: { employeeId, status: 'PENDING', date: { gte: from } },
      select: {
        id: true,
        date: true,
        minutes: true,
        days: { select: { date: true, minutes: true } },
      },
    }),
  ])

  const how = (sourceType: string | null) =>
    sourceType === 'OvertimeLog' ? 'Banked' : sourceType === 'CompGrant' ? 'Event' : 'Added'

  return [
    ...added.map((e) => ({
      id: e.id,
      date: e.effectiveDate,
      minutes: e.minutes,
      label: how(e.sourceType),
    })),
    ...pending.flatMap((log) =>
      (log.days.length > 0 ? log.days : [log]).map((day) => ({
        id: `${log.id}-${day.date.toISOString()}`,
        date: day.date,
        minutes: day.minutes,
        label: 'Waiting for approval',
      })),
    ),
  ].sort((a, b) => b.date.getTime() - a.date.getTime())
}
