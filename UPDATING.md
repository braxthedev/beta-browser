# Beta Browser automatic updates

## Stable update feed
The installed app uses `electron-updater` with GitHub Releases from `braxthedev/beta-browser`. Every stable Windows release must publish `BetaBrowserInstaller.exe`, `BetaBrowserInstaller.exe.blockmap`, and `latest.yml`. The installer is the app; the YAML metadata tells `electron-updater` which version and file to download; the blockmap supports differential updates. The build intentionally uses `--publish never`, so a project script generates `latest.yml` directly from the installer SHA-512 and byte size. The workflow verifies and uploads all three assets.

## Update experience in 0.8.7
- Check once shortly after startup, then every 10 minutes while automatic checks are enabled.
- When a newer version is found, show an in-app **Download update** prompt. No update data downloads until the user accepts.
- After acceptance, download quietly in the background while browsing continues. Progress is shown in the prompt and Settings → Updates.
- When ready, choose **Restart to update**. The NSIS updater runs silently over the existing installation; it does not create another installed copy or open the normal first-install wizard.
- Closing the browser does not unexpectedly install an update. **Later** defers the prompt; the Settings → Updates page retains a Download update action.

The downloaded installer is an updater-managed temporary package, not a second installed application or a file saved in Downloads. The updater replaces the existing app in its current install location. A Windows permission prompt may still appear if the original installation was made for all users or into a protected folder.

## Important: moving from older versions
A version cannot acquire updater code it was not built with. If an older installed build does not have the in-app updater, install a newer build once manually. The published `v0.8.6` release is already on GitHub, so this updater change is versioned as `v0.8.7` rather than reusing `v0.8.6`; the app only offers updates with a higher version number.

## Publishing a new version
1. Set the same semantic version in `browser-config.json` and `package.json` (the sync script aligns them).
2. Update `CHANGELOG.md` and QA notes.
3. Run `npm test`.
4. Run `BETAPUBLISH.cmd`.
5. Verify the release contains the installer, blockmap and `latest.yml`.

The publisher preserves Git history and existing tags; it never resets the repository, deletes tags or force-pushes. Publish a higher version for every update; do not overwrite or reuse release tags.

## Notes
- Update checks are disabled in source/development mode (`app.isPackaged` is false).
- The generated installer is unsigned unless code signing is configured.
