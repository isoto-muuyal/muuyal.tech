import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { describeError } from "./admin-api";

const TABS = [
  { href: "/admin", label: "Analytics" },
  { href: "/admin/content", label: "Front page" },
  { href: "/admin/translations", label: "Translations" },
] as const;

type AdminLayoutProps = {
  active: (typeof TABS)[number]["href"];
  title: string;
  description: string;
  dirty: boolean;
  saving: boolean;
  status: string;
  error: unknown;
  onSave: () => void;
  onDiscard: () => void;
  onReset: () => void;
  canReset: boolean;
  children: ReactNode;
};

export default function AdminLayout({
  active,
  title,
  description,
  dirty,
  saving,
  status,
  error,
  onSave,
  onDiscard,
  onReset,
  canReset,
  children,
}: AdminLayoutProps) {
  const problem = error ? describeError(error) : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Plain links: the Analytics tab is server-rendered. */}
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4" aria-label="Admin sections">
        {TABS.map((tab) => (
          <a
            key={tab.href}
            href={tab.href}
            aria-current={tab.href === active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm ${
              tab.href === active
                ? "border-teal-700 font-semibold text-teal-700"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab.label}
          </a>
        ))}
      </nav>

      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">{title}</h1>
            <p className="text-xs text-slate-500">{description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500" aria-live="polite">
              {dirty ? "Unsaved changes" : status}
            </span>
            <Button variant="ghost" size="sm" onClick={onReset} disabled={!canReset || saving}>
              Reset to defaults
            </Button>
            <Button variant="outline" size="sm" onClick={onDiscard} disabled={!dirty || saving}>
              Discard
            </Button>
            <Button size="sm" onClick={onSave} disabled={!dirty || saving}>
              {saving ? "Saving…" : "Save & publish"}
            </Button>
          </div>
        </div>
        {problem && (
          <div role="alert" className="mx-auto mt-3 max-w-[1600px] rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-medium">{problem.message}</p>
            {problem.issues.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {problem.issues.slice(0, 10).map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1600px] p-4">{children}</main>
    </div>
  );
}
