/**
 * T-117 (D-589): incidents are Markdown files in incidents/ (one per incident,
 * copied from incidents/_template.md). A short header says what, how bad,
 * which parts and when; the rest is the updates, newest first. Files whose
 * name starts with "_" are ignored. A file with a mistake is skipped and named
 * in /api.json's "incidentProblems", so a typo never takes the page down.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const STATUSES = ["investigating", "identified", "monitoring", "resolved"] as const;
export const IMPACTS = ["minor", "major"] as const;
export type IncidentStatus = (typeof STATUSES)[number];

export const STATUS_WORDS: Record<IncidentStatus, string> = {
  investigating: "Looking into it",
  identified: "Cause found, fixing",
  monitoring: "Fixed, watching",
  resolved: "Resolved",
};

export type Incident = {
  slug: string;
  title: string;
  status: IncidentStatus;
  impact: (typeof IMPACTS)[number];
  /** Part ids from components.json; empty means Lickety as a whole. */
  components: string[];
  startedAt: number;
  resolvedAt?: number;
  /** The updates, as Markdown. */
  body: string;
};

/** Milliseconds `timeZone` is ahead of UTC at `at`. */
function zoneOffset(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(at));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(at / 1000) * 1000;
}

/**
 * "2026-12-14 09:40" in the page's time zone, or a full ISO time with its own
 * offset ("2026-12-14T09:40:00Z"). Undefined when it isn't either.
 */
export function parseTime(value: string, timeZone: string): number | undefined {
  const v = value.trim();
  if (/[zZ]$|[+-]\d\d:?\d\d$/.test(v) && /^\d{4}-\d\d-\d\dT/.test(v)) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? undefined : t;
  }
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d{1,2}):(\d\d)$/.exec(v);
  if (!m) return undefined;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return undefined;
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  // Two passes settle the offset across a daylight saving change.
  let t = wall - zoneOffset(wall, timeZone);
  t = wall - zoneOffset(t, timeZone);
  return t;
}

export function parseIncident(slug: string, text: string, timeZone: string): Incident {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error("starts without the --- header (copy incidents/_template.md)");
  const head: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const kv = /^([a-zA-Z]+):\s*(.*)$/.exec(t);
    if (!kv) throw new Error(`can't read the header line "${t}"`);
    head[kv[1].toLowerCase()] = kv[2].trim().replace(/^"(.*)"$/, "$1");
  }
  const title = head.title;
  if (!title) throw new Error("needs a title");
  const status = (head.status || "investigating").toLowerCase() as IncidentStatus;
  if (!STATUSES.includes(status)) throw new Error(`status must be one of ${STATUSES.join(", ")}`);
  const impact = (head.impact || "minor").toLowerCase() as Incident["impact"];
  if (!IMPACTS.includes(impact)) throw new Error(`impact must be minor or major`);
  const startedAt = head.started ? parseTime(head.started, timeZone) : undefined;
  if (startedAt === undefined) throw new Error(`started must look like 2026-12-14 09:40`);
  let resolvedAt: number | undefined;
  if (head.resolved) {
    resolvedAt = parseTime(head.resolved, timeZone);
    if (resolvedAt === undefined) throw new Error(`resolved must look like 2026-12-14 10:15`);
  }
  if (status === "resolved" && resolvedAt === undefined) throw new Error("a resolved incident needs a resolved time");
  const components = (head.components ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return { slug, title, status, impact, components, startedAt, resolvedAt, body: m[2].trim() };
}

export type IncidentLoad = { incidents: Incident[]; problems: { file: string; problem: string }[] };

/** Every incident in `dir`, newest first; a missing folder is no incidents. */
export function loadIncidents(dir: string, timeZone: string, knownIds?: Set<string>): IncidentLoad {
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".md") && !f.startsWith("_") && !f.startsWith("."));
  } catch {
    return { incidents: [], problems: [] };
  }
  const incidents: Incident[] = [];
  const problems: IncidentLoad["problems"] = [];
  for (const file of files.sort()) {
    try {
      const incident = parseIncident(file.replace(/\.md$/, ""), readFileSync(join(dir, file), "utf8"), timeZone);
      const unknown = knownIds ? incident.components.filter((id) => !knownIds.has(id)) : [];
      if (unknown.length) problems.push({ file, problem: `components lists ${unknown.join(", ")}, not in components.json (ignored)` });
      incident.components = incident.components.filter((id) => !unknown.includes(id));
      incidents.push(incident);
    } catch (e) {
      problems.push({ file, problem: e instanceof Error ? e.message : String(e) });
    }
  }
  incidents.sort((a, b) => b.startedAt - a.startedAt);
  return { incidents, problems };
}
