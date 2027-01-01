import { afterAll, describe, expect, it } from 'vitest'

import { db } from '@/lib/db'
import { hasTeam, teamFor, teamMember } from '@/lib/team/queries'

import { accessRoleId } from './legacy-roles'

/** Who an approver may see: everyone whose chain names them, and nobody else. */

const RUN = `team-${Date.now().toString(36)}`
const ids: string[] = []

async function person(key: string, isActive = true) {
  const employee = await db.employee.create({
    data: {
      email: `${RUN}-${key}@example.test`,
      firstName: RUN,
      lastName: key,
      role: 'EMPLOYEE',
      accessRoleId: await accessRoleId('EMPLOYEE'),
      employmentType: 'SALARIED_EXEMPT',
      hireDate: new Date('2015-01-01'),
      standardMinutesPerDay: 480,
      isActive,
    },
  })
  ids.push(employee.id)
  return employee.id
}

afterAll(async () => {
  await db.approvalChainStep.deleteMany({ where: { employeeId: { in: ids } } })
  await db.employee.deleteMany({ where: { id: { in: ids } } })
})

describe('an approver’s team', () => {
  it('is everyone whose chain names them, at any step', async () => {
    const [lead, middle, final] = [await person('lead'), await person('mid'), await person('final')]
    const [staff, outsider, gone] = [
      await person('staff'),
      await person('outsider'),
      await person('gone', false),
    ]
    await db.approvalChainStep.createMany({
      data: [
        { employeeId: staff, step: 1, approverId: lead },
        { employeeId: staff, step: 2, approverId: middle },
        { employeeId: staff, step: 3, approverId: final },
        { employeeId: gone, step: 1, approverId: lead },
        // Being in one's own chain does not put one on one's own team.
        { employeeId: lead, step: 1, approverId: lead },
      ],
    })

    for (const approver of [lead, middle, final]) {
      expect((await teamFor(approver)).map((p) => p.id)).toEqual([staff])
      expect(await teamMember(approver, staff)).not.toBeNull()
      expect(await teamMember(approver, outsider)).toBeNull()
    }
    expect(await hasTeam(staff)).toBe(false)
    expect(await teamMember(staff, lead)).toBeNull()
    expect(await teamMember(lead, gone)).toBeNull()
  })
})
