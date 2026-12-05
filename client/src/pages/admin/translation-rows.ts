import type { LocaleTree, LocaleValue } from "@shared/site-content";

export type TranslationRow = {
  /** Dot-separated key, e.g. "hero.title". */
  key: string;
  path: string[];
  section: string;
  kind: "text" | "list";
};

function isTree(value: LocaleValue | undefined): value is LocaleTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Lists every editable leaf across all languages, in document order of the first tree. */
export function flattenLocaleRows(trees: LocaleTree[]): TranslationRow[] {
  const rows = new Map<string, TranslationRow>();

  const walk = (node: LocaleTree, path: string[]) => {
    for (const [key, value] of Object.entries(node)) {
      const nextPath = [...path, key];
      if (isTree(value)) {
        walk(value, nextPath);
      } else {
        const id = nextPath.join(".");
        if (!rows.has(id)) {
          rows.set(id, { key: id, path: nextPath, section: nextPath[0], kind: Array.isArray(value) ? "list" : "text" });
        }
      }
    }
  };

  trees.forEach((tree) => walk(tree, []));
  return Array.from(rows.values());
}

export function getLocaleValue(tree: LocaleTree, path: string[]): string | string[] | undefined {
  let node: LocaleValue | undefined = tree;
  for (const segment of path) {
    if (!isTree(node)) {
      return undefined;
    }
    node = node[segment];
  }
  return isTree(node) ? undefined : node;
}

/** Returns a copy of `tree` with the value at `path` replaced (intermediate groups are created). */
export function setLocaleValue<T extends LocaleTree>(tree: T, path: string[], value: string | string[]): T {
  const [head, ...rest] = path;
  if (head === undefined) {
    return tree;
  }
  if (rest.length === 0) {
    return { ...tree, [head]: value };
  }
  const child = tree[head];
  return { ...tree, [head]: setLocaleValue(isTree(child) ? child : {}, rest, value) };
}

/** Rows likely needing attention: empty or identical across languages. */
export function needsReview(values: (string | string[] | undefined)[]) {
  const normalized = values.map((value) => (Array.isArray(value) ? value.join("\n") : value ?? "").trim());
  if (normalized.some((value) => value === "")) {
    return "missing";
  }
  if (normalized.length > 1 && normalized.every((value) => value === normalized[0])) {
    return "same";
  }
  return null;
}
