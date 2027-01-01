import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { todayIn } from '@/lib/accrual/dates'
import { db } from '@/lib/db'
import { runAccrual } from '@/lib/jobs/accrue'
import { buildSummaries, sendDueSummaries, sendSummaries } from '@/lib/year-summary/service'

/**
 * The emails about someone's own time, against real Postgres: a monthly accrual
 * is announced once, the year's first is left to the summary, and the summary
 * reaches each person once.
 */

const RUN = `etest-${Date.now().toString(36)}`
const started = new Date()
let typeId: string
let policyId: string
let employeeId: string
let year: number

const run = { jobRunId: null } as unknown as Parameters<typeof runAccrual>[1]
const monthStart = (month: number) => new Date(Date.UTC(year, month, 1))
const notices = (type: 'ACCRUAL_ADDED' | 'YEAR_SUMMARY') =>
  db.notification.findMany({
    where: { recipientId: employeeId, type },
    select: { body: true, url: true },
  })

beforeAll(async () => {
  const org = await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })
  year = todayIn(org.timezone).getUTCFullYear()

  const type = await db.leaveType.create({ data: { code: RUN, name: `${RUN} sick` } })
  typeId = type.id
  const policy = await db.leavePolicy.create({
    data: { name: RUN, leaveTypeId: typeId, method: 'MONTHLY', annualMinutes: 12 * 480 },
  })
  policyId = policy.id
  const employee = await db.employee.create({
    data: {
      email: `${RUN}@example.test`,
      firstName: RUN,
      lastName: 'monthly',
      employmentType: 'SALARIED_EXEMPT',
      hireDate: new Date('2015-01-01'),
    },
  })
  employeeId = employee.id
  await db.employeeLeavePolicy.create({
    data: { employeeId, leavePolicyId: policyId, effectiveFrom: new Date('2015-01-01') },
  })
})

afterAll(async () => {
  await db.notification.deleteMany({
    where: { createdAt: { gte: started }, type: { in: ['ACCRUAL_ADDED', 'YEAR_SUMMARY'] } },
  })
  await db.ledgerEntry.deleteMany({ where: { createdAt: { gte: started } } })
  await db.employeeLeavePolicy.deleteMany({ where: { employeeId } })
  await db.employee.delete({ where: { id: employeeId } })
  await db.leavePolicy.delete({ where: { id: policyId } })
  await db.leaveType.delete({ where: { id: typeId } })
})

describe('monthly accrual notices', () => {
  it('leaves the year’s first share to the summary', async () => {
    await runAccrual(monthStart(0), run)
    expect(await notices('ACCRUAL_ADDED')).toEqual([])
  })

  it('announces a later month once, with the new balance', async () => {
    await runAccrual(monthStart(1), run)
    await runAccrual(monthStart(1), run)

    expect(await notices('ACCRUAL_ADDED')).toEqual([
      { body: `1 day of ${RUN} sick was added. You now have 2 days.`, url: '/' },
    ])
  })
})

describe('start-of-year summary', () => {
  it('is not sent by itself before an earlier year’s was sent by hand', async () => {
    const job = await db.jobRun.create({
      data: {
        jobName: 'benefit-year-rollover',
        status: 'SUCCEEDED',
        detail: { newYear: year, announceYearSummary: true },
      },
    })
    try {
      expect(await sendDueSummaries()).toBe(0)
    } finally {
      await db.jobRun.delete({ where: { id: job.id } })
    }
  })

  it('tells a first-day correction as part of what carried over', async () => {
    await db.ledgerEntry.create({
      data: {
        employeeId,
        leaveTypeId: typeId,
        effectiveDate: monthStart(0),
        minutes: 480,
        kind: 'ADJUSTMENT',
        note: 'test correction',
      },
    })
    const [draft] = (await buildSummaries([employeeId])).drafts
    expect(draft.body).toContain('Carried over from last year: 1 day')
    expect(draft.body).not.toContain('adjusted')
  })

  it('names a carryover window on a type the ordinary rule keeps nothing of', async () => {
    await db.leaveType.update({ where: { id: typeId }, data: { countsTowardRollover: false } })
    const window = await db.carryoverWindow.create({
      data: {
        leaveTypeId: typeId,
        name: RUN,
        earnedFromMonth: 11,
        earnedFromDay: 15,
        earnedToMonth: 12,
        earnedToDay: 31,
        usableUntilMonth: 12,
        usableUntilDay: 31,
        usableUntilYearOffset: 1,
        capBasis: 'UNLIMITED',
        capValue: 0,
      },
    })
    try {
      const [draft] = (await buildSummaries([employeeId])).drafts
      expect(draft.body).toContain('Unused time earned November 15 through December 31 carries over.')
    } finally {
      await db.carryoverWindow.delete({ where: { id: window.id } })
    }
  })

  it('reaches each person once', async () => {
    const [draft] = (await buildSummaries([employeeId])).drafts
    expect(draft.body).toContain(`${RUN} sick:`)
    expect(draft.body).toContain('12 days a year, added monthly.')

    await sendSummaries()
    await sendSummaries()
    expect(await notices('YEAR_SUMMARY')).toHaveLength(1)
  })
})
