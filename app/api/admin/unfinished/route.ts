import { NextResponse } from "next/server"
import { verifyAdmin } from "@/lib/admin-auth"
import { getUnfinishedRsvps } from "@/lib/rsvp-progress"
import { db } from "@/lib/db"

export async function GET(request: Request) {
  try {
    await verifyAdmin()
  } catch (error) {
    const misconfigured = error instanceof Error && error.message === "SERVER_MISCONFIGURATION"
    return NextResponse.json(
      { error: misconfigured ? "Server misconfiguration" : "Unauthorized" },
      { status: misconfigured ? 503 : 401 }
    )
  }
  const eventId = new URL(request.url).searchParams.get("eventId")
  if (!eventId) return NextResponse.json({ error: "eventId required" }, { status: 400 })
  try {
    const event = await db.event.findUnique({ where: { id: eventId }, select: { id: true } })
    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 })
    return NextResponse.json(await getUnfinishedRsvps(eventId), { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error(
      "[admin-unfinished] Unable to load unfinished RSVPs:",
      error instanceof Error ? error.name : "Unknown error"
    )
    return NextResponse.json({ error: "Unable to load unfinished RSVPs" }, { status: 500 })
  }
}
