import { getAllEvents, type EventConfig } from "@/lib/store"

// The short links use the same event as the existing "/" and "/rsvp" redirects.
export async function getHebrewRouteEvent() {
  const events = await getAllEvents()
  return events[0] ?? null
}

export function supportsHebrew(config: EventConfig | null | undefined) {
  return !!config?.supportedLanguages?.includes("he")
}
