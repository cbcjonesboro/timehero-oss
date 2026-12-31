import { db } from '@/lib/db'

/** What the pages need to show the logo, or null when none is uploaded. */
export async function logoInfo(): Promise<{ src: string; alt: string } | null> {
  const [logo, org] = await Promise.all([
    db.orgLogo.findUnique({ where: { id: 1 }, select: { updatedAt: true } }),
    db.orgSettings.findUnique({ where: { id: 1 }, select: { name: true } }),
  ])
  if (!logo) return null
  // The version in the address lets browsers keep the image until it changes.
  return { src: `/api/logo?v=${logo.updatedAt.getTime()}`, alt: `${org?.name ?? ''} TimeHero`.trim() }
}
