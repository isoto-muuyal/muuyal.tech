import { useEffect, useMemo, useRef } from "react";
import { useLocation } from "wouter";
import { classifyClick, type ClientEventType } from "@shared/analytics";

type AnalyticsPayload = {
  eventType: ClientEventType;
  pagePath: string;
  sectionId?: string;
  buttonId?: string;
  buttonLabel?: string;
  targetUrl?: string;
  referrer?: string;
  utmSource?: string;
};

type StoredSession = { id: string; lastSeen: number; landed: boolean };

const SESSION_KEY = "analytics_session";
const SESSION_IDLE_MS = 30 * 60 * 1000;

// Fallback when sessionStorage is unavailable (private mode, quota, disabled storage).
let memorySession: StoredSession | null = null;

function createSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Anonymous, per-tab visit identifier kept in sessionStorage (no cookies).
 * Rotates after 30 minutes of inactivity. `isNew` marks the first page view of a visit.
 */
function touchSession(): { id: string; isNew: boolean } {
  const now = Date.now();
  let stored: StoredSession | null = memorySession;

  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    stored = raw ? (JSON.parse(raw) as StoredSession) : stored;
  } catch {
    // Keep the in-memory session.
  }

  const expired = !stored || typeof stored.id !== "string" || now - stored.lastSeen > SESSION_IDLE_MS;
  const session: StoredSession = expired
    ? { id: createSessionId(), lastSeen: now, landed: false }
    : { ...(stored as StoredSession), lastSeen: now };
  const isNew = !session.landed;
  session.landed = true;
  memorySession = session;

  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage unavailable; memorySession keeps the visit consistent for this page load.
  }

  return { id: session.id, isNew };
}

function postAnalytics(event: AnalyticsPayload, sessionId: string) {
  const payload = JSON.stringify({ ...event, sessionId });

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon("/api/analytics", blob)) {
        return;
      }
    }

    void fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Analytics must never break the page.
  }
}

function getClickMetadata(element: HTMLElement) {
  const rawLabel =
    element.getAttribute("data-testid") ||
    element.getAttribute("aria-label") ||
    element.textContent ||
    element.id ||
    "";

  const compactLabel = rawLabel.replace(/\s+/g, " ").trim().slice(0, 200);

  return {
    buttonId: element.getAttribute("data-testid") || element.id || compactLabel,
    buttonLabel: compactLabel,
    href: element instanceof HTMLAnchorElement ? element.href : element.getAttribute("href"),
    track: element.closest("[data-track]")?.getAttribute("data-track") ?? null,
  };
}

function isAutomatedBrowser() {
  return typeof navigator !== "undefined" && navigator.webdriver === true;
}

export default function AnalyticsTracker() {
  const [location] = useLocation();
  const trackedSectionsRef = useRef<Set<string>>(new Set());
  const pagePath = useMemo(() => location || window.location.pathname, [location]);
  const disabled = pagePath.startsWith("/admin") || isAutomatedBrowser();

  useEffect(() => {
    if (disabled) {
      return;
    }
    trackedSectionsRef.current.clear();
    const session = touchSession();
    const utmSource = session.isNew ? new URLSearchParams(window.location.search).get("utm_source") || "" : "";
    postAnalytics(
      {
        eventType: "page_entered",
        pagePath,
        // Only the landing page view carries the source; later SPA navigations are internal.
        referrer: session.isNew ? document.referrer || "" : "",
        utmSource,
      },
      session.id,
    );
  }, [disabled, pagePath]);

  useEffect(() => {
    if (disabled) {
      return;
    }
    const sections = Array.from(document.querySelectorAll("section[id], div[id='home']"));
    if (sections.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }

          const sectionId = (entry.target as HTMLElement).id;
          if (!sectionId || trackedSectionsRef.current.has(sectionId)) {
            continue;
          }

          trackedSectionsRef.current.add(sectionId);
          postAnalytics({ eventType: "section_visited", pagePath, sectionId }, touchSession().id);
        }
      },
      { threshold: 0.45 },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [disabled, pagePath]);

  useEffect(() => {
    if (disabled) {
      return;
    }
    const clickHandler = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const clickable = target?.closest("button, a, [role='button']") as HTMLElement | null;
      if (!clickable) {
        return;
      }

      const { buttonId, buttonLabel, href, track } = getClickMetadata(clickable);
      const important = classifyClick({ href, track, label: `${buttonId} ${buttonLabel}` });
      postAnalytics(
        {
          eventType: important ?? "button_clicked",
          pagePath,
          buttonId,
          buttonLabel,
          targetUrl: href || "",
        },
        touchSession().id,
      );
    };

    document.addEventListener("click", clickHandler, true);
    return () => document.removeEventListener("click", clickHandler, true);
  }, [disabled, pagePath]);

  return null;
}
