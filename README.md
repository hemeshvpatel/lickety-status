# Lickety status

Whether [Lickety](https://www.lickety.app) is working right now, with 90 days of history and any incidents.

**The page:** https://hemeshvpatel.github.io/lickety-status

It runs on GitHub, apart from Lickety's own hosting, so it stays up when Lickety doesn't. Every hour a GitHub Actions workflow checks each part once with a plain web request, saves the result to `data/checks.json` and publishes the page with GitHub Pages. Lickety starts the workflow on the hour (GitHub's own schedule never fired for this repo). When you open the page, your browser also checks each part right then and shows the answer beside the last hourly check. The page uses no secrets and no outside service.

## What it checks

The list is in `components.json`.

- **Lickety:** the website (www.lickety.app), the quote form, and Lickety's server.
- **Dev site:** dev.lickety.app and its server. It is shown, but never changes the headline.

One failed check shows a part as slow or failing; two in a row show it as down. A day's bar turns amber after a short outage and red after 30 minutes or more.

## Posting an incident

1. Add a Markdown file to `incidents/`, copied from `incidents/_template.md` (for example `incidents/2026-12-14-quote-form.md`). On github.com: open `incidents/`, **Add file**, **Create new file**, and paste the template.
2. Fill in the header: `title`, `status` (investigating, identified, monitoring, resolved), `impact` (minor or major), `components` (ids from `components.json`, or empty for all of Lickety) and `started`. Write updates below the `---` line, newest first.
3. Commit it. The page updates within a minute or two (pushing an incident runs the workflow). To update it sooner or again, run the workflow: **Actions**, **Status**, **Run workflow**.
4. When it's over, set `status: resolved` and fill in `resolved:`.

Times are written like `2026-12-14 09:40`, in UTC unless `components.json` says otherwise. If an incident doesn't show, `api.json` on the page lists what's wrong with the file under `incidentProblems`.

## Run it yourself

Node 22 or newer, nothing to install:

- `npm run static`: one round of checks, written to `site/`.
- `npm start`: the same page as an always-on server on http://localhost:8080, checking every minute.
- `npm run incident -- "Quote form not loading"`: a new incident file from the template, started now.

The code is copied from the `status/` folder of Lickety's own (private) repo, which is where it's changed; `data/` and `incidents/` belong to this repo.
