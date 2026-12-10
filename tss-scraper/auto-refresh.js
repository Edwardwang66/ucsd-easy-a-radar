#!/usr/bin/env node
// auto-refresh.js — refresh this quarter's seats / instructors / rooms from TSS on a schedule.
// Runs on YOUR computer: TSS needs your UCSD sign-in (with Duo), which a server can't do.
//
//   cd tss-scraper && npm install          # once: installs playwright-core (uses your Chrome)
//   node tss-scraper/auto-refresh.js --login     # once (and whenever TSS signs you out):
//                                                #   a Chrome window opens — sign in to TSS
//   node tss-scraper/auto-refresh.js --dry-run   # scrape + update data, show the diff, commit nothing
//   node tss-scraper/auto-refresh.js             # scrape, update, check, commit + push to main
//   node tss-scraper/auto-refresh.js --install 6 # run it every 6 hours (macOS / Windows / Linux)
//   node tss-scraper/auto-refresh.js --uninstall
//   node tss-scraper/auto-refresh.js --from ucsd-seats-2026-3.json   # skip scraping, use a file
//
// One run: open TSS in a dedicated Chrome profile that keeps your sign-in
// (~/.easy-a-radar/tss-profile) → inject tss-scrape.js and run TSS.harvest() → save
// ucsd-seats-<year>-<period>.json → merge-schedule.js, merge-seats.js, sync-current.js,
// align-packages.js, build.js → checks (unit tests, page scripts parse, the scrape isn't
// suspiciously small) → if anything changed, commit and push to origin/main (Vercel
// deploys it). Any failure leaves main untouched and is written to
// ~/.easy-a-radar/auto-refresh.log. If TSS has signed you out, the run stops and asks
// you to run --login again (macOS also shows a notification).
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const REPO = path.resolve(__dirname, "..");
const HOME = path.join(os.homedir(), ".easy-a-radar");
const PROFILE = path.join(HOME, "tss-profile");
const LOG = path.join(HOME, "auto-refresh.log");
const LOCK = path.join(HOME, "auto-refresh.lock");
// TSS / UCSD SSO sign-in cookies are SESSION cookies: Chrome drops them when it closes,
// even in a persistent profile. Save them after signing in and put them back each run.
const STATE = path.join(HOME, "tss-cookies.json");
const SCRAPER = path.join(__dirname, "tss-scrape.js");
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const opt = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };

fs.mkdirSync(HOME, { recursive: true });
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.join(" ")}`;
  console.log(line);
  try { fs.appendFileSync(LOG, line + "\n"); } catch (e) {}
}
function notify(msg) {
  log("NOTICE:", msg);
  try {
    if (process.platform === "darwin") execFileSync("osascript", ["-e", `display notification ${JSON.stringify(msg)} with title "Easy-A Radar"`]);
  } catch (e) {}
}
function run(cmd, args, { quiet = false } = {}) {
  // no shell: on Windows node lives under "C:\Program Files\nodejs", and a shell would split that path
  const r = spawnSync(cmd, args, { cwd: REPO, encoding: "utf8", shell: false, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || "") + (r.stderr || "");
  if (!quiet) out.split("\n").filter(Boolean).forEach((l) => log("   ", l));
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status})`);
  return out;
}
const git = (...a) => run("git", a, { quiet: true }).trim();

// ---------------- scheduling ----------------
const TASK = "edu.easy-a-radar.refresh";
function install(hours) {
  const node = process.execPath, script = __filename;
  if (process.platform === "darwin") {
    const plist = path.join(os.homedir(), "Library", "LaunchAgents", TASK + ".plist");
    fs.writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${TASK}</string>
  <key>ProgramArguments</key><array><string>${node}</string><string>${script}</string></array>
  <key>WorkingDirectory</key><string>${REPO}</string>
  <key>StartInterval</key><integer>${hours * 3600}</integer>
  <key>StandardOutPath</key><string>${path.join(HOME, "launchd.out")}</string>
  <key>StandardErrorPath</key><string>${path.join(HOME, "launchd.err")}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${process.env.PATH}</string></dict>
</dict></plist>
`);
    spawnSync("launchctl", ["unload", plist]);
    execFileSync("launchctl", ["load", "-w", plist]);
    console.log(`Installed: runs every ${hours} h while you're logged in (${plist}).`);
  } else if (process.platform === "win32") {
    execFileSync("schtasks", ["/Create", "/F", "/SC", "HOURLY", "/MO", String(hours), "/TN", "EasyARadarRefresh",
      "/TR", `"${node}" "${script}"`]);
    console.log(`Installed: Task Scheduler task "EasyARadarRefresh", every ${hours} h.`);
  } else {
    console.log(`Add this line with \`crontab -e\`:\n0 */${hours} * * * cd "${REPO}" && "${node}" "${script}" >> "${LOG}" 2>&1`);
  }
}
function uninstall() {
  if (process.platform === "darwin") {
    const plist = path.join(os.homedir(), "Library", "LaunchAgents", TASK + ".plist");
    spawnSync("launchctl", ["unload", plist]); try { fs.unlinkSync(plist); } catch (e) {}
  } else if (process.platform === "win32") spawnSync("schtasks", ["/Delete", "/F", "/TN", "EasyARadarRefresh"]);
  else console.log("Remove the line from `crontab -e`.");
  console.log("Uninstalled.");
}

// ---------------- browser ----------------
function loadPlaywright() {
  for (const m of ["playwright-core", "playwright"]) {
    try { return require(require.resolve(m, { paths: [__dirname, REPO] })); } catch (e) {}
  }
  throw new Error("playwright-core is not installed — run: cd tss-scraper && npm install");
}
// A real (headed) browser window — UCSD sign-in can treat headless Chrome differently —
// parked off-screen unless `visible` (the --login window, or --show).
async function openBrowser(visible) {
  const { chromium } = loadPlaywright();
  const args = visible ? [] : ["--window-position=-32000,-32000", "--window-size=1280,900"];
  let last, ctx = null;
  for (const channel of ["chrome", "msedge", undefined]) {           // your installed Chrome first
    try { ctx = await chromium.launchPersistentContext(PROFILE, { headless: false, channel, args, viewport: { width: 1280, height: 900 }, acceptDownloads: true }); break; }
    catch (e) { last = e; }
  }
  if (!ctx) throw new Error("couldn't start Chrome/Edge: " + (last && last.message));
  try { const st = JSON.parse(fs.readFileSync(STATE, "utf8")); if (st.cookies && st.cookies.length) await ctx.addCookies(st.cookies); } catch (e) {}
  return ctx;
}
async function saveCookies(ctx) {
  try { fs.writeFileSync(STATE, JSON.stringify(await ctx.storageState())); } catch (e) { log("couldn't save the TSS cookies:", e.message); }
}
// After loading a TSS page, give UCSD SSO up to a minute to bounce back on its own.
async function waitSignedIn(page, ms) {
  const until = Date.now() + ms;
  for (;;) {
    try { if (await signedIn(page)) return true; } catch (e) {}
    if (Date.now() > until) return false;
    await page.waitForTimeout(3000);
  }
}
// A detail page of this quarter: any TSS link stored in data.json for the current term.
function startUrl() {
  if (opt("--url")) return opt("--url");
  const data = JSON.parse(fs.readFileSync(path.join(REPO, "data.json"), "utf8"));
  const u = Object.values(data.seats || {}).map((s) => s.u).find((x) => /tss\.ucsd\.edu/.test(x || ""));
  if (!u) throw new Error("no TSS link in data.json — pass --url <a TSS course page of this quarter>");
  return u;
}
async function signedIn(page) {
  if (!/(^|\.)tss\.ucsd\.edu$/.test(new URL(page.url()).hostname)) return false;
  // Signed out, TSS answers these with the HTML sign-in page instead of data.
  return page.evaluate(async () => {
    const probe = async (url, type) => {
      try { const r = await fetch(url, { credentials: "same-origin" }); return r.ok && type.test(r.headers.get("content-type") || ""); }
      catch (e) { return false; }
    };
    return (await probe("/sap/bc/ui2/start_up", /json/i))                       // the Fiori launchpad's user/session service
      || (await probe("/sap/opu/odata/sap/YUCSD_CON_MODULE_SRV/$metadata", /xml/i));
  });
}

async function login() {
  const ctx = await openBrowser(true);
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(startUrl(), { waitUntil: "domcontentloaded" });
  console.log("Sign in to TSS in the Chrome window (UCSD SSO + Duo). This window closes by itself once you're in.");
  const until = Date.now() + 10 * 60 * 1000;
  while (Date.now() < until) {
    await page.waitForTimeout(3000);
    try {
      if (await signedIn(page)) {
        await page.waitForTimeout(2000);
        await saveCookies(ctx);
        console.log("Signed in — saved the session for the scheduled runs (" + STATE + ").");
        await ctx.close(); return;
      }
    } catch (e) {}
  }
  await ctx.close();
  throw new Error("timed out waiting for the TSS sign-in");
}

async function scrape() {
  const ctx = await openBrowser(flag("--show"));
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    await page.goto(startUrl(), { waitUntil: "domcontentloaded", timeout: 120000 });
    if (!(await waitSignedIn(page, 60000))) {
      log("not signed in; page is " + page.url().slice(0, 120));
      notify("TSS signed you out — run: node tss-scraper/auto-refresh.js --login"); return null;
    }
    await saveCookies(ctx);                                           // keep any renewed session cookies
    // back on the course page (SSO may have bounced through other URLs), then let the
    // Fiori app load and call its OData services, which discover() looks for
    if (!/tss\.ucsd\.edu\/fiori/.test(page.url())) await page.goto(startUrl(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(6000);
    await page.addScriptTag({ path: SCRAPER });
    const term = await page.evaluate(() => ({ year: TSS.cfg.year, period: TSS.cfg.period }));
    if (!term.year || !term.period) throw new Error("couldn't read the quarter from the TSS page");
    log(`scraping TSS ${term.year}/${term.period} (this takes a while)…`);
    const dl = page.waitForEvent("download", { timeout: 90 * 60 * 1000 });
    const info = await page.evaluate(async () => {
      await TSS.discover();
      const out = await TSS.harvest();
      return { courses: out && out.courses ? out.courses.length : 0, errors: TSS.state.errors.length };
    });
    const file = path.join(REPO, `ucsd-seats-${term.year}-${term.period}.json`);
    await (await dl).saveAs(file);
    log(`scraped ${info.courses} courses (${info.errors} module errors) -> ${path.basename(file)}`);
    await saveCookies(ctx);
    return { file, ...info };
  } finally { await ctx.close(); }
}

// ---------------- checks ----------------
function pageScriptsParse() {
  const html = fs.readFileSync(path.join(REPO, "index.html"), "utf8");
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const tmp = path.join(os.tmpdir(), "easy-a-radar-check.js");
  blocks.forEach((b, i) => {
    fs.writeFileSync(tmp, b);
    const r = spawnSync(process.execPath, ["--check", tmp], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`inline <script> #${i} in index.html doesn't parse:\n${r.stderr}`);
  });
}
function sanity(file) {
  const x = JSON.parse(fs.readFileSync(file, "utf8"));
  const courses = (x.courses || []).filter((c) => (c.packages || []).some((p) => (p.sections || []).length));
  const sched = JSON.parse(fs.readFileSync(path.join(REPO, "schedule.json"), "utf8"));
  const expect = Object.keys(sched.courses || {}).length;
  // a scrape that lost most modules (expired session mid-run, TSS outage) must not overwrite good data
  if (courses.length < expect * 0.8) throw new Error(`scrape has ${courses.length} courses with sections, expected about ${expect} — not using it`);
  return courses.length;
}

// ---------------- main ----------------
async function main() {
  if (flag("--install")) return install(Math.max(1, +opt("--install") || 6));
  if (flag("--uninstall")) return uninstall();
  if (flag("--login")) return login();

  // one run at a time
  try { const st = fs.statSync(LOCK); if (Date.now() - st.mtimeMs < 3 * 3600 * 1000) { log("another run is in progress — skipping"); return; } } catch (e) {}
  fs.writeFileSync(LOCK, String(process.pid));
  const dry = flag("--dry-run");
  try {
    // start from a clean, current main
    if (git("status", "--porcelain")) throw new Error("the repo has uncommitted changes — commit or stash them first");
    if (!dry) {
      if (git("rev-parse", "--abbrev-ref", "HEAD") !== "main") throw new Error("check out main first (git checkout main)");
      git("pull", "--ff-only", "origin", "main");
    }
    const got = opt("--from") ? { file: path.resolve(opt("--from")) } : await scrape();
    if (!got) return;
    const n = sanity(got.file);
    log(`scrape looks complete (${n} courses with sections); updating data…`);
    const f = got.file;
    const summary = run(process.execPath, ["merge-schedule.js", f]);
    run(process.execPath, ["merge-seats.js", f]);
    run(process.execPath, ["sync-current.js", f]);
    run(process.execPath, ["align-packages.js"]);
    try { run(process.execPath, ["healthcheck.js"], { quiet: true }); } catch (e) { log("healthcheck reported findings (not blocking) — see `node healthcheck.js`"); }
    run(process.execPath, ["build.js"]);
    pageScriptsParse();
    run(process.execPath, ["--test", ...fs.readdirSync(path.join(REPO, "tests")).filter((x) => x.endsWith(".test.js")).map((x) => path.join("tests", x))], { quiet: true });
    const changed = git("status", "--porcelain");
    if (!changed) { log("no changes — TSS matches what's live"); return; }
    const pick = (re) => ((summary.match(re) || [])[1] || "0").trim();
    const msg = `data: TSS refresh ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC\n\n` +
      `seats changed ${pick(/seats matched\/changed:\s*\d+\s*\/\s*(\d+)/)}, instructors filled ${pick(/instructors filled\s*:\s*(\d+)/)}, ` +
      `fixed ${pick(/instructors fixed\s*:\s*(\d+)/)}, rooms updated ${pick(/rooms updated\s*:\s*(\d+)/)}.\nAutomated by tss-scraper/auto-refresh.js.`;
    if (dry) { log("dry run — changes left in the working tree:\n" + git("diff", "--stat")); log("commit message would be:\n" + msg); return; }
    git("add", "-A");
    git("commit", "-q", "-m", msg);
    git("push", "-q", "origin", "main");
    log("pushed to main — Vercel will deploy it in a minute");
  } catch (e) {
    log("FAILED:", e.message);
    if (!dry) { try { git("reset", "--hard", "-q", "HEAD"); git("clean", "-fdq"); } catch (e2) {} }   // the tree was clean when we started
    notify("Easy-A Radar refresh failed: " + e.message.split("\n")[0]);
    process.exitCode = 1;
  } finally { try { fs.unlinkSync(LOCK); } catch (e) {} }
}
main().catch((e) => { log("FAILED:", e.message); process.exitCode = 1; });
