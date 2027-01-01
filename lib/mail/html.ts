/**
 * The formatted version of an email, built from its plain text: the same
 * words, with this app's addresses behind a button or a link instead of
 * spelled out. Mail scanners rewrite addresses into very long ones, which is
 * unreadable when they are on show.
 *
 * Only addresses under `base` become links. The text carries reasons and
 * comments people typed, and one of those must not turn into a button.
 *
 * Pure.
 */

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const URL_PATTERN = /https?:\/\/[^\s<>"]*[^\s<>".,;)]/g

function linkLabel(url: string): string {
  if (url.includes('/signin/link')) return 'Sign in to TimeHero'
  if (url.endsWith('/notifications')) return 'notification settings'
  return 'Open in TimeHero'
}

const link = (url: string, label: string) =>
  `<a href="${escape(url)}" style="color:#1d4ed8">${escape(label)}</a>`

// A table cell, because Outlook ignores padding on a bare link.
const button = (url: string, label: string) =>
  '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0"><tr>' +
  '<td bgcolor="#1d4ed8" style="border-radius:6px;padding:10px 18px">' +
  `<a href="${escape(url)}" style="color:#ffffff;font-weight:bold;text-decoration:none">` +
  `${escape(label)}</a></td></tr></table>`

export function mailHtml(text: string, base: string): string {
  const ours = (url: string) => url.startsWith(`${base.replace(/\/$/, '')}/`)
  let footer = false

  const lines = text.split('\n').map((line) => {
    if (line === '—') {
      footer = true
      return '<hr style="border:0;border-top:1px solid #e5e7eb">'
    }
    const style = footer ? 'margin:0;color:#6b7280;font-size:12px' : 'margin:0'
    if (line === '') return '<p style="margin:0">&nbsp;</p>'

    // "Label: address" or an address on its own: the line is the link.
    const whole = /^\s*(?:([^:]{1,80}):\s+)?(https?:\/\/\S+)$/.exec(line)
    if (whole && ours(whole[2])) {
      const label = whole[1] ?? linkLabel(whole[2])
      return footer
        ? `<p style="${style}">${link(whole[2], label)}</p>`
        : button(whole[2], label)
    }

    // Otherwise link any of our addresses where they sit.
    let html = ''
    let last = 0
    for (const match of line.matchAll(URL_PATTERN)) {
      const url = match[0]
      if (!ours(url)) continue
      html += escape(line.slice(last, match.index)) + link(url, linkLabel(url))
      last = match.index + url.length
    }
    html += escape(line.slice(last))
    return `<p style="${style}">${html}</p>`
  })

  return (
    '<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5">' +
    `${lines.join('')}</div>`
  )
}
