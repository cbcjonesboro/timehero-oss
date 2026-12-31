/**
 * Telling someone that something failed.
 *
 * A problem is a row keyed by what failed, present while it is worth knowing
 * about. It is emailed to `OrgSettings.alertEmail` when first seen and at most
 * once a day after that. Nothing here ever throws: reporting a failure must
 * not cause another.
 */

import { db } from '@/lib/db'
import type { Mail } from '@/lib/mail'

export type Send = (mail: Mail) => Promise<void>

const EVERY_MS = 24 * 60 * 60 * 1000

/** The key under which a failure to send email is kept. */
export const EMAIL_PROBLEM = 'email'

// Imported when needed: lib/mail records its own failures through this module.
const sendNow: Send = async (mail) => (await import('@/lib/mail')).sendMail(mail)

/** Keeps the latest failure under `key`, without emailing anyone. */
export async function recordProblem(key: string, message: string): Promise<void> {
  try {
    const data = { message: message.slice(0, 2000), happenedAt: new Date() }
    await db.problem.upsert({ where: { key }, update: data, create: { key, ...data } })
  } catch (error) {
    console.error('Could not record a problem', error)
  }
}

export async function reportProblem(
  key: string,
  subject: string,
  message: string,
  send: Send = sendNow,
): Promise<void> {
  try {
    await recordProblem(key, message)
    const org = await db.orgSettings.findUnique({
      where: { id: 1 },
      select: { alertEmail: true },
    })
    if (!org?.alertEmail) return

    // Claimed before sending, so two failures at once make one email.
    const claimed = await db.problem.updateMany({
      where: {
        key,
        OR: [{ alertedAt: null }, { alertedAt: { lt: new Date(Date.now() - EVERY_MS) } }],
      },
      data: { alertedAt: new Date() },
    })
    if (claimed.count === 0) return

    try {
      await send({
        to: org.alertEmail,
        subject: `TimeHero: ${subject}`,
        text: `${message.slice(0, 2000)}\n\nWhile this keeps happening you will be told about it once a day.`,
      })
    } catch (error) {
      await db.problem.updateMany({ where: { key }, data: { alertedAt: null } })
      console.error('Could not email a problem', error)
    }
  } catch (error) {
    console.error('Could not report a problem', error)
  }
}

export async function clearProblem(key: string): Promise<void> {
  try {
    await db.problem.deleteMany({ where: { key } })
  } catch (error) {
    console.error('Could not clear a problem', error)
  }
}

/** An error nothing expected, met while someone was using the app. */
export async function reportError(error: unknown): Promise<void> {
  const name = error instanceof Error ? error.name : 'Error'
  const message = error instanceof Error ? error.message : String(error)
  await reportProblem(
    `app:${name}`,
    'something went wrong in the app',
    `${name}: ${message}\n\nThe server log has the details.`,
  )
}
