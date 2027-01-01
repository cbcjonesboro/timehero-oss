import { LeaveTypeName } from '@/components/request-table'
import { formatDuration } from '@/lib/duration'
import { formatDateSpan } from '@/lib/requests/format'
import type { TeamRequest } from '@/lib/team/queries'

type Person = { firstName: string; lastName: string; standardMinutesPerDay: number }

/** A list of time off. Pass `people` to name whose each one is. */
export function TeamTimeOff({
  requests,
  people,
  unit,
  minutesPerDay,
}: {
  requests: TeamRequest[]
  people?: Map<string, Person>
  unit: Parameters<typeof formatDuration>[1]['unit']
  minutesPerDay?: number
}) {
  return (
    <ul className="th-card divide-y divide-border">
      {requests.map((request) => {
        const person = people?.get(request.employeeId)
        const perDay = person?.standardMinutesPerDay ?? minutesPerDay ?? 0
        return (
          <li
            key={request.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm"
          >
            <span>
              {person && (
                <span className="font-medium">
                  {person.firstName} {person.lastName} ·{' '}
                </span>
              )}
              {formatDateSpan(request.days.map((d) => d.date))}
              {request.status === 'PENDING' && (
                <span className="ml-2 text-xs text-muted">pending</span>
              )}
            </span>
            <span className="flex items-center gap-4">
              <LeaveTypeName leaveType={request.leaveType} />
              <span className="tabular-nums text-muted">
                {formatDuration(request.totalMinutes, { unit, minutesPerDay: perDay })}
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
