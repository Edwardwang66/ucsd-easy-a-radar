# UCSD Easy-A Radar

A single-page tool that ranks UCSD courses by how GPA-friendly they've been, from real
2015–2026 grade distributions, joined with RateMyProfessors.

**Live:** https://easy-a-radar.vercel.app
**Repo:** https://github.com/Edwardwang66/ucsd-easy-a-radar

## Deploy to Vercel

This is a **static site** — no build runs on Vercel. `node build.js`, run locally before a
data commit, writes a content-hashed copy of each data file (`data.<hash>.json` …)
and rewrites the names in `index.html`; those hashed copies are what's served (and cached
`immutable`, see `vercel.json`). The plain sources below are in `.vercelignore` and 404 in
production — the pipeline scripts read them.

- `index.html` — the app (fetches the current quarter's `data.<hash>.json`, and the schedule / plans / gradplans / minors / ge-courses / walkbike files on demand)
- `data.json` — the ranking dataset (grades × professors × RMP, + the current quarter's instructors)
- `schedule.json` — the current quarter's sections (times, rooms, instructors, building coords) used by the schedule builder; past quarters are kept as `data.<CODE>.json` / `schedule.<CODE>.json` for the quarter picker
- `plans.json` — UCSD official undergraduate academic plans (2022–2026), used by the Degree Planner's **Undergraduate** mode
- `minors.json` — all 112 UCSD undergraduate minors with their General Catalog requirements, used by the **Minors** tab
- `gradplans.json` — graduate catalog for the Degree Planner's **Graduate** mode: all 11 UCSD grad schools and 51 departments, with course-level worksheets for the ECE research areas and the other modeled programs, and a verified degree-type + official-requirements overview for every other department
- `walkbike.json` — walk / bike minutes and walking metres between every pair of classroom buildings (`walkbike-gen.js`)

**Option A — Vercel CLI**
```bash
cd easy-a-radar
vercel        # first run links/creates the project
vercel --prod # deploy to production
```

**Option B — Git + Vercel dashboard**
Push this folder to a repo, "Import Project" on vercel.com, framework preset **Other**,
leave build & output settings empty (it serves the folder as static files).

The **site itself** needs no server-side build, no server, and no environment variables —
every data `fetch()` is same-origin, so it just works. The one exception is the
optional feedback button, backed by a single serverless function (`api/feedback.js`)
that files GitHub issues; it reads one env var on Vercel. See **Run locally** below.

## Run locally

**Just the site (no feedback button)** — any static server works, no setup:

```bash
cd easy-a-radar
python3 -m http.server 8000   # then open http://localhost:8000
```

Rankings, the schedule builder, and the Leaflet map all work. Two things 404
locally, both harmless and expected:

- **The feedback button** POSTs to `/api/feedback`, which a plain static server
  doesn't route — so filing feedback fails (use `vercel dev` below if you need it).
- **`/_vercel/insights/script.js` and `/_vercel/speed-insights/script.js`** — Vercel's
  Web Analytics / Speed Insights, served only from Vercel's edge once enabled. They're
  loaded with `defer` and fail silently, so the 404s in your terminal log change nothing.

**Full stack incl. the feedback API** — use the Vercel CLI so `/api/feedback` runs:

```bash
vercel dev    # serves the static files AND the serverless function
```

`api/feedback.js` needs one environment variable:

- `GH_FEEDBACK_TOKEN` — a GitHub **fine-grained PAT scoped to this repo only**,
  with **Issues: Read and write** (nothing else). Optional: `FEEDBACK_REPO`
  (`owner/name`, defaults to `Edwardwang66/ucsd-easy-a-radar`).

Put it in a local `.env.local` (git-ignored — never commit it):

```
GH_FEEDBACK_TOKEN=github_pat_xxx
```

> **Note on `.env.local` from `vercel`/`vercel env pull`:** if you link this folder
> to the Vercel project, the CLI writes a `.env.local` for you — but `GH_FEEDBACK_TOKEN`
> comes down **empty** (`GH_FEEDBACK_TOKEN=`). That's not a bug: the token is stored as a
> **Sensitive** var on Vercel, which the CLI can only list by name, never read back. Fill in
> your own PAT locally. Without it, `/api/feedback` returns `500 Server not configured` and
> the rest of the site is unaffected.

## Deploy to any static host

Because the app is just `index.html` + the JSON data files, you can host it on **any**
static platform — GitHub Pages, Netlify, Cloudflare Pages, an S3 bucket, or your own
web server. No build, no Node, no config.

**What to upload:** run `node build.js` first, then ship `index.html`, `schedule-instructor.js`,
`vercel.json` and **every hashed data file** —
```
index.html  schedule-instructor.js  vercel.json  *.[0-9a-f]*.json
```
(`data.<hash>.json`, `hist.<hash>.json`, `schedule.<hash>.json`, `plans.<hash>.json`,
`gradplans.<hash>.json`, `minors.<hash>.json`, `ge-courses.<hash>.json`, `walkbike.<hash>.json`
and the archived `data.<CODE>.<hash>.json` / `schedule.<CODE>.<hash>.json`). The plain
`data.json` etc. are sources, not needed by the page. Skip `README.md`, `.git*`, `api/`,
`tests/`, `.vercel/`, `node_modules/` and the pipeline scripts. (`vercel.json` only sets cache
headers; harmless to include or drop on other hosts.)

**GitHub Pages** — push this folder to a repo, then Settings → Pages → *Deploy from a branch*,
pick `main` / root. Your site goes live at `https://<user>.github.io/<repo>/`.

**Netlify / Cloudflare Pages** — "Add site" → connect the repo (or drag-and-drop the folder),
framework preset **None/Other**, **leave the build command empty** and set the publish/output
directory to `easy-a-radar` (or `.` if the repo root *is* this folder).

**Plain web server (nginx/Apache/S3)** — just copy the files into the web root. Any server that
returns `index.html` and serves `*.json` as static files works.

> ⚠️ **Feedback button on static-only hosts:** static hosting can't run `api/feedback.js`
> (that's a serverless function), so the feedback button won't file issues there — the entire
> rest of the site works normally. If you need feedback, deploy on **Vercel** (above), which
> serves the static files *and* the function together. The Leaflet map still needs internet
> for its CDN tiles but degrades gracefully if blocked.

## Data notes (important, keep honest)

- **Grades** — official UCSD grade distributions, aggregated per *course × professor* across
  2015–2026. Bar shows A/B/C/D/F, W (withdraw), and P/NP. `Avg GPA` is the historical mean.
- **"Offered" tag** — a course flagged `Offered` runs in **Fall 2026** (matched against the live
  WebReg catalog). The professor shown in each row is a **past instructor** of that course.
- **FA26 current instructor** — each offered course now carries its **actual Fall 2026 instructor(s)**,
  sourced from the [WebReg Course Planner](https://github.com/SahirSSharma/WebReg-Course-Planner)
  catalog. When a row's past instructor is teaching the course again this term, the row is tagged
  `Teaching now` — so its grade history is directly relevant. The `fa` map in `data.json` holds
  `"SUBJ NUM" → [current instructors]`; the `cur` column flags matching rows. Neither source carries
  a stable instructor id, so catalog names are matched to grade-history names by a **precision-first
  ladder**: normalise accents/order → try both the last token and the full compound surname
  (*Massimiliano Di Ventra* ↔ *Di Ventra, Massimiliano*) → despace Mc/apostrophe spellings
  (*McCulloch* ↔ *Mc Culloch*) → match on the first **or a middle** initial (*Ryan Wagner* ↔
  *Wagner, Timothy Ryan*) → and, for genuine renames, **alias by course overlap** (*Paul Cao* teaches
  CSE 12/100 and *Cao, Yingjun* has CSE 12/100 grade history → same person). The resolved `alias` map
  lives in `data.json`. Every offered course (the `fa` map is rebuilt from `schedule.json`) appears in
  the rankings, not just ones with grade history: a course × professor with no grade data is a `src:2`
  row marked **0×** (an established professor keeps their RMP; someone new to UCSD is a first-timer,
  listed in `newProf`), a course with no assigned instructor or a research/independent-study course is
  a `src:3` **TBA** row, and all of these sort last.
- **Schedule builder** — the **My Schedule** tab lets you add offered courses, pick lecture/discussion/lab
  sections, and see them on a weekly calendar (with conflict detection) and a Leaflet campus map. All
  section times, rooms, instructors and building coordinates come from `schedule.json`. Leaflet + OSM
  tiles load from a CDN at runtime; if that's blocked the calendar still works and the map degrades
  gracefully. Selections persist in `localStorage`.
- **RMP** — RateMyProfessors school 1079, matched by name (~81% of rows). Difficulty lower = easier.
  FA26 instructors the original name-join missed are recovered by matching against UCSD's full RMP
  roster — order-agnostic (RMP sometimes stores first/last swapped, e.g. *Bellare Mihir*),
  variant-aware (accents, hyphens, compound surnames, nicknames like *Yeshaiahu → Shaya Fainman*),
  and department-corroborated.
- **Grad backfill** — 200+ courses with no grade data are filled from professors' RMP course
  history (`RMP only` rows); those scores are the professor's overall rating, not course-specific.
- **Minors** — all **112** undergraduate minors (Blink's minor-code registry) joined to the requirement
  text the **General Catalog** publishes for each one, in `minors.json`, and presented as a **worksheet in the
  same shape as the Degree Planner's graduate mode**: pick department → minor, and the catalog prose is rendered
  as requirement **buckets** with unit quotas, a units/completed/remaining summary, checkboxes, per-term boxes
  and a `grades↗` link on every course row (progress persists in `localStorage`; Reset and Print in the toolbar).
  Buckets, quotas and candidate course lists are *derived* from the catalog text — a line that states its own
  quota ("Lower-division: Four courses (sixteen units): CSE 8B or CSE 11, …") becomes a bucket, the lines under
  it supply the candidates, a `required` bucket starts pre-filled when its list exactly meets a stated quota,
  and everything else becomes a **Rules** list. Both pickers are type-to-search boxes (name, ISIS code, TSS code
  or subject prefix — "LTEN" ranks Literatures in English first), with out-of-department matches under a divider.
  Course codes are validated against the real course catalog, so a minor code (`CS26`) or major code (`MA30`)
  can never masquerade as a course, and sentences that *exclude* courses ("MATH 195–199 are not acceptable for
  the minor") are parsed as exclusions, not requirements. Because the catalog doesn't publish one section per
  minor, each minor states how firmly its section belongs to it: **87 `exact`** (a heading names it),
  **19 `shared`** (one section covers several of the department's minors — Anthropology's five, ECE's four,
  Linguistics' three, the Literature and Visual Arts umbrellas — flagged with a banner naming the section, and
  saying so outright when *no* line in it names this minor), **5 `page`** (standalone minor programs) and
  **1 `nodetail`** (Psychology, whose list lives only on the department site, which is linked instead). The
  verbatim catalog text sits in a collapsed **Catalog text** block, so summarising never hides anything.
  Regenerate with `minor-scraper/` (see its README); reference only — confirm with your college and the department.
- **Degree Planner** — two modes. **Undergraduate** loads UCSD's official college academic plans
  (2022–2026, from `plans.json`) as an editable quarter-by-quarter grid. **Graduate** (from
  `gradplans.json`) covers the whole UCSD graduate catalog by **school → department**: 11 schools
  and 51 departments. Every department shows its verified degree types (MS/MA/PhD/MEng/MAS/MFA/…)
  and a link to its official requirements page; departments without a course-bucket worksheet render
  as an **overview card** rather than a fabricated unit table. All eight **Jacobs School of
  Engineering** departments now have full course-level worksheets — Electrical & Computer
  Engineering (13 research areas), Computer Science (breadth/depth), Mechanical & Aerospace (9
  specialization tracks), Bioengineering, Materials Science, NanoEngineering + Chemical Engineering,
  Structural Engineering, and Bioinformatics & Systems Biology (PhD coursework) — each with its own
  per-program plans and unit totals (36–52u). The **ECE** worksheets remain the most detailed — all
  **thirteen ECE research areas** modeled from their own official 2025–2027 degree planners — ISRC (EC80),
  CE (EC79), ECS (EC78), SIP (EC82), MLDS (EC93), CTS, AEM, AOS, AP-EDM, MDS, MI, NDS and PHO —
  each with its own core / additional / technical-elective **groups**, course lists and unit quotas
  (which genuinely differ by area: cores of 8–16u, tech electives of 12–24u, and MI even has extra
  Writing and Human-Physiology buckets). The plan choice sets the degree total (Plan I 52u / Plan II
  48u, ≥12/16 units of 201+ ECE, 3.0 GPA). Each group is `required` (auto-filled), `pick` (choose
  from a list) or `free` (add anything). To refresh an area, pull its current worksheet PDF, update
  that program's `groups` in `gradplans.json`, then re-run `node build.js`. Reference only — confirm
  with an ECE graduate advisor and the official worksheet.

## Reconciling after a merge (`healthcheck.js`)

Every dataset in `data.json` is joined on one course key —
`CK(subj,num) = SUBJ + " " + NUM.replace(/[^0-9A-Z]/g,"")`, identical to `index.html` —
plus instructor-name matching. **All the `merge-*.js` scripts are superset unions: they only
add, never delete.** That's deliberate (a partial scrape can't regress coverage), but it means
UCSD's course churn — courses added, retired, renumbered each term — silently rots two things
that no merge can self-heal:

- **Orphans** — a map still points at a course/instructor that no longer exists.
- **Coverage gaps** — a newly offered course never got joined.

`healthcheck.js` is the accountant for both. It is **read-only** — it never edits data, it only
reports, so you decide what to prune.

```bash
node healthcheck.js            # human-readable report
node healthcheck.js --strict   # exit 1 on any ERROR   (CI gate)
node healthcheck.js --pedantic # exit 1 on ERROR or WARN
node healthcheck.js --json     # machine-readable findings
node healthcheck.js --all      # don't truncate the per-finding lists
```

**The reconciliation loop** — every merge script now ends by pointing here:

```bash
node merge-catalog.js ../ucsd-course-prereqs.json   # (or merge-set.js / merge-seats.js)
node healthcheck.js        # 1. reconcile — read the findings, prune/re-map by hand
node healthcheck.js        # 2. re-run until only expected findings remain
node build.js              # 3. re-hash data.json + rewrite index.html
git commit                 # 4. commit data + index.html together
```

**How to read the three severities:**

| Severity | Meaning | What to do |
|---|---|---|
| **ERROR** | Breaks an in-app lookup, or violates the schema — a non-canonical map key, a title index out of range, a malformed `set`/`seats`/`fa` entry. | Always fix. A non-canonical key means `CK()` can *never* hit that entry. |
| **WARN** | Churn drift — orphaned `set`/`seats`/`pre` keys, `fa` not rebuilt from the current `schedule.json`, `off`/`cur` flags disagreeing with the live schedule, `seats` key-shape regressions, offered courses with no `recs` row. | Prune orphans; re-run the relevant join. A genuinely-new course having no grade history is expected. |
| **INFO** | Fuzzy, needs a human — probable **renumber twins** (same subject+title split across an unoffered "history" code and an offered "no-history" code), stale `alias`/`aka`/`block`/`rmpAka`/`newProf`, missing prerequisites or titles. | Review, don't automate. These have a real false-positive rate by design. |

**Quarters live side by side.** The header's quarter picker lists every quarter that has
data: the current one (`data.json` / `schedule.json`) and the archives `new-term.js` leaves
behind when it replaces a quarter (`data.<CODE>.json` / `schedule.<CODE>.json`, which
`build.js` hashes automatically). The choice is per browser (`localStorage` `easyA_term`)
and reloads the page, since everything — rankings, "Teaching now", the schedule builder,
conflicts, finals week, the `.ics` export — is initialised from one quarter's data. My
Schedule is saved per quarter, so switching back and forth keeps each quarter's plan.

**Per-term checklist** (new quarter → `new-term.js`):

0. **Add the quarter to `TERMS` in `index.html`** (code, name, instruction start/end, first day
   of finals, holidays — from the official academic calendar on blink.ucsd.edu). Every
   term-specific label, the finals-week grid, the `.ics` export's dates and the saved-schedule
   key read that table; `TERM_CODE` is the only switch.
1. Scrape the quarter's Schedule of Classes out of TSS (the raw SAP module dump:
   `{term, modules[{CourseAbbr, _sections[], _schedule[], _instructor[]}]}`) and run
   `node new-term.js soc_<year>_<period>.json` (`--dry-run` first). It rebuilds `schedule.json`
   (WebReg-style section codes, meeting rows, final-exam rows parsed from each section's
   `Sched` text, buildings resolved to the coordinates map), resets `data.json`'s term-derived
   state (`off`, `cur`, `fa`, `newProf`, `seats`; drops last term's src=2 / src=3 rows, adds
   src=3 rows for offered courses with no instructor and src=4 catalog rows for courses no
   longer offered), flips `TERM_CODE`, and writes `ucsd-seats-<year>-<period>.json` for the
   steps below.
2. `node merge-schedule.js ucsd-seats-<year>-<period>.json` — this term's `fa` / `cur` /
   `newProf` and a src=2 row per instructor with no grade history on the course.
3. **Re-verify `alias`**: renames are resolved by *course overlap*, so when a professor's course
   set changes, an old alias can start matching a same-surname stranger. `healthcheck.js` flags
   aliases that are no longer current-term instructors; confirm each one by hand.
4. `node merge-seats.js ucsd-seats-<year>-<period>.json` (course-page links for the new term;
   `merge-set.js` only if you have a fresh evaluations export), then
   `node sync-current.js ucsd-seats-<year>-<period>.json`.
5. `node align-packages.js` — re-align TSS seat packages to schedule sections, so seminar /
   special-topics courses (AWP, MCWP/WCWP, ECE 285-style topics) link each section group to its
   OWN package page instead of the first group's — and lecture + lab/discussion courses (CHEM 43A,
   BILD 1) link each lab/discussion to its own package, matched by section code (same-time labs
   can't be told apart by time). Both a seats refresh and a schedule refresh
   invalidate the alignment, so run it after either.
6. `node healthcheck.js` → prune orphans, fill coverage gaps.
7. `node build.js`, then commit.

During the quarter, `tss-scraper/auto-refresh.js` can repeat steps 2–7 on a schedule (seats,
instructors, rooms) from your own signed-in Chrome. See `tss-scraper/README.md`.

## Regenerating data.json / schedule.json

`data.json` is produced by joining grade JSONs, RMP professors, and the term's catalog. Since
Winter 2027 the current-term instructor columns (`fa` map + `cur` flag) and `schedule.json` are
rebuilt each quarter by `new-term.js` from a scrape of UCSD's own Schedule of Classes in TSS
(see the per-term checklist above). The building coordinates in `schedule.json` and the
walk/bike matrix in `walkbike.json` were seeded from the
[WebReg Course Planner](https://github.com/SahirSSharma/WebReg-Course-Planner)
`data/buildings.json` (MIT-licensed, © Sahir Sharma) — huge thanks — and the Fall 2026 term was
built entirely on its `data/catalog.json` snapshot. The schemas (`cols` / `titles` / `recs` /
`fa` / `alias` / `newProf`, and `secCols` / `courses` / `buildings`) are self-describing.

A building that first appears in a new term has no walk/bike row until it is added to
`schedule.json`'s `buildings` map (name exactly as TSS prints it, `[lat, lon]`) and
`walkbike.json` is regenerated with `node walkbike-gen.js` (OpenStreetMap pedestrian / bicycle
routing via the public Valhalla server; `--dry-run` compares with the current file first);
until then the app simply shows no distance for it. `new-term.js` lists such buildings.
