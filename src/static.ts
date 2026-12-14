/**
 * T-117 (D-589): the status page as static files, for GitHub Pages. One run
 * checks every part once, adds the results to data/checks.json (90 days, kept
 * small) and writes the page to site/: index.html, api.json and favicon.svg.
 * The lickety-status repo's workflow runs it every 5 minutes, commits
 * data/checks.json back and publishes site/ (README.md, "GitHub Pages").
 *
 * The same check, history, incidents and page as the server (round.ts); only
 * the interval differs: 5 minutes unless STATUS_INTERVAL_MS says otherwise.
 *
 *   npm run static
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSettings, type Settings } from "./config.ts";
import { FAVICON, renderPage } from "./page.ts";
import { apiBody, checkRound, currentView, type Deps } from "./round.ts";
import { loadData, saveData } from "./store.ts";

export const STATIC_INTERVAL_MS = 5 * 60_000;
const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Settings for a static run: the usual ones, checked every 5 minutes by default. */
export function staticSettings(env: Record<string, string | undefined> = process.env): Settings & { siteDir: string } {
  const settings = loadSettings({ STATUS_INTERVAL_MS: String(STATIC_INTERVAL_MS), ...env });
  return { ...settings, siteDir: resolve(env.STATUS_SITE_DIR ?? join(APP_DIR, "site")) };
}

/** One round: check, save the history, write the site. Returns the headline state for the log. */
export async function buildStatic(settings: Settings & { siteDir: string }, deps: Deps = {}): Promise<{ state: string; files: string[] }> {
  const now = deps.now ?? Date.now;
  const data = loadData(settings.dataFile, deps.log);
  await checkRound(settings, data, { ...deps, now });
  saveData(settings.dataFile, data);
  const { view, problems } = currentView(settings, data, now());
  mkdirSync(settings.siteDir, { recursive: true });
  const files: [string, string][] = [
    ["index.html", renderPage(view)],
    ["api.json", apiBody(view, problems)],
    ["favicon.svg", FAVICON],
  ];
  for (const [name, body] of files) writeFileSync(join(settings.siteDir, name), body);
  return { state: view.state, files: files.map(([name]) => join(settings.siteDir, name)) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const settings = staticSettings();
  buildStatic(settings).then(
    ({ state, files }) => console.log(`Status: ${state}. Wrote ${files.join(", ")}; history in ${settings.dataFile}.`),
    (e: unknown) => {
      console.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
      process.exit(1);
    },
  );
}
