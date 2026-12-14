/**
 * T-117 (D-589): one check of one part: a plain GET, as a visitor's browser
 * would make, with a time limit. No keys, cookies or secrets are ever sent.
 */
import type { Component } from "./config.ts";

export type CheckResult = {
  at: number;
  ok: boolean;
  ms: number;
  /** HTTP status, when the server answered at all. */
  code?: number;
  /** Plain words for why it failed. */
  error?: string;
};

export const USER_AGENT = "LicketyStatus/1.0";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export async function checkComponent(
  c: Component,
  opts: { timeoutMs: number; now?: () => number; fetch?: Fetch } = { timeoutMs: 10_000 },
): Promise<CheckResult> {
  const now = opts.now ?? Date.now;
  const doFetch: Fetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const at = now();
  const started = performance.now();
  const took = () => Math.round(performance.now() - started);
  try {
    const res = await doFetch(c.url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/json;q=0.9,*/*;q=0.8" },
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
    const body = await res.text();
    const ms = took();
    if (res.status < 200 || res.status >= 400) return { at, ok: false, ms, code: res.status, error: `Answered ${res.status}` };
    if (c.contains && !body.includes(c.contains)) return { at, ok: false, ms, code: res.status, error: "Answered, but not with the expected page" };
    return { at, ok: true, ms, code: res.status };
  } catch (e) {
    const ms = took();
    const name = e instanceof Error ? e.name : "";
    if (name === "TimeoutError" || name === "AbortError") return { at, ok: false, ms, error: `No answer in ${Math.round(opts.timeoutMs / 1000)} seconds` };
    return { at, ok: false, ms, error: "Couldn't connect" };
  }
}
