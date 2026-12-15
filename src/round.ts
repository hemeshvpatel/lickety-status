/**
 * T-117 (D-589): one round of checks and what the page shows from it, shared
 * by the always-on server (server.ts) and the static build (static.ts), so the
 * two never drift apart.
 */
import { checkComponent } from "./check.ts";
import { allComponents, type Settings } from "./config.ts";
import { loadIncidents } from "./incidents.ts";
import { buildView, type PageView } from "./state.ts";
import { prune, record, type Data } from "./store.ts";

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export type Deps = { fetch?: Fetch; now?: () => number; log?: (m: string) => void };

/** Checks every part once, adds the results to `data` (mutated) and drops what's older than 90 days. Doesn't save. */
export async function checkRound(settings: Settings, data: Data, deps: Deps = {}): Promise<void> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((m: string) => console.log(m));
  const { config } = settings;
  const components = allComponents(config);
  const results = await Promise.all(components.map((c) => checkComponent(c, { timeoutMs: settings.timeoutMs, now, fetch: deps.fetch })));
  results.forEach((r, i) => {
    const c = components[i];
    const before = data.components[c.id]?.sinceState;
    record(data, c, r, config.timeZone);
    const after = data.components[c.id].sinceState;
    if (before !== after) log(`${new Date(r.at).toISOString()} ${c.id}: ${before ?? "new"} -> ${after}${r.error ? ` (${r.error})` : ""}`);
  });
  prune(data, components, now(), config.timeZone);
}

/** The page's view and any incident files that couldn't be read. */
export function currentView(settings: Settings, data: Data, now: number): { view: PageView; problems: { file: string; problem: string }[] } {
  const { config } = settings;
  const knownIds = new Set(allComponents(config).map((c) => c.id));
  const { incidents, problems } = loadIncidents(settings.incidentsDir, config.timeZone, knownIds);
  return { view: buildView({ config, data, incidents, now, intervalMs: settings.intervalMs }), problems };
}

/** /api.json: the same as the page, for tools. */
export function apiBody(v: PageView, problems: { file: string; problem: string }[]): string {
  const body = {
    status: v.state,
    headline: v.headline,
    lastCheckAt: v.lastCheckAt ? new Date(v.lastCheckAt).toISOString() : null,
    checkEverySeconds: Math.round(v.intervalMs / 1000),
    groups: v.groups.map((g) => ({
      id: g.id,
      name: g.name,
      status: g.state,
      countsTowardStatus: g.countsTowardStatus,
      components: g.components.map((c) => ({
        id: c.component.id,
        name: c.component.name,
        status: c.state,
        detail: c.detail,
        lastCheckAt: c.lastCheckAt ? new Date(c.lastCheckAt).toISOString() : null,
        lastMs: c.lastMs ?? null,
        // Null below MIN_UPTIME_CHECKS; the share counts only the checks that ran (checks90d, on daysChecked90d days).
        uptime90d: c.uptime ?? null,
        checks90d: c.checks,
        daysChecked90d: c.daysChecked,
      })),
    })),
    openIncidents: v.open.map((i) => ({ id: i.slug, title: i.title, status: i.status, impact: i.impact, components: i.components, startedAt: new Date(i.startedAt).toISOString() })),
    incidentProblems: problems,
  };
  return `${JSON.stringify(body, null, 2)}\n`;
}
