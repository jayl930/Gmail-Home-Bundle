# How changes land (GitHub Flow)

Several people and AI agents work on this repo at the same time, so every
change follows the same short path.

1. **Start from the latest `main`.** `git fetch origin main && git switch -c <branch> origin/main`.
   One branch per change. Never branch from another open PR.
2. **Keep the PR small.** One change, one PR. Split anything bigger.
3. **Don't touch the version.** `package.json` holds only `MAJOR.MINOR`.
   The build sets the third number from the commit count and shows the commit
   id in `version_name` (see `wxt.config.ts`). Bump `MAJOR.MINOR` only on
   purpose, in its own PR.
4. **Run the checks.** `npm run check` = type check, unit tests, build, then
   every e2e script against the fake Gmail page (`e2e/fake-gmail.html`).
   One e2e script: `node e2e/run-all.mjs archive`.
5. **Open the PR.** CI runs the same checks; `main` refuses a PR whose CI
   fails. Before merging, bring the branch up to date with `main` (merge or
   rebase `main` into it), rerun the checks, and resolve conflicts by keeping
   both changes' intent. The owner says "merge" in the thread; then it merges
   (squash).
6. **Design choices wait for the owner.** If the PR changes how something looks
   or behaves in a way nobody has agreed yet, do not merge it until the owner picks.
7. **After merge, test on `main`.** CI publishes every push to `main` as the
   release `main-latest` (`gmail-home-bundle-main.zip` + `version.txt`). The
   browser's unpacked-extension folder is filled **only** from that zip: unzip
   it over the folder, reload the extension, reload Gmail. Never copy a branch
   build there. Check the version on the extensions page against
   `version.txt`, then test the change on real Gmail. If it is broken, revert
   the PR (one click on GitHub) or fix forward in a new PR.
8. **Nothing stays open.** 0 open PRs, browser version = latest `main`.

## What the checks cover

- `npm run compile`: TypeScript type check of the whole project.
- `npm test`: unit tests (Vitest) for bundle grouping, Gmail URL/hash handling,
  navigation and Home queries.
- `npm run build`: the extension builds.
- `npm run e2e`: loads the built extension into headless Chromium on a fake
  Gmail page and drives it with the keyboard (panel, archive, delete, scan,
  Home, settings, log...). A script fails on a crash, a timeout, a page error,
  or a printed `FAIL`. Most scripts print what they saw rather than assert
  every value, so read their output when you change the area they cover.

The fake page is not Gmail: anything that depends on real Gmail behavior still
needs a check in a real browser before merge.
