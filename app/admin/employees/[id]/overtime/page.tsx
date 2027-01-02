import Link from 'next/link'
import { notFound } from 'next/navigation'

import { CompTimeFields } from '@/components/comp-time-fields'
import { ConfigForm, Field, SubmitButton } from '@/components/form'
import { addDays, benefitYearContaining, todayIn } from '@/lib/accrual/dates'
import { requirePermission } from '@/lib/authz'
import { db } from '@/lib/db'
import { incrementOptions } from '@/lib/duration'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { recordOvertime } from '@/lib/overtime/actions'
import { MAX_DATES, MAX_DAYS_PER_DATE } from '@/lib/overtime/schema'
import { overtimeAvailability } from '@/lib/overtime/service'

export const metadata = { title: 'Bank comp time · TimeHero' }

const iso = (date: Date) => date.toISOString().slice(0, 10)

/**
 * An administrator banking comp time for an employee. It goes through the
 * employee's approval chain, the same as if they had entered it themselves.
 */
export default async function RecordOvertimePage({
  params,
}: PageProps<'/admin/employees/[id]/overtime'>) {
  const admin = await requirePermission('MANAGE_TIME_RECORDS')
  const { id } = await params

  const employee = await db.employee.findUnique({
    where: { id },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      isActive: true,
      employmentType: true,
      standardMinutesPerDay: true,
    },
  })
  if (!employee || !employee.isActive || employee.id === admin.id) notFound()

  const [org, availability] = await Promise.all([
    orgSettingsOrThrow(),
    overtimeAvailability(employee.employmentType),
  ])
  const name = `${employee.firstName} ${employee.lastName}`

  const today = todayIn(org.timezone)
  const thisYear = benefitYearContaining(today, org.benefitYearStartMonth, org.benefitYearStartDay)
  const earliest = benefitYearContaining(
    addDays(thisYear.start, -1),
    org.benefitYearStartMonth,
    org.benefitYearStartDay,
  ).start

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <Link href={`/admin/employees/${employee.id}`} className="text-sm text-muted hover:underline">
          ← Back to {name}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Bank comp time for {name}</h1>
        <p className="mt-1 text-sm text-muted">
          {availability.ok
            ? `It goes to ${name}’s approvers in order, and once approved it is banked as ${availability.leaveTypeName}. The reason is kept in the audit log.`
            : availability.reason}
        </p>
      </div>

      {availability.ok && (
        <ConfigForm action={recordOvertime}>
          <input type="hidden" name="employeeId" value={employee.id} />
          <CompTimeFields
            options={incrementOptions({
              incrementMinutes: org.minimumRequestIncrementMinutes,
              minutesPerDay: employee.standardMinutesPerDay,
              maxMinutes: MAX_DAYS_PER_DATE * employee.standardMinutesPerDay,
            })}
            minutesPerDay={employee.standardMinutesPerDay}
            earliest={iso(earliest)}
            today={iso(today)}
            maxDates={MAX_DATES}
            hint={org.compBankingHint}
          />
          <Field label="What it was for" name="note">
            <textarea id="note" name="note" required maxLength={500} rows={3} className="th-input" />
          </Field>
          <Field label="Why you are entering it for them" name="reason">
            <input id="reason" name="reason" required minLength={5} className="th-input" />
          </Field>
          <SubmitButton label="Submit for approval" pendingLabel="Submitting…" />
        </ConfigForm>
      )}
    </div>
  )
}
