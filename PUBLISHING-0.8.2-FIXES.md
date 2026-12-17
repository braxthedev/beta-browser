# Beta Browser 0.8.2 publishing fixes

- The wallpaper test now checks that `package.json` and `browser-config.json` agree, instead of requiring a stale hard-coded version.
- `BETAPUBLISH.cmd` supports both a flattened ZIP and an outer folder containing `BetaBrowser\`.
- Publishing no longer deletes an existing same-version GitHub release. If duplicate release entries exist, it stops without deleting anything.
- The publisher identifies the manually dispatched `release.yml` run and waits for GitHub's release API to expose the release before checking for the exact `BetaBrowserInstaller.exe` asset.
- The workflow explicitly creates a published (not draft/prerelease) release and uploads only the installer.
- The publisher continues to preserve existing tags and branch history; it does not force-push or run a repository reset.

Run `npm test` from this folder before publishing. The publishing helper still requires Windows, Git, GitHub CLI authentication as `braxthedev`, Node.js, and permission to publish to `braxthedev/beta-browser`.

## Additional pre-publish safety

The publisher now runs the complete `npm test` suite locally after synchronizing the version and before staging or pushing source. If a test fails, it stops before changing GitHub. The Git workflow remains history-preserving: no reset, force-push, tag deletion or release deletion is performed.

## Beta Shop improvements

The built-in shop now includes four additional free theme presets, plus search and sorting controls. These are starter catalogue improvements; they do not turn the current local profile store into a hosted global marketplace.
