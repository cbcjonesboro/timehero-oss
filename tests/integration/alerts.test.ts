import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { clearProblem, reportProblem } from '@/lib/alerts'
import { db } from '@/lib/db'

const KEY = `test:${Date.now().toString(36)}`
let original: string | null

beforeAll(async () => {
  original = (await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })).alertEmail
  await db.orgSettings.update({ where: { id: 1 }, data: { alertEmail: 'watch@example.test' } })
})

afterAll(async () => {
  await clearProblem(KEY)
  await db.orgSettings.update({ where: { id: 1 }, data: { alertEmail: original } })
})

describe('reporting a problem', () => {
  it('emails once, tries again if the email failed, and starts afresh once cleared', async () => {
    const sent: string[] = []
    const send = async (m: { to: string }) => void sent.push(m.to)
    const broken = async () => {
      throw new Error('no mail')
    }

    await reportProblem(KEY, 'x', 'it broke', broken)
    await reportProblem(KEY, 'x', 'it broke', send)
    await reportProblem(KEY, 'x', 'it broke', send)
    expect(sent).toEqual(['watch@example.test'])

    await clearProblem(KEY)
    await reportProblem(KEY, 'x', 'it broke again', send)
    expect(sent).toHaveLength(2)
  })
})
