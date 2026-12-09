import type { Metadata } from "next"
import type { ProfilePage as PageSchema, WithContext } from "schema-dts"

import { SITE_INFO } from "@/config/site"
import { Reveal } from "@/components/motion/reveal"
import { SeparatorHatch as Separator } from "@/components/separator-hatch"
import { About } from "@/features/portfolio/components/about"
import { AboutThisSite } from "@/features/portfolio/components/about-this-site"
import { Blog } from "@/features/portfolio/components/blog"
import { Bookmarks } from "@/features/portfolio/components/bookmarks"
import { Certifications } from "@/features/portfolio/components/certifications"
import { Education } from "@/features/portfolio/components/education"
import { Experiences } from "@/features/portfolio/components/experiences"
import { GitHubContributions } from "@/features/portfolio/components/github-contributions"
import { IntroSection } from "@/features/portfolio/components/intro/intro-section"
import { Overview } from "@/features/portfolio/components/overview"
import { Projects } from "@/features/portfolio/components/projects"
import { SocialLinks } from "@/features/portfolio/components/social-links"
import { Stats } from "@/features/portfolio/components/stats"
import { TechStack } from "@/features/portfolio/components/tech-stack"
import { EDUCATION } from "@/features/portfolio/data/education"
import { SOCIAL_LINKS } from "@/features/portfolio/data/social-links"
import { USER } from "@/features/portfolio/data/user"

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
}

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(getPageJsonLd()).replace(/</g, "\\u003c"),
        }}
      />

      <div className="mx-auto md:max-w-3xl [&_[id]]:scroll-mt-22">
        <IntroSection />
        <Separator />

        <Reveal delay={0.12}>
          <Overview />
        </Reveal>
        <Reveal delay={0.18}>
          <SocialLinks />
        </Reveal>
        <Separator />

        <Reveal>
          <About />
        </Reveal>

        <Reveal>
          <GitHubContributions />
        </Reveal>
        <Separator />

        <Reveal>
          <TechStack />
        </Reveal>
      </div>

      <div className="mx-auto md:max-w-3xl [&_[id]]:scroll-mt-22">
        <Separator />

        <Reveal>
          <Experiences />
        </Reveal>
        <Separator />

        <Reveal>
          <Projects />
        </Reveal>
        <Separator />

        <Reveal>
          <Education />
        </Reveal>
        <Separator />

        <Reveal>
          <Certifications />
        </Reveal>
        <Separator />

        <Reveal>
          <Blog />
        </Reveal>
        <Separator />

        <Reveal>
          <Bookmarks />
        </Reveal>
        <Separator />

        <Reveal>
          <Stats />
        </Reveal>
        <AboutThisSite />
      </div>
    </>
  )
}

function getPageJsonLd(): WithContext<PageSchema> {
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    dateCreated: new Date(USER.dateCreated).toISOString(),
    dateModified: new Date().toISOString(),
    mainEntity: {
      "@type": "Person",
      name: USER.displayName,
      identifier: USER.username,
      url: SITE_INFO.url,
      jobTitle: USER.jobTitle,
      description: USER.bio,
      image: new URL(USER.avatar, SITE_INFO.url).href,
      sameAs: SOCIAL_LINKS.map((link) => link.href),
      alumniOf: EDUCATION.map((item) => ({
        "@type": "CollegeOrUniversity",
        name: item.institution,
        sameAs: item.institutionUrl,
      })),
    },
  }
}
