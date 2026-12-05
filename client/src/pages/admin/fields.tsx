import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export type FieldSpec<T> = {
  key: keyof T & string;
  label: string;
  kind: "text" | "textarea" | "url" | "select" | "list" | "switch";
  options?: readonly string[];
  help?: string;
  optional?: boolean;
};

type FieldValue = string | string[] | boolean | undefined;

function FieldRow({ label, help, htmlFor, children }: { label: string; help?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={htmlFor} className="text-xs font-medium text-slate-700">
        {label}
      </Label>
      {children}
      {help && <p className="text-xs text-slate-500">{help}</p>}
    </div>
  );
}

/** Editable list of short strings (features, technologies). */
export function StringListEditor({ value, onChange, label }: { value: string[]; onChange: (next: string[]) => void; label: string }) {
  const update = (index: number, text: string) => onChange(value.map((item, i) => (i === index ? text : item)));
  return (
    <div className="space-y-2">
      {value.map((item, index) => (
        <div key={index} className="flex gap-2">
          <Input value={item} onChange={(event) => update(index, event.target.value)} aria-label={`${label} ${index + 1}`} />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(value.filter((_, i) => i !== index))}
            aria-label={`Remove ${label} ${index + 1}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, ""])}>
        <Plus className="mr-1 h-4 w-4" /> Add
      </Button>
    </div>
  );
}

/** Renders a form for a flat object according to field specs. */
export function ObjectFields<T extends object>({
  value,
  fields,
  onChange,
}: {
  value: T;
  fields: FieldSpec<T>[];
  onChange: (next: T) => void;
}) {
  const baseId = useId();
  const record = value as Record<string, FieldValue>;
  const set = (key: string, next: FieldValue) => {
    const copy: Record<string, FieldValue> = { ...record };
    if (next === undefined || (next === "" && fields.find((field) => field.key === key)?.optional)) {
      delete copy[key];
    } else {
      copy[key] = next;
    }
    onChange(copy as T);
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((field) => {
        const id = `${baseId}-${field.key}`;
        const current = record[field.key];
        const wide = field.kind === "textarea" || field.kind === "list";

        let control: ReactNode;
        switch (field.kind) {
          case "textarea":
            control = (
              <Textarea id={id} rows={3} value={typeof current === "string" ? current : ""} onChange={(e) => set(field.key, e.target.value)} />
            );
            break;
          case "select":
            control = (
              <select
                id={id}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={typeof current === "string" ? current : ""}
                onChange={(e) => set(field.key, e.target.value)}
              >
                {(field.options ?? []).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            );
            break;
          case "list":
            control = (
              <StringListEditor
                label={field.label}
                value={Array.isArray(current) ? current : []}
                onChange={(next) => set(field.key, next)}
              />
            );
            break;
          case "switch":
            control = <Switch id={id} checked={current === true} onCheckedChange={(checked) => set(field.key, checked)} />;
            break;
          case "url":
            control = (
              <div className="flex items-center gap-2">
                <Input
                  id={id}
                  type="url"
                  placeholder="https://…"
                  value={typeof current === "string" ? current : ""}
                  onChange={(e) => set(field.key, e.target.value)}
                />
                {typeof current === "string" && /\.(png|jpe?g|webp|gif|svg)|images\.unsplash\.com/i.test(current) && (
                  <img src={current} alt="" className="h-10 w-10 flex-none rounded object-cover" />
                )}
              </div>
            );
            break;
          default:
            control = <Input id={id} value={typeof current === "string" ? current : ""} onChange={(e) => set(field.key, e.target.value)} />;
        }

        return (
          <div key={field.key} className={wide ? "sm:col-span-2" : undefined}>
            <FieldRow label={field.label} help={field.help} htmlFor={field.kind === "list" ? undefined : id}>
              {control}
            </FieldRow>
          </div>
        );
      })}
    </div>
  );
}

/** Collapsible, reorderable list of objects (services, projects, team members). */
export function ObjectListEditor<T extends object>({
  items,
  fields,
  onChange,
  createItem,
  itemTitle,
  itemLabel,
}: {
  items: T[];
  fields: FieldSpec<T>[];
  onChange: (next: T[]) => void;
  createItem: (index: number) => T;
  itemTitle: (item: T) => string;
  itemLabel: string;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) {
      return;
    }
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
    setOpenIndex(openIndex === from ? to : openIndex);
  };

  return (
    <div className="space-y-2">
      {items.map((item, index) => {
        const open = openIndex === index;
        return (
          <div key={index} className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center gap-1 px-3 py-2">
              <button
                type="button"
                className="flex-1 truncate text-left text-sm font-medium"
                onClick={() => setOpenIndex(open ? null : index)}
                aria-expanded={open}
              >
                {itemTitle(item) || `Untitled ${itemLabel}`}
              </button>
              <Button type="button" variant="ghost" size="icon" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label="Move up">
                <ChevronUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => move(index, index + 1)}
                disabled={index === items.length - 1}
                aria-label="Move down"
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Delete ${itemLabel}`}
                onClick={() => {
                  if (window.confirm(`Delete "${itemTitle(item) || itemLabel}"?`)) {
                    onChange(items.filter((_, i) => i !== index));
                    setOpenIndex(null);
                  }
                }}
              >
                <Trash2 className="h-4 w-4 text-red-600" />
              </Button>
            </div>
            {open && (
              <div className="border-t border-slate-100 p-3">
                <ObjectFields value={item} fields={fields} onChange={(next) => onChange(items.map((old, i) => (i === index ? next : old)))} />
              </div>
            )}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          onChange([...items, createItem(items.length)]);
          setOpenIndex(items.length);
        }}
      >
        <Plus className="mr-1 h-4 w-4" /> Add {itemLabel}
      </Button>
    </div>
  );
}
