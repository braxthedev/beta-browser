# Beta Browser automatic updates

## Stable update feed
The installed app uses `electron-updater` with GitHub Releases from `braxthedev/beta-browser`. `update-config.json` enables startup checks, six-hour checks, background download and install-on-quit.

Every stable Windows release must publish all three files: `BetaBrowserInstaller.exe`, `BetaBrowserInstaller.exe.blockmap`, and `latest.yml`. The installer is the app; the YAML metadata tells `electron-updater` which version and file to download; the blockmap supports differential updates. Because the build intentionally uses `--publish never`, a project script generates `latest.yml` directly from the installer SHA-512 and byte size. The workflow verifies and uploads all three. The publisher refuses to call a release update-ready if any are missing.

## User experience from 0.8.5
When a newer version is detected, Beta Browser displays an in-app prompt. The download runs in the background. **Later** closes the prompt while browsing continues; after download completes, the prompt offers **Restart & install**. Users do not need to visit the website. Updates can also install when the user quits the app, according to `autoInstallOnQuit`.

## Important: moving from 0.8.1
Version 0.8.1 already contains the background updater code but predates the new update prompt UI. It cannot display the new prompt until 0.8.5 is installed. If its updater feed does not have valid `latest.yml` metadata, install 0.8.5 once manually. Subsequent updates use the in-app prompt.

## Publishing a new version
1. Set the same semantic version in `browser-config.json` and `package.json` (the sync script aligns them).
2. Update `CHANGELOG.md` and QA notes.
3. Run `npm test`.
4. Run `BETAPUBLISH.cmd`.
5. Verify the release contains the installer, blockmap and `latest.yml`.

The publisher preserves Git history and existing tags; never delete tags or reset the repository to retry a release.

## Notes
- Update checks are disabled in source/development mode (`app.isPackaged` is false).
- The generated installer is unsigned unless code signing is configured.
- Publish a higher version for every update; do not overwrite or reuse release tags.
