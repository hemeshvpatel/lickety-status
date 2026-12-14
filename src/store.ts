/**
 * T-117 (D-589): the status page's whole memory, one small JSON file next to
 * the app (data/checks.json): each part's last check and, per day, how many
 * checks ran, failed and fell in an outage. 90 days are kept. Written to a
 * temporary file and renamed, so a crash mid-write never leaves half a file.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { CheckResult } from "./check.ts";
import type { Component } from "./config.ts";

export const DAYS_KEPT = 90;
/** Failed checks in a row before a part counts as down (one miss is a blip). */
export const DOWN_AFTER = 2;

export type Day = {
  checks: number;
  /** Checks that failed, blips included. */
  fails: number;
  /** Checks in an outage: failed checks that were part of a run of DOWN_AFTER or more. Times the check interval, that's minutes down (state.ts downMinutes). */
  down: number;
  /** Checks that answered but slower than the part's slowMs. */
  slow: number;
};

export type ComponentRecord = {
  last?: CheckResult;
  failStreak: number;
  /** When the part's current state (up, slow, down) began. */
  since?: number;
  sinceState?: string;
  days: Record<string, Day>;
};

export type Data = {
  version: 1;
  updatedAt?: number;
  components: Record<string, ComponentRecord>;
};

export const emptyData = (): Data => ({ version: 1, components: {} });

/** "2026-12-14" for a moment, in the page's time zone. */
export function dayKey(at: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(at));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The last `count` day keys ending today, oldest first (calendar days, so DST never skips or repeats one). */
export function lastDays(now: number, timeZone: string, count = DAYS_KEPT): string[] {
  const [y, m, d] = dayKey(now, timeZone).split("-").map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  return out;
}

/** The short state a check leaves a part in, used to notice when it changes. */
function stateOf(r: ComponentRecord, c: Component): string {
  if (!r.last) return "unknown";
  if (r.failStreak >= DOWN_AFTER) return "down";
  if (!r.last.ok) return "failing";
  return r.last.ms > c.slowMs ? "slow" : "up";
}

/** Adds one check to the part's record (mutates `data`). */
export function record(data: Data, c: Component, result: CheckResult, timeZone: string): void {
  const r = (data.components[c.id] ??= { failStreak: 0, days: {} });
  const key = dayKey(result.at, timeZone);
  const day = (r.days[key] ??= { checks: 0, fails: 0, down: 0, slow: 0 });
  day.checks++;
  if (result.ok) {
    r.failStreak = 0;
    if (result.ms > c.slowMs) day.slow++;
  } else {
    day.fails++;
    r.failStreak++;
    // The miss before this one becomes part of the outage once a second one confirms it.
    if (r.failStreak === DOWN_AFTER) day.down += DOWN_AFTER;
    else if (r.failStreak > DOWN_AFTER) day.down++;
  }
  r.last = result;
  const state = stateOf(r, c);
  if (state !== r.sinceState) {
    r.sinceState = state;
    r.since = result.at;
  }
  data.updatedAt = Math.max(data.updatedAt ?? 0, result.at);
}

/** Drops days older than DAYS_KEPT and parts no longer in components.json (mutates `data`). */
export function prune(data: Data, components: Component[], now: number, timeZone: string): void {
  const keep = new Set(lastDays(now, timeZone));
  const ids = new Set(components.map((c) => c.id));
  for (const id of Object.keys(data.components)) {
    if (!ids.has(id)) {
      delete data.components[id];
      continue;
    }
    const days = data.components[id].days;
    for (const k of Object.keys(days)) if (!keep.has(k)) delete days[k];
  }
}

function isData(v: unknown): v is Data {
  return !!v && typeof v === "object" && (v as Data).version === 1 && !!(v as Data).components && typeof (v as Data).components === "object";
}

/** Reads the file; a missing one starts empty, an unreadable one is set aside as .bad and starts empty. */
export function loadData(file: string, log: (m: string) => void = console.warn): Data {
  if (!existsSync(file)) return emptyData();
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (isData(parsed)) return parsed;
    throw new Error("not a status data file");
  } catch (e) {
    const bad = `${file}.bad`;
    renameSync(file, bad);
    log(`Couldn't read ${file} (${e instanceof Error ? e.message : String(e)}); moved it to ${bad} and started fresh.`);
    return emptyData();
  }
}

export function saveData(file: string, data: Data): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data));
  renameSync(tmp, file);
}
