'use server'

import { revalidatePath } from 'next/cache'

import { reportError } from '@/lib/alerts'
import { writeAudit } from '@/lib/audit'
import { ForbiddenError, requirePermissionOrThrow } from '@/lib/authz'
import { db } from '@/lib/db'
import type { ActionResult } from '@/lib/employees/actions'
import { sendMail, sendingAddress } from '@/lib/mail'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { deliverSoon } from '@/lib/notifications/after'
import { emailText } from '@/lib/notifications/deliver'

import { buildSummaries, sendSummaries } from './service'

function handle(error: unknown): ActionResult {
  if (error instanceof ForbiddenError) return { ok: false, error: error.message }
  console.error(error)
  void reportError(error)
  return { ok: false, error: 'Something went wrong. Please try again.' }
}

/** The signed-in administrator's own summary, to their own address only. */
export async function emailMySummary(): Promise<ActionResult> {
  try {
    const actor = await requirePermissionOrThrow('MANAGE_POLICIES')
    if (!(await sendingAddress())) return { ok: false, error: 'Email is not switched on.' }

    const [draft] = (await buildSummaries([actor.id])).drafts
    if (!draft) return { ok: false, error: 'You have no leave types to summarize.' }
    const me = await db.employee.findUniqueOrThrow({
      where: { id: actor.id },
      select: { email: true, firstName: true },
    })
    await sendMail({
      to: me.email,
      subject: `TEST: ${draft.title}`,
      text: emailText(me.firstName, draft.body, draft.url),
    })
    return { ok: true }
  } catch (error) {
    return handle(error)
  }
}

export async function emailEveryoneSummaries(): Promise<ActionResult> {
  try {
    const actor = await requirePermissionOrThrow('MANAGE_POLICIES')
    const org = await orgSettingsOrThrow()
    if (!org.yearSummaryEnabled) {
      return { ok: false, error: 'Start-of-year emails are switched off under Notifications.' }
    }
    const created = await sendSummaries()
    await writeAudit({
      actorId: actor.id,
      action: 'yearSummary.send',
      entityType: 'OrgSettings',
      entityId: '1',
      after: { created },
    })
    deliverSoon()
    revalidatePath('/admin/rollover')
    return { ok: true }
  } catch (error) {
    return handle(error)
  }
}
