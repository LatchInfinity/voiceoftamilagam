"use client";

import { CSRF_COOKIE_NAME } from "@/lib/auth/constants";

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

export function csrfHeaders(): Record<string, string> {
  const csrf = readCookie(CSRF_COOKIE_NAME);
  return csrf ? { "X-CSRF-Token": csrf } : {};
}

export async function authJsonFetch<T = unknown>(
  url: string,
  init: RequestInit & { body?: BodyInit | null } = {},
): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has("Content-Type") && init.body) headers.set("Content-Type", "application/json");
  for (const [key, value] of Object.entries(csrfHeaders())) headers.set(key, value);

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}
