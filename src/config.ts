/**
 * T-117 (D-589): what the status page checks (components.json) and where it
 * keeps things (environment). Read once at start; the file is checked here so
 * a typo stops the app with a plain message instead of a blank page.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type Component = {
  id: string;
  name: string;
  description?: string;
  url: string;
  /** Text the answer must contain; a 200 page without it counts as failing. */
  contains?: string;
  /** Slower than this (ms) shows the part as slow. */
  slowMs: number;
  /**
   * The address a visitor's browser reads for the page's live check. It must
   * let the status page read it (CORS), like Convex's and lickety.app's
   * /health. Without it the browser can only tell whether `url` answers at all.
   */
  browserUrl?: string;
};

export type Group = {
  id: string;
  name: string;
  description?: string;
  /** false for the dev site: its parts never change the headline. */
  countsTowardStatus: boolean;
  components: Component[];
};

export type Config = {
  title: string;
  site?: string;
  timeZone: string;
  groups: Group[];
};

export type Settings = {
  config: Config;
  port: number;
  host: string;
  dataFile: string;
  incidentsDir: string;
  intervalMs: number;
  timeoutMs: number;
};

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

function fail(message: string): never {
  throw new Error(`components.json: ${message}`);
}

function text(v: unknown, where: string, optional = false): string | undefined {
  if (v === undefined && optional) return undefined;
  if (typeof v !== "string" || !v.trim()) fail(`${where} must be some text`);
  return v;
}

function webAddress(v: unknown, where: string, optional = false): string | undefined {
  const url = text(v, where, optional);
  if (url === undefined) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    fail(`${where} "${url}" isn't a web address`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") fail(`${where} must start with https://`);
  return url;
}

/** Checks a parsed components.json and fills in defaults. */
export function parseConfig(raw: unknown): Config {
  if (!raw || typeof raw !== "object") fail("must be a JSON object");
  const r = raw as Record<string, unknown>;
  const timeZone = text(r.timeZone, "timeZone", true) ?? "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
  } catch {
    fail(`timeZone "${timeZone}" isn't a time zone (try "UTC" or "America/New_York")`);
  }
  if (!Array.isArray(r.groups) || r.groups.length === 0) fail("groups must list at least one group");
  const seen = new Set<string>();
  const groups = r.groups.map((g: unknown, gi: number): Group => {
    const gr = (g ?? {}) as Record<string, unknown>;
    const where = `groups[${gi}]`;
    const id = text(gr.id, `${where}.id`)!;
    if (!ID.test(id)) fail(`${where}.id "${id}" may use only a-z, 0-9 and -`);
    if (!Array.isArray(gr.components) || gr.components.length === 0) fail(`${where}.components must list at least one part`);
    const components = gr.components.map((c: unknown, ci: number): Component => {
      const cr = (c ?? {}) as Record<string, unknown>;
      const cw = `${where}.components[${ci}]`;
      const cid = text(cr.id, `${cw}.id`)!;
      if (!ID.test(cid)) fail(`${cw}.id "${cid}" may use only a-z, 0-9 and -`);
      if (seen.has(cid)) fail(`${cw}.id "${cid}" is used twice`);
      seen.add(cid);
      const url = webAddress(cr.url, `${cw}.url`)!;
      const browserUrl = webAddress(cr.browserUrl, `${cw}.browserUrl`, true);
      const slowMs = cr.slowMs === undefined ? 3000 : cr.slowMs;
      if (typeof slowMs !== "number" || !Number.isInteger(slowMs) || slowMs < 100) fail(`${cw}.slowMs must be a whole number of milliseconds, 100 or more`);
      return {
        id: cid,
        name: text(cr.name, `${cw}.name`)!,
        description: text(cr.description, `${cw}.description`, true),
        url,
        contains: text(cr.contains, `${cw}.contains`, true),
        slowMs,
        ...(browserUrl ? { browserUrl } : {}),
      };
    });
    return {
      id,
      name: text(gr.name, `${where}.name`)!,
      description: text(gr.description, `${where}.description`, true),
      countsTowardStatus: gr.countsTowardStatus !== false,
      components,
    };
  });
  return { title: text(r.title, "title", true) ?? "Status", site: text(r.site, "site", true), timeZone, groups };
}

function whole(name: string, value: string | undefined, fallback: number, min: number): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new Error(`${name} must be a whole number, ${min} or more`);
  return n;
}

/** Settings from the environment; every one has a default that works from status/. */
export function loadSettings(env: Record<string, string | undefined> = process.env): Settings {
  const configFile = resolve(env.STATUS_CONFIG ?? join(APP_DIR, "components.json"));
  const config = parseConfig(JSON.parse(readFileSync(configFile, "utf8")));
  return {
    config,
    port: whole("PORT", env.PORT, 8080, 0),
    host: env.HOST ?? "0.0.0.0",
    dataFile: resolve(env.STATUS_DATA_FILE ?? join(APP_DIR, "data", "checks.json")),
    incidentsDir: resolve(env.STATUS_INCIDENTS_DIR ?? join(APP_DIR, "incidents")),
    intervalMs: whole("STATUS_INTERVAL_MS", env.STATUS_INTERVAL_MS, 60_000, 5_000),
    timeoutMs: whole("STATUS_TIMEOUT_MS", env.STATUS_TIMEOUT_MS, 10_000, 1_000),
  };
}

export const allComponents = (config: Config): Component[] => config.groups.flatMap((g) => g.components);
