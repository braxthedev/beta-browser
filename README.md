# Beta Browser 0.8.7

A Windows desktop browser built on Electron/Chromium. This 0.8.7 release keeps the existing Beta Browser feature set and adds reliable in-app automatic updates plus Bit as the real Beta Browser **B** icon.

## What's new in 0.8.7
- The workflow generates `latest.yml` from the exact built installer (the local build intentionally uses `--publish never`) and GitHub releases include the three assets required by `electron-updater`: `BetaBrowserInstaller.exe`, `BetaBrowserInstaller.exe.blockmap`, and `latest.yml`.
- When a newer stable release is found, Beta Browser shows an in-app update prompt and downloads in the background. Choose **Later** to keep browsing, or **Restart & install** when the download finishes. No website visit is needed.
- Beta Explore now uses the actual Beta Browser B app icon as Bit, instead of a separate animal illustration.
- The publisher verifies all three update assets before it reports a release as ready. It preserves repository history and existing tags; it does not reset or force-push.

## Existing features retained
Beta Home and Google Search; tabs and session restore; workspaces; bookmarks, history and downloads; themes and global image/video wallpaper; Beta Account, Credits and Rewards; Beta Market and Creator tools; offline mini-games; extensions; network speed test; video Picture-in-Picture; external app permission prompts; maintenance controls; and the 22-step Beta Explore guide.

## Build and publish
1. Extract the complete `BetaBrowser-0.8.7` folder.
2. Double-click `BETAPUBLISH.cmd`.
3. Sign in to GitHub as `braxthedev` when prompted.
4. The helper runs the full test suite, pushes the source and `v0.8.7` tag without deleting history, starts the Windows GitHub Actions build, verifies the release assets, downloads `BetaBrowserInstaller.exe` to Downloads, and offers to launch Setup.

The repository is public: https://github.com/braxthedev/beta-browser. Do not put passwords, tokens, private keys or personal files in the project folder. Normal users do not need Node.js, Git or GitHub CLI.

## Automatic updates and the 0.8.1 first-upgrade note
Installed builds check GitHub Releases on startup and periodically. The updater downloads in the background and can install on restart/quit. From 0.8.7 onward, the browser also shows an in-app prompt with **Later** and **Restart & install**.

**If you are still on 0.8.1:** that older build already has background checking/downloading code, but it does not contain the new in-app prompt UI. You may need to install 0.8.7 once manually if the older updater cannot find the missing update metadata on its current release feed. After 0.8.7 is installed, future updates use the in-app prompt and do not require visiting the website.

## Tests
Run `npm test`. Automated checks cover project structure, navigation, sessions, PiP, accounts, themes, wallpaper, Beta Explore, publishing and the updater release metadata. These checks do not replace a real Windows installer/GUI test or a hosted GitHub release test.
