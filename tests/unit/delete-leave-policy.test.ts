import { beforeEach, describe, expect, it, vi } from 'vitest'

import { deleteLeavePolicy } from '@/lib/config/actions'

/**
 * A leave policy nothing has used can be deleted, and the delete is audited.
 * One an employee was ever assigned to, or an employee type pre-fills, is
 * refused with a pointer to retiring it — assignments explain past accruals.
 * The database is stubbed; the foreign keys' own refusal is covered by their
 * `onDelete: Restrict` in the schema.
 */
const { findUnique, remove, audit } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  remove: vi.fn(),
  audit: vi.fn(),
}))

vi.mock('@/lib/authz', () => ({
  ForbiddenError: class ForbiddenError extends Error {},
  requirePermissionOrThrow: vi.fn(async () => ({ id: 'admin_1' })),
}))
vi.mock('@/lib/db', () => {
  const tx = { leavePolicy: { findUnique, delete: remove } }
  return { db: { $transaction: (run: (client: typeof tx) => unknown) => run(tx) } }
})
vi.mock('@/lib/audit', () => ({ writeAudit: audit, diff: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const policy = (employees: number, typeDefaults: number) => ({
  id: 'pol_1',
  name: 'Standard',
  assignments: Array.from({ length: employees }, (_, i) => ({ employeeId: `emp_${i}` })),
  _count: { typeDefaults },
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('deleteLeavePolicy', () => {
  it('deletes an unused policy and audits it', async () => {
    findUnique.mockResolvedValue(policy(0, 0))

    expect(await deleteLeavePolicy('pol_1')).toEqual({ ok: true })
    expect(remove).toHaveBeenCalledWith({ where: { id: 'pol_1' } })
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'leavePolicy.delete',
        entityId: 'pol_1',
        before: { id: 'pol_1', name: 'Standard' },
      }),
      expect.anything(),
    )
  })

  it.each([
    ['an employee was assigned to it', policy(2, 0)],
    ['an employee type pre-fills it', policy(0, 1)],
  ])('keeps a policy when %s', async (_why, row) => {
    findUnique.mockResolvedValue(row)

    const result = await deleteLeavePolicy('pol_1')

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Untick Active') })
    expect(remove).not.toHaveBeenCalled()
    expect(audit).not.toHaveBeenCalled()
  })

  it('says so when the policy is already gone', async () => {
    findUnique.mockResolvedValue(null)

    expect(await deleteLeavePolicy('pol_1')).toMatchObject({ ok: false })
    expect(remove).not.toHaveBeenCalled()
  })
})
