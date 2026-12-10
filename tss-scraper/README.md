# TSS scraper and scheduled refresh

`tss-scrape.js` is a DevTools-console scraper for TSS. It reads only what your own signed-in
session can already see, one request at a time with a rate limit. It writes
`ucsd-seats-<year>-<period>.json`, which `merge-schedule.js` and the steps after it consume.

`auto-refresh.js` runs that scraper on a schedule on your own computer and publishes the result.
TSS needs your UCSD sign-in with Duo, which no server can do for you. So the scheduled job reuses
a dedicated Chrome profile that you sign in to yourself.

## One-time setup
```bash
cd tss-scraper && npm install && cd ..        # playwright-core; it drives your installed Chrome/Edge
node tss-scraper/auto-refresh.js --login      # a Chrome window opens: sign in to TSS (SSO + Duo)
node tss-scraper/auto-refresh.js --dry-run    # scrape + update data, show the diff, commit nothing
git checkout -- . && git clean -fd            # throw the dry run's changes away
node tss-scraper/auto-refresh.js --install 6  # run every 6 hours (launchd / Task Scheduler / cron)
```
The job commits to `main` and pushes. Run it from a clone with `main` checked out, where `git push`
already works without a prompt.

## What a run does
1. It opens a course page of this quarter in the signed-in profile (`~/.easy-a-radar/tss-profile`).
   If TSS has signed you out, the run stops and asks you to run `--login` again. On macOS you also get
   a notification.
2. It injects `tss-scrape.js` and runs `TSS.discover()` and `TSS.harvest()`. The result is saved as
   `ucsd-seats-<year>-<period>.json`, which git ignores.
3. It rejects a scrape with fewer than 80% of the schedule's courses. That happens when a session
   expires mid-run or TSS has an outage.
4. It runs `merge-schedule.js`, which updates seats, instructors and rooms, then `merge-seats.js`,
   `sync-current.js`, `align-packages.js` and `build.js`.
5. It checks that the unit tests pass and that every inline `<script>` in `index.html` parses.
6. If anything changed, it commits `data: TSS refresh <time>` and pushes to `main`, and Vercel deploys.
   If any step fails, it resets the tree and `main` stays untouched.

TSS and UCSD SSO keep you signed in with *session* cookies, which Chrome drops when it closes.
`--login` therefore saves them to `~/.easy-a-radar/tss-cookies.json`, and each run loads them back.
That file holds your TSS session, so keep it private. The browser runs as a normal window parked
off-screen rather than headless.

Logs: `~/.easy-a-radar/auto-refresh.log`. Remove the schedule with `--uninstall`. Use
`--from <file>` to run the pipeline on a scrape you already have. Use `--show` to watch the browser.

A new quarter is a different job: run `new-term.js` by hand first (see the main README). After that,
the scheduled refresh keeps the new quarter current.
