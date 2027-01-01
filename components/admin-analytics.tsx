"use client"

import { useCallback, useEffect, useState } from "react"
import { BarChart3, Clock, RefreshCw } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { EventPage, Guest } from "@/lib/store"
import type { UnfinishedRsvp } from "@/lib/rsvp-progress"
import { analyzeRsvps } from "@/lib/rsvp-analytics"

interface UnfinishedData {
  unfinished: UnfinishedRsvp[]
  history: {
    status: "available" | "unavailable" | "not-configured" | "multiple-events"
    earliest: string | null
  }
}

function formatTime(value: string | null, timezone: string) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: timezone,
      timeZoneName: "short",
    }).format(date)
  } catch {
    return date.toLocaleString("en-US")
  }
}

export function AdminAnalytics({
  eventId,
  guests,
  pages,
  timezone = "UTC",
}: {
  eventId: string
  guests: Guest[]
  pages: EventPage[]
  timezone?: string
}) {
  const data = analyzeRsvps(guests, pages)
  const cards: { label: string; value: number; note?: string; emphasis?: boolean }[] = [
    { label: "Total guests", value: data.totals.total, note: "People attending", emphasis: true },
    { label: "Attending responses", value: data.attending, note: "of " + data.totalResponses + " submitted responses" },
    { label: "Adults", value: data.totals.adults },
    { label: "Children", value: data.totals.children },
    { label: "Babies", value: data.totals.babies },
  ].filter((_, i) => i === 1 || data.countQuestions.length > 0)

  if (data.declined > 0) cards.push({ label: "Declined", value: data.declined, note: "Responses" })
  if (data.maybe > 0) cards.push({ label: "Maybe", value: data.maybe, note: "Responses" })

  const wordingQuestions = data.countQuestions.filter(
    (q) =>
      /coming with you|additional|plus.one|bringing/i.test(q.label) &&
      /סך הכל|סה״כ|סה"כ/.test(q.labelTranslations?.he ?? "")
  )

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section aria-label="RSVP analytics" className="flex flex-col gap-3">
        <div
          className={
            "grid grid-cols-2 gap-3 sm:grid-cols-3 " + (cards.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4")
          }
        >
          {cards.map((card, index) => (
            <Card
              key={card.label}
              data-testid="analytics-stat"
              className={
                "min-w-0 gap-0 border-0 py-4 shadow-sm " +
                (card.emphasis ? "bg-primary text-primary-foreground " : "") +
                (index === cards.length - 1 && cards.length % 2 === 1 ? "col-span-2 sm:col-span-1" : "")
              }
            >
              <CardContent className="flex flex-col gap-1 px-4 sm:px-5">
                <p
                  className={
                    "text-xs font-medium uppercase tracking-wider " +
                    (card.emphasis ? "text-primary-foreground/85" : "text-muted-foreground")
                  }
                >
                  {card.label}
                </p>
                <p className="text-3xl font-bold tabular-nums">{card.value}</p>
                {card.note && (
                  <p className={"text-xs " + (card.emphasis ? "text-primary-foreground/85" : "text-muted-foreground")}>
                    {card.note}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
        {data.countQuestions.length > 0 && (
          <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
            <p>
              Total guests is the sum of adults, children, and babies entered in attending responses. No one is added
              automatically.
            </p>
            {wordingQuestions.map((q) => (
              <p key={q.id}>
                Note: the English question asks “{q.label}”, while the Hebrew question asks how many of you will be
                there in total (
                <bdi dir="rtl" lang="he">
                  {q.labelTranslations?.he}
                </bdi>
                ), including the respondent. Guests may have counted differently depending on the language.
              </p>
            ))}
            {data.missingCounts > 0 && (
              <p>
                {data.missingCounts} attending {data.missingCounts === 1 ? "response has" : "responses have"} no guest
                count and {data.missingCounts === 1 ? "is" : "are"} counted as 0 guests.
              </p>
            )}
          </div>
        )}
        {data.unknown > 0 && (
          <p className="text-xs text-muted-foreground">
            {data.unknown} submitted {data.unknown === 1 ? "response has" : "responses have"} no recognized attendance
            answer and {data.unknown === 1 ? "is" : "are"} excluded from attending totals.
          </p>
        )}
        {data.repeatedPhones > 0 && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-foreground">
            {data.repeatedPhones} phone {data.repeatedPhones === 1 ? "number appears" : "numbers appear"} in more than
            one submitted response under different formats. All of those responses are included; check the guest list
            for possible duplicates.
          </p>
        )}
      </section>

      {data.breakdowns.length > 0 && (
        <section aria-label="Response breakdowns" className="grid min-w-0 gap-6 lg:grid-cols-2">
          {data.breakdowns.map((b) => (
            <Card key={b.id} className="min-w-0 gap-4 border-0 shadow-sm" data-testid="analytics-breakdown">
              <CardHeader className="px-4 sm:px-6">
                <CardTitle className="flex items-start gap-2 text-lg text-foreground">
                  <BarChart3 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 break-words">{b.label}</span>
                </CardTitle>
                <CardDescription>
                  Attending responses only{b.multiple ? " · Multiple selections allowed" : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4 sm:px-6">
                <table className="w-full table-fixed text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th scope="col" className="pb-2 pr-2 text-left font-medium">
                        Option
                      </th>
                      <th scope="col" className="w-20 pb-2 text-right font-medium">
                        Responses
                      </th>
                      {data.countQuestions.length > 0 && (
                        <th scope="col" className="w-28 pb-2 pl-2 text-right font-medium">
                          People in those responses
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row) => (
                      <tr key={row.option} className="border-b last:border-0">
                        <th scope="row" className="py-3 pr-2 text-left font-normal">
                          <span className="block break-words">{row.option}</span>
                          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: (data.attending ? (row.responses / data.attending) * 100 : 0) + "%" }}
                            />
                          </span>
                        </th>
                        <td className="py-3 text-right font-semibold tabular-nums">{row.responses}</td>
                        {data.countQuestions.length > 0 && (
                          <td className="py-3 pl-2 text-right tabular-nums text-muted-foreground">{row.people}</td>
                        )}
                      </tr>
                    ))}
                    {b.unanswered > 0 && (
                      <tr>
                        <th scope="row" className="py-3 pr-2 text-left font-normal text-muted-foreground">
                          No answer
                        </th>
                        <td className="py-3 text-right tabular-nums text-muted-foreground">{b.unanswered}</td>
                        {data.countQuestions.length > 0 && <td />}
                      </tr>
                    )}
                  </tbody>
                </table>
                {data.countQuestions.length > 0 && (
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    {b.dietary
                      ? "“People in those responses” counts everyone in the responding groups. The form doesn't say which individuals have each dietary preference."
                      : "“People in those responses” counts all guests entered by the respondents who selected that option."}
                    {b.multiple ? " A response selecting several options is counted once under each option." : ""}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      <UnfinishedRsvps key={eventId} eventId={eventId} guests={guests} timezone={timezone} />
    </div>
  )
}

function UnfinishedRsvps({ eventId, guests, timezone }: { eventId: string; guests: Guest[]; timezone: string }) {
  const [data, setData] = useState<UnfinishedData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [refresh, setRefresh] = useState(0)

  const retry = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError(false)
      try {
        const res = await fetch("/api/admin/unfinished?eventId=" + encodeURIComponent(eventId), {
          signal: controller.signal,
          cache: "no-store",
        })
        if (!res.ok) throw new Error("Unable to load")
        const result = (await res.json()) as UnfinishedData
        if (!controller.signal.aborted) setData(result)
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [eventId, guests, refresh])

  return (
    <Card className="min-w-0 gap-4 border-0 shadow-sm" data-testid="unfinished-rsvps">
      <CardHeader className="flex flex-row items-start justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 flex-col gap-1.5">
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg text-foreground">
            <Clock className="h-5 w-5 text-primary" />
            Unfinished RSVPs
            {data && !error && <Badge variant="secondary">{data.unfinished.length}</Badge>}
          </CardTitle>
          <CardDescription>
            Verified their phone number but haven’t submitted a response. Some may still be filling out the form.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={retry} disabled={loading} aria-label="Refresh unfinished RSVPs">
          <RefreshCw className={"h-4 w-4 " + (loading ? "animate-spin" : "")} />
        </Button>
      </CardHeader>
      <CardContent className="px-4 sm:px-6">
        {error ? (
          <p className="py-4 text-sm text-destructive">Unable to load unfinished RSVPs. Please try again.</p>
        ) : !data ? (
          <p className="py-4 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            {data.unfinished.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No unfinished RSVPs found.</p>
            ) : (
              <ul className="divide-y">
                {data.unfinished.map((item) => (
                  <li
                    key={item.id}
                    className="grid grid-cols-1 gap-1 py-3 text-sm sm:grid-cols-3 sm:items-center sm:gap-4"
                  >
                    <div className="flex items-center justify-between gap-2 sm:block">
                      <span dir="ltr" className="font-mono text-foreground">
                        {item.phone}
                      </span>
                      {item.source === "twilio" && (
                        <Badge variant="outline" className="sm:ml-2">
                          Twilio history
                        </Badge>
                      )}
                    </div>
                    <div className="break-words text-muted-foreground">
                      {item.source === "app" && item.lastStep !== null ? (
                        <>
                          Furthest step: {item.lastStep} of {item.totalSteps}
                          {item.lastPageTitle ? " · " + item.lastPageTitle : ""}
                        </>
                      ) : (
                        "Step not recorded"
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground sm:text-right">
                      <div>
                        {item.source === "app" && !item.verificationRecorded ? "Tracked since: " : "Verified: "}
                        {formatTime(item.verifiedAt, timezone)}
                      </div>
                      {item.lastActiveAt && item.lastActiveAt !== item.verifiedAt && (
                        <div>Last activity: {formatTime(item.lastActiveAt, timezone)}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 space-y-1 border-t pt-3 text-xs leading-relaxed text-muted-foreground">
              <p>The step reached is recorded only for visits since progress tracking was added.</p>
              {data.history.status === "available" ? (
                <p>
                  Earlier verifications come from the history currently available in Twilio
                  {data.history.earliest
                    ? " (earliest available: " + formatTime(data.history.earliest, timezone) + ")"
                    : ""}
                  . Older verifications may no longer be available.
                </p>
              ) : data.history.status === "multiple-events" ? (
                <p>Earlier Twilio verifications aren’t shown because they can’t be assigned to a specific event.</p>
              ) : data.history.status === "unavailable" ? (
                <p>
                  Earlier Twilio verifications couldn’t be loaded right now. Only records saved by this app are shown.
                </p>
              ) : (
                <p>Earlier verification history isn’t available. Only records saved by this app are shown.</p>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
