import fs from "fs";
import path from "path";
import defaultContentJson from "../client/src/data/content.json";
import defaultEnJson from "../client/src/locales/en.json";
import defaultEsJson from "../client/src/locales/es.json";
import {
  LANGUAGES,
  SITE_CONTENT_GLOBAL,
  mergeLocaleTree,
  siteContentSchema,
  validateLocaleTree,
  type Language,
  type LocaleTree,
  type Locales,
  type SiteContent,
  type SiteContentPayload,
} from "@shared/site-content";

const fsp = fs.promises;

export const DEFAULT_CONTENT: SiteContent = siteContentSchema.parse(defaultContentJson);
export const DEFAULT_LOCALES: Locales = { en: defaultEnJson, es: defaultEsJson };

/** Shape of data/site-content.json. Only sections edited in the admin are present. */
type StoredOverrides = {
  content?: unknown;
  locales?: Partial<Record<Language, unknown>>;
  updatedAt?: string;
};

export class SiteContentValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super("Invalid site content");
  }
}

export function getSiteContentFilePath() {
  return process.env.SITE_CONTENT_PATH || path.resolve(process.cwd(), "data", "site-content.json");
}

/** Builds the effective content from saved overrides. Invalid overrides fall back to defaults. */
export function resolveSiteContent(stored: StoredOverrides): SiteContentPayload {
  let content = DEFAULT_CONTENT;
  if (stored.content !== undefined) {
    const parsed = siteContentSchema.safeParse(stored.content);
    if (parsed.success) {
      content = parsed.data;
    } else {
      console.error("Saved site content is invalid; using defaults:", parsed.error.issues.slice(0, 5));
    }
  }

  const locales = Object.fromEntries(
    LANGUAGES.map((language) => [language, mergeLocaleTree(DEFAULT_LOCALES[language], stored.locales?.[language])]),
  ) as Locales;

  return {
    content,
    locales,
    customized: {
      content: stored.content !== undefined,
      locales: stored.locales !== undefined,
    },
    updatedAt: stored.updatedAt ?? null,
  };
}

/** Serializes for an inline <script>; escapes characters that could close the tag. */
export function serializeForInlineScript(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

let cache: { stored: StoredOverrides; payload: SiteContentPayload; inlineScript: string } | null = null;
let cachedPath = "";

function setCache(stored: StoredOverrides) {
  const payload = resolveSiteContent(stored);
  cache = {
    stored,
    payload,
    inlineScript: `<script>window.${SITE_CONTENT_GLOBAL}=${serializeForInlineScript(payload)};</script>`,
  };
  return cache;
}

async function loadCache() {
  const filePath = getSiteContentFilePath();
  if (cache && cachedPath === filePath) {
    return cache;
  }
  cachedPath = filePath;

  try {
    const raw = await fsp.readFile(filePath, "utf8");
    return setCache(JSON.parse(raw) as StoredOverrides);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("Failed to read site content overrides; using defaults:", error);
    }
    return setCache({});
  }
}

async function writeOverrides(next: StoredOverrides) {
  const filePath = getSiteContentFilePath();
  await fsp.mkdir(path.dirname(filePath), { recursive: true });

  // Keep the previous version as a one-step undo.
  try {
    await fsp.copyFile(filePath, `${filePath}.bak`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  const tmpPath = `${filePath}.tmp`;
  await fsp.writeFile(tmpPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  await fsp.rename(tmpPath, filePath);
  cachedPath = filePath;
  return setCache(next).payload;
}

export async function getSiteContent() {
  return (await loadCache()).payload;
}

export async function getSiteContentScript() {
  return (await loadCache()).inlineScript;
}

/** Inserts the current content into index.html so the first render needs no extra request. */
export async function injectSiteContent(html: string) {
  const script = await getSiteContentScript();
  return html.includes("</head>") ? html.replace("</head>", `${script}</head>`) : `${script}${html}`;
}

export async function saveContent(input: unknown) {
  const parsed = siteContentSchema.safeParse(input);
  if (!parsed.success) {
    throw new SiteContentValidationError(
      parsed.error.issues.map((issue) => `${issue.path.join(".") || "content"}: ${issue.message}`),
    );
  }
  const { stored } = await loadCache();
  return writeOverrides({ ...stored, content: parsed.data, updatedAt: new Date().toISOString() });
}

export async function saveLocales(input: unknown) {
  const issues: string[] = [];
  const locales: Partial<Record<Language, LocaleTree>> = {};
  const source = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;

  for (const language of LANGUAGES) {
    const problems = validateLocaleTree(source[language], language);
    if (problems.length) {
      issues.push(...problems);
    } else {
      locales[language] = mergeLocaleTree(DEFAULT_LOCALES[language], source[language]);
    }
  }
  if (issues.length) {
    throw new SiteContentValidationError(issues);
  }

  const { stored } = await loadCache();
  return writeOverrides({ ...stored, locales, updatedAt: new Date().toISOString() });
}

export async function resetSection(section: "content" | "locales") {
  const { stored } = await loadCache();
  const next: StoredOverrides = { ...stored, updatedAt: new Date().toISOString() };
  delete next[section];
  return writeOverrides(next);
}

/** Test helper: forget the in-memory cache. */
export function clearSiteContentCache() {
  cache = null;
  cachedPath = "";
}
