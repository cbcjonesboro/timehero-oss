import { EMAIL_PROBLEM } from '@/lib/alerts'
import type { CurrentUser } from '@/lib/authz'
import { can } from '@/lib/permissions'
import { db } from '@/lib/db'
import { mailTransport } from '@/lib/mail'
import { orgSettingsOrThrow } from '@/lib/ledger/policies'
import { formatTimestamp } from '@/lib/requests/format'

/**
 * Shown to administrators, and whoever problems are emailed to, while email is
 * failing.
 */
export async function EmailWarning({ user }: { user: CurrentUser }) {
  const org = await orgSettingsOrThrow()
  if (!can(user, 'MANAGE_SETTINGS') && org.alertEmail !== user.email.toLowerCase()) return null

  const problem = await db.problem.findUnique({ where: { key: EMAIL_PROBLEM } })
  const unable = org.mailFromAddress && !mailTransport()
  if (!problem && !unable) return null

  return (
    <div role="alert" className="th-card border-danger p-4 text-sm text-danger">
      <p className="font-semibold">
        TimeHero is not able to send email.
        {org.alertEmail && org.alertEmail !== user.email.toLowerCase() &&
          ` Please tell ${org.alertEmail}.`}
      </p>
      <p>
        {problem
          ? `Last failure ${formatTimestamp(problem.happenedAt, org.timezone)}: ${problem.message}`
          : 'A sending address is set, but the server has no outgoing mail configured.'}
      </p>
    </div>
  )
}
