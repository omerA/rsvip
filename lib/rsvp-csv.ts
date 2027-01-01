import type { EventPage, Guest, Question } from "@/lib/store"
import { attendanceStatus, getAttendanceQuestion } from "@/lib/rsvp-analytics"
import { normalizePhone } from "@/lib/phone-match"
import { getTranslation, getTranslatedOptions, t } from "@/lib/i18n"

type Cell = string | number

// Prevent spreadsheet applications from interpreting user-provided text as a formula.
export function csvCell(value: Cell): string {
  let text = String(value ?? "")
  if (/^[\s\u0000-\u001f\u007f\ufeff]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)) {
    text = "'" + text
  }
  return '"' + text.replace(/"/g, '""') + '"'
}

export function serializeCsv(rows: Cell[][]): string {
  return "\ufeff" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n"
}

function validTimezone(timezone: string | undefined): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone || "UTC" })
    return timezone || "UTC"
  } catch {
    return "UTC"
  }
}

function parts(date: Date, timezone: string) {
  const result: Record<string, string> = {}
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).formatToParts(date)
  for (const p of formatted) result[p.type] = p.value
  return result
}

function day(date: Date, timezone: string) {
  const p = parts(date, timezone)
  return p.year + "-" + p.month + "-" + p.day
}

function submittedTime(value: string, timezone: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const p = parts(date, timezone)
  return day(date, timezone) + " " + p.hour + ":" + p.minute + " " + p.timeZoneName
}

function count(value: unknown): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0
}

function group(value: unknown) {
  const v = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  return { adults: count(v.adults), children: count(v.children), babies: count(v.babies) }
}

function readable(value: unknown, q: Question, lang: string): string {
  if (value === undefined || value === null || value === "") return ""
  if (Array.isArray(value)) {
    return value
      .map((item) => readable(item, q, lang))
      .filter((item) => item !== "")
      .join("; ")
  }
  if (typeof value === "boolean") return t(lang, value ? "yes" : "no")
  if (typeof value === "object") {
    const g = group(value)
    if (q.type === "guest-count" || "adults" in value || "children" in value || "babies" in value) {
      return [
        t(lang, "adults") + ": " + g.adults,
        t(lang, "children") + ": " + g.children,
        t(lang, "babies") + ": " + g.babies,
      ].join("; ")
    }
    return ""
  }
  const text = String(value)
  if (q.type === "single-choice" || q.type === "multi-choice") {
    const options = Array.isArray(q.options) ? q.options : []
    const index = options.indexOf(text)
    if (index >= 0) return getTranslatedOptions(options, q.optionsTranslations, lang)[index] || text
  }
  if (q.type === "yes-no") {
    if (text.toLowerCase() === "yes") return t(lang, "yes")
    if (text.toLowerCase() === "no") return t(lang, "no")
  }
  return text
}

const hebrewHeaders = {
  name: "שם",
  phone: "טלפון",
  status: "סטטוס",
  submitted: "זמן שליחה",
  adults: "מבוגרים",
  children: "ילדים",
  babies: "תינוקות",
  total: "סך הכל אורחים",
  duplicate: "טלפון כפול",
  attending: "מגיעים",
  declined: "לא מגיעים",
  maybe: "אולי",
  unknown: "לא ידוע",
}
const englishHeaders: typeof hebrewHeaders = {
  name: "Name",
  phone: "Phone",
  status: "Status",
  submitted: "Submitted",
  adults: "Adults",
  children: "Children",
  babies: "Babies",
  total: "Total Guests",
  duplicate: "Duplicate Phone",
  attending: "Attending",
  declined: "Declined",
  maybe: "Maybe",
  unknown: "Unknown",
}

export function createRsvpCsv(
  event: { id: string; pages: EventPage[]; timezone?: string; defaultLanguage?: string },
  guests: Guest[],
  now = new Date()
) {
  // The admin panel is displayed in English; follow the event's default language only when set to Hebrew.
  const lang = event.defaultLanguage === "he" ? "he" : "en"
  const h = lang === "he" ? hebrewHeaders : englishHeaders
  const timezone = validTimezone(event.timezone)
  const questions = event.pages.flatMap((page) => page.questions)
  const attendance = getAttendanceQuestion(questions)

  const phones = new Map<string, number>()
  for (const guest of guests) {
    const key = normalizePhone(guest.phone)
    phones.set(key, (phones.get(key) ?? 0) + 1)
  }

  const rows: Cell[][] = [
    [
      h.name,
      h.phone,
      h.status,
      h.submitted + " (" + timezone + ")",
      h.adults,
      h.children,
      h.babies,
      h.total,
      ...questions.map((q) => getTranslation(q.label, q.labelTranslations, lang)),
      h.duplicate,
    ],
  ]

  for (const guest of guests) {
    const responses: Record<string, unknown> =
      guest.responses && typeof guest.responses === "object" ? guest.responses : {}
    const status = attendance ? attendanceStatus(responses[attendance.id]) : "attending"
    const totals = { adults: 0, children: 0, babies: 0 }
    // Match the dashboard: summary counts include only attending responses.
    if (status === "attending") {
      for (const q of questions) {
        if (q.type !== "guest-count") continue
        const g = group(responses[q.id])
        totals.adults += g.adults
        totals.children += g.children
        totals.babies += g.babies
      }
    }
    rows.push([
      guest.name ?? "",
      guest.phone ?? "",
      h[status],
      submittedTime(guest.submittedAt, timezone),
      totals.adults,
      totals.children,
      totals.babies,
      totals.adults + totals.children + totals.babies,
      ...questions.map((q) => readable(responses[q.id], q, lang)),
      t(lang, (phones.get(normalizePhone(guest.phone)) ?? 0) > 1 ? "yes" : "no"),
    ])
  }

  const slug = event.id.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "event"
  return {
    csv: serializeCsv(rows),
    filename: slug + "-rsvps-" + day(now, timezone) + ".csv",
  }
}
