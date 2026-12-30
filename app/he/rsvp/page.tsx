import { redirect } from "next/navigation"
import RsvpPage from "../../event/[eventId]/rsvp/page"
import { HebrewEvent } from "@/components/hebrew-event"
import { getHebrewRouteEvent, supportsHebrew } from "@/lib/hebrew-event"
import { getTranslation, t } from "@/lib/i18n"

export const dynamic = "force-dynamic"

export async function generateMetadata() {
  const config = await getHebrewRouteEvent()
  if (!config) return { title: "Event Not Found" }
  const hebrew = supportsHebrew(config)
  const title = hebrew
    ? getTranslation(config.name, config.nameTranslations, "he") + " - " + t("he", "rsvpNow")
    : "RSVP - " + config.name
  const description = hebrew
    ? getTranslation(config.description, config.descriptionTranslations, "he")
    : config.description
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website" as const,
      images: [{ url: "/he/opengraph-image", width: 1200, height: 630, type: "image/png" }],
      ...(hebrew ? { locale: "he_IL" } : {}),
    },
    twitter: { card: "summary_large_image" as const, title, description, images: ["/he/opengraph-image"] },
  }
}

export default async function HebrewRsvpPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string | string[] }>
}) {
  const config = await getHebrewRouteEvent()
  if (!config) redirect("/admin")
  const { lang } = await searchParams
  return (
    <HebrewEvent config={config} lang={lang}>
      <RsvpPage params={Promise.resolve({ eventId: config.id })} />
    </HebrewEvent>
  )
}
