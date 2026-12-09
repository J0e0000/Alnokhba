/**
 * Portal line icons — Appendix A §1.5.
 * Inline SVG, viewBox 0 0 24 24, fill none, stroke currentColor,
 * stroke-width 1.7–1.8, round caps/joins. No icon fonts, no emoji.
 * Directional icons (chevron) mirror via RTL: "go" chevrons point left,
 * back chevrons point right — callers pass dir explicitly.
 */

const BASE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

export function IconBell({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  )
}

export function IconHome({ size = 21 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </svg>
  )
}

export function IconBook({ size = 21 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
    </svg>
  )
}

export function IconChart({ size = 21 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="M5 21V13" />
      <path d="M12 21V3" />
      <path d="M19 21v-8" />
    </svg>
  )
}

export function IconCalendar({ size = 21 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </svg>
  )
}

export function IconDownload({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m7 11 5 5 5-5" />
      <path d="M4 21h16" />
    </svg>
  )
}

export function IconCamera({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="M4 8h2.5L8.5 5h7l2 3H20a1.5 1.5 0 0 1 1.5 1.5V19a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 19V9.5A1.5 1.5 0 0 1 4 8Z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </svg>
  )
}

/** "go" chevron — points LEFT (forward in RTL). */
export function IconChevronLeft({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="m15 5-7 7 7 7" />
    </svg>
  )
}

/** Back chevron — points RIGHT (back in RTL). */
export function IconChevronRight({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="m9 5 7 7-7 7" />
    </svg>
  )
}

export function IconCheck({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="m4.5 12.5 5 5 10-11" />
    </svg>
  )
}

export function IconX({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <path d="M5 5l14 14M19 5 5 19" />
    </svg>
  )
}

export function IconClock({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}

export function IconVideo({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} aria-hidden="true">
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="m16 10 5-3v10l-5-3" />
    </svg>
  )
}

export default function PortalIcon({ name, size }) {
  const map = {
    bell: IconBell, home: IconHome, book: IconBook, chart: IconChart,
    calendar: IconCalendar, download: IconDownload, camera: IconCamera,
    check: IconCheck, x: IconX, clock: IconClock, video: IconVideo,
  }
  const Cmp = map[name]
  return Cmp ? <Cmp size={size} /> : null
}
