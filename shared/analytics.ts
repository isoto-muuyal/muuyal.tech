// Shared analytics definitions used by both the browser tracker and the server.

export const CLIENT_EVENT_TYPES = [
  "page_entered",
  "section_visited",
  "button_clicked",
  "resume_download",
  "github_click",
  "demo_click",
] as const;

export const SERVER_EVENT_TYPES = ["contact_submitted"] as const;

export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number];
export type ServerEventType = (typeof SERVER_EVENT_TYPES)[number];
export type AnalyticsEventType = ClientEventType | ServerEventType;

export type ClickEventType = "resume_download" | "github_click" | "demo_click";

export type ClickTarget = {
  /** Resolved href of the clicked link, if any. */
  href: string | null;
  /** Explicit `data-track` attribute: "resume" | "github" | "demo". */
  track: string | null;
  /** `data-testid`, aria-label or visible text of the element. */
  label: string;
};

/** Pages whose path starts with this prefix are reported as blog articles. */
export const BLOG_PATH_PREFIX = "/blog/";

const TRACK_ATTRIBUTE_MAP: Record<string, ClickEventType> = {
  resume: "resume_download",
  github: "github_click",
  demo: "demo_click",
};

function parseUrl(href: string): URL | null {
  try {
    return new URL(href, "http://localhost");
  } catch {
    return null;
  }
}

/**
 * Classifies a click into one of the important interaction types.
 * Precedence: explicit `data-track` attribute, then href/label heuristics.
 * Returns null for ordinary clicks.
 */
export function classifyClick(target: ClickTarget): ClickEventType | null {
  const explicit = target.track ? TRACK_ATTRIBUTE_MAP[target.track.trim().toLowerCase()] : undefined;
  if (explicit) {
    return explicit;
  }

  if (!target.href) {
    return null;
  }

  const url = parseUrl(target.href);
  if (!url) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (host === "github.com" || host.endsWith(".github.com")) {
    return "github_click";
  }

  const path = url.pathname.toLowerCase();
  if (/(resume|curriculum|(^|[^a-z])cv([^a-z]|$))/.test(path)) {
    return "resume_download";
  }

  const isExternal = /^https?:$/.test(url.protocol) && host !== "localhost";
  if (isExternal && /\b(demo|live)\b/i.test(target.label.replace(/[-_]/g, " "))) {
    return "demo_click";
  }

  return null;
}
