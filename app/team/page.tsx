import Link from 'next/link'

import { TeamTimeOff } from '@/components/team-time-off'
import { todayIn } from '@/lib/accrual/dates'
import { requireUser } from '@/lib/authz'
import { leaveSummariesFor } from '@/lib/dashboard/queries'
import { formatDuration } from '@/lib/duration'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { teamFor, timeOffFrom } from '@/lib/team/queries'

export const metadata = { title: 'My team · TimeHero' }

/** How many people's balances are worked out at once. */
const BATCH = 8

export default async function TeamPage() {
  const user = await requireUser()
  const team = await teamFor(user.id)

  if (team.length === 0) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">My team</h1>
        <p className="text-sm text-muted">Nobody&rsquo;s requests come to you for approval.</p>
      </div>
    )
  }

  const org = await orgSettingsOrThrow()
  const today = todayIn(org.timezone)
  const upcoming = await timeOffFrom(
    team.map((p) => p.id),
    today,
  )

  const balances: Awaited<ReturnType<typeof leaveSummariesFor>>[] = []
  for (let i = 0; i < team.length; i += BATCH) {
    balances.push(
      ...(await Promise.all(
        team.slice(i, i + BATCH).map((p) => leaveSummariesFor(p, org, today)),
      )),
    )
  }
  const types = [...new Map(balances.flat().map((s) => [s.id, s.name])).entries()]

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-semibold">My team</h1>
        <p className="mt-1 text-sm text-muted">
          Everyone whose requests you approve. Choose a name to see their year.
        </p>
      </div>

      <section aria-labelledby="upcoming-heading" className="space-y-3">
        <h2 id="upcoming-heading" className="text-lg font-semibold">
          Upcoming time off
        </h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted">Nothing coming up.</p>
        ) : (
          <TeamTimeOff
            requests={upcoming}
            people={new Map(team.map((p) => [p.id, p]))}
            unit={org.displayUnit}
          />
        )}
      </section>

      <section aria-labelledby="balances-heading" className="space-y-3">
        <h2 id="balances-heading" className="text-lg font-semibold">
          Balances
        </h2>
        <div className="th-card overflow-x-auto px-4">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">Name</th>
                {types.map(([id, name]) => (
                  <th key={id} className="py-2 pr-4 text-right font-medium">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {team.map((person, index) => (
                <tr key={person.id}>
                  <th scope="row" className="py-2 pr-4 text-left font-medium">
                    <Link href={`/team/${person.id}`} className="hover:underline">
                      {person.lastName}, {person.firstName}
                    </Link>
                  </th>
                  {types.map(([id]) => {
                    const summary = balances[index]?.find((s) => s.id === id)
                    return (
                      <td key={id} className="py-2 pr-4 text-right tabular-nums">
                        {summary
                          ? formatDuration(summary.balanceMinutes, {
                              unit: org.displayUnit,
                              minutesPerDay: person.standardMinutesPerDay,
                            })
                          : '—'}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
