# Beta Browser automatic updates

## Configuration already set

The updater and Electron Builder publisher both point to:

- GitHub owner: `braxthedev`
- Repository: `beta-browser`
- Release channel: stable GitHub Releases

The workflow is `.github/workflows/release.yml`. It runs when a `v*` tag is pushed, builds on a Windows GitHub Actions runner, executes the project checks, and publishes the NSIS installer plus update metadata using the repository-scoped `GITHUB_TOKEN`.

## Current publication (0.8.2)

From the extracted project root, double-click `BETAPUBLISH.cmd`. It checks/installs Git and GitHub CLI, prompts for browser-based GitHub authentication, pushes the repository and `v0.8.2` tag, watches the workflow, downloads the installer, and offers to launch it. It does not store a personal access token in the source.

This repository is public. Publishing sends the project source to GitHub. Keep secrets and personal files out of the project folder.

## Later releases

For each new version:
1. Change `package.json` version to a new semantic version, e.g. `0.8.2`.
2. Update `CHANGELOG.md` and the QA version marker.
3. Run all tests (`npm test`) on the source.
4. Commit/push the source to `main`.
5. Push a new matching tag, e.g. `v0.8.2`.

GitHub Actions builds and publishes the Windows installer and `latest.yml`. Installed copies check at startup and every six hours by default, automatically download updates, then install when the user restarts or quits if auto-install-on-quit is on.

## User requirements

- Normal users: no Node.js, Git or GitHub CLI. They install the Setup `.exe` and use the browser.
- Release publisher: the one-click helper installs Git and GitHub CLI and authenticates once. The actual build runs remotely on GitHub Actions using Node.js 24.23.0.
- Source developer: local builds use Node.js 24.23.0+ and npm.

## Notes

- Update checks are disabled in source/development mode (`app.isPackaged` is false) by design.
- The generated installer is unsigned unless a code-signing certificate is configured. Windows may show a SmartScreen/unverified-publisher warning.
- Do not overwrite or reuse release tags. Publish a higher version for every update.
