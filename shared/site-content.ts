import { z } from "zod";

// ---------------------------------------------------------------------------
// Front page content (client/src/data/content.json)
// ---------------------------------------------------------------------------

const text = (max = 2000) => z.string().trim().max(max);
const slug = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lowercase letters, numbers and dashes");
const urlOrEmpty = z
  .string()
  .trim()
  .max(1000)
  .refine((value) => value === "" || /^https?:\/\//i.test(value) || value.startsWith("/"), {
    message: "Must be empty, an absolute http(s) URL or a site path",
  });
const stringList = z.array(text(300)).max(30);

function uniqueIds<T extends { id: string }>(items: T[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.id)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [index, "id"], message: `Duplicate id "${item.id}"` });
    }
    seen.add(item.id);
  });
}

export const siteContentSchema = z.object({
  company: z.object({
    name: text(120).min(1),
    tagline: text(300),
    description: text(),
    location: text(200),
    email: text(200),
    phone: text(60),
    whatsapp: text(60),
    linkedin: urlOrEmpty,
  }),
  services: z
    .array(
      z.object({
        id: slug,
        title: text(200).min(1),
        icon: text(40),
        description: text(),
        features: stringList,
        color: text(40),
      }),
    )
    .max(30)
    .superRefine(uniqueIds),
  projects: z
    .array(
      z.object({
        id: slug,
        name: text(200).min(1),
        description: text(),
        image: urlOrEmpty.optional(),
        featured: z.boolean().optional(),
        technologies: stringList,
        problem: text().optional(),
        solution: text().optional(),
        results: text().optional(),
        githubUrl: urlOrEmpty.optional(),
      }),
    )
    .max(50)
    .superRefine(uniqueIds),
  team: z
    .array(
      z.object({
        id: slug,
        name: text(120).min(1),
        role: text(200),
        bio: text(1000),
        image: urlOrEmpty,
        linkedin: urlOrEmpty,
        github: urlOrEmpty,
      }),
    )
    .max(50)
    .superRefine(uniqueIds),
  technologies: z
    .array(
      z.object({
        name: text(80).min(1),
        icon: text(80),
        color: text(80),
      }),
    )
    .max(30),
});

export type SiteContent = z.infer<typeof siteContentSchema>;

/** Values offered by the editor's dropdowns; must match the maps in the front page components. */
export const SERVICE_ICONS = ["zap", "code", "settings", "robot", "brain", "users"] as const;
export const SERVICE_COLORS = ["red", "primary", "purple", "accent", "orange", "indigo"] as const;

// ---------------------------------------------------------------------------
// Translations (client/src/locales/*.json)
// ---------------------------------------------------------------------------

export const LANGUAGES = ["en", "es"] as const;
export type Language = (typeof LANGUAGES)[number];

export type LocaleValue = string | string[] | LocaleTree;
export interface LocaleTree {
  [key: string]: LocaleValue;
}

export type Locales<T extends LocaleTree = LocaleTree> = Record<Language, T>;

const MAX_LOCALE_DEPTH = 6;
const MAX_LOCALE_STRING = 5000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** Returns a list of problems; empty when the value is a valid translation tree. */
export function validateLocaleTree(value: unknown, path = "", depth = 0): string[] {
  if (!isPlainObject(value)) {
    return [`${path || "root"}: must be an object`];
  }
  if (depth > MAX_LOCALE_DEPTH) {
    return [`${path}: nested too deeply`];
  }

  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = path ? `${path}.${key}` : key;
    if (typeof child === "string") {
      return child.length > MAX_LOCALE_STRING ? [`${childPath}: text too long`] : [];
    }
    if (isStringArray(child)) {
      return child.some((item) => item.length > MAX_LOCALE_STRING) ? [`${childPath}: text too long`] : [];
    }
    if (isPlainObject(child)) {
      return validateLocaleTree(child, childPath, depth + 1);
    }
    return [`${childPath}: must be text, a list of text or a group`];
  });
}

/**
 * Overlays saved translations onto the bundled defaults. The result always has exactly
 * the default shape: keys added in new releases fall back to defaults, keys that no
 * longer exist are dropped, and values with the wrong type are ignored.
 */
export function mergeLocaleTree<T extends LocaleTree>(defaults: T, override: unknown): T {
  if (!isPlainObject(override)) {
    return defaults;
  }

  const result: LocaleTree = {};
  for (const [key, defaultValue] of Object.entries(defaults)) {
    const candidate = override[key];
    if (typeof defaultValue === "string") {
      result[key] = typeof candidate === "string" ? candidate : defaultValue;
    } else if (Array.isArray(defaultValue)) {
      result[key] = isStringArray(candidate) ? candidate : defaultValue;
    } else {
      result[key] = mergeLocaleTree(defaultValue, candidate);
    }
  }
  return result as T;
}

// ---------------------------------------------------------------------------
// Payload exchanged between server and client
// ---------------------------------------------------------------------------

export type SiteContentPayload<T extends LocaleTree = LocaleTree> = {
  content: SiteContent;
  locales: Locales<T>;
  /** Whether the value differs from the bundled defaults (an override is saved). */
  customized: { content: boolean; locales: boolean };
  updatedAt: string | null;
};

export const SITE_CONTENT_GLOBAL = "__SITE_CONTENT__";
