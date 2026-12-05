import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toSiteData, type SiteData, type Translations } from "@/contexts/site-content-context";
import { LANGUAGES, type Language, type Locales } from "@shared/site-content";
import AdminLayout from "./admin-layout";
import { useResetSection, useSaveSection, useSiteContentQuery, useUnsavedChangesWarning } from "./admin-api";
import SitePreview from "./site-preview";
import { flattenLocaleRows, getLocaleValue, needsReview, setLocaleValue, type TranslationRow } from "./translation-rows";

const LANGUAGE_NAMES: Record<Language, string> = { en: "English", es: "Español" };

function humanize(key: string) {
  return key
    .split(".")
    .slice(1)
    .join(" › ")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
}

function TranslationField({
  row,
  language,
  value,
  onChange,
}: {
  row: TranslationRow;
  language: Language;
  value: string | string[] | undefined;
  onChange: (next: string | string[]) => void;
}) {
  const label = `${row.key} (${LANGUAGE_NAMES[language]})`;

  if (row.kind === "list") {
    const items = Array.isArray(value) ? value : [];
    return (
      <Textarea
        aria-label={label}
        rows={Math.max(2, items.length)}
        value={items.join("\n")}
        onChange={(event) => onChange(event.target.value.split("\n"))}
      />
    );
  }

  const text = typeof value === "string" ? value : "";
  if (text.length > 60) {
    return <Textarea aria-label={label} rows={3} value={text} onChange={(event) => onChange(event.target.value)} />;
  }
  return <Input aria-label={label} value={text} onChange={(event) => onChange(event.target.value)} />;
}

/** Drops blank lines from list values before saving. */
function cleanLists(locales: Locales<Translations>, rows: TranslationRow[]): Locales<Translations> {
  let result = locales;
  for (const row of rows.filter((item) => item.kind === "list")) {
    for (const language of LANGUAGES) {
      const value = getLocaleValue(result[language], row.path);
      if (Array.isArray(value)) {
        const cleaned = value.map((item) => item.trim()).filter(Boolean);
        result = { ...result, [language]: setLocaleValue(result[language], row.path, cleaned) };
      }
    }
  }
  return result;
}

export default function TranslationsEditor() {
  const query = useSiteContentQuery();
  const save = useSaveSection("locales");
  const reset = useResetSection("locales");

  const saved = useMemo<SiteData | null>(() => (query.data ? toSiteData(query.data) : null), [query.data]);
  const [draft, setDraft] = useState<Locales<Translations> | null>(null);
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("all");
  const [onlyReview, setOnlyReview] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  useEffect(() => {
    if (saved) {
      setDraft(saved.locales);
    }
  }, [saved]);

  const rows = useMemo(() => (saved ? flattenLocaleRows([saved.locales.en, saved.locales.es]) : []), [saved]);
  const sections = useMemo(() => Array.from(new Set(rows.map((row) => row.section))), [rows]);

  const dirty = useMemo(
    () => Boolean(saved && draft && JSON.stringify(saved.locales) !== JSON.stringify(draft)),
    [saved, draft],
  );
  useUnsavedChangesWarning(dirty);

  if (query.isLoading || !saved || !draft) {
    return <p className="p-6 text-sm text-slate-500">{query.error ? "Failed to load translations." : "Loading…"}</p>;
  }

  const term = search.trim().toLowerCase();
  const visibleRows = rows.filter((row) => {
    if (section !== "all" && row.section !== section) {
      return false;
    }
    const values = LANGUAGES.map((language) => getLocaleValue(draft[language], row.path));
    if (onlyReview && !needsReview(values)) {
      return false;
    }
    if (!term) {
      return true;
    }
    const haystack = [row.key, ...values.map((value) => (Array.isArray(value) ? value.join(" ") : value ?? ""))]
      .join(" ")
      .toLowerCase();
    return haystack.includes(term);
  });

  const updateValue = (language: Language, row: TranslationRow, value: string | string[]) =>
    setDraft({ ...draft, [language]: setLocaleValue(draft[language], row.path, value) });

  const previewData: SiteData = { content: saved.content, locales: draft };

  return (
    <AdminLayout
      active="/admin/translations"
      title="Translations"
      description="All site text in English and Spanish. Lists take one item per line."
      dirty={dirty}
      saving={save.isPending || reset.isPending}
      status={query.data?.updatedAt ? `Last published ${new Date(query.data.updatedAt).toLocaleString()}` : "Using bundled defaults"}
      error={save.error ?? reset.error}
      onSave={() => save.mutate(cleanLists(draft, rows))}
      onDiscard={() => setDraft(saved.locales)}
      canReset={Boolean(query.data?.customized.locales)}
      onReset={() => {
        if (window.confirm("Replace all translations with the versions bundled in the code?")) {
          reset.mutate();
        }
      }}
    >
      <div className={`grid gap-4 ${showPreview ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}`}>
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              placeholder="Search keys or text…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="max-w-xs"
              aria-label="Search translations"
            />
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={section}
              onChange={(event) => setSection(event.target.value)}
              aria-label="Section"
            >
              <option value="all">All sections</option>
              {sections.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={onlyReview} onChange={(event) => setOnlyReview(event.target.checked)} />
              Only missing / untranslated
            </label>
            <label className="ml-auto hidden items-center gap-2 text-sm text-slate-600 lg:flex">
              <input type="checkbox" checked={showPreview} onChange={(event) => setShowPreview(event.target.checked)} />
              Preview
            </label>
          </div>

          <p className="text-xs text-slate-500">
            {visibleRows.length} of {rows.length} entries
          </p>

          <div className="space-y-2">
            {visibleRows.map((row) => {
              const values = LANGUAGES.map((language) => getLocaleValue(draft[language], row.path));
              const review = needsReview(values);
              return (
                <div
                  key={row.key}
                  className={`rounded-lg border bg-white p-3 ${review === "missing" ? "border-red-300" : review === "same" ? "border-amber-300" : "border-slate-200"}`}
                >
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">
                      <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{row.section}</span>
                      {humanize(row.key) || row.key}
                    </span>
                    {review && (
                      <span className={`text-xs ${review === "missing" ? "text-red-700" : "text-amber-700"}`}>
                        {review === "missing" ? "Missing text" : "Same in both languages"}
                      </span>
                    )}
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {LANGUAGES.map((language) => (
                      <div key={language} className="space-y-1">
                        <span className="text-xs uppercase text-slate-500">{LANGUAGE_NAMES[language]}</span>
                        <TranslationField
                          row={row}
                          language={language}
                          value={getLocaleValue(draft[language], row.path)}
                          onChange={(value) => updateValue(language, row, value)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {showPreview && (
          <div className="hidden h-[calc(100vh-7rem)] lg:sticky lg:top-24 lg:block">
            <SitePreview data={previewData} />
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
