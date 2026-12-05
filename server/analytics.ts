import fs from "fs";
import path from "path";
import { BLOG_PATH_PREFIX, type AnalyticsEventType } from "@shared/analytics";

const fsp = fs.promises;

export type AnalyticsEvent = {
  timestamp: string;
  eventType: AnalyticsEventType | string;
  sessionId: string;
  pagePath: string;
  sectionId: string;
  buttonId: string;
  buttonLabel: string;
  targetUrl: string;
  referrer: string;
  country: string;
};

export const CSV_HEADERS = [
  "timestamp",
  "event_type",
  "session_id",
  "page_path",
  "section_id",
  "button_id",
  "button_label",
  "target_url",
  "referrer",
  "country",
] as const;

/** Header written by the first version of the tracker (stored raw IPs and user agents). */
export const LEGACY_CSV_HEADERS = [
  "timestamp",
  "event_type",
  "page_path",
  "section_id",
  "button_id",
  "button_label",
  "ip_address",
  "location",
  "user_agent",
  "referrer",
] as const;

export const ALLOWED_RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof ALLOWED_RANGES)[number];

// ---------------------------------------------------------------------------
// CSV helpers
// ---------------------------------------------------------------------------

function csvEscape(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function toCsvRow(values: readonly string[]) {
  return values.map((value) => csvEscape(value || "")).join(",");
}

export function parseCsvLine(line: string) {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      values.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  values.push(current);
  return values;
}

function eventToRow(event: AnalyticsEvent) {
  return toCsvRow([
    event.timestamp,
    event.eventType,
    event.sessionId,
    event.pagePath,
    event.sectionId,
    event.buttonId,
    event.buttonLabel,
    event.targetUrl,
    event.referrer,
    event.country,
  ]);
}

function rowToEvent(row: string[]): AnalyticsEvent {
  return {
    timestamp: row[0] || "",
    eventType: row[1] || "",
    sessionId: row[2] || "",
    pagePath: row[3] || "",
    sectionId: row[4] || "",
    buttonId: row[5] || "",
    buttonLabel: row[6] || "",
    targetUrl: row[7] || "",
    referrer: row[8] || "",
    country: row[9] || "",
  };
}

// ---------------------------------------------------------------------------
// Privacy & bot filtering
// ---------------------------------------------------------------------------

const BOT_USER_AGENT_PATTERN = new RegExp(
  [
    "bot\\b", "bot/", "crawl", "spider", "slurp", "scrape", "preview", "fetcher",
    "facebookexternalhit", "embedly", "whatsapp", "headless", "phantomjs", "puppeteer",
    "playwright", "selenium", "lighthouse", "pagespeed", "gtmetrix", "pingdom", "uptime",
    "statuscake", "monitor", "curl/", "wget", "python-", "httpx", "aiohttp", "axios/",
    "node-fetch", "undici", "go-http-client", "java/", "okhttp", "apache-httpclient",
    "libwww", "semrush", "ahrefs", "mj12", "petalbot", "yandex", "baiduspider", "bytespider",
    "gptbot", "chatgpt", "claudebot", "anthropic", "perplexity", "ccbot", "applebot",
  ].join("|"),
  "i",
);

/** True for empty user agents and well-known crawlers, previewers, monitors and HTTP libraries. */
export function isBotUserAgent(userAgent: string | undefined | null) {
  const ua = (userAgent || "").trim();
  if (ua.length < 10) {
    return true;
  }
  return BOT_USER_AGENT_PATTERN.test(ua);
}

/** Reduces a referrer URL to its hostname. Returns "" for self-referrals or invalid values. */
export function normalizeReferrer(referrer: string, ownHost?: string) {
  if (!referrer) {
    return "";
  }
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    const self = (ownHost || "").toLowerCase().split(":")[0].replace(/^www\./, "");
    if (!host || host === self) {
      return "";
    }
    return host;
  } catch {
    return "";
  }
}

/** Builds the traffic source label: explicit utm_source wins over the referrer hostname. */
export function resolveSource(referrer: string, utmSource: string, ownHost?: string) {
  const utm = utmSource.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 64);
  if (utm) {
    return `utm:${utm}`;
  }
  return normalizeReferrer(referrer, ownHost);
}

/** Country-level location only (no city/region). */
export function getClientCountry(headers: Record<string, string | string[] | undefined>) {
  const raw =
    headers["x-vercel-ip-country"] ||
    headers["cloudfront-viewer-country"] ||
    headers["cf-ipcountry"] ||
    headers["x-country"] ||
    "";
  const country = String(raw).trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : "";
}

/** Strips query strings and fragments so URLs never carry personal data. */
export function sanitizePath(value: string) {
  const pathOnly = value.split(/[?#]/)[0] || "/";
  return pathOnly.startsWith("/") ? pathOnly.slice(0, 256) : `/${pathOnly.slice(0, 255)}`;
}

/** Keeps only origin + path of outbound links. */
export function sanitizeTargetUrl(value: string) {
  if (!value) {
    return "";
  }
  try {
    const url = new URL(value, "http://localhost");
    if (url.hostname === "localhost") {
      return sanitizePath(url.pathname);
    }
    return `${url.origin}${url.pathname}`.slice(0, 512);
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// File storage
// ---------------------------------------------------------------------------

export function getAnalyticsFilePath() {
  return process.env.ANALYTICS_CSV_PATH || path.resolve(process.cwd(), "data", "visits.csv");
}

/**
 * Converts a legacy CSV (raw IP, location, user agent) into the current format:
 * drops bot rows, discards IPs and user agents, keeps country only.
 */
export function migrateLegacyCsv(content: string) {
  const lines = content.split("\n").filter(Boolean);
  const migrated = lines.slice(1).flatMap((line) => {
    const row = parseCsvLine(line);
    const userAgent = row[8] || "";
    if (isBotUserAgent(userAgent)) {
      return [];
    }
    const location = row[7] || "";
    const lastLocationPart = location.split(",").pop()?.trim().toUpperCase() || "";
    return [
      eventToRow({
        timestamp: row[0] || "",
        eventType: row[1] || "",
        sessionId: "",
        pagePath: row[2] || "",
        sectionId: row[3] || "",
        buttonId: row[4] || "",
        buttonLabel: row[5] || "",
        targetUrl: "",
        referrer: normalizeReferrer(row[9] || ""),
        country: /^[A-Z]{2}$/.test(lastLocationPart) ? lastLocationPart : "",
      }),
    ];
  });

  return `${[CSV_HEADERS.join(","), ...migrated].join("\n")}\n`;
}

let ensurePromise: Promise<string> | null = null;
let ensuredPath = "";

async function initAnalyticsFile(filePath: string) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });

  let content: string;
  try {
    content = await fsp.readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    await fsp.writeFile(filePath, `${CSV_HEADERS.join(",")}\n`, "utf8");
    return filePath;
  }

  const header = content.split("\n", 1)[0]?.trim() || "";
  if (header === LEGACY_CSV_HEADERS.join(",")) {
    const tmpPath = `${filePath}.migrating`;
    await fsp.writeFile(tmpPath, migrateLegacyCsv(content), "utf8");
    await fsp.rename(tmpPath, filePath);
  } else if (header === "") {
    await fsp.writeFile(filePath, `${CSV_HEADERS.join(",")}\n`, "utf8");
  }

  return filePath;
}

/** Creates or migrates the CSV once per process (per file path). */
export function ensureAnalyticsFile() {
  const filePath = getAnalyticsFilePath();
  if (!ensurePromise || ensuredPath !== filePath) {
    ensuredPath = filePath;
    ensurePromise = initAnalyticsFile(filePath).catch((error: unknown) => {
      ensurePromise = null;
      throw error;
    });
  }
  return ensurePromise;
}

export async function appendAnalyticsEvent(event: AnalyticsEvent) {
  const filePath = await ensureAnalyticsFile();
  await fsp.appendFile(filePath, `${eventToRow(event)}\n`, "utf8");
}

export async function readAnalyticsEvents(): Promise<AnalyticsEvent[]> {
  const filePath = await ensureAnalyticsFile();
  const content = await fsp.readFile(filePath, "utf8");
  return content
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((line) => rowToEvent(parseCsvLine(line)));
}

export async function readAnalyticsCsv() {
  const filePath = await ensureAnalyticsFile();
  return fsp.readFile(filePath, "utf8");
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

export type CountRow = { label: string; count: number; sessions?: number };

export type AnalyticsSummary = {
  days: RangeDays;
  totals: {
    pageViews: number;
    sessions: number;
    pagesPerSession: number;
    resumeDownloads: number;
    githubClicks: number;
    demoClicks: number;
    contacts: number;
    contactRate: number;
  };
  topPages: CountRow[];
  topArticles: CountRow[];
  sources: CountRow[];
  githubTargets: CountRow[];
  demoTargets: CountRow[];
  recentSessions: { sessionId: string; startedAt: string; source: string; paths: string[] }[];
};

export function parseRangeDays(value: unknown): RangeDays {
  const parsed = Number(value);
  return (ALLOWED_RANGES as readonly number[]).includes(parsed) ? (parsed as RangeDays) : 30;
}

function topN(counts: Map<string, number>, limit: number, sessions?: Map<string, Set<string>>): CountRow[] {
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count, ...(sessions ? { sessions: sessions.get(label)?.size ?? 0 } : {}) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function increment(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

export function summarizeAnalytics(events: AnalyticsEvent[], days: RangeDays, now = new Date()): AnalyticsSummary {
  const since = now.getTime() - days * 24 * 60 * 60 * 1000;
  const inRange = events
    .filter((event) => {
      const time = Date.parse(event.timestamp);
      return Number.isFinite(time) && time >= since && time <= now.getTime();
    })
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const pageCounts = new Map<string, number>();
  const pageSessions = new Map<string, Set<string>>();
  const articleCounts = new Map<string, number>();
  const githubTargets = new Map<string, number>();
  const demoTargets = new Map<string, number>();
  const sessions = new Map<string, { startedAt: string; source: string; paths: string[] }>();
  let pageViews = 0;
  let resumeDownloads = 0;
  let contacts = 0;

  for (const event of inRange) {
    switch (event.eventType) {
      case "page_entered": {
        pageViews += 1;
        increment(pageCounts, event.pagePath);
        if (event.pagePath.startsWith(BLOG_PATH_PREFIX)) {
          increment(articleCounts, event.pagePath);
        }
        if (event.sessionId) {
          const visitors = pageSessions.get(event.pagePath) ?? new Set<string>();
          visitors.add(event.sessionId);
          pageSessions.set(event.pagePath, visitors);

          const session = sessions.get(event.sessionId) ?? {
            startedAt: event.timestamp,
            source: "",
            paths: [],
          };
          if (!session.source && event.referrer) {
            session.source = event.referrer;
          }
          if (session.paths[session.paths.length - 1] !== event.pagePath) {
            session.paths.push(event.pagePath);
          }
          sessions.set(event.sessionId, session);
        }
        break;
      }
      case "resume_download":
        resumeDownloads += 1;
        break;
      case "github_click":
        increment(githubTargets, event.targetUrl || event.buttonId || "unknown");
        break;
      case "demo_click":
        increment(demoTargets, event.targetUrl || event.buttonId || "unknown");
        break;
      case "contact_submitted":
        contacts += 1;
        break;
      default:
        break;
    }
  }

  const sourceCounts = new Map<string, number>();
  for (const session of Array.from(sessions.values())) {
    increment(sourceCounts, session.source || "direct");
  }

  const sessionCount = sessions.size;
  const sum = (map: Map<string, number>) => Array.from(map.values()).reduce((total, value) => total + value, 0);

  return {
    days,
    totals: {
      pageViews,
      sessions: sessionCount,
      pagesPerSession: sessionCount ? Math.round((pageViews / sessionCount) * 10) / 10 : 0,
      resumeDownloads,
      githubClicks: sum(githubTargets),
      demoClicks: sum(demoTargets),
      contacts,
      contactRate: sessionCount ? Math.round((contacts / sessionCount) * 1000) / 10 : 0,
    },
    topPages: topN(pageCounts, 15, pageSessions),
    topArticles: topN(articleCounts, 15, pageSessions),
    sources: topN(sourceCounts, 15),
    githubTargets: topN(githubTargets, 10),
    demoTargets: topN(demoTargets, 10),
    recentSessions: Array.from(sessions.entries())
      .map(([sessionId, session]) => ({ sessionId, ...session }))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 20),
  };
}

// ---------------------------------------------------------------------------
// Dashboard rendering
// ---------------------------------------------------------------------------

export function htmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderTable(title: string, rows: CountRow[], countLabel: string, showSessions = false) {
  const body = rows.length
    ? rows
        .map(
          (row) =>
            `<tr><td class="label">${htmlEscape(row.label)}</td><td class="num">${row.count}</td>${
              showSessions ? `<td class="num">${row.sessions ?? 0}</td>` : ""
            }</tr>`,
        )
        .join("")
    : `<tr><td colspan="${showSessions ? 3 : 2}" class="empty">No data in this range</td></tr>`;

  return `
    <section class="card">
      <h2>${htmlEscape(title)}</h2>
      <table>
        <thead><tr><th>Item</th><th class="num">${htmlEscape(countLabel)}</th>${
          showSessions ? '<th class="num">Visitors</th>' : ""
        }</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </section>`;
}

export function renderAdminHtml(summary: AnalyticsSummary) {
  const { totals } = summary;
  const rangeLinks = ALLOWED_RANGES.map(
    (days) =>
      `<a href="/admin?days=${days}" class="${days === summary.days ? "active" : ""}">${days} days</a>`,
  ).join("");

  const stats: [string, string][] = [
    ["Page views", String(totals.pageViews)],
    ["Sessions", String(totals.sessions)],
    ["Pages / session", String(totals.pagesPerSession)],
    ["Resume downloads", String(totals.resumeDownloads)],
    ["GitHub clicks", String(totals.githubClicks)],
    ["Demo clicks", String(totals.demoClicks)],
    ["Contact submissions", String(totals.contacts)],
    ["Contact rate", `${totals.contactRate}%`],
  ];

  const statCards = stats
    .map(([label, value]) => `<div class="stat"><span>${htmlEscape(label)}</span><strong>${htmlEscape(value)}</strong></div>`)
    .join("");

  const sessionRows = summary.recentSessions.length
    ? summary.recentSessions
        .map(
          (session) => `
          <li>
            <div class="meta">${htmlEscape(session.startedAt.slice(0, 16).replace("T", " "))} UTC · ${htmlEscape(
              session.source || "direct",
            )} · ${session.paths.length} page${session.paths.length === 1 ? "" : "s"}</div>
            <div class="path">${session.paths.map(htmlEscape).join(" → ")}</div>
          </li>`,
        )
        .join("")
    : '<li class="empty">No sessions in this range</li>';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>Analytics</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 16px; color: #0f172a; background: #f8fafc; }
      main { max-width: 1100px; margin: 0 auto; }
      header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 16px; }
      h1 { margin: 0; font-size: 1.5rem; }
      h2 { margin: 0 0 12px; font-size: 1rem; }
      a { color: #0f766e; }
      .tabs { display: flex; gap: 4px; border-bottom: 1px solid #e2e8f0; margin: -16px -16px 16px; padding: 0 16px; background: #fff; overflow-x: auto; }
      .tabs a { padding: 12px 14px; text-decoration: none; color: #475569; border-bottom: 2px solid transparent; white-space: nowrap; font-size: 0.9rem; }
      .tabs a.active { color: #0f766e; border-bottom-color: #0f766e; font-weight: 600; }
      header nav { display: flex; gap: 8px; flex-wrap: wrap; }
      header nav a { padding: 6px 12px; border: 1px solid #cbd5e1; border-radius: 999px; text-decoration: none; background: #fff; font-size: 0.875rem; }
      header nav a.active { background: #0f766e; color: #fff; border-color: #0f766e; }
      .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 16px; }
      .stat, .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; }
      .stat span { display: block; font-size: 0.8rem; color: #475569; }
      .stat strong { font-size: 1.5rem; }
      .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; margin-bottom: 16px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
      th, td { padding: 6px 4px; border-bottom: 1px solid #f1f5f9; text-align: left; }
      th { color: #475569; font-weight: 600; }
      .num { text-align: right; white-space: nowrap; }
      .label { word-break: break-all; }
      .empty { color: #94a3b8; }
      ul.sessions { list-style: none; margin: 0; padding: 0; }
      ul.sessions li { padding: 8px 0; border-bottom: 1px solid #f1f5f9; font-size: 0.875rem; }
      .meta { color: #475569; font-size: 0.8rem; }
      .path { word-break: break-word; }
      footer { font-size: 0.8rem; color: #64748b; }
    </style>
  </head>
  <body>
    <main>
      <nav class="tabs" aria-label="Admin sections">
        <a href="/admin" class="active" aria-current="page">Analytics</a>
        <a href="/admin/content">Front page</a>
        <a href="/admin/translations">Translations</a>
      </nav>
      <header>
        <h1>Analytics</h1>
        <nav>${rangeLinks}</nav>
      </header>
      <div class="stats">${statCards}</div>
      <div class="grid">
        ${renderTable("Top pages", summary.topPages, "Views", true)}
        ${renderTable("Top blog articles", summary.topArticles, "Views", true)}
        ${renderTable("Traffic sources (sessions)", summary.sources, "Sessions")}
        ${renderTable("GitHub clicks", summary.githubTargets, "Clicks")}
        ${renderTable("Demo clicks", summary.demoTargets, "Clicks")}
      </div>
      <section class="card">
        <h2>Recent sessions</h2>
        <ul class="sessions">${sessionRows}</ul>
      </section>
      <footer><p>Bots excluded. No IP addresses stored. <a href="/admin/export">Download CSV</a></p></footer>
    </main>
  </body>
</html>`;
}
