/**
 * T-117 (D-589): Lickety's status page. One small Node program with no
 * dependencies: every minute it checks each part in components.json, keeps
 * the results in data/checks.json, and serves the page.
 *
 *   GET /          the page (HTML; its one script is the live check, D-608)
 *   GET /api.json  the same, for tools
 *   GET /healthz   "ok" while this program runs (for the host's own check)
 *
 * Start it with `npm start` in status/ (README.md). The static build for
 * GitHub Pages (static.ts) runs the same round and page from round.ts.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { allComponents, loadSettings, type Settings } from "./config.ts";
import { FAVICON, pageCsp, renderPage } from "./page.ts";
import { apiBody, checkRound, currentView, type Deps } from "./round.ts";
import { loadData, saveData, type Data } from "./store.ts";

const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};

export type StatusApp = {
  server: Server;
  data: Data;
  /** Runs one round of checks now and saves; resolves when done. */
  runChecks: () => Promise<void>;
  /** Starts the every-minute checks (the first one at once). */
  startChecks: () => void;
  stop: () => Promise<void>;
};

export function createStatusApp(settings: Settings, deps: Deps = {}): StatusApp {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((m: string) => console.log(m));
  const data = loadData(settings.dataFile, log);
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;

  const runChecks = async () => {
    await checkRound(settings, data, { ...deps, now, log });
    try {
      saveData(settings.dataFile, data);
    } catch (e) {
      log(`Couldn't save ${settings.dataFile}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const tick = () => {
    // A slow round never overlaps the next one.
    if (!running) running = runChecks().finally(() => (running = undefined));
    timer = setTimeout(tick, settings.intervalMs);
  };

  const view = () => currentView(settings, data, now());

  // The page's own policy (its live check script and the origins it asks), plus frame-ancestors.
  const pageHeaders = { "Content-Security-Policy": `${pageCsp(allComponents(settings.config))}; frame-ancestors 'none'` };
  const send = (req: IncomingMessage, res: ServerResponse, status: number, type: string, body: string, cache = "no-cache", extra: Record<string, string> = {}) => {
    res.writeHead(status, { ...SECURITY_HEADERS, ...extra, "Content-Type": type, "Cache-Control": cache, "Content-Length": Buffer.byteLength(body) });
    res.end(req.method === "HEAD" ? undefined : body);
  };

  const server = createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return send(req, res, 405, "text/plain; charset=utf-8", "Only GET\n");
    const path = new URL(req.url ?? "/", "http://status").pathname;
    try {
      if (path === "/" || path === "/index.html") return send(req, res, 200, "text/html; charset=utf-8", renderPage(view().view), "no-cache", pageHeaders);
      if (path === "/api.json") {
        const { view: v, problems } = view();
        return send(req, res, 200, "application/json", apiBody(v, problems));
      }
      if (path === "/healthz") return send(req, res, 200, "text/plain; charset=utf-8", "ok\n");
      if (path === "/favicon.svg" || path === "/favicon.ico") return send(req, res, 200, "image/svg+xml", FAVICON, "public, max-age=86400");
      return send(req, res, 404, "text/plain; charset=utf-8", "Not found\n");
    } catch (e) {
      log(`Page error: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      return send(req, res, 500, "text/plain; charset=utf-8", "The status page hit an error.\n");
    }
  });

  return {
    server,
    data,
    runChecks,
    startChecks: () => {
      if (!timer) tick();
    },
    stop: async () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      await running;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

// Run directly (npm start): listen, check every minute, and stop cleanly on Ctrl+C or a host's stop signal.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const settings = loadSettings();
  const app = createStatusApp(settings);
  app.server.listen(settings.port, settings.host, () => {
    console.log(`Status page on http://localhost:${settings.port} (checks every ${settings.intervalMs / 1000} s, data in ${settings.dataFile})`);
    app.startChecks();
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      console.log(`${signal}: stopping`);
      void app.stop().then(() => process.exit(0));
    });
  }
}
