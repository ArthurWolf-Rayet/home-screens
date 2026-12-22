# AGENTS.md

This checkout is a fork: `ArthurWolf-Rayet/home-screens`. It is not the
upstream `home-screens/home-screens`. Read `CLAUDE.md` for the codebase
itself. This file is the workflow for this machine and the live hub.

## What runs where

- The hub is the Raspberry Pi at `192.168.1.74` (user `admin`, SSH key
  `~/.ssh/id_ed25519`). The app lives in `/opt/home-screens/current` and its
  data in `/opt/home-screens/current/data`. It runs the standalone tarball
  build, with no git checkout and no source tree.
- The Pi systemd drop-in
  `/etc/systemd/system/home-screens.service.d/github-repo.conf` sets
  `HS_GITHUB_REPO=ArthurWolf-Rayet/home-screens`. The version check and the
  updater read releases from this fork only.
- Development is on Windows with Git Bash. Do not emulate or simulate the Pi
  locally (no QEMU, no `scripts/dev/emulate-install.sh`). Testing is done with
  versioned GitHub releases installed on the real Pi.
- Never copy app code to the Pi with `scp`, `rsync` or `scripts/deploy.sh`.
  The updater is the only way code reaches the Pi.

## Release and test loop

1. Start from `origin/main`: `git fetch origin`, then rebase or merge as
   needed. Keep fork-only commits few and separate from upstream commits.
2. Commit and merge to `main`, then push `main` to `origin`. CI
   (`.github/workflows/ci.yml`) runs lint, unit tests, typecheck and the
   production build on Linux. A red CI must be fixed before a release.
3. Tag a release on the commit to test. Fork versions are `X.Y.NN`: `X.Y`
   tracks the upstream release line and `NN` is the fork's own revision
   (`1.18.01`, then `1.18.02`). Edit `package.json` and `package-lock.json`
   by hand; `npm version` rejects the leading zero. A tag containing `-`
   (for example `v1.19.0-beta.1`) publishes a GitHub prerelease. A stable Pi
   does not offer prereleases in its default channel.
4. Push the tag: `git push origin vX.Y.Z`. The Release workflow
   (`.github/workflows/release.yml`) builds
   `home-screens-vX.Y.Z.tar.gz` and `.sha256` in `build-tarball.yml` and
   publishes the GitHub Release. The release notes default to the commits;
   `RELEASE_NOTES/vX.Y.Z.md` replaces them when present.
5. On the Pi: open Settings → System → **Check for updates**
   (`GET /api/system/version?check=true`, which skips the 1-hour GitHub
   cache), then press **Install** (`POST /api/system/upgrade`). This runs the
   tarball upgrade and restarts the service.
6. Auto-update is off by default. When on, it runs once a day at
   `settings.autoUpdate.time` (default 04:00), never on demand. Use Check
   for updates to test a release at once.
7. To withdraw a bad release, mark it as a prerelease on GitHub: stable
   devices stop offering it and a device already on it is offered the
   previous stable. You can also install an older tag from the tag list in
   Settings → System. Release asset names use the tag as-is, so keep the
   leading `v`.

The Nightly workflow (`.github/workflows/nightly.yml`) also publishes a
`vX.Y.Z-dev.YYYYMMDD` prerelease from `main` when CI is green, at 01:17
America/Chicago. It can be started by hand with `workflow_dispatch`. Use a
tagged `-beta.N` release when a test build is needed now.

## Upstream updates

Upstream commits can break the fork's changes. Upstream code reaches the Pi
only when it is merged into this fork and a release is tagged.

- Merge or rebase `home-screens/home-screens` `main` into the fork `main`.
- Run `npx tsc --noEmit`, `npm run lint` and `npm test` locally where they
  work, then let CI confirm on Linux.
- Test upstream changes as a prerelease tag first (`vX.Y.Z-beta.N`) through
  Check for updates on the Pi, then tag the stable `vX.Y.Z`.

## Windows notes

- `npm run build` runs `scripts/build.mjs`. It sets
  `NODE_OPTIONS=--max-old-space-size=3072` and runs `next build`, so it works
  on Windows and on Linux CI.
- Test sandboxes link files with `linkInto` in
  `scripts/lib/sandbox-link.ts`: a symlink on POSIX, a junction for
  directories and a hard link or copy for files on Windows.
- The vitest `scripts` project (bash tests for shell scripts) is skipped on
  Windows in `vitest.config.ts`. It runs in CI and on Linux.
- Full `npm test` is not reliable on Windows (some suites hang). Run the
  test file for the change: `npx vitest run <path>`.
- `.gitattributes` forces LF for `*.sh`, `*.py`, `*.mjs` and
  `scripts/system-files/*`. Never commit CRLF in those files.
- `data/` is local state. Never commit it.
