import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import {
  CSV_HEADERS,
  LEGACY_CSV_HEADERS,
  appendAnalyticsEvent,
  getClientCountry,
  isBotUserAgent,
  migrateLegacyCsv,
  normalizeReferrer,
  parseRangeDays,
  readAnalyticsEvents,
  renderAdminHtml,
  resolveSource,
  sanitizePath,
  sanitizeTargetUrl,
  summarizeAnalytics,
  type AnalyticsEvent,
} from "./analytics";

const CHROME_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const NOW = new Date("2026-06-30T12:00:00.000Z");

function event(overrides: Partial<AnalyticsEvent>): AnalyticsEvent {
  return {
    timestamp: "2026-06-29T10:00:00.000Z",
    eventType: "page_entered",
    sessionId: "",
    pagePath: "/",
    sectionId: "",
    buttonId: "",
    buttonLabel: "",
    targetUrl: "",
    referrer: "",
    country: "",
    ...overrides,
  };
}

describe("isBotUserAgent", () => {
  it("flags crawlers, tools and empty agents", () => {
    for (const ua of [
      "",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0)",
      "facebookexternalhit/1.1",
      "curl/8.4.0",
      "python-requests/2.31",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.0)",
    ]) {
      assert.equal(isBotUserAgent(ua), true, ua);
    }
  });

  it("allows regular browsers", () => {
    assert.equal(isBotUserAgent(CHROME_UA), false);
    assert.equal(
      isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"),
      false,
    );
  });
});

describe("privacy helpers", () => {
  it("reduces referrers to hostnames and drops self-referrals", () => {
    assert.equal(normalizeReferrer("https://www.google.com/search?q=secret"), "google.com");
    assert.equal(normalizeReferrer("https://example.dev/blog/x", "example.dev:443"), "");
    assert.equal(normalizeReferrer("not a url"), "");
  });

  it("prefers utm_source over referrer", () => {
    assert.equal(resolveSource("https://t.co/abc", "Newsletter"), "utm:newsletter");
    assert.equal(resolveSource("https://t.co/abc", ""), "t.co");
  });

  it("strips query strings and fragments", () => {
    assert.equal(sanitizePath("/blog/post?email=a@b.com#top"), "/blog/post");
    assert.equal(sanitizeTargetUrl("https://github.com/u/r?token=x#readme"), "https://github.com/u/r");
    assert.equal(sanitizeTargetUrl("/resume.pdf?x=1"), "/resume.pdf");
  });

  it("keeps country only", () => {
    assert.equal(getClientCountry({ "cf-ipcountry": "mx" }), "MX");
    assert.equal(getClientCountry({ "x-vercel-ip-city": "Chihuahua" }), "");
    assert.equal(getClientCountry({ "x-country": "XX-1" }), "");
  });
});

describe("parseRangeDays", () => {
  it("accepts 7/30/90 and defaults to 30", () => {
    assert.equal(parseRangeDays("7"), 7);
    assert.equal(parseRangeDays("90"), 90);
    assert.equal(parseRangeDays("365"), 30);
    assert.equal(parseRangeDays(undefined), 30);
  });
});

describe("migrateLegacyCsv", () => {
  it("drops bots, IPs and user agents", () => {
    const legacy = [
      LEGACY_CSV_HEADERS.join(","),
      `"2026-06-01T00:00:00.000Z","page_entered","/","","","","203.0.113.9","Chihuahua, CHH, MX","${CHROME_UA}","https://www.google.com/"`,
      `"2026-06-01T00:00:01.000Z","page_entered","/","","","","198.51.100.1","unknown","Googlebot/2.1","",`,
    ].join("\n");

    const migrated = migrateLegacyCsv(legacy);
    const lines = migrated.trim().split("\n");

    assert.equal(lines[0], CSV_HEADERS.join(","));
    assert.equal(lines.length, 2);
    assert.ok(!migrated.includes("203.0.113.9"));
    assert.ok(!migrated.includes("Chrome"));
    assert.ok(!migrated.includes("Chihuahua"));
    assert.ok(lines[1].includes('"google.com"'));
    assert.ok(lines[1].endsWith('"MX"'));
  });
});

describe("file storage", () => {
  let dir = "";

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "analytics-test-"));
    process.env.ANALYTICS_CSV_PATH = path.join(dir, "visits.csv");
  });

  after(() => {
    delete process.env.ANALYTICS_CSV_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("round-trips events with commas and quotes", async () => {
    await appendAnalyticsEvent(event({ buttonLabel: 'Say "hi", world', sessionId: "abc12345" }));
    const events = await readAnalyticsEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].buttonLabel, 'Say "hi", world');
    assert.equal(events[0].sessionId, "abc12345");
    assert.equal(fs.readFileSync(process.env.ANALYTICS_CSV_PATH!, "utf8").split("\n")[0], CSV_HEADERS.join(","));
  });
});

describe("summarizeAnalytics", () => {
  const events: AnalyticsEvent[] = [
    event({ sessionId: "s1", pagePath: "/", referrer: "google.com", timestamp: "2026-06-29T10:00:00.000Z" }),
    event({ sessionId: "s1", pagePath: "/blog/hello", timestamp: "2026-06-29T10:01:00.000Z" }),
    event({ sessionId: "s1", pagePath: "/blog/hello", timestamp: "2026-06-29T10:02:00.000Z" }),
    event({ sessionId: "s1", eventType: "github_click", targetUrl: "https://github.com/u/r", timestamp: "2026-06-29T10:03:00.000Z" }),
    event({ sessionId: "s2", pagePath: "/blog/hello", timestamp: "2026-06-28T09:00:00.000Z" }),
    event({ sessionId: "s2", eventType: "resume_download", timestamp: "2026-06-28T09:01:00.000Z" }),
    event({ sessionId: "s2", eventType: "demo_click", targetUrl: "https://demo.app/", timestamp: "2026-06-28T09:02:00.000Z" }),
    event({ eventType: "contact_submitted", timestamp: "2026-06-28T09:05:00.000Z" }),
    event({ sessionId: "old", pagePath: "/old", timestamp: "2026-05-01T00:00:00.000Z" }),
    event({ eventType: "section_visited", sectionId: "about" }),
    event({ timestamp: "garbage" }),
  ];

  it("aggregates within the selected range", () => {
    const summary = summarizeAnalytics(events, 7, NOW);

    assert.deepEqual(summary.totals, {
      pageViews: 4,
      sessions: 2,
      pagesPerSession: 2,
      resumeDownloads: 1,
      githubClicks: 1,
      demoClicks: 1,
      contacts: 1,
      contactRate: 50,
    });
    assert.deepEqual(summary.topPages[0], { label: "/blog/hello", count: 3, sessions: 2 });
    assert.deepEqual(summary.topArticles, [{ label: "/blog/hello", count: 3, sessions: 2 }]);
    assert.deepEqual(summary.sources, [
      { label: "direct", count: 1 },
      { label: "google.com", count: 1 },
    ]);
    assert.deepEqual(summary.githubTargets, [{ label: "https://github.com/u/r", count: 1 }]);
    assert.deepEqual(summary.recentSessions[0].paths, ["/", "/blog/hello"]);
  });

  it("includes older events in longer ranges", () => {
    const summary = summarizeAnalytics(events, 90, NOW);
    assert.equal(summary.totals.sessions, 3);
    assert.ok(summary.topPages.some((row) => row.label === "/old"));
  });

  it("renders escaped HTML with range links", () => {
    const html = renderAdminHtml(
      summarizeAnalytics([event({ sessionId: "s1", pagePath: "/<script>" })], 30, NOW),
    );
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes('href="/admin?days=30" class="active"'));
    assert.ok(html.includes('name="viewport"'));
  });
});
