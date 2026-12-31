import { OvertimeTable } from '@/components/overtime-table'
import { RequestTable } from '@/components/request-table'
import { requirePermission } from '@/lib/authz'
import { todayIn } from '@/lib/accrual/dates'
import { db } from '@/lib/db'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { approvedOvertimeFor, pendingOvertime } from '@/lib/overtime/queries'
import { can } from '@/lib/permissions'
import { approvedRequestsFor, pendingRequests } from '@/lib/requests/queries'

export const metadata = { title: 'Requests · TimeHero' }

/**
 * Every open request in the org — the way in to an override: an approver on
 * sabbatical, a step that needs skipping, a chain that has to be rerouted —
 * and one person's approved time, which is where it is undone.
 */
export default async function AdminRequestsPage({ searchParams }: PageProps<'/admin/requests'>) {
  const user = await requirePermission('VIEW_TIME_RECORDS')
  const params = await searchParams
  const selectedId = typeof params.employee === 'string' ? params.employee : undefined

  const [org, requests, overtime, employees] = await Promise.all([
    orgSettingsOrThrow(),
    pendingRequests(),
    pendingOvertime(),
    // Inactive people too: their records may still need correcting.
    db.employee.findMany({
      select: { id: true, firstName: true, lastName: true, isActive: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
  ])

  const selected = employees.find((e) => e.id === selectedId)
  const [approved, approvedComp] = selected
    ? await Promise.all([approvedRequestsFor(selected.id), approvedOvertimeFor(selected.id)])
    : [[], []]
  const mayUndo = can(user, 'MANAGE_TIME_RECORDS')
  const own = selected?.id === user.id
  // The same limits the service applies: nobody undoes their own comp time, or
  // their own leave once it has started.
  const today = todayIn(org.timezone)
  const undoable = (r: (typeof approved)[number]) =>
    mayUndo && (!own || r.days.every((d) => d.date > today))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Requests</h1>
        <p className="mt-1 text-sm text-muted">
          Every pending leave request and comp time entry, oldest first. Open one to approve, skip or reroute the step it is
          waiting on — each needs a reason, and each is audit-logged.
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Time off</h2>
        <RequestTable
          requests={requests}
          unit={org.displayUnit}
          showEmployee
          empty="No leave requests are waiting on anyone."
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Bank Comp Time</h2>
        <OvertimeTable
          logs={overtime}
          unit={org.displayUnit}
          showEmployee
          empty="No comp time is waiting on anyone."
        />
      </section>

      <section id="approved" className="space-y-4 border-t border-border pt-6">
        <div>
          <h2 className="text-lg font-semibold">Approved requests</h2>
          <p className="mt-1 text-sm text-muted">
            Choose a person to see their approved time. Undo asks for a reason, credits the time
            back with a new ledger entry, and tells them and their approvers.
          </p>
        </div>
        <form method="get" action="#approved" className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label htmlFor="employee" className="th-label">
              Employee
            </label>
            <select
              id="employee"
              name="employee"
              required
              defaultValue={selected?.id ?? ''}
              className="th-input"
            >
              <option value="">Choose a person…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.lastName}, {e.firstName}
                  {e.isActive ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="th-btn-secondary">
            Show
          </button>
        </form>

        {selected && (
          <>
            <h3 className="font-semibold">Time off</h3>
            <RequestTable
              requests={approved}
              unit={org.displayUnit}
              empty="No approved time off."
              undo={undoable}
            />
            <h3 className="font-semibold">Bank Comp Time</h3>
            <OvertimeTable
              logs={approvedComp}
              unit={org.displayUnit}
              empty="No approved comp time."
              undo={mayUndo && !own}
            />
          </>
        )}
      </section>
    </div>
  )
}
