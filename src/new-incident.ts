/**
 * T-117 (D-589): `npm run incident -- "Quote form not loading"` writes a new
 * incident file from incidents/_template.md, named by today's date and the
 * title, with started set to now. Edit it, save, and the page shows it on the
 * next load (no restart).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadSettings } from "./config.ts";
import { dayKey } from "./store.ts";

export function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "incident"
  );
}

/** "2026-12-14 09:40" for now, in the page's time zone. */
export function wallTime(at: number, timeZone: string): string {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));
  return `${dayKey(at, timeZone)} ${t}`;
}

export function newIncidentText(template: string, title: string, started: string): string {
  const head = template.replace(/^title:.*$/m, `title: ${title.replace(/\r?\n/g, " ")}`).replace(/^started:.*$/m, `started: ${started}`).replace(/^status:.*$/m, "status: investigating");
  const front = /^---[\s\S]*?\n---\n/.exec(head)?.[0] ?? head;
  return `${front}\n**${started.slice(11)}** We're looking into it.\n`;
}

if (process.argv[1]?.endsWith("new-incident.ts")) {
  const title = process.argv.slice(2).join(" ").trim();
  if (!title) {
    console.error('Give the incident a title: npm run incident -- "Quote form not loading"');
    process.exit(1);
  }
  const { incidentsDir, config } = loadSettings();
  const now = Date.now();
  const started = wallTime(now, config.timeZone);
  let file = join(incidentsDir, `${dayKey(now, config.timeZone)}-${slugify(title)}.md`);
  for (let n = 2; existsSync(file); n++) file = join(incidentsDir, `${dayKey(now, config.timeZone)}-${slugify(title)}-${n}.md`);
  writeFileSync(file, newIncidentText(readFileSync(join(incidentsDir, "_template.md"), "utf8"), title, started));
  console.log(`Wrote ${file}. Check its impact and components, then save: the page shows it on the next load.`);
}
