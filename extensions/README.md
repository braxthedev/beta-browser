# Extensions

Beta Browser's Chromium session can load compatible **unpacked** extensions from a folder containing `manifest.json`.

Open **Extensions → Load unpacked extension folder** and select that folder. Beta Browser remembers the folder path and asks Electron to reload it at each launch.

Compatibility note: Electron implements only a subset of the Chrome Extensions APIs. Packed `.crx` files and arbitrary Chrome Web Store installs are not supported by this loader, and some extensions may not function. This build does not yet surface extension action popups as toolbar buttons. Review extension permissions and only load extensions from sources you trust.
