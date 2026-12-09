import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { DownloadIcon, ExternalLinkIcon, FileTextIcon } from "lucide-react"

import { RESUME_AVAILABLE, SHARE_IMAGES, X_HANDLE } from "@/config/site"
import { Button } from "@/components/ui/button"
import {
  PageHeading,
  PageHeadingDescription,
  PageHeadingTagline,
  PageHeadingTitle,
} from "@/components/page-heading"
import { PdfViewer } from "@/components/pdf-viewer"
import { DocShareMenu } from "@/features/doc/components/doc-share-menu"
import { USER } from "@/features/portfolio/data/user"

const title = "Resume"
const description = "Experience, projects, and education in a single PDF."

// The PDF lives in /public, so it is same-origin and the `download` attribute works.
const RESUME_FILE = "/resume.pdf"
const DOWNLOAD_NAME = `${USER.displayName.replace(/\s+/g, "-")}-Resume.pdf`

export const metadata: Metadata = {
  title,
  description,
  ...(RESUME_AVAILABLE ? {} : { robots: { index: false, follow: false } }),
  alternates: {
    canonical: "/resume",
  },
  openGraph: {
    url: "/resume",
    type: "website",
    images: [...SHARE_IMAGES],
  },
  twitter: {
    card: "summary_large_image",
    site: X_HANDLE,
    creator: X_HANDLE,
    images: [...SHARE_IMAGES],
  },
}

export default function ResumePage() {
  if (!RESUME_AVAILABLE) {
    notFound()
  }

  return (
    <div className="screen-line-bottom min-h-svh">
      <PageHeading>
        <PageHeadingTagline>Resume</PageHeadingTagline>
        <PageHeadingTitle>From ideas to impact.</PageHeadingTitle>
        <PageHeadingDescription>
          Experience, projects, and education as a PDF. Read it below or take a
          copy with you.
        </PageHeadingDescription>
      </PageHeading>

      <div className="screen-line-bottom flex items-center justify-between gap-2 p-2 pl-4">
        <span className="font-mono text-[0.8125rem] text-muted-foreground">
          resume.pdf
        </span>

        <div className="flex items-center gap-2">
          <Button
            className="h-7 gap-1.5 border-none px-2 text-[0.8125rem] active:scale-none"
            variant="secondary"
            size="sm"
            asChild
          >
            <a href={RESUME_FILE} download={DOWNLOAD_NAME}>
              <DownloadIcon />
              Download
            </a>
          </Button>

          <DocShareMenu title={`${USER.displayName} resume`} url="/resume" />
        </div>
      </div>

      <div className="p-2">
        <PdfViewer
          file={RESUME_FILE}
          fallback={
            <ResumeFallback>
              Unable to load the preview. Open the PDF in a new tab or download
              it.
            </ResumeFallback>
          }
        />
      </div>

      <div className="h-4" />
    </div>
  )
}

function ResumeFallback({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-line bg-muted px-6 py-12 text-center">
      <FileTextIcon className="size-8 text-muted-foreground" aria-hidden />

      <p className="max-w-xs text-sm text-balance text-muted-foreground">
        {children}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" asChild>
          <a href={RESUME_FILE} target="_blank" rel="noopener">
            <ExternalLinkIcon />
            Open PDF
          </a>
        </Button>

        <Button variant="outline" size="sm" asChild>
          <a href={RESUME_FILE} download={DOWNLOAD_NAME}>
            <DownloadIcon />
            Download
          </a>
        </Button>
      </div>
    </div>
  )
}
