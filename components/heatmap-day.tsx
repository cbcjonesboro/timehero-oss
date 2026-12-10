'use client'

import Link from 'next/link'
import { useState, type CSSProperties } from 'react'

/** Everything the card says about one request, already formatted for display. */
export type HeatmapRequestCard = {
  id: string
  typeName: string
  colorHex: string | undefined
  /** "Mon, Oct 12, 2026 – Fri, Oct 16, 2026" */
  dates: string
  amount: string
  scheduled: boolean
  requested: string | null
  approvals: string[]
}

const CARD_WIDTH = 256
const MARGIN = 8

/**
 * One leave square. Hovering or focusing it opens a card with the request's
 * dates, type, when it was requested and who approved it when; clicking goes
 * to the request.
 *
 * The card is positioned from the square's rectangle and fixed to the
 * viewport, because the grid sits in a horizontally scrolling box that would
 * clip anything absolutely positioned inside it. The `title` text stays on the
 * link as the fallback for touch screens and screen readers.
 */
export function HeatmapDay({
  cards,
  label,
  className,
  style,
  iso,
  minutes,
}: {
  cards: HeatmapRequestCard[]
  label: string
  className: string
  style: CSSProperties
  iso: string
  minutes: number
}) {
  const [anchor, setAnchor] = useState<{ left: number; top: number; below: boolean } | null>(null)

  const open = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect()
    const left = Math.min(
      Math.max(MARGIN, rect.left + rect.width / 2 - CARD_WIDTH / 2),
      window.innerWidth - CARD_WIDTH - MARGIN,
    )
    // Above the square unless there is no room, then below.
    const below = rect.top < 160
    setAnchor({ left, top: below ? rect.bottom + 6 : rect.top - 6, below })
  }
  const close = () => setAnchor(null)

  return (
    <>
      <Link
        href={`/requests/${cards[0].id}`}
        aria-label={label}
        data-date={iso}
        data-minutes={minutes || undefined}
        className={className}
        style={style}
        onMouseEnter={(event) => open(event.currentTarget)}
        onMouseLeave={close}
        onFocus={(event) => open(event.currentTarget)}
        onBlur={close}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close()
        }}
      />
      {anchor && (
        <div
          role="tooltip"
          className="th-card pointer-events-none fixed z-50 space-y-2 p-3 text-xs leading-snug text-foreground shadow-lg"
          style={{
            left: anchor.left,
            top: anchor.top,
            width: CARD_WIDTH,
            transform: anchor.below ? undefined : 'translateY(-100%)',
          }}
        >
          {cards.map((card) => (
            <div key={card.id} className="space-y-0.5">
              <p className="flex items-center gap-1.5 font-semibold">
                {card.colorHex && (
                  <span
                    aria-hidden
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: card.colorHex }}
                  />
                )}
                {card.typeName} · {card.amount}
                {card.scheduled && <span className="font-normal text-muted">scheduled</span>}
              </p>
              <p>{card.dates}</p>
              {card.requested && <p className="text-muted">Requested {card.requested}</p>}
              {card.approvals.map((approval) => (
                <p key={approval} className="text-muted">
                  {approval}
                </p>
              ))}
            </div>
          ))}
          <p className="text-muted">Click to open the request.</p>
        </div>
      )}
    </>
  )
}
