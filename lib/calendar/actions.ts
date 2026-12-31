'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { isoToDate } from '@/lib/requests/context'
import { todayIn } from '@/lib/accrual/dates'
import { clearProblem, reportError } from '@/lib/alerts'
import { diff, writeAudit } from '@/lib/audit'
import { ForbiddenError, requirePermissionOrThrow } from '@/lib/authz'
import { db } from '@/lib/db'
import type { ActionResult } from '@/lib/employees/actions'

import { syncCalendarSoon } from './after'
import { calendarClient } from './client'
import { calendarSettingsInput } from './schema'

export async function updateCalendarSettings(
  _previousState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const actor = await requirePermissionOrThrow('MANAGE_SETTINGS')
    const parsed = calendarSettingsInput.safeParse(Object.fromEntries(formData))
    if (!parsed.success) {
      const fieldErrors = z.flattenError(parsed.error).fieldErrors as Record<string, string[]>
      return { ok: false, error: 'Please correct the errors below.', fieldErrors }
    }
    const { calendarMailbox, calendarName, calendarPostFrom } = parsed.data
    const before = await db.orgSettings.findUniqueOrThrow({ where: { id: 1 } })

    // Refuse a calendar that cannot be reached, while someone is here to read why.
    if (calendarMailbox) {
      const client = calendarClient()
      if (!client) {
        return { ok: false, error: 'This server has no Microsoft app configured to post with.' }
      }
      try {
        await client.find(calendarMailbox, calendarName)
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error)
        return { ok: false, error: `Could not open that calendar. ${why}` }
      }
    }

    const from = calendarPostFrom
      ? isoToDate(calendarPostFrom)
      : calendarMailbox
        ? todayIn(before.timezone)
        : null
    const after = await db.orgSettings.update({
      where: { id: 1 },
      data: { calendarMailbox, calendarName, calendarPostFrom: from },
    })

    const changed = diff(
      before as unknown as Record<string, unknown>,
      after as unknown as Record<string, unknown>,
    )
    if (Object.keys(changed.after).length > 0) {
      await writeAudit({
        actorId: actor.id,
        action: 'orgSettings.calendar.update',
        entityType: 'OrgSettings',
        entityId: '1',
        before: changed.before,
        after: changed.after,
      })
    }

    // A changed setup is worth hearing about at once if it still fails.
    await clearProblem('calendar')
    syncCalendarSoon()
    revalidatePath('/admin/notifications')
    return { ok: true }
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: error.message }
    console.error(error)
    void reportError(error)
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}
