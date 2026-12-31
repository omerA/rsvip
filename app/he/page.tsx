import { redirect } from "next/navigation"
import EventPage from "../event/[eventId]/page"
import { HebrewEvent } from "@/components/hebrew-event"
import { getHebrewRouteEvent, supportsHebrew } from "@/lib/hebrew-event"
import { getTranslation } from "@/lib/i18n"

export const dynamic = "force-dynamic"

export async function generateMetadata() {
  const config = await getHebrewRouteEvent()
  if (!config) return { title: "Event Not Found" }
  const lang = supportsHebrew(config) ? "he" : config.defaultLanguage
  const title = getTranslation(config.name, config.nameTranslations, lang)
  const description = getTranslation(config.description, config.descriptionTranslations, lang)
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website" as const,
      ...(lang === "he" ? { locale: "he_IL" } : {}),
    },
    twitter: {
      card: "summary_large_image" as const,
      title,
      description,
    },
  }
}

export default async function HebrewPage({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const config = await getHebrewRouteEvent()
  if (!config) redirect("/admin")
  const { lang } = await searchParams
  return (
    <HebrewEvent config={config} lang={lang}>
      <EventPage params={Promise.resolve({ eventId: config.id })} />
    </HebrewEvent>
  )
}
