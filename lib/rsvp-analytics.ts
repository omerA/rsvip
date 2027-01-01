import type { EventPage, Guest, Question } from "@/lib/store"
import { normalizePhone } from "@/lib/phone-match"

export interface PartyCount {
  adults: number
  children: number
  babies: number
  total: number
}

function count(value: unknown): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0
}

function answers(guest: Guest): Record<string, unknown> {
  return guest.responses && typeof guest.responses === "object" ? guest.responses : {}
}

export function attendanceStatus(value: unknown): "attending" | "declined" | "maybe" | "unknown" {
  if (value === true) return "attending"
  if (value === false) return "declined"
  if (typeof value !== "string") return "unknown"
  const v = value.trim().toLowerCase()
  if (["yes", "true", "attending", "כן", "confirm", "confirmed"].includes(v)) return "attending"
  if (["no", "false", "declined", "not attending", "לא"].includes(v)) return "declined"
  if (["maybe", "perhaps", "not sure", "אולי"].includes(v)) return "maybe"
  return "unknown"
}

export function isDietaryQuestion(q: Question): boolean {
  return /diet|food|meal|vegan|vegetarian|dietary|allergy|dietary|תזונ|אוכל/i.test(
    q.label + " " + (q.labelTranslations?.he ?? "")
  )
}

function selectedValues(value: unknown, q: Question): string[] {
  const list = Array.isArray(value) ? value : value === undefined || value === null || value === "" ? [] : [value]
  const selected: string[] = []
  for (const item of list) {
    let text: string | null = null
    if (typeof item === "boolean") text = item ? "Yes" : "No"
    else if (typeof item === "string" || typeof item === "number") text = String(item)
    if (text === null || text === "") continue

    // Accept a translated option if an older response stored the translated label.
    if (q.options && !q.options.includes(text) && q.optionsTranslations) {
      for (const translations of Object.values(q.optionsTranslations)) {
        const index = Array.isArray(translations) ? translations.indexOf(text) : -1
        if (index >= 0 && q.options[index] !== undefined) {
          text = q.options[index]
          break
        }
      }
    }
    if (!selected.includes(text)) selected.push(text)
  }
  return selected
}

export function getAttendanceQuestion(questions: Question[]) {
  const choiceQuestions = questions.filter((q) => ["yes-no", "single-choice", "multi-choice"].includes(q.type))
  const attendanceQuestion =
    questions.find((q) => q.id === "q-attendance") ??
    choiceQuestions.find(
      (q) => q.type !== "multi-choice" && /attend|will you (come|join)|going to come/i.test(q.label)
    ) ??
    choiceQuestions.find(
      (q) =>
        q.type === "single-choice" &&
        (q.options ?? []).some((o) => attendanceStatus(o) === "maybe") &&
        (q.options ?? []).some((o) => attendanceStatus(o) === "attending")
    ) ??
    questions.find((q) => q.type === "yes-no")

  return attendanceQuestion
}

export function analyzeRsvps(guests: Guest[], pages: EventPage[]) {
  const questions = pages.flatMap((page) => page.questions)
  const choiceQuestions = questions.filter((q) => ["yes-no", "single-choice", "multi-choice"].includes(q.type))
  const attendanceQuestion = getAttendanceQuestion(questions)

  const countQuestions = questions.filter((q) => q.type === "guest-count")
  const attending: Guest[] = []
  let declined = 0
  let maybe = 0
  let unknown = 0

  for (const guest of guests) {
    const status = attendanceQuestion ? attendanceStatus(answers(guest)[attendanceQuestion.id]) : "attending"
    if (status === "attending") attending.push(guest)
    else if (status === "declined") declined++
    else if (status === "maybe") maybe++
    else unknown++
  }

  let missingCounts = 0
  const totals: PartyCount = { adults: 0, children: 0, babies: 0, total: 0 }

  function partyFor(guest: Guest): PartyCount {
    const party: PartyCount = { adults: 0, children: 0, babies: 0, total: 0 }
    let recorded = false
    for (const q of countQuestions) {
      const value = answers(guest)[q.id]
      if (value && typeof value === "object" && !Array.isArray(value)) {
        recorded = true
        const v = value as Record<string, unknown>
        party.adults += count(v.adults)
        party.children += count(v.children)
        party.babies += count(v.babies)
      }
    }
    party.total = party.adults + party.children + party.babies
    if (!recorded) missingCounts++
    return party
  }

  const attendingParties = attending.map(partyFor)
  for (const p of attendingParties) {
    totals.adults += p.adults
    totals.children += p.children
    totals.babies += p.babies
    totals.total += p.total
  }

  const breakdowns = choiceQuestions
    .filter((q) => q.id !== attendanceQuestion?.id)
    .map((q) => {
      const options = q.type === "yes-no" ? ["Yes", "No"] : [...(Array.isArray(q.options) ? q.options : [])]
      const rows = new Map<string, { option: string; responses: number; people: number }>()
      for (const option of options) rows.set(option, { option, responses: 0, people: 0 })
      let unanswered = 0
      attending.forEach((guest, i) => {
        const selected = selectedValues(answers(guest)[q.id], q)
        if (selected.length === 0) {
          unanswered++
          return
        }
        for (const option of selected) {
          let row = rows.get(option)
          if (!row) {
            row = { option, responses: 0, people: 0 }
            rows.set(option, row)
          }
          row.responses++
          row.people += attendingParties[i].total
        }
      })
      return {
        id: q.id,
        label: q.label,
        multiple: q.type === "multi-choice",
        dietary: isDietaryQuestion(q),
        unanswered,
        rows: Array.from(rows.values()),
      }
    })

  const phoneGroups = new Map<string, number>()
  for (const guest of guests) {
    const key = normalizePhone(guest.phone)
    phoneGroups.set(key, (phoneGroups.get(key) ?? 0) + 1)
  }
  const repeatedPhones = Array.from(phoneGroups.values()).filter((n) => n > 1).length

  return {
    totalResponses: guests.length,
    attending: attending.length,
    declined,
    maybe,
    unknown,
    totals,
    countQuestions,
    missingCounts: countQuestions.length ? missingCounts : 0,
    breakdowns,
    repeatedPhones,
    hasAttendanceQuestion: !!attendanceQuestion,
  }
}
