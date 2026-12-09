/**
 * Admin line icons — Part 1 §1.4. Inline SVG, viewBox 0 0 24 24, fill none,
 * stroke currentColor, stroke-width 1.7–1.8, round caps and joins.
 * The old nav used text characters as icons; every glyph in the chrome is
 * replaced by these.
 */
const BASE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

const Svg = ({ size = 20, children, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...BASE} {...rest} aria-hidden="true">{children}</svg>
)

export const AGrid = (p) => <Svg {...p}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></Svg>
export const AUsers = (p) => <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M3.5 20c.6-3.2 2.7-5 5.5-5s4.9 1.8 5.5 5" /><circle cx="17" cy="9" r="2.5" /><path d="M16 15c2.3.3 3.9 1.8 4.4 4.4" /></Svg>
export const ALayers = (p) => <Svg {...p}><path d="m12 3 8.5 4.5L12 12 3.5 7.5 12 3Z" /><path d="m4 12.5 8 4.2 8-4.2" /><path d="m4 17 8 4.2 8-4.2" /></Svg>
export const ACalendar = (p) => <Svg {...p}><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M8 3v4M16 3v4M3.5 10.5h17" /></Svg>
export const ABook = (p) => <Svg {...p}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></Svg>
export const AChart = (p) => <Svg {...p}><path d="M4 21h16" /><path d="M7 17v-6M12 17V6M17 17v-9" /></Svg>
export const AMessage = (p) => <Svg {...p}><path d="M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12Z" /><path d="M8.5 11h7M8.5 14h4.5" /></Svg>
export const AFileText = (p) => <Svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6" /></Svg>
export const ASettings = (p) => <Svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h0a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h0a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v0a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z" /></Svg>
export const ABell = (p) => <Svg {...p}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></Svg>
export const ASearch = (p) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></Svg>
export const APlus = (p) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>
export const ADownload = (p) => <Svg {...p}><path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M4 21h16" /></Svg>
export const ACopy = (p) => <Svg {...p}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></Svg>
export const AQr = (p) => <Svg {...p}><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20.5 20.5H17M20.5 17v3.5" /></Svg>
export const APause = (p) => <Svg {...p}><rect x="6" y="4.5" width="4" height="15" rx="1.2" /><rect x="14" y="4.5" width="4" height="15" rx="1.2" /></Svg>
export const APlay = (p) => <Svg {...p}><path d="M7 4.8v14.4a.6.6 0 0 0 .9.5l11.4-7.2a.6.6 0 0 0 0-1L7.9 4.3a.6.6 0 0 0-.9.5Z" /></Svg>
export const ARetry = (p) => <Svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></Svg>
export const ACheck = (p) => <Svg {...p}><path d="m4.5 12.5 5 5 10-11" /></Svg>
export const AX = (p) => <Svg {...p}><path d="M5 5l14 14M19 5 5 19" /></Svg>
export const AEdit = (p) => <Svg {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" /></Svg>
export const AWhatsapp = (p) => <Svg {...p}><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z" /><path d="M9 8.5c.6 2.8 3.7 5.9 6.5 6.5l1-1.6-2.2-1.1-1 .9c-.9-.5-1.6-1.2-2.1-2.1l.9-1L11 8l-2 1.2" /><path d="M9 8.5" /></Svg>
export const AChevronL = (p) => <Svg {...p}><path d="m15 5-7 7 7 7" /></Svg>
export const AChevronR = (p) => <Svg {...p}><path d="m9 5 7 7-7 7" /></Svg>
export const AClock = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>

export default function AdminIcon({ name, size = 20 }) {
  const map = {
    grid: AGrid, users: AUsers, layers: ALayers, calendar: ACalendar, book: ABook,
    chart: AChart, message: AMessage, filetext: AFileText, settings: ASettings,
    bell: ABell, search: ASearch, plus: APlus, download: ADownload, copy: ACopy,
    qr: AQr, pause: APause, play: APlay, retry: ARetry, check: ACheck, x: AX,
    edit: AEdit, whatsapp: AWhatsapp, chevronl: AChevronL, chevronr: AChevronR, clock: AClock,
  }
  const C = map[name]
  return C ? <C size={size} /> : null
}
