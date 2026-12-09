/**
 * Portal Arabic formatting — Appendix A §8 rules:
 * Latin digits (ar-EG-u-nu-latn), dates «الأحد 6 ديسمبر», times «4:30 م»
 * with a thin space before م/ص, no LRM/RLM patch characters.
 */

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
// Arabic ordinal feminine session names — «الحصة الرابعة»
export const ORDINALS = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة', 'الحادية عشر', 'الثانية عشر', 'الثالثة عشر', 'الرابعة عشر', 'الخامسة عشر', 'السادسة عشر', 'السابعة عشر', 'الثامنة عشر', 'التاسعة عشر', 'العشرين']

const parseDate = (value) => {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const s = String(value)
  // date-only strings must not shift with the timezone
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

const dayKey = (value) => {
  const d = parseDate(value)
  if (!d) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** «الأحد 6 ديسمبر» */
export function formatDay(value) {
  const d = parseDate(value)
  if (!d) return ''
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** «الأحد 6 ديسمبر · 4:30 م» (time segment only when a time exists) */
export function formatDayTime(value) {
  const d = parseDate(value)
  if (!d) return ''
  const hh = d.getHours()
  const mm = String(d.getMinutes()).padStart(2, '0')
  const period = hh < 12 ? 'ص' : 'م'
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  const time = `${h12}:${mm}\u2009${period}` // thin space before ص/م per §8.6
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} · ${time}`
}

/** «4:30 م» — thin space before ص/م */
export function formatTime(value) {
  const d = parseDate(value)
  if (!d) return ''
  const hh = d.getHours()
  const mm = String(d.getMinutes()).padStart(2, '0')
  const period = hh < 12 ? 'ص' : 'م'
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return `${h12}:${mm}\u2009${period}`
}

/** «آخر تحديث 6:20 ص» footer time */
export function formatFooterTime(value) {
  return value ? formatTime(value) : formatTime(new Date())
}

const AR_PLURALS = {
  minute: ['دقيقة', 'دقيقتين', 'دقايق'],
  hour: ['ساعة', 'ساعتين', 'ساعات'],
  day: ['يوم', 'يومين', 'أيام'],
}
const arCount = (n, kind) => {
  const [one, two, many] = AR_PLURALS[kind]
  if (n === 1) return one
  if (n === 2) return two
  return `${n} ${many}`
}

/** «بعد ساعتين و10 دقايق» — relative future distance from now. */
export function formatCountdown(target, now = Date.now()) {
  const d = parseDate(target)
  if (!d) return ''
  const diff = d.getTime() - now
  if (diff <= 0) return 'بدأت'
  const totalMin = Math.floor(diff / 60000)
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const mins = totalMin % 60
  const parts = []
  if (days) parts.push(arCount(days, 'day'))
  if (hours) parts.push(arCount(hours, 'hour'))
  if (mins && !days) parts.push(arCount(mins, 'minute'))
  if (!parts.length) return 'بعد أقل من دقيقة'
  return `بعد ${parts.join(' و')}`
}

/** «باقي 6 ساعات» / «باقي أقل من ساعة» — remaining until a deadline. */
export function formatRemaining(deadline, now = Date.now()) {
  const d = parseDate(deadline)
  if (!d) return ''
  const diff = d.getTime() - now
  if (diff <= 0) return 'فات موعده'
  const totalMin = Math.floor(diff / 60000)
  if (totalMin < 60) return 'باقي أقل من ساعة'
  const hours = Math.floor(totalMin / 60)
  const days = Math.floor(hours / 24)
  if (days >= 1) return `باقي ${arCount(days, 'day')}`
  return `باقي ${arCount(hours, 'hour')}`
}

/** Session index → «الحصة الرابعة»; falls back to the number itself. */
export function sessionOrdinal(index) {
  if (!Number.isInteger(index) || index < 1) return ''
  return ORDINALS[index - 1] || `رقم ${index}`
}

export { parseDate, dayKey, WEEKDAYS, MONTHS }
