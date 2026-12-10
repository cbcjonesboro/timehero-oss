/**
 * The days an employee has taken, for the history screen.
 *
 * Read from approved requests rather than from the ledger's `USAGE` rows.
 * They hold the same days, but a cancellation reversal is not always dated on
 * the day it reverses — one from a closed benefit year lands on the new year's
 * first day (docs/DECISIONS.md) — so netting the ledger by date would paint a
 * phantom day. A cancelled request simply drops out of this query.
 */

import { db } from '@/lib/db'

export async function approvedDaysFor(employeeId: string) {
  const days = await db.leaveRequestDay.findMany({
    where: { leaveRequest: { employeeId, status: 'APPROVED' } },
    select: {
      date: true,
      minutes: true,
      leaveRequest: { select: { id: true, leaveTypeId: true } },
    },
    orderBy: { date: 'desc' },
  })

  return days.map((day) => ({
    date: day.date,
    minutes: day.minutes,
    requestId: day.leaveRequest.id,
    leaveTypeId: day.leaveRequest.leaveTypeId,
  }))
}

export type TakenDay = Awaited<ReturnType<typeof approvedDaysFor>>[number]

/**
 * What the history hover card says about each approved request: when it was
 * asked for, and who approved it when. Steps that were skipped or still
 * pending are left out — only a decision someone made is worth showing.
 */
export async function approvedRequestDetailsFor(employeeId: string) {
  const requests = await db.leaveRequest.findMany({
    where: { employeeId, status: 'APPROVED' },
    select: {
      id: true,
      leaveTypeId: true,
      totalMinutes: true,
      submittedAt: true,
      resolvedAt: true,
      days: { select: { date: true }, orderBy: { date: 'asc' } },
      steps: {
        where: { status: 'APPROVED', decidedAt: { not: null } },
        orderBy: { step: 'asc' },
        select: {
          decidedAt: true,
          decidedBy: { select: { firstName: true, lastName: true } },
        },
      },
    },
  })

  return requests.map((request) => ({
    id: request.id,
    leaveTypeId: request.leaveTypeId,
    totalMinutes: request.totalMinutes,
    submittedAt: request.submittedAt,
    resolvedAt: request.resolvedAt,
    dates: request.days.map((day) => day.date),
    approvals: request.steps.flatMap((step) =>
      step.decidedAt
        ? [
            {
              at: step.decidedAt,
              by: step.decidedBy ? `${step.decidedBy.firstName} ${step.decidedBy.lastName}` : null,
            },
          ]
        : [],
    ),
  }))
}

export type RequestDetail = Awaited<ReturnType<typeof approvedRequestDetailsFor>>[number]
