import { NextResponse } from "next/server"
import { getSessionData, hasGuestResponded } from "@/lib/store"
import { recordProgress } from "@/lib/rsvp-progress"

export async function POST(request: Request) {
  try {
    const auth = request.headers.get("authorization")
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null
    const session = token ? getSessionData(token) : null
    if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

    const body = await request.json().catch(() => null)
    if (!body || typeof body.pageId !== "string") {
      return NextResponse.json({ error: "pageId required" }, { status: 400 })
    }
    if (await hasGuestResponded(session.eventId, session.phone)) {
      return NextResponse.json({ success: true })
    }
    const saved = await recordProgress(session.eventId, session.phone, body.pageId)
    if (!saved) return NextResponse.json({ error: "Invalid page" }, { status: 400 })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[rsvp-progress] Unable to record progress:", error instanceof Error ? error.name : "Unknown error")
    return NextResponse.json({ error: "Unable to record progress" }, { status: 500 })
  }
}
