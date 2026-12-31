import { getEventConfig } from "@/lib/store"
import { renderEventOgImage } from "@/lib/event-og-image"

export const runtime = "nodejs"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function Image({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params
  return renderEventOgImage(await getEventConfig(eventId))
}
