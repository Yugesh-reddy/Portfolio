"use client"

import { useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"

import { Skeleton } from "@/components/ui/skeleton"

import type {
  TokscaleCompactPoint,
  TokscaleDailyBreakdownMap,
} from "../lib/tokscale-parser"

const TokensChart = dynamic(
  () => import("./tokens-chart").then((mod) => mod.TokensChart),
  {
    ssr: false,
    loading: () => <Skeleton className="aspect-2/1 w-full rounded-lg" />,
  }
)

export function LazyTokensChart({
  series,
}: {
  series: TokscaleCompactPoint[]
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [shouldRender, setShouldRender] = useState(false)
  const [breakdown, setBreakdown] = useState<TokscaleDailyBreakdownMap | null>(
    null
  )

  useEffect(() => {
    const node = containerRef.current
    if (!node || shouldRender) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        setShouldRender(true)
        observer.disconnect()
      },
      { rootMargin: "400px 0px" }
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [shouldRender])

  useEffect(() => {
    if (!shouldRender || breakdown !== null) return

    const controller = new AbortController()

    fetch("/api/stats/daily", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: unknown) => {
        if (payload && typeof payload === "object" && !Array.isArray(payload)) {
          setBreakdown(payload as TokscaleDailyBreakdownMap)
        }
      })
      .catch(() => {
        // Tooltip still displays date, tokens, and cost without the breakdown.
      })

    return () => controller.abort()
  }, [shouldRender, breakdown])

  return (
    <div ref={containerRef}>
      {shouldRender ? (
        <TokensChart series={series} breakdown={breakdown} />
      ) : (
        <Skeleton className="aspect-2/1 w-full rounded-lg" />
      )}
    </div>
  )
}
