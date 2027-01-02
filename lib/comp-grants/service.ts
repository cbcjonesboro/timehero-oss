/**
 * Comp time an administrator gives to chosen people for an event such as a
 * special service. It can be entered ahead of time: nothing reaches the ledger
 * until the event's date, when the daily accrual job posts it. Until the first
 * entry is posted the grant can be changed or cancelled; afterwards the ledger
 * is corrected by adjustment.
 *
 * Exempt staff only (CLAUDE.md rule 4), and never to oneself.
 */

import type { Prisma } from '@prisma/client'

import { addDays, benefitYearContaining, todayIn } from '@/lib/accrual/dates'
import { writeAudit } from '@/lib/audit'
import { db } from '@/lib/db'
import { formatDuration } from '@/lib/duration'
import { describeFailure } from '@/lib/jobs/runner'
import { writeEntries } from '@/lib/ledger/entries'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { createNotifications } from '@/lib/notifications/notify'
import { can } from '@/lib/permissions'
import type { Actor } from '@/lib/requests/chain'
import { formatLeaveDate } from '@/lib/requests/format'
import { RequestError } from '@/lib/requests/service'

import { compGrantInput } from './schema'

export const COMP_GRANT_SOURCE = 'CompGrant'

type Tx = Prisma.TransactionClient

const iso = (date: Date) => date.toISOString().slice(0, 10)

function requireGrantPermission(actor: Actor) {
  if (!can(actor, 'MANAGE_COMP_GRANTS')) {
    throw new RequestError('Only an administrator can give comp grants.')
  }
}

/** The comp type, when there is one that only exempt staff can hold. */
export async function compGrantType() {
  const org = await orgSettingsOrThrow()
  if (!org.compLeaveTypeId) return null
  const type = await db.leaveType.findUnique({ where: { id: org.compLeaveTypeId } })
  return type?.isActive && type.accruableBy === 'EXEMPT_ONLY' ? type : null
}

async function parseGrant(actor: Actor, values: unknown) {
  const org = await orgSettingsOrThrow()
  const admin = await db.employee.findUniqueOrThrow({
    where: { id: actor.id },
    select: { standardMinutesPerDay: true },
  })
  const parsed = compGrantInput({
    incrementMinutes: org.timesheetIncrementMinutes,
    minutesPerDay: admin.standardMinutesPerDay,
  }).safeParse(values)
  if (!parsed.success) {
    throw new RequestError('Please correct the errors below.', parsed.error.flatten().fieldErrors)
  }
  if (!(await compGrantType())) {
    throw new RequestError('Comp time is switched off in the settings.')
  }

  const date = new Date(`${parsed.data.date}T00:00:00.000Z`)
  const today = todayIn(org.timezone)
  const year = benefitYearContaining(today, org.benefitYearStartMonth, org.benefitYearStartDay)
  // A closed year has had its rollover, and a distant date is a typo.
  if (date < year.start || date > addDays(today, 366)) {
    throw new RequestError(`Choose a date from ${iso(year.start)} to a year from today.`, {
      date: ['Choose a date in this range.'],
    })
  }

  const employeeIds = [...new Set(parsed.data.employeeIds)]
  if (employeeIds.includes(actor.id)) {
    throw new RequestError('You cannot give comp time to yourself.')
  }
  return { name: parsed.data.name, date, minutes: parsed.data.amount, employeeIds, today }
}

/** Everyone chosen must be able to receive it, and not have logged that day. */
async function checkRecipients(tx: Tx, employeeIds: string[], date: Date, grantId?: string) {
  const people = await tx.employee.findMany({
    where: { id: { in: employeeIds }, isActive: true, employmentType: 'SALARIED_EXEMPT' },
    select: {
      firstName: true,
      lastName: true,
      overtimeLogs: {
        where: {
          status: { in: ['PENDING', 'APPROVED'] },
          OR: [{ date }, { days: { some: { date } } }],
        },
        select: { id: true },
      },
      compGrants: {
        where: {
          grant: { date, cancelledAt: null, ...(grantId ? { id: { not: grantId } } : {}) },
        },
        select: { grantId: true },
      },
    },
  })
  if (people.length !== employeeIds.length) {
    throw new RequestError('Comp time is only for active salaried exempt staff.')
  }
  const clashes = people
    .filter((p) => p.overtimeLogs.length > 0 || p.compGrants.length > 0)
    .map((p) => `${p.firstName} ${p.lastName}`)
  if (clashes.length > 0) {
    throw new RequestError(
      `Already has comp time logged or granted for that day: ${clashes.join(', ')}.`,
    )
  }
}

async function lockEmployees(tx: Tx, employeeIds: string[]) {
  for (const id of [...employeeIds].sort()) {
    await tx.$queryRaw`SELECT 1 FROM "employees" WHERE "id" = ${id} FOR UPDATE`
  }
}

/** The grant, locked, if nothing of it has been posted or cancelled yet. */
async function openGrant(tx: Tx, grantId: string) {
  await tx.$queryRaw`SELECT 1 FROM "comp_grants" WHERE "id" = ${grantId} FOR UPDATE`
  const grant = await tx.compGrant.findUnique({
    where: { id: grantId },
    include: { recipients: true },
  })
  if (!grant || grant.cancelledAt) throw new RequestError('That grant no longer exists.')
  if (grant.recipients.some((r) => r.postedAt)) {
    throw new RequestError(
      'This comp time has already been added. Correct it with a ledger adjustment instead.',
    )
  }
  return grant
}

const summary = (g: { name: string; date: Date; minutes: number }, employeeIds: string[]) => ({
  name: g.name,
  date: iso(g.date),
  minutes: g.minutes,
  employeeIds,
})

export async function createCompGrant(actor: Actor, values: unknown): Promise<{ id: string }> {
  requireGrantPermission(actor)
  const { today, employeeIds, ...input } = await parseGrant(actor, values)

  const id = await db.$transaction(async (tx) => {
    await lockEmployees(tx, employeeIds)
    await checkRecipients(tx, employeeIds, input.date)
    const grant = await tx.compGrant.create({
      data: {
        ...input,
        createdById: actor.id,
        recipients: { create: employeeIds.map((employeeId) => ({ employeeId })) },
      },
    })
    await writeAudit(
      {
        actorId: actor.id,
        action: 'compGrant.create',
        entityType: 'CompGrant',
        entityId: grant.id,
        after: summary(input, employeeIds),
      },
      tx,
    )
    return grant.id
  })

  // A day that has already arrived does not wait for tomorrow's run.
  if (input.date <= today) await postDueCompGrants(today, { grantId: id })
  return { id }
}

export async function updateCompGrant(actor: Actor, grantId: string, values: unknown) {
  requireGrantPermission(actor)
  const { today, employeeIds, ...input } = await parseGrant(actor, values)

  await db.$transaction(async (tx) => {
    await lockEmployees(tx, employeeIds)
    const before = await openGrant(tx, grantId)
    await checkRecipients(tx, employeeIds, input.date, grantId)
    await tx.compGrantRecipient.deleteMany({ where: { grantId } })
    await tx.compGrant.update({
      where: { id: grantId },
      data: {
        ...input,
        recipients: { create: employeeIds.map((employeeId) => ({ employeeId })) },
      },
    })
    await writeAudit(
      {
        actorId: actor.id,
        action: 'compGrant.update',
        entityType: 'CompGrant',
        entityId: grantId,
        before: summary(before, before.recipients.map((r) => r.employeeId)),
        after: summary(input, employeeIds),
      },
      tx,
    )
  })

  if (input.date <= today) await postDueCompGrants(today, { grantId })
}

export async function cancelCompGrant(actor: Actor, grantId: string) {
  requireGrantPermission(actor)
  await db.$transaction(async (tx) => {
    const grant = await openGrant(tx, grantId)
    await tx.compGrant.update({ where: { id: grantId }, data: { cancelledAt: new Date() } })
    await writeAudit(
      {
        actorId: actor.id,
        action: 'compGrant.cancel',
        entityType: 'CompGrant',
        entityId: grantId,
        before: summary(grant, grant.recipients.map((r) => r.employeeId)),
      },
      tx,
    )
  })
}

/**
 * Writes the ledger entries for every grant whose day has come. Safe to re-run:
 * the ledger's unique key refuses a second entry for the same grant and person.
 * Someone who has since left, or become hourly, is skipped and stays unposted.
 */
export async function postDueCompGrants(
  asOf: Date,
  opts: { jobRunId?: string; grantId?: string } = {},
) {
  const result = { created: 0, failures: [] as string[] }
  const type = await compGrantType()
  if (!type) return result

  const org = await orgSettingsOrThrow()
  const year = benefitYearContaining(asOf, org.benefitYearStartMonth, org.benefitYearStartDay)
  const due = await db.compGrantRecipient.findMany({
    where: {
      postedAt: null,
      grant: {
        cancelledAt: null,
        date: { gte: year.start, lte: asOf },
        ...(opts.grantId ? { id: opts.grantId } : {}),
      },
      employee: { isActive: true, employmentType: 'SALARIED_EXEMPT', hireDate: { lte: asOf } },
    },
    select: { grantId: true, employeeId: true },
  })

  for (const { grantId, employeeId } of due) {
    try {
      result.created += await db.$transaction(async (tx) => {
        await lockEmployees(tx, [employeeId])
        await tx.$queryRaw`SELECT 1 FROM "comp_grants" WHERE "id" = ${grantId} FOR UPDATE`
        const row = await tx.compGrantRecipient.findUnique({
          where: { grantId_employeeId: { grantId, employeeId } },
          include: { grant: true, employee: { select: { standardMinutesPerDay: true } } },
        })
        if (!row || row.postedAt || row.grant.cancelledAt || row.grant.date > asOf) return 0
        const { grant } = row

        const count = await writeEntries(
          [
            {
              employeeId,
              leaveTypeId: type.id,
              effectiveDate: grant.date,
              minutes: grant.minutes,
              kind: 'COMP_EARNED',
              expiresOn:
                org.compExpiresAfterDays === null
                  ? null
                  : addDays(grant.date, org.compExpiresAfterDays),
              periodKey: `EVT-${grant.id}`,
              note: `Comp grant: ${grant.name}`,
              sourceType: COMP_GRANT_SOURCE,
              sourceId: grant.id,
            },
          ],
          { createdById: grant.createdById, jobRunId: opts.jobRunId ?? null },
          tx,
        )
        await tx.compGrantRecipient.update({
          where: { grantId_employeeId: { grantId, employeeId } },
          data: { postedAt: new Date() },
        })
        if (count === 0) return 0

        await writeAudit(
          {
            actorId: null,
            action: 'compGrant.award',
            entityType: 'Employee',
            entityId: employeeId,
            after: { grantId, date: iso(grant.date), minutes: grant.minutes },
          },
          tx,
        )
        const amount = formatDuration(grant.minutes, {
          unit: org.displayUnit,
          minutesPerDay: row.employee.standardMinutesPerDay,
        })
        await createNotifications(
          [
            {
              recipientId: employeeId,
              type: 'HOLIDAY_COMP',
              key: `comp-grant:${grant.id}`,
              title: 'Comp time added',
              body: `${amount} of ${type.name} was added for ${grant.name} (${formatLeaveDate(grant.date)}).`,
              url: '/',
            },
          ],
          tx,
        )
        return count
      })
    } catch (error) {
      result.failures.push(describeFailure(employeeId, error))
    }
  }

  return result
}
