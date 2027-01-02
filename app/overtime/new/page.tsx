import Link from 'next/link'

import { CompTimeFields } from '@/components/comp-time-fields'
import { ConfigForm, Field, SubmitButton } from '@/components/form'
import { addDays, benefitYearContaining, todayIn } from '@/lib/accrual/dates'
import { requireUser } from '@/lib/authz'
import { incrementOptions } from '@/lib/duration'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { submitOvertime } from '@/lib/overtime/actions'
import { MAX_DATES, MAX_DAYS_PER_DATE } from '@/lib/overtime/schema'
import { overtimeAvailability } from '@/lib/overtime/service'

export const metadata = { title: 'Bank comp time · TimeHero' }

const iso = (date: Date) => date.toISOString().slice(0, 10)

export default async function NewOvertimePage() {
  const user = await requireUser()
  const [org, availability] = await Promise.all([
    orgSettingsOrThrow(),
    overtimeAvailability(user.employmentType),
  ])

  const today = todayIn(org.timezone)
  const thisYear = benefitYearContaining(today, org.benefitYearStartMonth, org.benefitYearStartDay)
  const earliest = benefitYearContaining(
    addDays(thisYear.start, -1),
    org.benefitYearStartMonth,
    org.benefitYearStartDay,
  ).start

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="space-y-2">
        <p className="text-sm">
          <Link href="/overtime" className="text-muted hover:text-foreground">
            ← Back
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">Bank comp time</h1>
        <p className="text-sm text-muted">
          {availability.ok
            ? `Choose the date or dates and how much comp time you are banking. It goes to your approvers in order, and once approved it is banked as ${availability.leaveTypeName}.`
            : availability.reason}
        </p>
      </div>

      {availability.ok && (
        <ConfigForm action={submitOvertime}>
          <CompTimeFields
            options={incrementOptions({
              incrementMinutes: org.minimumRequestIncrementMinutes,
              minutesPerDay: user.standardMinutesPerDay,
              maxMinutes: MAX_DAYS_PER_DATE * user.standardMinutesPerDay,
            })}
            minutesPerDay={user.standardMinutesPerDay}
            earliest={iso(earliest)}
            today={iso(today)}
            maxDates={MAX_DATES}
            hint={org.compBankingHint}
          />
          <Field label="What it was for" name="note">
            <textarea id="note" name="note" required maxLength={500} rows={3} className="th-input" />
          </Field>
          <SubmitButton label="Submit for approval" pendingLabel="Submitting…" />
        </ConfigForm>
      )}
    </div>
  )
}
