import { useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { SiteContentPayload } from "@shared/site-content";

export const SITE_CONTENT_QUERY_KEY = ["/api/site-content"] as const;

export type EditableSection = "content" | "locales";

export class AdminRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly issues: string[] = [],
  ) {
    super(message);
  }
}

async function request(method: "PUT" | "DELETE", section: EditableSection, body?: unknown) {
  const response = await fetch(`/admin/api/site-content/${section}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let issues: string[] = [];
    try {
      const data = (await response.json()) as { message?: string; issues?: string[] };
      message = data.message || message;
      issues = Array.isArray(data.issues) ? data.issues : [];
    } catch {
      if (response.status === 401) {
        message = "Session expired. Reload the page to sign in again.";
      }
    }
    throw new AdminRequestError(message, response.status, issues);
  }

  return (await response.json()) as SiteContentPayload;
}

export function useSiteContentQuery() {
  return useQuery<SiteContentPayload>({ queryKey: SITE_CONTENT_QUERY_KEY });
}

export function useSaveSection(section: EditableSection) {
  return useMutation({
    mutationFn: (body: unknown) => request("PUT", section, body),
    onSuccess: (payload) => queryClient.setQueryData(SITE_CONTENT_QUERY_KEY, payload),
  });
}

export function useResetSection(section: EditableSection) {
  return useMutation({
    mutationFn: () => request("DELETE", section),
    onSuccess: (payload) => queryClient.setQueryData(SITE_CONTENT_QUERY_KEY, payload),
  });
}

/** Warns before leaving the page with unsaved edits. */
export function useUnsavedChangesWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) {
      return;
    }
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}

export function describeError(error: unknown) {
  if (error instanceof AdminRequestError) {
    return { message: error.message, issues: error.issues };
  }
  return { message: error instanceof Error ? error.message : "Unexpected error", issues: [] };
}
