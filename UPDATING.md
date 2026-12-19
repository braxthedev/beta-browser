# Veyro release and automatic update notes

## Client updates
Installed Windows builds use `electron-updater` with the existing GitHub Releases feed `braxthedev/beta-browser`. The repository slug is intentionally retained for compatibility with installed versions. Each stable release publishes `VeyroInstaller.exe`, `VeyroInstaller.exe.blockmap` and `latest.yml`.

The browser checks on startup and every 10 minutes. It prompts before downloading; accepted downloads run in the background. Restarting installs the update over the existing application.

## Version source
`browser-config.json` is canonical. Run `node scripts/sync-config-version.js` to synchronize `package.json` and `update-config.json`. The publisher runs this before tests and release creation. All three version values must match.

## Publish
1. Update `browser-config.json` and `CHANGELOG.md`.
2. Run `VEYROPUBLISH.cmd` on Windows.
3. The publisher runs `npm test`, commits and pushes normally, preserves existing history/tags/releases, and dispatches `.github/workflows/release.yml`.
4. The workflow builds the x64 NSIS installer and uploads the installer, blockmap and `latest.yml`.

Do not put a GitHub token in source code or committed files. The publisher uses GitHub CLI authentication.
