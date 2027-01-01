import Link from 'next/link'
import { notFound } from 'next/navigation'

import { TeamTimeOff } from '@/components/team-time-off'
import { benefitYearContaining, todayIn } from '@/lib/accrual/dates'
import { requireUser } from '@/lib/authz'
import { leaveSummariesFor } from '@/lib/dashboard/queries'
import { formatDuration } from '@/lib/duration'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { formatLeaveDate } from '@/lib/requests/format'
import { compSince, teamMember, timeOffFrom } from '@/lib/team/queries'

export const metadata = { title: 'My team · TimeHero' }

export default async function TeamMemberPage({ params }: PageProps<'/team/[id]'>) {
  const user = await requireUser()
  const { id } = await params
  const person = await teamMember(user.id, id)
  if (!person) notFound()

  const org = await orgSettingsOrThrow()
  const today = todayIn(org.timezone)
  const year = benefitYearContaining(today, org.benefitYearStartMonth, org.benefitYearStartDay)
  const [balances, requests, comp] = await Promise.all([
    leaveSummariesFor(person, org, today),
    timeOffFrom([person.id], year.start),
    compSince(person.id, year.start),
  ])
  const show = (minutes: number) =>
    formatDuration(minutes, {
      unit: org.displayUnit,
      minutesPerDay: person.standardMinutesPerDay,
    })

  return (
    <div className="space-y-10">
      <div>
        <Link href="/team" className="text-sm text-muted hover:underline">
          ← My team
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">
          {person.firstName} {person.lastName}
        </h1>
      </div>

      <section aria-labelledby="balances-heading" className="space-y-3">
        <h2 id="balances-heading" className="text-lg font-semibold">
          Balances
        </h2>
        <dl className="th-card divide-y divide-border">
          {balances.map((b) => (
            <div key={b.id} className="flex justify-between gap-4 px-4 py-2 text-sm">
              <dt>{b.name}</dt>
              <dd className="font-medium tabular-nums">{show(b.balanceMinutes)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="off-heading" className="space-y-3">
        <h2 id="off-heading" className="text-lg font-semibold">
          Time off this year and ahead
        </h2>
        {requests.length === 0 ? (
          <p className="text-sm text-muted">None yet.</p>
        ) : (
          <TeamTimeOff
            requests={requests}
            unit={org.displayUnit}
            minutesPerDay={person.standardMinutesPerDay}
          />
        )}
      </section>

      {person.employmentType === 'SALARIED_EXEMPT' && (
        <section aria-labelledby="comp-heading" className="space-y-3">
          <h2 id="comp-heading" className="text-lg font-semibold">
            Comp time this year
          </h2>
          {comp.length === 0 ? (
            <p className="text-sm text-muted">None yet.</p>
          ) : (
            <ul className="th-card divide-y divide-border">
              {comp.map((row) => (
                <li key={row.id} className="flex justify-between gap-4 px-4 py-2 text-sm">
                  <span>
                    {formatLeaveDate(row.date)} · <span className="text-muted">{row.label}</span>
                  </span>
                  <span className="tabular-nums">{show(row.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
