# Veyro publishing notes

- `VEYROPUBLISH.cmd` supports a normal extracted Veyro project folder and an outer folder containing `Veyro\`.
- `scripts/publishing/publish-release.ps1` resolves the project root by walking upward to `package.json`.
- `browser-config.json` is the canonical version. The sync script updates `package.json` and `update-config.json` before the test suite.
- Publishing uses the existing `braxthedev/beta-browser` repository slug and preserves Git history, tags and existing release entries so installed copies keep their update feed.
- The publisher removes only the exact old `VeyroInstaller.exe` and its blockmap from Downloads before downloading a replacement. It never sweeps unrelated files.
