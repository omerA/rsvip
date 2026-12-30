import type { ReactNode } from "react"
import { LanguageProvider } from "@/components/language-provider"
import type { EventConfig } from "@/lib/store"
import { supportsHebrew } from "@/lib/hebrew-event"

export function HebrewEvent({
  config,
  lang,
  children,
}: {
  config: EventConfig
  lang?: string | string[]
  children: ReactNode
}) {
  const initial = supportsHebrew(config) ? "he" : config.defaultLanguage
  const selected = typeof lang === "string" && config.supportedLanguages.includes(lang) ? lang : initial
  return (
    <LanguageProvider defaultLanguage={selected} supportedLanguages={config.supportedLanguages} hebrewRoute={initial}>
      {children}
    </LanguageProvider>
  )
}
