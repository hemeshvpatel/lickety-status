/**
 * T-117 (D-589): from the stored checks and the incident files to what the
 * page says: each part's state, its 90 day bars and uptime, each group's
 * state and the headline. Pure, so it is tested without a clock or a network.
 */
import type { Component, Config } from "./config.ts";
import type { Incident } from "./incidents.ts";
import { DOWN_AFTER, lastDays, type ComponentRecord, type Data, type Day } from "./store.ts";

export type State = "up" | "degraded" | "down" | "unknown";
export type DayLevel = "none" | "up" | "degraded" | "down";

/** Minutes in an outage before a day's bar turns red; fewer makes it amber. */
export const DOWN_DAY_MINUTES = 30;
/**
 * Checks a part needs in its 90 days before the page shows an uptime share
 * (v1.3.76). Below it the page says "Not enough data yet": a handful of
 * checks (4 checks, 3 failed while /health wasn't deployed yet) read as
 * "25.00% up in 90 days". 24 is one full day of the hourly check on GitHub
 * Pages.
 */
export const MIN_UPTIME_CHECKS = 24;
/** Missed checks before the page stops trusting the last result (the checker itself may be stuck). */
export const STALE_AFTER_CHECKS = 5;

export const STATE_WORDS: Record<State, string> = {
  up: "Working",
  degraded: "Slow or failing",
  down: "Down",
  unknown: "Not checked yet",
};

const RANK: Record<State, number> = { unknown: 0, up: 1, degraded: 2, down: 3 };
export const worst = (states: State[]): State => states.reduce<State>((w, s) => (RANK[s] > RANK[w] ? s : w), "up");

export type ComponentView = {
  component: Component;
  state: State;
  /** Plain words under the name, such as "Answered 503 · since 14:02". */
  detail: string;
  since?: number;
  lastCheckAt?: number;
  lastMs?: number;
  /** Share of checks not in an outage; undefined below MIN_UPTIME_CHECKS. */
  uptime?: number;
  /** Checks that ran in the 90 days, and the days with at least one: the only periods the share counts. */
  checks: number;
  daysChecked: number;
  days: { key: string; level: DayLevel; day?: Day }[];
};

export type GroupView = { id: string; name: string; description?: string; countsTowardStatus: boolean; state: State; components: ComponentView[] };

export type PageView = {
  title: string;
  site?: string;
  timeZone: string;
  now: number;
  /** How often the parts are checked: every minute on a server, every hour on GitHub Pages. */
  intervalMs: number;
  state: State;
  headline: string;
  lastCheckAt?: number;
  groups: GroupView[];
  open: Incident[];
  past: Incident[];
};

/** Minutes of a day spent in an outage: each check in one stands for one interval. */
export const downMinutes = (day: Day, intervalMs: number): number => Math.round((day.down * intervalMs) / 60_000);

export function dayLevel(day: Day | undefined, intervalMs = 60_000): DayLevel {
  if (!day || day.checks === 0) return "none";
  if (downMinutes(day, intervalMs) >= DOWN_DAY_MINUTES) return "down";
  if (day.down > 0) return "degraded";
  return "up";
}

/** Checks that ran and days with any, over the days given. A day with no checks counts for nothing, never as down. */
export function checkedSpan(days: (Day | undefined)[]): { checks: number; down: number; daysChecked: number } {
  let checks = 0;
  let down = 0;
  let daysChecked = 0;
  for (const d of days) {
    if (!d || d.checks === 0) continue;
    checks += d.checks;
    down += Math.min(d.down, d.checks);
    daysChecked++;
  }
  return { checks, down, daysChecked };
}

/**
 * Share of the checks that ran which weren't in an outage, over the days
 * given; undefined below MIN_UPTIME_CHECKS (too few to say).
 */
export function uptime(days: (Day | undefined)[]): number | undefined {
  const { checks, down } = checkedSpan(days);
  return checks >= MIN_UPTIME_CHECKS ? (checks - down) / checks : undefined;
}

export function componentState(r: ComponentRecord | undefined, c: Component, now: number, intervalMs: number): { state: State; detail: string } {
  if (!r?.last) return { state: "unknown", detail: "Waiting for the first check" };
  if (now - r.last.at > intervalMs * STALE_AFTER_CHECKS) return { state: "unknown", detail: "No recent check: the status checker may be stopped" };
  if (r.failStreak >= DOWN_AFTER) return { state: "down", detail: r.last.error ?? "Not answering" };
  if (!r.last.ok) return { state: "degraded", detail: `${r.last.error ?? "Failed"} once; checking again` };
  if (r.last.ms > c.slowMs) return { state: "degraded", detail: `Slow: answered in ${(r.last.ms / 1000).toFixed(1)} seconds` };
  return { state: "up", detail: `Answered in ${r.last.ms} ms` };
}

const IMPACT_STATE: Record<Incident["impact"], State> = { minor: "degraded", major: "down" };

function headline(state: State, anyChecks: boolean): string {
  if (!anyChecks) return "Checking Lickety for the first time";
  switch (state) {
    case "up":
      return "Lickety is working";
    case "degraded":
      return "Part of Lickety is slow or failing";
    case "down":
      return "Part of Lickety is down";
    default:
      return "Lickety hasn't been checked lately";
  }
}

export function buildView(opts: { config: Config; data: Data; incidents: Incident[]; now: number; intervalMs: number }): PageView {
  const { config, data, incidents, now, intervalMs } = opts;
  const keys = lastDays(now, config.timeZone);
  const open = incidents.filter((i) => i.status !== "resolved");
  const groups: GroupView[] = config.groups.map((g) => {
    const components = g.components.map((c): ComponentView => {
      const r = data.components[c.id];
      const { state, detail } = componentState(r, c, now, intervalMs);
      // An open incident on this part is at least as bad as its impact says, whatever the checks see.
      const incidentState = worst(open.filter((i) => i.components.includes(c.id)).map((i) => IMPACT_STATE[i.impact]));
      const shown = open.some((i) => i.components.includes(c.id)) ? worst([state === "unknown" ? "up" : state, incidentState]) : state;
      const days = keys.map((key) => ({ key, level: dayLevel(r?.days[key], intervalMs), day: r?.days[key] }));
      const span = checkedSpan(days.map((d) => d.day));
      return {
        component: c,
        state: shown,
        detail: shown !== state && state !== "down" ? "See the incident above" : detail,
        since: r?.since,
        lastCheckAt: r?.last?.at,
        lastMs: r?.last?.ms,
        uptime: uptime(days.map((d) => d.day)),
        checks: span.checks,
        daysChecked: span.daysChecked,
        days,
      };
    });
    const known = components.map((c) => c.state).filter((s) => s !== "unknown");
    const state = known.length ? worst(known) : "unknown";
    return { id: g.id, name: g.name, description: g.description, countsTowardStatus: g.countsTowardStatus, state, components };
  });
  const counted = groups.filter((g) => g.countsTowardStatus);
  const known = counted.map((g) => g.state).filter((s) => s !== "unknown");
  // An incident counts unless every part it names is in a group that doesn't (the dev site).
  const countedIds = new Set(counted.flatMap((g) => g.components.map((c) => c.component.id)));
  const countedOpen = open.filter((i) => i.components.length === 0 || i.components.some((id) => countedIds.has(id)));
  const incidentWorst = worst(countedOpen.map((i) => IMPACT_STATE[i.impact]));
  const state = known.length ? worst([...known, incidentWorst]) : countedOpen.length ? incidentWorst : "unknown";
  const lastCheckAt = Object.values(data.components).reduce<number | undefined>((m, r) => (r.last && (!m || r.last.at > m) ? r.last.at : m), undefined);
  const oldest = new Date(`${keys[0]}T00:00:00Z`).getTime() - 86_400_000;
  return {
    title: config.title,
    site: config.site,
    timeZone: config.timeZone,
    now,
    intervalMs,
    state,
    headline: headline(state, lastCheckAt !== undefined || countedOpen.length > 0),
    lastCheckAt,
    groups,
    open,
    past: incidents.filter((i) => i.status === "resolved" && (i.resolvedAt ?? i.startedAt) >= oldest),
  };
}
