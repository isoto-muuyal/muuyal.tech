import { useState } from "react";
import type { Language } from "@shared/site-content";
import { LanguageProvider } from "@/contexts/language-context";
import { SiteContentProvider, type SiteData } from "@/contexts/site-content-context";
import Home from "@/pages/home";

type SitePreviewProps = {
  data: SiteData;
  initialLanguage?: Language;
};

/**
 * Renders the real home page from unsaved draft data.
 * The transform makes the fixed navigation stay inside the frame;
 * pointer-events are disabled so the preview cannot submit forms or navigate.
 */
export default function SitePreview({ data, initialLanguage = "en" }: SitePreviewProps) {
  const [language, setLanguage] = useState<Language>(initialLanguage);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-xs text-slate-600">
        <span>Live preview (unsaved changes included)</span>
        <div className="flex gap-1" role="group" aria-label="Preview language">
          {(["en", "es"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setLanguage(option)}
              aria-pressed={language === option}
              className={`rounded px-2 py-1 uppercase ${
                language === option ? "bg-teal-700 text-white" : "bg-slate-100 hover:bg-slate-200"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>
      <div className="relative flex-1 overflow-auto [transform:translateZ(0)]">
        <div className="pointer-events-none select-none" aria-hidden="true">
          <SiteContentProvider value={data}>
            <LanguageProvider language={language}>
              <Home />
            </LanguageProvider>
          </SiteContentProvider>
        </div>
      </div>
    </div>
  );
}
