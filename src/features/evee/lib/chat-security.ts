export const MAX_CHAT_BODY_BYTES = 64 * 1024

export const RATE_LIMIT_MAX_REQUESTS = 20
export const RATE_LIMIT_WINDOW_SECONDS = 600
export const DAILY_GLOBAL_MAX_REQUESTS = 500
export const DAILY_FALLBACK_MAX_REQUESTS = 100
export const DAILY_WINDOW_SECONDS = 86_400

const MAX_FALLBACK_BUCKETS = 1_000

type WindowBucket = {
  count: number
  resetAt: number
}

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; scope: "ip" | "daily" }

export function getClientIdentifier(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim()
  if (realIp) return realIp

  const forwarded = headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first
  }

  return "anonymous"
}

export function getUtcDateKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10)
}

function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

export function getAllowedChatOrigins(
  requestUrl: string,
  headers: Headers,
  configuredUrls: Array<string | undefined> = []
): Set<string> {
  const allowed = new Set<string>()

  const requestOrigin = normalizeOrigin(requestUrl)
  if (requestOrigin) allowed.add(requestOrigin)

  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim()
  const host = forwardedHost || headers.get("host")?.trim()
  if (host) {
    const forwardedProto = headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
    const protocol =
      forwardedProto || (requestOrigin?.startsWith("http:") ? "http" : "https")
    const hostOrigin = normalizeOrigin(`${protocol}://${host}`)
    if (hostOrigin) allowed.add(hostOrigin)
  }

  for (const raw of configuredUrls) {
    if (!raw) continue
    const candidate = raw.includes("://") ? raw : `https://${raw}`
    const origin = normalizeOrigin(candidate)
    if (origin) allowed.add(origin)
  }

  return allowed
}

export function isAllowedChatRequest(
  request: Request,
  options: {
    allowedOrigins: Set<string>
    requireOrigin?: boolean
  }
): boolean {
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase()
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false
  }

  const originHeader = request.headers.get("origin")?.trim()
  if (originHeader) {
    const normalized = normalizeOrigin(originHeader)
    return normalized !== null && options.allowedOrigins.has(normalized)
  }

  if (options.requireOrigin) {
    return fetchSite === "same-origin"
  }

  return true
}

export class PayloadTooLargeError extends Error {
  constructor() {
    super("Request payload exceeded maximum allowed size.")
    this.name = "PayloadTooLargeError"
  }
}

export async function readBoundedJsonBody(
  request: Request,
  maxBytes = MAX_CHAT_BODY_BYTES
): Promise<unknown> {
  const contentLengthHeader = request.headers.get("content-length")
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader)
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new PayloadTooLargeError()
    }
  }

  if (!request.body) {
    const text = await request.text()
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      throw new PayloadTooLargeError()
    }
    return JSON.parse(text)
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue

      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new PayloadTooLargeError()
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const combined = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }

  const text = new TextDecoder().decode(combined)
  return JSON.parse(text)
}

export function createMemoryRateLimiter(options?: {
  ipMax?: number
  ipWindowMs?: number
  dailyMax?: number
  dailyWindowMs?: number
}) {
  const ipMax = options?.ipMax ?? RATE_LIMIT_MAX_REQUESTS
  const ipWindowMs = options?.ipWindowMs ?? RATE_LIMIT_WINDOW_SECONDS * 1000
  const dailyMax = options?.dailyMax ?? DAILY_FALLBACK_MAX_REQUESTS
  const dailyWindowMs = options?.dailyWindowMs ?? DAILY_WINDOW_SECONDS * 1000

  const ipBuckets = new Map<string, WindowBucket>()
  let dailyBucket: { key: string; count: number; resetAt: number } | null = null

  function pruneExpired(now: number) {
    if (ipBuckets.size < MAX_FALLBACK_BUCKETS) return
    for (const [key, bucket] of ipBuckets) {
      if (bucket.resetAt <= now) {
        ipBuckets.delete(key)
      }
    }
    if (ipBuckets.size >= MAX_FALLBACK_BUCKETS) {
      const oldestKey = ipBuckets.keys().next().value
      if (oldestKey !== undefined) ipBuckets.delete(oldestKey)
    }
  }

  return function check(clientId: string, now = Date.now()): RateLimitDecision {
    pruneExpired(now)

    const existingIp = ipBuckets.get(clientId)
    let ipBucket: WindowBucket
    if (!existingIp || existingIp.resetAt <= now) {
      ipBucket = { count: 1, resetAt: now + ipWindowMs }
      ipBuckets.set(clientId, ipBucket)
    } else {
      ipBucket = existingIp
      ipBucket.count += 1
    }

    if (ipBucket.count > ipMax) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((ipBucket.resetAt - now) / 1000)
        ),
        scope: "ip",
      }
    }

    const dayKey = getUtcDateKey(now)
    if (
      !dailyBucket ||
      dailyBucket.key !== dayKey ||
      dailyBucket.resetAt <= now
    ) {
      dailyBucket = { key: dayKey, count: 1, resetAt: now + dailyWindowMs }
    } else {
      dailyBucket.count += 1
    }

    if (dailyBucket.count > dailyMax) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((dailyBucket.resetAt - now) / 1000)
        ),
        scope: "daily",
      }
    }

    return { allowed: true }
  }
}
