import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import {
  DEFAULT_CONTENT,
  DEFAULT_LOCALES,
  SiteContentValidationError,
  clearSiteContentCache,
  getSiteContent,
  injectSiteContent,
  resetSection,
  resolveSiteContent,
  saveContent,
  saveLocales,
  serializeForInlineScript,
} from "./site-content";

describe("site content storage", () => {
  let dir = "";
  let filePath = "";

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "site-content-test-"));
    filePath = path.join(dir, "site-content.json");
    process.env.SITE_CONTENT_PATH = filePath;
  });

  beforeEach(() => {
    fs.rmSync(filePath, { force: true });
    fs.rmSync(`${filePath}.bak`, { force: true });
    clearSiteContentCache();
  });

  after(() => {
    delete process.env.SITE_CONTENT_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("serves bundled defaults when nothing is saved", async () => {
    const payload = await getSiteContent();
    assert.deepEqual(payload.content, DEFAULT_CONTENT);
    assert.deepEqual(payload.locales, DEFAULT_LOCALES);
    assert.deepEqual(payload.customized, { content: false, locales: false });
  });

  it("persists content, survives a restart and keeps a backup", async () => {
    const edited = structuredClone(DEFAULT_CONTENT);
    edited.company.name = "Edited Co";
    await saveContent(edited);

    clearSiteContentCache();
    const payload = await getSiteContent();
    assert.equal(payload.content.company.name, "Edited Co");
    assert.equal(payload.customized.content, true);

    edited.company.name = "Edited again";
    await saveContent(edited);
    const backup = JSON.parse(fs.readFileSync(`${filePath}.bak`, "utf8"));
    assert.equal(backup.content.company.name, "Edited Co");
  });

  it("rejects invalid content without touching the file", async () => {
    const invalid = { ...DEFAULT_CONTENT, company: { ...DEFAULT_CONTENT.company, name: "" } };
    await assert.rejects(saveContent(invalid), (error: unknown) => {
      assert.ok(error instanceof SiteContentValidationError);
      assert.ok(error.issues.some((issue) => issue.startsWith("company.name")));
      return true;
    });
    assert.equal(fs.existsSync(filePath), false);
  });

  it("saves translations merged onto the default shape", async () => {
    const en = structuredClone(DEFAULT_LOCALES.en) as Record<string, Record<string, unknown>>;
    en.hero.title = "New title";
    en.unknown = { x: "dropped" };
    await saveLocales({ en, es: DEFAULT_LOCALES.es });

    const payload = await getSiteContent();
    const hero = payload.locales.en.hero as Record<string, string>;
    assert.equal(hero.title, "New title");
    assert.equal("unknown" in payload.locales.en, false);
  });

  it("rejects malformed translations", async () => {
    await assert.rejects(saveLocales({ en: { hero: { title: 42 } }, es: DEFAULT_LOCALES.es }), SiteContentValidationError);
    await assert.rejects(saveLocales({ en: DEFAULT_LOCALES.en }), SiteContentValidationError);
  });

  it("resets one section and keeps the other", async () => {
    const edited = structuredClone(DEFAULT_CONTENT);
    edited.company.name = "Edited Co";
    await saveContent(edited);
    await saveLocales(DEFAULT_LOCALES);

    const payload = await resetSection("content");
    assert.deepEqual(payload.content, DEFAULT_CONTENT);
    assert.deepEqual(payload.customized, { content: false, locales: true });
  });

  it("falls back to defaults when the saved file is corrupt", async () => {
    fs.writeFileSync(filePath, "{not json");
    const payload = await getSiteContent();
    assert.deepEqual(payload.content, DEFAULT_CONTENT);
  });

  it("injects an escaped inline script into index.html", async () => {
    const edited = structuredClone(DEFAULT_CONTENT);
    edited.company.tagline = "</script><script>alert(1)</script>";
    await saveContent(edited);

    const html = await injectSiteContent("<html><head><title>x</title></head><body></body></html>");
    assert.ok(html.includes("window.__SITE_CONTENT__="));
    assert.equal(html.match(/<\/script>/g)?.length, 1);
    assert.ok(html.indexOf("__SITE_CONTENT__") < html.indexOf("</head>"));
  });
});

describe("resolveSiteContent", () => {
  it("ignores invalid saved content", () => {
    const payload = resolveSiteContent({ content: { company: {} } });
    assert.deepEqual(payload.content, DEFAULT_CONTENT);
  });

  it("escapes line separators for inline scripts", () => {
    assert.equal(serializeForInlineScript("a\u2028b<"), '"a\\u2028b\\u003c"');
  });
});
