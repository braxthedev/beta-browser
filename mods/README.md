# Veyro Mods

Veyro creates safe JSON theme packs (`.veyrotheme.json`) and still imports older `.betatheme.json` files for compatibility. Theme packs can change the browser chrome colors and are stored in the user's app-data folder under `Mods/Themes` after import.

A mod file is data only. It cannot run JavaScript, native code, or arbitrary CSS.

Example:

```json
{
  "id": "my-theme",
  "name": "My Theme",
  "description": "A custom color palette.",
  "colors": {
    "accent": "#7d9bc9",
    "background": "#171b21",
    "surface": "#1e242c",
    "surface2": "#272f39",
    "text": "#e8edf3",
    "muted": "#9aa5b2"
  },
  "glow": false
}
```

Only six-digit hexadecimal colors are accepted. To install one, open **Appearance → Import theme file**.
