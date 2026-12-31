import { getHebrewRouteEvent, supportsHebrew } from "@/lib/hebrew-event"
import { renderEventOgImage } from "@/lib/event-og-image"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function Image() {
  const config = await getHebrewRouteEvent()
  return renderEventOgImage(config, supportsHebrew(config) ? "he" : "en")
}
