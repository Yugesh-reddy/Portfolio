import type { NavItem } from "@/types/nav"
import { USER } from "@/features/portfolio/data/user"

const DEFAULT_SITE_URL = "https://yugeshsappidi.me"
const VERCEL_PRODUCTION_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : undefined

export const RESUME_AVAILABLE = false

export const SITE_INFO = {
  name: USER.displayName,
  url:
    process.env.NEXT_PUBLIC_APP_URL ||
    VERCEL_PRODUCTION_URL ||
    DEFAULT_SITE_URL,
  ogImage: USER.ogImage,
  ogImageLight: USER.ogImageLight,
  description: USER.bio,
  keywords: USER.keywords,
}

/** Single og:image. Extra tags get stacked as a gallery in iMessage. */
export const SHARE_IMAGES = [
  {
    url: USER.ogImage,
    width: 1200,
    height: 630,
    alt: USER.displayName,
  },
] as const

export const META_THEME_COLORS = {
  light: "#ffffff",
  dark: "#09090b",
}

export const MAIN_NAV: NavItem[] = [
  {
    title: "Blog",
    href: "/blog",
  },
  ...(RESUME_AVAILABLE
    ? [
        {
          title: "Resume",
          href: "/resume",
        },
      ]
    : []),
]

export const MOBILE_NAV: NavItem[] = [
  {
    title: "Home",
    href: "/",
  },
  ...MAIN_NAV,
]

export const X_HANDLE = "@Yugeshsapp"
export const GITHUB_USERNAME = "yugesh-reddy"
export const SOURCE_CODE_GITHUB_REPO = "Yugesh-reddy/Portfolio"
export const SOURCE_CODE_GITHUB_URL =
  "https://github.com/Yugesh-reddy/Portfolio"

export const UTM_PARAMS = {
  utm_source: "yugesh-portfolio",
}
