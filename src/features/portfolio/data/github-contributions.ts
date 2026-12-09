import "server-only"

import { unstable_cache } from "next/cache"

import { GITHUB_USERNAME } from "@/config/site"
import type { Activity } from "@/registry/components/contribution-graph"

type GitHubContributionsResponse = {
  contributions?: Activity[]
}

const getCachedGitHubContributions = unstable_cache(
  async (): Promise<Activity[]> => {
    const apiUrl = process.env.GITHUB_CONTRIBUTIONS_API_URL
    if (!apiUrl) {
      throw new Error("GITHUB_CONTRIBUTIONS_API_URL is not configured")
    }

    const res = await fetch(`${apiUrl}/v4/${GITHUB_USERNAME}?y=last`, {
      signal: AbortSignal.timeout(4_000),
    })

    if (!res.ok) {
      throw new Error(`GitHub contributions API responded with ${res.status}`)
    }

    const data = (await res.json()) as GitHubContributionsResponse
    if (!Array.isArray(data.contributions) || data.contributions.length === 0) {
      throw new Error("GitHub contributions API returned an empty payload")
    }

    return data.contributions
  },
  ["github-contributions", GITHUB_USERNAME],
  { revalidate: 86400 } // Cache for 1 day (86400 seconds)
)

export async function getGitHubContributions(): Promise<Activity[]> {
  try {
    return await getCachedGitHubContributions()
  } catch {
    return []
  }
}
