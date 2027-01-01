import { NextResponse } from "next/server"
import { verifyAdmin } from "@/lib/admin-auth"
import { getAllGuests, getEventConfig } from "@/lib/store"
import { createRsvpCsv } from "@/lib/rsvp-csv"

export const dynamic = "force-dynamic"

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
    const event = await getEventConfig(eventId)
    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 })
    const guests = await getAllGuests(eventId)
    const { csv, filename } = createRsvpCsv(event, guests)
    return new Response(new Uint8Array(Buffer.from(csv, "utf8")), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("[export-rsvps] Unable to export RSVPs:", error instanceof Error ? error.name : "Unknown error")
    return NextResponse.json({ error: "Unable to export RSVPs" }, { status: 500 })
  }
}
