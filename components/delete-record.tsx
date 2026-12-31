import { ActionButton } from '@/components/form'
import type { ActionResult } from '@/lib/employees/actions'

/**
 * A configuration record's Delete button, or, while something still uses the
 * record, the reason it cannot be deleted.
 */
export function DeleteRecord({
  action,
  blocker,
}: {
  action: (previousState?: ActionResult | null, formData?: FormData) => Promise<ActionResult>
  blocker: string | null
}) {
  if (blocker) return <p className="order-last w-full text-xs text-muted">{blocker}</p>

  return (
    <ActionButton
      action={action}
      label="Delete"
      pendingLabel="Deleting…"
      variant="danger"
      confirmLabel="Confirm delete"
    />
  )
}
