import { db } from "@/lib/db"
import { maskPhone, normalizePhone } from "@/lib/phone-match"

export interface UnfinishedRsvp {
  id: string
  phone: string
  verifiedAt: string | null
  lastActiveAt: string | null
  lastStep: number | null
  lastPageTitle: string | null
  totalSteps: number
  verificationRecorded?: boolean
  source: "app" | "twilio"
}

export async function recordVerification(eventId: string, phone: string) {
  const now = new Date()
  const first = await db.eventPage.findFirst({ where: { eventId }, orderBy: { order: "asc" }, select: { title: true } })
  await db.rsvpProgress.createMany({
    data: [
      {
        eventId,
        phone,
        startedAt: now,
        verifiedAt: now,
        lastStep: 1,
        lastPageTitle: first?.title ?? null,
        lastActiveAt: now,
      },
    ],
    skipDuplicates: true,
  })
  await db.rsvpProgress.update({
    where: { eventId_phone: { eventId, phone } },
    data: { verifiedAt: now, lastActiveAt: now },
  })
}

export async function recordProgress(eventId: string, phone: string, pageId: string): Promise<boolean> {
  const pages = await db.eventPage.findMany({
    where: { eventId },
    orderBy: { order: "asc" },
    select: { id: true, title: true },
  })
  const index = pages.findIndex((p) => p.id === pageId)
  if (index < 0) return false

  const step = index + 1
  const now = new Date()
  // Supports visitors who verified before tracking was deployed.
  await db.rsvpProgress.createMany({
    data: [{ eventId, phone, startedAt: now, lastStep: step, lastPageTitle: pages[index].title, lastActiveAt: now }],
    skipDuplicates: true,
  })
  // Keep the furthest step reached, even if requests arrive out of order.
  await db.rsvpProgress.updateMany({
    where: {
      eventId,
      phone,
      OR: [{ lastStep: null }, { lastStep: { lte: step } }],
    },
    data: { lastStep: step, lastPageTitle: pages[index].title, lastActiveAt: now },
  })
  return true
}

interface TwilioAttempt {
  service_sid?: string
  conversion_status?: string
  date_created?: string
  date_updated?: string
  channel_data?: { to?: string }
}

interface HistoricalVerification {
  phone: string
  verifiedAt: string
}

async function getTwilioHistory(eventId: string): Promise<{
  status: "available" | "unavailable" | "not-configured" | "multiple-events"
  items: HistoricalVerification[]
  earliest: string | null
}> {
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const service = process.env.TWILIO_VERIFY_SERVICE_SID
  if (!sid || !token || !service) return { status: "not-configured", items: [], earliest: null }

  // Twilio records belong to a verification service, not to an individual event.
  if ((await db.event.count()) !== 1) return { status: "multiple-events", items: [], earliest: null }

  try {
    const event = await db.event.findUnique({ where: { id: eventId }, select: { createdAt: true } })
    const signal = AbortSignal.timeout(6000)
    const auth = "Basic " + Buffer.from(sid + ":" + token).toString("base64")
    const params = new URLSearchParams({ VerifyServiceSid: service, PageSize: "100" })
    let url: string | null = "https://verify.twilio.com/v2/Attempts?" + params.toString()
    const found = new Map<string, HistoricalVerification>()
    let earliest: string | null = null

    for (let page = 0; url; page++) {
      if (page >= 20) throw new Error("Too many Twilio history pages")
      const response: Response = await fetch(url, {
        headers: { Authorization: auth },
        cache: "no-store",
        signal,
        redirect: "error",
      })
      if (!response.ok) throw new Error("Twilio history request failed with status " + response.status)
      const data = (await response.json()) as {
        attempts?: TwilioAttempt[]
        meta?: { next_page_url?: string | null }
      }
      for (const attempt of data.attempts ?? []) {
        if (attempt.service_sid !== service) continue
        const created = attempt.date_created
        if (!created || Number.isNaN(Date.parse(created))) continue
        if (event && Date.parse(created) < event.createdAt.getTime()) continue
        if (!earliest || Date.parse(created) < Date.parse(earliest)) earliest = created
        if (attempt.conversion_status !== "converted") continue
        const phone = (attempt.channel_data?.to ?? "").replace(/\D/g, "")
        if (!phone) continue
        const updated = attempt.date_updated
        const verifiedAt = updated && !Number.isNaN(Date.parse(updated)) ? updated : created
        const key = normalizePhone(phone)
        const previous = found.get(key)
        if (!previous || Date.parse(verifiedAt) > Date.parse(previous.verifiedAt)) {
          found.set(key, { phone, verifiedAt })
        }
      }
      const next = data.meta?.next_page_url ?? null
      if (next) {
        const parsed = new URL(next)
        if (parsed.origin !== "https://verify.twilio.com" || parsed.pathname !== "/v2/Attempts") {
          throw new Error("Unexpected Twilio pagination URL")
        }
      }
      url = next
    }
    return { status: "available", items: Array.from(found.values()), earliest }
  } catch (error) {
    console.error(
      "[rsvp-progress] Unable to read Twilio history:",
      error instanceof Error ? error.message : "Unknown error"
    )
    return { status: "unavailable", items: [], earliest: null }
  }
}

export async function getUnfinishedRsvps(eventId: string) {
  const [progress, guests, totalSteps, history] = await Promise.all([
    db.rsvpProgress.findMany({ where: { eventId }, orderBy: { lastActiveAt: "desc" } }),
    db.guest.findMany({ where: { eventId }, select: { phone: true } }),
    db.eventPage.count({ where: { eventId } }),
    getTwilioHistory(eventId),
  ])

  const submitted = new Set(guests.map((g) => normalizePhone(g.phone)))
  const seen = new Set<string>()
  const unfinished: UnfinishedRsvp[] = []

  for (const p of progress) {
    const key = normalizePhone(p.phone)
    if (submitted.has(key) || seen.has(key)) continue
    seen.add(key)
    unfinished.push({
      id: p.id,
      phone: maskPhone(p.phone),
      verifiedAt: (p.verifiedAt ?? p.startedAt)?.toISOString() ?? null,
      lastActiveAt: p.lastActiveAt?.toISOString() ?? null,
      lastStep: p.lastStep,
      lastPageTitle: p.lastPageTitle,
      totalSteps,
      verificationRecorded: !!p.verifiedAt,
      source: "app",
    })
  }

  history.items.forEach((item, index) => {
    const key = normalizePhone(item.phone)
    if (submitted.has(key) || seen.has(key)) return
    seen.add(key)
    unfinished.push({
      id: "history-" + index,
      phone: maskPhone(item.phone),
      verifiedAt: item.verifiedAt,
      lastActiveAt: null,
      lastStep: null,
      lastPageTitle: null,
      totalSteps,
      source: "twilio",
    })
  })

  unfinished.sort((a, b) => {
    const at = Date.parse(a.lastActiveAt ?? a.verifiedAt ?? "") || 0
    const bt = Date.parse(b.lastActiveAt ?? b.verifiedAt ?? "") || 0
    return bt - at
  })

  return {
    unfinished,
    history: { status: history.status, earliest: history.earliest },
  }
}
