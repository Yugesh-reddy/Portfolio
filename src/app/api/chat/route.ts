import { GoogleGenAI } from "@google/genai"

import { SITE_INFO } from "@/config/site"
import { createRedisCommand } from "@/lib/upstash"
import { parseChatRequest } from "@/features/evee/lib/chat-contract"
import { getPublicChatError } from "@/features/evee/lib/chat-errors"
import {
  EVEE_GENERATION_CONFIG,
  EVEE_MODEL,
} from "@/features/evee/lib/chat-model"
import {
  createMemoryRateLimiter,
  DAILY_GLOBAL_MAX_REQUESTS,
  DAILY_WINDOW_SECONDS,
  getAllowedChatOrigins,
  getClientIdentifier,
  getUtcDateKey,
  isAllowedChatRequest,
  MAX_CHAT_BODY_BYTES,
  PayloadTooLargeError,
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_WINDOW_SECONDS,
  readBoundedJsonBody,
  type RateLimitDecision,
} from "@/features/evee/lib/chat-security"
import { createEveeSystemPrompt } from "@/features/evee/prompts/system-prompt"

export const runtime = "nodejs"

const REQUEST_TIMEOUT_MS = 25_000
const RATE_LIMIT_SCRIPT = `
local ipCount = redis.call('INCR', KEYS[1])
if ipCount == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
local ipTtl = redis.call('TTL', KEYS[1])
if ipCount > tonumber(ARGV[2]) then
  return { 1, math.max(1, ipTtl) }
end

local dayCount = redis.call('INCR', KEYS[2])
if dayCount == 1 then
  redis.call('EXPIRE', KEYS[2], ARGV[3])
end
local dayTtl = redis.call('TTL', KEYS[2])
if dayCount > tonumber(ARGV[4]) then
  return { 2, math.max(1, dayTtl) }
end

return { 0, 0 }
`

const checkMemoryRateLimit = createMemoryRateLimiter()
let loggedMissingRedis = false
let cachedClient: { apiKey: string; ai: GoogleGenAI } | null = null

function getGenAIClient(apiKey: string) {
  if (cachedClient?.apiKey === apiKey) return cachedClient.ai
  const ai = new GoogleGenAI({ apiKey })
  cachedClient = { apiKey, ai }
  return ai
}

async function checkRateLimit(request: Request): Promise<RateLimitDecision> {
  const clientId = getClientIdentifier(request.headers)
  const command = createRedisCommand(1500)

  if (!command) {
    if (!loggedMissingRedis) {
      loggedMissingRedis = true
      console.error(
        "Upstash Redis is not configured for /api/chat; using per-instance fallback rate limiter."
      )
    }
    return checkMemoryRateLimit(clientId)
  }

  const ipKey = `portfolio:chat:rl:${clientId}`
  const dailyKey = `portfolio:chat:day:${getUtcDateKey()}`

  try {
    const result = await command([
      "EVAL",
      RATE_LIMIT_SCRIPT,
      2,
      ipKey,
      dailyKey,
      RATE_LIMIT_WINDOW_SECONDS,
      RATE_LIMIT_MAX_REQUESTS,
      DAILY_WINDOW_SECONDS,
      DAILY_GLOBAL_MAX_REQUESTS,
    ])
    if (!Array.isArray(result)) {
      return checkMemoryRateLimit(clientId)
    }

    const code = Number(result[0])
    const ttl = Math.max(1, Number(result[1]) || RATE_LIMIT_WINDOW_SECONDS)
    if (code === 1) {
      return { allowed: false, retryAfterSeconds: ttl, scope: "ip" }
    }
    if (code === 2) {
      return { allowed: false, retryAfterSeconds: ttl, scope: "daily" }
    }
    return { allowed: true }
  } catch {
    // Fall back to a bounded per-instance limiter if Redis is temporarily unreachable.
    return checkMemoryRateLimit(clientId)
  }
}

type GeminiStream = Awaited<
  ReturnType<GoogleGenAI["models"]["generateContentStream"]>
>

function jsonError(
  message: string,
  status: number,
  extraHeaders?: Record<string, string>
) {
  return Response.json(
    { error: message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...extraHeaders,
      },
    }
  )
}

async function findFirstTextChunk(stream: GeminiStream) {
  const iterator = stream[Symbol.asyncIterator]()

  while (true) {
    const result = await iterator.next()
    if (result.done) return null

    const text = result.value.text
    if (text) return { iterator, text }
  }
}

async function startGeminiStream(
  ai: GoogleGenAI,
  contents: Array<{
    role: "user" | "model"
    parts: Array<{ text: string }>
  }>,
  signal: AbortSignal,
  systemInstruction: string
) {
  const stream = await ai.models.generateContentStream({
    model: EVEE_MODEL,
    contents,
    config: {
      ...EVEE_GENERATION_CONFIG,
      abortSignal: signal,
      systemInstruction,
    },
  })
  const startedStream = await findFirstTextChunk(stream)

  if (!startedStream) throw new Error("Gemini returned an empty response.")
  return startedStream
}

export async function POST(request: Request) {
  const allowedOrigins = getAllowedChatOrigins(request.url, request.headers, [
    SITE_INFO.url,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ])

  if (
    !isAllowedChatRequest(request, {
      allowedOrigins,
      requireOrigin: process.env.VERCEL_ENV === "production",
    })
  ) {
    return jsonError("Cross-origin chat requests are not allowed.", 403)
  }

  let requestBody: unknown

  try {
    requestBody = await readBoundedJsonBody(request, MAX_CHAT_BODY_BYTES)
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return jsonError(
        "That request is too large. Start a new chat and try again.",
        413
      )
    }
    return jsonError("That question could not be processed.", 400)
  }

  const parsedRequest = parseChatRequest(requestBody)
  if (!parsedRequest.success) {
    return jsonError(
      "That conversation is invalid or too long. Start a new chat and try again.",
      400
    )
  }

  const apiKey =
    process.env.GEMINI_API_KEY ??
    process.env.GOOGLE_GENAI_API_KEY ??
    process.env.GOOGLE_API_KEY

  if (!apiKey?.trim()) {
    console.error("Evee chat is unavailable: no Gemini API key is configured.")
    return jsonError(
      "Evee is unavailable right now. Please try again later.",
      503
    )
  }

  const rateLimit = await checkRateLimit(request)
  if (!rateLimit.allowed) {
    const message =
      rateLimit.scope === "daily"
        ? "Evee has reached today's chat limit. Please try again tomorrow."
        : "You are sending messages too quickly. Please wait a bit and try again."
    return jsonError(message, 429, {
      "Retry-After": String(rateLimit.retryAfterSeconds),
    })
  }

  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  ])
  const contents = parsedRequest.data.messages.map((message) => ({
    role: message.role === "assistant" ? ("model" as const) : ("user" as const),
    parts: [{ text: message.content }],
  }))
  const systemInstruction = createEveeSystemPrompt(parsedRequest.data.messages)

  try {
    const ai = getGenAIClient(apiKey.trim())
    const { iterator, text: firstText } = await startGeminiStream(
      ai,
      contents,
      signal,
      systemInstruction
    )
    const encoder = new TextEncoder()

    const responseStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(firstText))
      },
      async pull(controller) {
        try {
          const result = await iterator.next()

          if (result.done) {
            controller.close()
            return
          }

          const chunk = result.value.text
          if (chunk) controller.enqueue(encoder.encode(chunk))
        } catch (error) {
          controller.error(error)
        }
      },
      async cancel() {
        await iterator.return?.(undefined)
      },
    })

    return new Response(responseStream, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("Evee chat request failed.", error)
    const publicError = getPublicChatError(error)
    return jsonError(publicError.message, publicError.status)
  }
}
