import { db } from '@/lib/db'

/**
 * The organization's logo. Unauthenticated, because the sign-in page shows it.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  const logo = await db.orgLogo.findUnique({ where: { id: 1 } })
  if (!logo) return new Response(null, { status: 404 })

  return new Response(new Uint8Array(logo.data), {
    headers: {
      'Content-Type': logo.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
}
