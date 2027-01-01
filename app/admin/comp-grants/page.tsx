import Link from 'next/link'

import { CompGrantFields } from '@/components/comp-grant-fields'
import { ConfigForm, SubmitButton } from '@/components/form'
import { requirePermission } from '@/lib/authz'
import { addCompGrant } from '@/lib/comp-grants/actions'
import { compGrantType } from '@/lib/comp-grants/service'
import { db } from '@/lib/db'
import { formatDuration } from '@/lib/duration'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { formatLeaveDate } from '@/lib/requests/format'

export const metadata = { title: 'Comp grants · TimeHero' }

export default async function CompGrantsPage() {
  const admin = await requirePermission('MANAGE_COMP_GRANTS')
  const [org, type, grants, people, me] = await Promise.all([
    orgSettingsOrThrow(),
    compGrantType(),
    db.compGrant.findMany({
      where: { cancelledAt: null },
      include: { recipients: { select: { postedAt: true } } },
      orderBy: { date: 'desc' },
    }),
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

  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <div>
        <h1 className="text-2xl font-semibold">Comp grants</h1>
        <p className="mt-1 text-sm text-muted">
          Give comp time to several people for an event. It can be entered ahead of time, and
          nothing shows in anyone&rsquo;s balance until the date of the event. No approval is
          needed. Only salaried exempt staff can be chosen.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Grants</h2>
        {grants.length === 0 ? (
          <p className="text-sm text-muted">None yet.</p>
        ) : (
          <ul className="th-card divide-y divide-border">
            {grants.map((g) => (
              <li key={g.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                <Link href={`/admin/comp-grants/${g.id}`} className="font-medium hover:underline">
                  {g.name}
                </Link>
                <span className="text-muted">
                  {formatLeaveDate(g.date)} ·{' '}
                  {formatDuration(g.minutes, { minutesPerDay: perDay })} · {g.recipients.length}{' '}
                  {g.recipients.length === 1 ? 'person' : 'people'} ·{' '}
                  {g.recipients.some((r) => r.postedAt) ? 'Added' : 'Scheduled'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 border-t border-border pt-8">
        <h2 className="text-lg font-semibold">New grant</h2>
        {type ? (
          <ConfigForm action={addCompGrant}>
            <CompGrantFields
              people={people}
              incrementMinutes={org.timesheetIncrementMinutes}
              hoursPerDay={perDay / 60}
            />
            <SubmitButton label="Create grant" pendingLabel="Creating…" />
          </ConfigForm>
        ) : (
          <p className="text-sm text-muted">Comp time is switched off in the settings.</p>
        )}
      </section>
    </div>
  )
}
