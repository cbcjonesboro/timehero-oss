import { describe, expect, it } from 'vitest'

import { mailHtml } from '@/lib/mail/html'

const BASE = 'https://time.example.test'
const visible = (html: string) => html.replace(/<[^>]+>/g, ' ')

describe('mailHtml', () => {
  it('puts the app’s addresses behind a button and a link, not on show', () => {
    const html = mailHtml(
      [
        'Hi Sam,',
        '',
        `Open it in TimeHero: ${BASE}/requests/abc`,
        '',
        '—',
        `You can choose which notifications you get, and how: ${BASE}/notifications`,
      ].join('\n'),
      BASE,
    )
    expect(html).toContain(`href="${BASE}/requests/abc"`)
    expect(html).toContain(`href="${BASE}/notifications"`)
    expect(visible(html)).toContain('Open it in TimeHero')
    expect(visible(html)).not.toContain('https://')
  })

  it('links an address inside a sentence, leaving the full stop outside', () => {
    const html = mailHtml(`Change it at ${BASE}/notifications.`, BASE)
    expect(html).toContain(`href="${BASE}/notifications"`)
    expect(html).toContain('notification settings</a>.')
  })

  it('makes no link of an address somewhere else, and escapes what people typed', () => {
    const html = mailHtml(
      'Reason: https://elsewhere.example/x\n<img src=x> & "quotes"\nClick: https://time.example.test.evil.example/a',
      BASE,
    )
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x&gt; &amp; &quot;quotes&quot;')
  })
})
