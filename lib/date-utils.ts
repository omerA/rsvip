import { format, formatDistanceToNowStrict, isValid, parseISO, type Locale } from "date-fns"
import { he } from "date-fns/locale"

const DATE_FNS_LOCALES: Record<string, Locale> = { he }

type EventTimezone = string | null | undefined

const zoneFormatters = new Map<string, Intl.DateTimeFormat>()
const DAY_MS = 24 * 60 * 60 * 1000

function makeFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    era: "short",
  })
}

function getZoneFormatter(timezone?: EventTimezone): Intl.DateTimeFormat {
  const key = typeof timezone === "string" && timezone ? timezone : "UTC"
  const cached = zoneFormatters.get(key)
  if (cached) return cached

  let formatter: Intl.DateTimeFormat
  try {
    formatter = makeFormatter(key)
  } catch {
    formatter = zoneFormatters.get("UTC") ?? makeFormatter("UTC")
  }
  // Avoid retaining an unbounded number of invalid values.
  if (zoneFormatters.size >= 100) zoneFormatters.clear()
  zoneFormatters.set(key, formatter)
  return formatter
}

/** Return the zone's wall-clock fields encoded as a UTC timestamp. */
function getWallClock(instant: number, formatter: Intl.DateTimeFormat): number {
  const date = new Date(instant)
  if (!isValid(date)) return NaN
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(date)) parts[part.type] = part.value
  let year = Number(parts.year)
  if (parts.era === "BC" || parts.era === "B") year = 1 - year
  const wall = new Date(0)
  wall.setUTCFullYear(year, Number(parts.month) - 1, Number(parts.day))
  wall.setUTCHours(Number(parts.hour) % 24, Number(parts.minute), Number(parts.second), date.getUTCMilliseconds())
  return wall.getTime()
}

function getOffset(instant: number, formatter: Intl.DateTimeFormat): number {
  return getWallClock(instant, formatter) - instant
}

/**
 * Convert an ISO event date into an absolute instant.
 * Offset-less values are interpreted in the event's IANA timezone (UTC if missing or invalid).
 * Values with Z or an explicit offset already identify an instant.
 * Ambiguous DST times use the earlier occurrence; nonexistent times shift forward.
 */
export function parseEventDate(iso: string, timezone?: EventTimezone): Date {
  if (!iso || typeof iso !== "string") return new Date(NaN)

  const parts = iso.split(/[T ]/)
  if (parts.length > 2) return new Date(NaN)

  // Read the stored fields without using the viewer's local timezone,
  // including when those fields fall into a DST gap in the viewer's zone.
  let normalized = iso
  let hasOffset = false
  if (parts.length === 2 && parts[1]) {
    normalized = parts[0] + "T" + parts[1].replace(/z$/, "Z")
    hasOffset = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(parts[1].replace(/z$/, "Z"))
    if (!hasOffset) normalized += "Z"
  } else {
    const dateOnly = parts[0].replace(/z$/, "Z")
    const match = /([Zz ].*)$/.exec(dateOnly)
    if (match) {
      hasOffset = true
      normalized = dateOnly.slice(0, match.index) + "T00:00:00" + match[1].trim()
    } else {
      normalized = dateOnly + "T00:00:00Z"
    }
  }

  const parsed = parseISO(normalized)
  if (!isValid(parsed) || hasOffset) return parsed

  const wall = parsed.getTime()
  const formatter = getZoneFormatter(timezone)
  const before = getOffset(wall - DAY_MS, formatter)
  const offsets = new Set<number>()
  for (const sample of [wall - DAY_MS, wall, wall + DAY_MS, wall - before, wall - getOffset(wall, formatter)]) {
    const offset = getOffset(sample, formatter)
    if (Number.isFinite(offset)) offsets.add(offset)
  }

  const matches: number[] = []
  offsets.forEach((offset) => {
    const candidate = wall - offset
    if (getWallClock(candidate, formatter) === wall) matches.push(candidate)
  })

  if (matches.length > 0) return new Date(Math.min(...matches))
  return new Date(wall - before)
}

// Preserve date-fns' existing localized output while reading event wall-clock fields,
// without creating a Date in the viewer's timezone (which may have its own DST gaps).
class WallClockDate extends Date {
  getFullYear() {
    return this.getUTCFullYear()
  }
  getMonth() {
    return this.getUTCMonth()
  }
  getDate() {
    return this.getUTCDate()
  }
  getDay() {
    return this.getUTCDay()
  }
  getHours() {
    return this.getUTCHours()
  }
  getMinutes() {
    return this.getUTCMinutes()
  }
  getSeconds() {
    return this.getUTCSeconds()
  }
  getMilliseconds() {
    return this.getUTCMilliseconds()
  }
  getTimezoneOffset() {
    return 0
  }
}

function getDisplayDate(iso: string, timezone?: EventTimezone): Date {
  const instant = parseEventDate(iso, timezone)
  if (!isValid(instant)) return instant
  return new WallClockDate(getWallClock(instant.getTime(), getZoneFormatter(timezone)))
}

function formatUTCCalendarDate(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z")
}

/**
 * Format an ISO date string for display, localized to the given language.
 * e.g. "Saturday, April 18, 2026" (en) or "שבת, 18 אפריל 2026" (he)
 */
export function formatEventDate(iso: string, lang = "en", timezone?: EventTimezone): string {
  if (!iso) return "Date TBD"
  const d = getDisplayDate(iso, timezone)
  if (!isValid(d)) return "Date TBD"
  const locale = DATE_FNS_LOCALES[lang]
  if (locale) {
    return format(d, "EEEE, d MMMM yyyy", { locale })
  }
  return format(d, "EEEE, MMMM d, yyyy")
}

/**
 * Format the time portion, localized to the given language.
 * Hebrew uses 24h clock; English uses 12h AM/PM.
 * e.g. "7:00 PM" (en) or "19:00" (he)
 */
export function formatEventTime(iso: string, lang = "en", timezone?: EventTimezone): string {
  if (!iso) return "Time TBD"
  const d = getDisplayDate(iso, timezone)
  if (!isValid(d)) return "Time TBD"
  return lang === "he" ? format(d, "HH:mm") : format(d, "h:mm a")
}

/**
 * Short format for compact display.
 * e.g. "Apr 18, 2026"
 */
export function formatEventDateShort(iso: string, timezone?: EventTimezone): string {
  if (!iso) return "TBD"
  const d = getDisplayDate(iso, timezone)
  if (!isValid(d)) return "TBD"
  return format(d, "MMM d, yyyy")
}

/**
 * Countdown info for event.
 */
export interface CountdownInfo {
  isPast: boolean
  label: string
  days: number
  hours: number
  minutes: number
  seconds: number
}

export function getCountdown(iso: string, timezone?: EventTimezone): CountdownInfo | null {
  if (!iso) return null
  const d = parseEventDate(iso, timezone)
  if (!isValid(d)) return null

  const diff = d.getTime() - Date.now()
  if (diff < 0) {
    return { isPast: true, label: "Event has passed", days: 0, hours: 0, minutes: 0, seconds: 0 }
  }

  const totalSeconds = Math.floor(diff / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor(totalSeconds / 3600) % 24
  const minutes = Math.floor(totalSeconds / 60) % 60
  const seconds = totalSeconds % 60

  const label = formatDistanceToNowStrict(d, { addSuffix: true })

  return { isPast: false, label, days, hours, minutes, seconds }
}

/**
 * Build Google Calendar URL.
 */
export function googleCalendarUrl(opts: {
  title: string
  date: string
  timezone?: EventTimezone
  location: string
  description: string
}): string {
  const d = parseEventDate(opts.date, opts.timezone)
  if (!isValid(d)) return "#"
  // Google format (UTC): 20260418T190000Z/20260418T220000Z
  const startStr = formatUTCCalendarDate(d)
  // Assume 3 hour event
  const end = new Date(d.getTime() + 3 * 60 * 60 * 1000)
  const endStr = formatUTCCalendarDate(end)
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: opts.title,
    dates: `${startStr}/${endStr}`,
    location: opts.location,
    details: opts.description,
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/**
 * Build Outlook.com Calendar URL.
 */
export function outlookCalendarUrl(opts: {
  title: string
  date: string
  timezone?: EventTimezone
  location: string
  description: string
}): string {
  const d = parseEventDate(opts.date, opts.timezone)
  if (!isValid(d)) return "#"
  const startStr = d.toISOString()
  const end = new Date(d.getTime() + 3 * 60 * 60 * 1000)
  const endStr = end.toISOString()
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: opts.title,
    startdt: startStr,
    enddt: endStr,
    location: opts.location,
    body: opts.description,
  })
  return `https://outlook.live.com/calendar/0/action/compose?${params.toString()}`
}

/**
 * Generate .ics file content for Apple Calendar / other apps.
 */
export function generateICSContent(opts: {
  title: string
  date: string
  timezone?: EventTimezone
  location: string
  description: string
}): string {
  const d = parseEventDate(opts.date, opts.timezone)
  if (!isValid(d)) return ""
  const startStr = formatUTCCalendarDate(d)
  const end = new Date(d.getTime() + 3 * 60 * 60 * 1000)
  const endStr = formatUTCCalendarDate(end)
  const now = formatUTCCalendarDate(new Date())

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Event RSVP//EN",
    "BEGIN:VEVENT",
    `DTSTART:${startStr}`,
    `DTEND:${endStr}`,
    `DTSTAMP:${now}`,
    `SUMMARY:${opts.title}`,
    `LOCATION:${opts.location}`,
    `DESCRIPTION:${opts.description.replace(/\n/g, "\\n")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n")
}

/**
 * Build Google Maps URL from a location string.
 */
export function googleMapsUrl(location: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`
}

/**
 * Build Waze URL from a location string.
 */
export function wazeUrl(location: string): string {
  return `https://waze.com/ul?q=${encodeURIComponent(location)}`
}

/**
 * Build Apple Maps URL from a location string.
 */
export function appleMapsUrl(location: string): string {
  return `https://maps.apple.com/?q=${encodeURIComponent(location)}`
}
