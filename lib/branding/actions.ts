'use server'

import { revalidatePath } from 'next/cache'

import { reportError } from '@/lib/alerts'
import { writeAudit } from '@/lib/audit'
import { ForbiddenError, requirePermissionOrThrow } from '@/lib/authz'
import { db } from '@/lib/db'
import type { ActionResult } from '@/lib/employees/actions'

import { checkLogo } from './logo'

function failed(error: unknown): ActionResult {
  if (error instanceof ForbiddenError) return { ok: false, error: error.message }
  console.error(error)
  void reportError(error)
  return { ok: false, error: 'Something went wrong. Please try again.' }
}

export async function saveLogo(
  _previousState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const actor = await requirePermissionOrThrow('MANAGE_SETTINGS')

    const file = formData.get('logo')
    if (!(file instanceof File)) return { ok: false, error: 'Choose an image file.' }
    const data = new Uint8Array(await file.arrayBuffer())
    const checked = checkLogo(data)
    if (!checked.ok) return checked

    const logo = { contentType: checked.contentType, data }
    await db.$transaction(async (tx) => {
      await tx.orgLogo.upsert({ where: { id: 1 }, update: logo, create: { id: 1, ...logo } })
      await writeAudit(
        {
          actorId: actor.id,
          action: 'orgLogo.update',
          entityType: 'OrgLogo',
          entityId: '1',
          after: { contentType: checked.contentType, bytes: data.length },
        },
        tx,
      )
    })

    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (error) {
    return failed(error)
  }
}

export async function removeLogo(
  _previousState?: ActionResult | null,
  _formData?: FormData,
): Promise<ActionResult> {
  try {
    const actor = await requirePermissionOrThrow('MANAGE_SETTINGS')

    await db.$transaction(async (tx) => {
      const { count } = await tx.orgLogo.deleteMany({ where: { id: 1 } })
      if (count === 0) return
      await writeAudit(
        { actorId: actor.id, action: 'orgLogo.delete', entityType: 'OrgLogo', entityId: '1' },
        tx,
      )
    })

    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (error) {
    return failed(error)
  }
}
