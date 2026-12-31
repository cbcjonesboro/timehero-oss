import { describe, expect, it } from 'vitest'

import { checkLogo, MAX_LOGO_BYTES } from '@/lib/branding/logo'

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

describe('checkLogo', () => {
  it('accepts PNG and JPEG by their first bytes', () => {
    expect(checkLogo(new Uint8Array(PNG))).toEqual({ ok: true, contentType: 'image/png' })
    expect(checkLogo(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      ok: true,
      contentType: 'image/jpeg',
    })
  })

  it('refuses an SVG, an empty file and one that is too large', () => {
    expect(checkLogo(new TextEncoder().encode('<svg onload="x()"/>')).ok).toBe(false)
    expect(checkLogo(new Uint8Array()).ok).toBe(false)
    const large = new Uint8Array(MAX_LOGO_BYTES + 1)
    large.set(PNG)
    expect(checkLogo(large).ok).toBe(false)
  })
})
