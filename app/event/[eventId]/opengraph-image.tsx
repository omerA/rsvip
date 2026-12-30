import { ImageResponse } from "next/og"
import sharp from "sharp"
import { getEventConfig } from "@/lib/store"
import { formatEventDate } from "@/lib/date-utils"

export const runtime = "nodejs"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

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

export default async function Image({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params
  const config = await getEventConfig(eventId)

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
  const formattedDate = formatEventDate(config.date, "en", config.timezone)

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
            letterSpacing: 8,
            textTransform: "uppercase",
            opacity: 0.85,
            margin: 0,
            marginBottom: 20,
            fontFamily: "serif",
          }}
        >
          You are invited
        </p>
        <h1
          style={{
            fontSize: 80,
            fontWeight: 700,
            lineHeight: 1.1,
            margin: 0,
            marginBottom: 28,
            fontFamily: "serif",
          }}
        >
          {config.name}
        </h1>
        <p
          style={{
            fontSize: 28,
            margin: 0,
            marginBottom: 12,
            opacity: 0.9,
            fontFamily: "serif",
          }}
        >
          {formattedDate}
        </p>
        <p
          style={{
            fontSize: 24,
            margin: 0,
            opacity: 0.75,
            fontFamily: "serif",
          }}
        >
          {config.location}
        </p>
      </div>
    </div>,
    size
  )
}
