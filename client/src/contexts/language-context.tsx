import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { Language } from "@shared/site-content";
import { useSiteData, type Translations } from "@/contexts/site-content-context";

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: Translations;
}

const STORAGE_KEY = "muuyal-language";

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

function readSavedLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === "es" ? "es" : "en";
  } catch {
    return "en";
  }
}

type LanguageProviderProps = {
  children: ReactNode;
  /** Fixed language without reading or writing localStorage (admin preview). */
  language?: Language;
};

export function LanguageProvider({ children, language: fixedLanguage }: LanguageProviderProps) {
  const { locales } = useSiteData();
  const [savedLanguage, setLanguageState] = useState<Language>(() => fixedLanguage ?? readSavedLanguage());
  const language = fixedLanguage ?? savedLanguage;

  useEffect(() => {
    if (fixedLanguage) {
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Storage unavailable; the choice lasts for this page load only.
    }
    document.documentElement.lang = language;
  }, [fixedLanguage, language]);

  const value: LanguageContextType = {
    language,
    setLanguage: setLanguageState,
    t: locales[language],
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
