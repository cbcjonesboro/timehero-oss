/**
 * What may be uploaded as the organization's logo. Pure.
 *
 * PNG and JPEG only, judged by the file's own first bytes rather than the name
 * or type the browser claims. No SVG: it can carry script, and the logo is
 * served to people who have not signed in.
 */

export const MAX_LOGO_BYTES = 512 * 1024

const SIGNATURES = [
  { contentType: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { contentType: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
]

export type LogoCheck = { ok: true; contentType: string } | { ok: false; error: string }

export function checkLogo(data: Uint8Array): LogoCheck {
  if (data.length === 0) return { ok: false, error: 'Choose an image file.' }
  if (data.length > MAX_LOGO_BYTES) return { ok: false, error: 'The image must be 512 KB or smaller.' }
  const match = SIGNATURES.find((s) => s.bytes.every((byte, i) => data[i] === byte))
  if (!match) return { ok: false, error: 'The image must be a PNG or JPEG file.' }
  return { ok: true, contentType: match.contentType }
}
