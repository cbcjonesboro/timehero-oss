'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { reportError } from '@/lib/alerts'
import { ForbiddenError, requirePermissionOrThrow } from '@/lib/authz'
import type { ActionResult } from '@/lib/employees/actions'
import { deliverSoon } from '@/lib/notifications/after'
import { RequestError } from '@/lib/requests/service'

import { cancelCompGrant, createCompGrant, updateCompGrant } from './service'

async function admin() {
  const user = await requirePermissionOrThrow('MANAGE_COMP_GRANTS')
  return { id: user.id, permissions: user.permissions }
}

function handle(error: unknown): ActionResult {
  if (error instanceof RequestError) {
    return { ok: false, error: error.message, fieldErrors: error.fieldErrors }
  }
  if (error instanceof ForbiddenError) return { ok: false, error: error.message }
  console.error(error)
  void reportError(error)
  return { ok: false, error: 'Something went wrong. Please try again.' }
}

function values(formData: FormData) {
  return {
    name: formData.get('name'),
    date: formData.get('date'),
    amount: formData.get('amount'),
    employeeIds: formData.getAll('employeeIds'),
  }
}

function refresh() {
  deliverSoon()
  revalidatePath('/')
  revalidatePath('/admin/comp-grants')
  revalidatePath('/admin/ledger')
}

export async function addCompGrant(
  _previousState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let id: string
  try {
    ;({ id } = await createCompGrant(await admin(), values(formData)))
    refresh()
  } catch (error) {
    return handle(error)
  }
  redirect(`/admin/comp-grants/${id}`)
}

export async function saveCompGrant(
  grantId: string,
  _previousState: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await updateCompGrant(await admin(), grantId, values(formData))
    refresh()
    revalidatePath(`/admin/comp-grants/${grantId}`)
    return { ok: true }
  } catch (error) {
    return handle(error)
  }
}

export async function removeCompGrant(grantId: string): Promise<ActionResult> {
  try {
    await cancelCompGrant(await admin(), grantId)
    refresh()
  } catch (error) {
    return handle(error)
  }
  redirect('/admin/comp-grants')
}
