import Link from 'next/link'
import { notFound } from 'next/navigation'

import { CompGrantFields } from '@/components/comp-grant-fields'
import { ActionButton, ConfigForm, SubmitButton } from '@/components/form'
import { requirePermission } from '@/lib/authz'
import { removeCompGrant, saveCompGrant } from '@/lib/comp-grants/actions'
import { db } from '@/lib/db'
import { formatDuration } from '@/lib/duration'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { formatLeaveDate } from '@/lib/requests/format'

export const metadata = { title: 'Comp grant · TimeHero' }

export default async function CompGrantPage({ params }: PageProps<'/admin/comp-grants/[id]'>) {
  const admin = await requirePermission('MANAGE_COMP_GRANTS')
  const { id } = await params

  const grant = await db.compGrant.findUnique({
    where: { id },
    include: {
      recipients: {
        include: { employee: { select: { firstName: true, lastName: true } } },
        orderBy: { employee: { lastName: 'asc' } },
      },
    },
  })
  if (!grant || grant.cancelledAt) notFound()

  const [org, people, me] = await Promise.all([
    orgSettingsOrThrow(),
    db.employee.findMany({
      where: { isActive: true, employmentType: 'SALARIED_EXEMPT', id: { not: admin.id } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
    db.employee.findUniqueOrThrow({
      where: { id: admin.id },
      select: { standardMinutesPerDay: true },
    }),
  ])
  const perDay = me.standardMinutesPerDay
  const posted = grant.recipients.some((r) => r.postedAt)
  const date = grant.date.toISOString().slice(0, 10)

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <Link href="/admin/comp-grants" className="text-sm text-muted hover:underline">
          ← Comp grants
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{grant.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {formatLeaveDate(grant.date)} · {formatDuration(grant.minutes, { minutesPerDay: perDay })}{' '}
          each ·{' '}
          {posted
            ? 'Added to balances. Correct it with a ledger adjustment.'
            : 'Scheduled: it will be added on the date of the event.'}
        </p>
      </div>

      {posted ? (
        <ul className="th-card divide-y divide-border">
          {grant.recipients.map((r) => (
            <li key={r.employeeId} className="flex justify-between gap-4 px-4 py-2 text-sm">
              <span>
                {r.employee.lastName}, {r.employee.firstName}
              </span>
              <span className="text-muted">{r.postedAt ? 'Added' : 'Not added'}</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <ConfigForm action={saveCompGrant.bind(null, grant.id)} successMessage="Saved.">
            <CompGrantFields
              people={people}
              grant={{
                name: grant.name,
                date,
                amount: `${grant.minutes / 60}h`,
                employeeIds: grant.recipients.map((r) => r.employeeId),
              }}
              incrementMinutes={org.timesheetIncrementMinutes}
              hoursPerDay={perDay / 60}
            />
            <SubmitButton label="Save changes" />
          </ConfigForm>
          <div className="border-t border-border pt-6">
            <ActionButton
              action={removeCompGrant.bind(null, grant.id)}
              label="Cancel grant"
              confirmLabel="Confirm cancel grant"
              variant="danger"
            />
          </div>
        </>
      )}
    </div>
  )
}
