import { getTokscaleInsights } from "@/features/stats/lib/tokscale"
import {
  getActiveTokscaleSeries,
  toDailyBreakdown,
} from "@/features/stats/lib/tokscale-parser"

export async function GET() {
  const data = await getTokscaleInsights()

  if (!data) {
    return Response.json(
      { error: "Token breakdown is temporarily unavailable." },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      }
    )
  }

  const breakdown = toDailyBreakdown(getActiveTokscaleSeries(data.series))

  return Response.json(breakdown, {
    headers: {
      "Cache-Control":
        "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
