/**
 * T-117 (D-589): the status page as one HTML document: no web fonts, no
 * outside files, so it loads when everything else is down. Its one small
 * script (D-608) is a live check from the visitor's browser beside the last
 * scheduled one; without it the page reads the same, minus the live line. Theme A
 * (Lickety's look outside client screens): neutral ground, lime for the all
 * clear, Outfit when the device has it, radius 0.45rem, light and dark from
 * the device. It refreshes itself with a meta tag, as often as it's checked
 * (every minute on a server, every hour as a static page). Links are
 * relative, so it works at a domain's root or under a path such as
 * hemeshvpatel.github.io/lickety-status/.
 */
import { createHash } from "node:crypto";
import type { Component } from "./config.ts";
import { escapeHtml as e, renderMarkdown } from "./markdown.ts";
import { STATUS_WORDS, type Incident } from "./incidents.ts";
import { downMinutes, STATE_WORDS, type ComponentView, type DayLevel, type GroupView, type PageView, type State } from "./state.ts";

const CSS = `
:root{color-scheme:light dark;--bg:oklch(0.985 0 0);--card:oklch(1 0 0);--fg:oklch(0.145 0 0);--muted:oklch(0.97 0 0);--muted-fg:oklch(0.48 0 0);--border:oklch(0.922 0 0);
--lime:#c8f25a;--ink:#0b2a20;--forest:#0f3d2e;--up:#1f7a4d;--degraded:#b26a00;--down:oklch(0.577 0.245 27.325);--none:oklch(0.9 0 0);
--warn-soft:#fdecd8;--warn-soft-fg:#7c2d12;--down-soft:#fde4e1;--down-soft-fg:#7a1a10;--radius:0.45rem}
@media (prefers-color-scheme:dark){:root{--bg:oklch(0.145 0 0);--card:oklch(0.205 0 0);--fg:oklch(0.985 0 0);--muted:oklch(0.269 0 0);--muted-fg:oklch(0.708 0 0);--border:oklch(1 0 0 / 10%);
--forest:#c8f25a;--up:#6fd39c;--degraded:#f2b84b;--down:oklch(0.704 0.191 22.216);--none:oklch(0.32 0 0);--warn-soft:#47290f;--warn-soft-fg:#fde3c0;--down-soft:#4a1712;--down-soft-fg:#ffd9d3}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 Outfit,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-text-size-adjust:100%}
a{color:inherit;text-underline-offset:3px}
a:focus-visible,summary:focus-visible{outline:2px solid var(--fg);outline-offset:2px;border-radius:4px}
.wrap{max-width:760px;margin:0 auto;padding:24px 16px 48px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:24px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:600;font-size:18px;min-height:44px}
.brand svg{width:22px;height:29px}
.brand .stem{stroke:var(--forest)}
.brand .eye{fill:var(--bg)}
header .site{font-size:14px;color:var(--muted-fg);min-height:44px;display:inline-flex;align-items:center}
h1{font-size:22px;line-height:1.25;margin:0;font-weight:600}
h2{font-size:18px;margin:0;font-weight:600}
h3{font-size:16px;margin:0;font-weight:600}
.section-title{margin-bottom:10px}
.banner{border-radius:var(--radius);padding:16px 18px;display:flex;gap:12px;align-items:flex-start;margin-bottom:8px}
.banner.up{background:var(--lime);color:var(--ink)}
.banner.degraded{background:var(--warn-soft);color:var(--warn-soft-fg)}
.banner.down{background:var(--down-soft);color:var(--down-soft-fg)}
.banner.unknown{background:var(--muted);color:var(--fg)}
.banner svg{flex:none;width:24px;height:24px;margin-top:1px}
.checked{font-size:14px;color:var(--muted-fg);margin:0 0 24px}
.card{background:var(--card);border:1px solid var(--border);border-radius:var(--radius)}
section{margin-top:28px}
.group-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:4px}
.group-desc{font-size:14px;color:var(--muted-fg);margin:0 0 10px}
.part{padding:16px}
.part+.part{border-top:1px solid var(--border)}
.part-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.part-name{font-weight:600}
.part-desc,.part-detail{font-size:14px;color:var(--muted-fg)}
.state{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:600;white-space:nowrap}
.state::before{content:"";width:10px;height:10px;border-radius:50%;background:var(--none)}
.state.up{color:var(--up)}.state.up::before{background:var(--up)}
.state.degraded{color:var(--degraded)}.state.degraded::before{background:var(--degraded);border-radius:2px}
.state.down{color:var(--down)}.state.down::before{background:var(--down);border-radius:0;clip-path:polygon(50% 0,100% 100%,0 100%)}
.state.unknown{color:var(--muted-fg)}
.bars{display:flex;gap:2px;height:32px;margin-top:12px}
.bars span{flex:1;border-radius:2px;background:var(--none);min-width:0}
.bars .up{background:var(--up)}.bars .degraded{background:var(--degraded)}.bars .down{background:var(--down)}
.scale{display:flex;justify-content:space-between;font-size:12px;color:var(--muted-fg);margin-top:6px;gap:8px}
.scale .n30{display:none}
@media (max-width:599px){.bars span:nth-child(-n+60){display:none}.scale .n90{display:none}.scale .n30{display:inline}}
.incident{padding:16px;border-left:4px solid var(--degraded)}
.incident.major{border-left-color:var(--down)}
.incident+.incident{margin-top:12px}
.meta{font-size:14px;color:var(--muted-fg);margin:4px 0 0}
.tag{display:inline-block;font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--muted);color:var(--fg);margin-left:6px;vertical-align:2px}
.note{font-size:15px}
.note p,.note ul,.note ol{margin:10px 0 0}
.note h4,.note h5,.note h6{font-size:15px;margin:14px 0 0}
.note code{font-size:14px;background:var(--muted);padding:1px 4px;border-radius:4px}
details.card{padding:0}
details.card+details.card{margin-top:8px}
summary{cursor:pointer;padding:12px 16px;min-height:44px;list-style-position:inside}
summary strong{margin-left:2px}
summary .meta{display:block;margin:0}
details .note{padding:0 16px 16px}
.empty{font-size:14px;color:var(--muted-fg);padding:16px}
.live{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:14px;color:var(--muted-fg);margin-top:6px}
.live .state{font-size:14px}
.live-summary{font-size:14px;color:var(--muted-fg);margin:-16px 0 24px}
footer{margin-top:40px;font-size:14px;color:var(--muted-fg)}
footer p{margin:6px 0}
`;

const MARK = `<svg viewBox="0 0 64 84" fill="none" aria-hidden="true"><g stroke="#FF4F7B" stroke-width="5.5" stroke-linecap="round"><path d="M21 24H6"/><path d="M21 35H10"/><path d="M21 46H14"/></g><path class="stem" d="M33 8V50a8 8 0 0 0 8 8H58" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="41" cy="70" r="6.5" fill="#FF4F7B"/><circle cx="55" cy="70" r="6.5" fill="#FF4F7B"/><circle class="eye" cx="41" cy="70" r="2"/><circle class="eye" cx="55" cy="70" r="2"/></svg>`;

const ICON: Record<State, string> = {
  up: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg>`,
  degraded: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>`,
  down: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>`,
  unknown: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l2 2"/></svg>`,
};

const LEVEL_WORDS: Record<DayLevel, string> = { none: "no checks", up: "no outage", degraded: "a short outage", down: "an outage" };

function when(at: number, timeZone: string, withDate = true): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: withDate ? "short" : undefined,
    day: withDate ? "numeric" : undefined,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(at));
}

function dayLabel(key: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${key}T12:00:00Z`));
}

export function minutesWords(minutes: number): string {
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} hour${h === 1 ? "" : "s"}${m ? ` ${m} minute${m === 1 ? "" : "s"}` : ""}`;
}

export function percent(share: number | undefined): string {
  if (share === undefined) return "Not enough data yet";
  const p = Math.floor(share * 10_000) / 100;
  return `${p === 100 ? "100" : p.toFixed(2)}% up`;
}

/**
 * A part's uptime in words, over only the days its checks ran: "99.50% up
 * over the 3 days checked", "100% up in 90 days" once every day was checked,
 * "Not enough data yet" below MIN_UPTIME_CHECKS, "No checks yet" with none.
 */
export function uptimeWords(c: Pick<ComponentView, "uptime" | "checks" | "daysChecked" | "days">): string {
  if (c.checks === 0) return "No checks yet";
  if (c.uptime === undefined) return "Not enough data yet";
  if (c.daysChecked >= c.days.length) return `${percent(c.uptime)} in ${c.days.length} days`;
  return `${percent(c.uptime)} over the ${c.daysChecked} day${c.daysChecked === 1 ? "" : "s"} checked`;
}

/** "every minute", "every 5 minutes", "every hour". */
export function everyWords(intervalMs: number): string {
  const s = Math.round(intervalMs / 1000);
  if (s % 60) return `every ${s} seconds`;
  const m = s / 60;
  if (m % 60 === 0) return m === 60 ? "every hour" : `every ${m / 60} hours`;
  return m === 1 ? "every minute" : `every ${m} minutes`;
}

/**
 * D-608: the live check. On load (and every 5 minutes while the page is open)
 * the visitor's browser asks each part once and shows the answer beside the
 * scheduled check. A part with a browserUrl (a /health that lets this page
 * read it) is read: a 2xx or 3xx answer is up. Otherwise, or when that read
 * is refused, a no-cors request tells only whether the address answers at
 * all. No cookies, no referrer, nothing stored or sent anywhere else.
 */
export const LIVE_SCRIPT = `(function(){
var cfg=JSON.parse(document.getElementById("live-config").textContent);
var fmt=new Intl.DateTimeFormat("en-US",{timeZone:cfg.timeZone,hour:"numeric",minute:"2-digit",timeZoneName:"short"});
var sum=document.getElementById("live-summary");
function timed(url,mode){var c=new AbortController();var t=setTimeout(function(){c.abort()},10000);var s=performance.now();
return fetch(url,{mode:mode,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",signal:c.signal}).then(function(r){clearTimeout(t);return {r:r,ms:Math.round(performance.now()-s)}},function(e){clearTimeout(t);throw e})}
function answered(p,x,word){var slow=x.ms>p.slowMs;return {state:slow?"degraded":"up",word:slow?"Slow":word,ms:x.ms}}
function reach(p){return timed(p.url,"no-cors").then(function(x){return answered(p,x,"Answering")},function(){return {state:"down",word:"Not answering"}})}
function check(p){if(!p.read)return reach(p);
return timed(p.read,"cors").then(function(x){return x.r.status>=200&&x.r.status<400?answered(p,x,"Up"):{state:"down",word:"Answered "+x.r.status}},function(){return reach(p)})}
function show(id,r){var el=document.querySelector('[data-live="'+id+'"]');if(!el)return;el.hidden=false;var st=el.querySelector(".state");st.className="state "+r.state;st.textContent=r.word;
el.querySelector(".live-detail").textContent=r.ms===undefined?"":r.ms+" ms"}
function run(){sum.hidden=false;sum.textContent="Checking now from your browser\u2026";
cfg.parts.forEach(function(p){show(p.id,{state:"unknown",word:"Checking now\u2026"})});
Promise.all(cfg.parts.map(function(p){return check(p).then(function(r){show(p.id,r);return r})})).then(function(rs){
var bad=rs.filter(function(r){return r.state==="down"}).length;
sum.textContent="Your browser checked just now ("+fmt.format(new Date())+"): "+(bad?bad+" of "+rs.length+" parts didn\u2019t answer.":"every part answered.")})}
run();setInterval(run,300000)})();`;

const LIVE_SCRIPT_HASH = createHash("sha256").update(LIVE_SCRIPT).digest("base64");

/** The parts as the live check needs them: the page address, the readable one if any, and the slow limit. */
function liveParts(v: PageView): { id: string; url: string; read?: string; slowMs: number }[] {
  return v.groups.flatMap((g) => g.components.map(({ component: c }) => ({ id: c.id, url: c.url, ...(c.browserUrl ? { read: c.browserUrl } : {}), slowMs: c.slowMs })));
}

/**
 * The page's Content-Security-Policy: inline styles, its own favicon, the one
 * live check script by hash, and requests only to the origins it checks. The
 * server also sends it as a header, with frame-ancestors (a meta tag can't).
 */
export function pageCsp(components: Pick<Component, "url" | "browserUrl">[]): string {
  const origins = new Set<string>();
  for (const c of components) {
    origins.add(new URL(c.url).origin);
    if (c.browserUrl) origins.add(new URL(c.browserUrl).origin);
  }
  // URL origins hold no quotes or angle brackets, so the policy goes into the meta tag as it is.
  const connect = origins.size ? [...origins].join(" ") : "'none'";
  return `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; script-src 'sha256-${LIVE_SCRIPT_HASH}'; connect-src ${connect}; base-uri 'none'; form-action 'none'`;
}

/** JSON inside <script type="application/json">: "<" escaped so no text can close the element. */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

function bars(c: ComponentView, intervalMs: number): string {
  const outageDays = c.days.filter((d) => d.level === "degraded" || d.level === "down").length;
  const label = `Last 90 days: ${uptimeWords(c)}${outageDays ? `, ${outageDays} day${outageDays === 1 ? "" : "s"} with an outage` : ""}. Days with no checks are grey and don't count.`;
  const spans = c.days
    .map(({ key, level, day }) => {
      const extra = day && day.down ? `, down ${minutesWords(downMinutes(day, intervalMs))}` : day && day.fails ? `, ${day.fails} missed check${day.fails === 1 ? "" : "s"}` : "";
      return `<span class="${level}" title="${e(`${dayLabel(key)}: ${LEVEL_WORDS[level]}${extra}`)}"></span>`;
    })
    .join("");
  return `<div class="bars" role="img" aria-label="${e(label)}">${spans}</div>
<div class="scale" aria-hidden="true"><span class="n90">90 days ago</span><span class="n30">30 days ago</span><span>${e(uptimeWords(c))}</span><span>Today</span></div>`;
}

function part(c: ComponentView, timeZone: string, intervalMs: number): string {
  const since = c.since && c.state !== "unknown" ? ` · since ${when(c.since, timeZone)}` : "";
  return `<div class="part">
<div class="part-head"><div><div class="part-name">${e(c.component.name)}</div>${c.component.description ? `<div class="part-desc">${e(c.component.description)}</div>` : ""}</div>
<span class="state ${c.state}">${STATE_WORDS[c.state]}</span></div>
<div class="part-detail">${e(c.detail)}${e(since)}</div>
<div class="live" data-live="${e(c.component.id)}" hidden>Right now from your browser: <span class="state unknown">Checking now…</span><span class="live-detail"></span></div>
${bars(c, intervalMs)}
</div>`;
}

function group(g: GroupView, timeZone: string, intervalMs: number): string {
  return `<section aria-labelledby="g-${e(g.id)}">
<div class="group-head"><h2 id="g-${e(g.id)}">${e(g.name)}</h2><span class="state ${g.state}">${STATE_WORDS[g.state]}</span></div>
${g.description ? `<p class="group-desc">${e(g.description)}</p>` : ""}
<div class="card">${g.components.map((c) => part(c, timeZone, intervalMs)).join("\n")}</div>
</section>`;
}

function affects(i: Incident, names: Map<string, string>): string {
  return i.components.length ? i.components.map((id) => names.get(id) ?? id).join(", ") : "Lickety";
}

function openIncident(i: Incident, v: PageView, names: Map<string, string>): string {
  return `<article class="card incident ${i.impact}">
<h3>${e(i.title)}<span class="tag">${STATUS_WORDS[i.status]}</span></h3>
<p class="meta">Started ${e(when(i.startedAt, v.timeZone))} · Affects ${e(affects(i, names))}</p>
<div class="note">${renderMarkdown(i.body)}</div>
</article>`;
}

function pastIncident(i: Incident, v: PageView, names: Map<string, string>): string {
  const lasted = i.resolvedAt ? ` · lasted ${minutesWords(Math.max(1, Math.round((i.resolvedAt - i.startedAt) / 60_000)))}` : "";
  return `<details class="card">
<summary><strong>${e(i.title)}</strong><span class="meta">${e(when(i.startedAt, v.timeZone))}${e(lasted)} · ${e(affects(i, names))}</span></summary>
<div class="note">${renderMarkdown(i.body)}</div>
</details>`;
}

export function renderPage(v: PageView): string {
  const names = new Map(v.groups.flatMap((g) => g.components.map((c) => [c.component.id, c.component.name] as const)));
  const every = everyWords(v.intervalMs);
  // v1.3.76: how it's checked, in plain words: the scheduled check from outside Lickety (hourly on
  // GitHub Pages, every minute on a server) is the record; the visitor's browser adds a live check.
  const last = v.lastCheckAt ? `last check ${when(v.lastCheckAt, v.timeZone)}` : "the first check is on its way";
  const checked = `Checked from outside Lickety ${every}; ${last}. Your browser also checks each part live when you open this page, and every 5 minutes while it stays open.`;
  const refresh = Math.max(60, Math.round(v.intervalMs / 1000));
  const site = v.site ? `<a class="site" href="${e(v.site)}">${e(new URL(v.site).host)}</a>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="${refresh}">
<meta http-equiv="Content-Security-Policy" content="${pageCsp(v.groups.flatMap((g) => g.components.map((c) => c.component)))}">
<title>${e(v.headline)} · ${e(v.title)}</title>
<meta name="description" content="Whether Lickety is working right now, and any problems in the last 90 days.">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header><a class="brand" href="./">${MARK}<span>${e(v.title)}</span></a>${site}</header>
<main>
<div class="banner ${v.state}" role="status">${ICON[v.state]}<h1>${e(v.headline)}</h1></div>
<p class="checked">${e(checked)}</p>
<p class="live-summary" id="live-summary" role="status" hidden></p>
${
  v.open.length
    ? `<section aria-labelledby="open"><h2 id="open" class="section-title">What's happening</h2>${v.open.map((i) => openIncident(i, v, names)).join("\n")}</section>`
    : ""
}
${v.groups.map((g) => group(g, v.timeZone, v.intervalMs)).join("\n")}
<section aria-labelledby="past"><h2 id="past" class="section-title">Past incidents</h2>
${v.past.length ? v.past.map((i) => pastIncident(i, v, names)).join("\n") : `<div class="card empty">No incidents in the last 90 days.</div>`}
</section>
</main>
<footer>
<p>This page is hosted apart from Lickety, so it stays up when Lickety doesn't.</p>
<p>Times are in ${e(v.timeZone)}. A day's bar is amber after a short outage and red after 30 minutes or more down; grey means no checks ran that day, and those days don't count toward uptime. For tools: <a href="api.json">api.json</a>.</p>
</footer>
</div>
<script type="application/json" id="live-config">${scriptJson({ timeZone: v.timeZone, parts: liveParts(v) })}</script>
<script>${LIVE_SCRIPT}</script>
</body>
</html>`;
}

export const FAVICON = MARK.replace('class="stem"', 'stroke="#0F3D2E"').replace(/class="eye"/g, 'fill="#F5F6EF"').replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"');
