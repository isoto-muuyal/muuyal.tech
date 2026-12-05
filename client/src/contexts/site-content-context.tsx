import { createContext, useContext, type ReactNode } from "react";
import defaultContent from "@/data/content.json";
import enTranslations from "@/locales/en.json";
import esTranslations from "@/locales/es.json";
import {
  SITE_CONTENT_GLOBAL,
  mergeLocaleTree,
  siteContentSchema,
  type Locales,
  type SiteContent,
  type SiteContentPayload,
} from "@shared/site-content";

export type Translations = typeof enTranslations;

export type SiteData = {
  content: SiteContent;
  locales: Locales<Translations>;
};

export const DEFAULT_SITE_DATA: SiteData = {
  content: defaultContent as SiteContent,
  locales: { en: enTranslations, es: esTranslations },
};

/** Normalizes untrusted payloads (injected script or API response) onto the bundled defaults. */
export function toSiteData(payload: Partial<SiteContentPayload> | null | undefined): SiteData {
  const parsed = siteContentSchema.safeParse(payload?.content);
  return {
    content: parsed.success ? parsed.data : DEFAULT_SITE_DATA.content,
    locales: {
      en: mergeLocaleTree(DEFAULT_SITE_DATA.locales.en, payload?.locales?.en),
      es: mergeLocaleTree(DEFAULT_SITE_DATA.locales.es, payload?.locales?.es),
    },
  };
}

declare global {
  interface Window {
    [SITE_CONTENT_GLOBAL]?: SiteContentPayload;
  }
}

function readInjectedSiteData(): SiteData {
  if (typeof window === "undefined") {
    return DEFAULT_SITE_DATA;
  }
  return toSiteData(window[SITE_CONTENT_GLOBAL]);
}

const initialSiteData = readInjectedSiteData();

const SiteContentContext = createContext<SiteData>(initialSiteData);

/** Overrides site data for a subtree (used by the admin live preview). */
export function SiteContentProvider({ value, children }: { value: SiteData; children: ReactNode }) {
  return <SiteContentContext.Provider value={value}>{children}</SiteContentContext.Provider>;
}

export function useSiteData() {
  return useContext(SiteContentContext);
}

export function useSiteContent() {
  return useContext(SiteContentContext).content;
}
