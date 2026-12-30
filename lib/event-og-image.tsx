import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"
import sharp from "sharp"
import type { EventConfig } from "@/lib/store"
import { getTranslation, t } from "@/lib/i18n"
import { formatEventDate } from "@/lib/date-utils"

export const size = { width: 1200, height: 630 }

async function getOrientedHeroImage(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error(`Hero image request failed with status ${response.status}`)
    const input = Buffer.from(await response.arrayBuffer())

    // The preview renderer ignores EXIF orientation, so bake it into the pixels first.
    const { data, info } = await sharp(input).rotate().toBuffer({ resolveWithObject: true })

    const cropWidth = Math.min(info.width, Math.round((info.height * size.width) / size.height))
    const cropHeight = Math.min(info.height, Math.round((info.width * size.height) / size.width))
    const left = Math.round((info.width - cropWidth) / 2)
    // Faces in portrait photos usually sit above the center.
    const top = Math.round((info.height - cropHeight) * (info.height > info.width ? 0.25 : 0.5))

    const jpeg = await sharp(data)
      .extract({ left, top, width: cropWidth, height: cropHeight })
      .resize(size.width, size.height, { fit: "cover" })
      .flatten({ background: "#1a1a2e" })
      .jpeg({ quality: 85 })
      .toBuffer()

    return `data:image/jpeg;base64,${jpeg.toString("base64")}`
  } catch (error) {
    console.error("[opengraph-image] Unable to load hero image:", error)
    return null
  }
}

const mirroredPunctuation: Record<string, string> = {
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
}

// Satori draws characters from left to right, so convert Hebrew words to visual
// order before rendering. Keep numbers, Latin text, and vowel marks together.
function visualHebrewWord(word: string) {
  if (!/[\u0590-\u05FF]/.test(word)) return word
  const tokens =
    word.match(/[\p{Script=Latin}\p{Nd}]+(?:[.,:+\-\/'’][\p{Script=Latin}\p{Nd}]+)*|\P{M}\p{M}*|\p{M}+/gu) ?? []
  return tokens
    .reverse()
    .map((token) => mirroredPunctuation[token] ?? token)
    .join("")
}

function HebrewText({ children }: { children: string }) {
  // A missing translation falls back to the default, usually English, text.
  if (!/[\u0590-\u05FF]/.test(children)) return <>{children}</>

  const words: string[] = []
  const isLatinWord = (word: string) => /^[\p{Script=Latin}]+(?:['’-][\p{Script=Latin}]+)*$/u.test(word)
  for (const word of children.trim().split(/\s+/).filter(Boolean)) {
    const previous = words.at(-1)
    if (previous && isLatinWord(word) && isLatinWord(previous.split(" ").at(-1)!)) {
      words[words.length - 1] = previous + " " + word
    } else {
      words.push(word)
    }
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", flexDirection: "row-reverse", justifyContent: "center" }}>
      {words.map((word, i) => (
        <span key={i} style={{ marginLeft: i < words.length - 1 ? "0.25em" : 0 }}>
          {visualHebrewWord(word)}
        </span>
      ))}
    </div>
  )
}

export async function renderEventOgImage(config: EventConfig | null, lang = "en") {
  if (!config) {
    return new ImageResponse(
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)",
          color: "white",
          fontSize: 48,
          fontFamily: "serif",
        }}
      >
        Event Not Found
      </div>,
      size
    )
  }

  // Video heroes keep the gradient background used previously.
  const heroImage =
    config.heroMediaType === "image" && config.heroMediaUrl ? await getOrientedHeroImage(config.heroMediaUrl) : null
  const hasHeroImage = !!heroImage
  const hebrew = lang === "he"
  const formattedDate = formatEventDate(config.date, lang, config.timezone)
  const name = hebrew ? getTranslation(config.name, config.nameTranslations, "he") : config.name
  const location = hebrew ? getTranslation(config.location, config.locationTranslations, "he") : config.location
  const fonts = hebrew
    ? await Promise.all(
        (
          [
            ["DavidLibre-Regular.ttf", 400],
            ["DavidLibre-Bold.ttf", 700],
          ] as const
        ).map(async ([file, weight]) => ({
          name: "David Libre",
          data: await readFile(join(process.cwd(), "assets", "fonts", file)),
          weight,
          style: "normal" as const,
        }))
      )
    : undefined
  const fontFamily = hebrew ? "David Libre" : "serif"

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {hasHeroImage ? (
        <img
          src={heroImage ?? ""}
          alt=""
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      ) : null}

      {/* Dark overlay / gradient background */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: hasHeroImage
            ? "rgba(0,0,0,0.55)"
            : "linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)",
          display: "flex",
        }}
      />

      {/* Event content */}
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "0 80px",
          color: "white",
        }}
      >
        <p
          style={{
            fontSize: 20,
            letterSpacing: hebrew ? 0 : 8,
            textTransform: "uppercase",
            opacity: 0.85,
            margin: 0,
            marginBottom: 20,
            fontFamily,
          }}
        >
          {hebrew ? <HebrewText>{t("he", "youAreInvited")}</HebrewText> : "You are invited"}
        </p>
        <h1
          style={{
            fontSize: 80,
            fontWeight: 700,
            lineHeight: 1.1,
            margin: 0,
            marginBottom: 28,
            fontFamily,
          }}
        >
          {hebrew ? <HebrewText>{name}</HebrewText> : config.name}
        </h1>
        <p
          style={{
            fontSize: 28,
            margin: 0,
            marginBottom: 12,
            opacity: 0.9,
            fontFamily,
          }}
        >
          {hebrew ? <HebrewText>{formattedDate}</HebrewText> : formattedDate}
        </p>
        <p
          style={{
            fontSize: 24,
            margin: 0,
            opacity: 0.75,
            fontFamily,
          }}
        >
          {hebrew ? <HebrewText>{location}</HebrewText> : config.location}
        </p>
      </div>
    </div>,
    fonts ? { ...size, fonts } : size
  )
}
