<h1 align="center">WinUI 3 Refresh</h1>

<p align="center"><img src="icon.svg" width="96" height="96" alt="WinUI 3 Refresh icon"></p>

Redraws DeepSeek Harness (DSH) with the WinUI 3 and Fluent 2 conventions: a standard Mica canvas, one consistent acrylic material, an accent colour that follows the Windows theme, animated selection indicators, and an optional native DWM Mica extension.

<p align="center"><a href="README.md">简体中文</a> | English</p>

## Features

- **System theme-colour canvas**: the page root is a solid background that is aware of light and dark, with a uniform accent tint while the window is active. Wallpaper images and spatial gradients are not used, and DSH itself is not modified.
- **Mica (optional extension)**: after installing the shell patch, the window samples the desktop wallpaper directly. The UI then falls back to opaque surfaces: the wallpaper is painted by the window, `backdrop-filter` cannot sample it, and a translucent surface would only leave a greyish tint. The wallpaper shows wherever no surface is painted.
- **Consistent materials**: the sidebar, conversation header, settings dialog, menus, the composer stack, hover cards and the compaction bar all take their acrylic opacity from the Fluent hierarchy, adjustable per family in the settings.
- **Live accent colour**: the Windows accent ladder is read from the registry (served by the Host route), so changing the Windows accent needs no restart.
- **Selection indicator**: the sidebar and the settings rail get WinUI's native 3×16 travelling bar (600 ms, two curves); it keeps up with scrolling, pinning and reordering.

## Requirements

- Windows 11 (the plugin targets the Windows desktop shell; its Host half reads the registry and DWM settings)
- Node.js (to run the tests and the build script)
- Edge or Chrome (only for the browser cases in `node --test tests/`; they are skipped when neither is installed)

## Install

npm package: [dsh-winui3-refresh](https://www.npmjs.com/package/dsh-winui3-refresh)

```powershell
dsh plugin --profile desktop add dsh-winui3-refresh
```

## Let an agent install it

### Without the extension

```text
Please install this DSH skin plugin, without the Mica extension:

Repository: https://github.com/NanQing233/dsh-winui3-refresh.git

Steps:
1. Install into the desktop profile: dsh plugin --profile desktop add dsh-winui3-refresh.
2. Remind me to restart DSH (or press Ctrl+R in DSH to reload the page).
3. Run node --test tests/ and tell me whether every key assertion passes.

Do not modify app.asar, and do not touch the optional/ directory.
```

### With the Mica extension

```text
Please install this DSH skin plugin, and afterwards the Mica extension:

Repository: https://github.com/NanQing233/dsh-winui3-refresh.git

Plugin steps:
1. Install into the desktop profile: dsh plugin --profile desktop add dsh-winui3-refresh.
2. Remind me to restart DSH (or press Ctrl+R in DSH to reload the page).

Mica extension steps (read optional/README-mica.md first):
1. The Mica patch is a manual patch of the DSH app.asar. A DSH update replaces it, so it must be re-applied; it affects every window of that install, not only the skin.
2. Extract lib/main.js and the system-proxy file with optional/patch-live-asar.mjs extract into a working directory.
3. Run node optional/apply-mica-patch.mjs <workdir>\lib to patch it (every replacement must match exactly once, otherwise it aborts and writes nothing).
4. Repack with optional/patch-live-asar.mjs repack to produce app.asar.new (it verifies 4 markers and never touches the unpacked directory).
5. Write the SHA256 of app.asar.new into ExpectedCandidateHash in optional/install-mica-patch.ps1 and CANDIDATE_SHA256 in optional/mica-patch-core.mjs, otherwise the installer refuses it.
6. Fully quit DSH, then run optional/install-mica-patch.cmd; undo with install-mica-patch.cmd revert.
7. Set "windowsMaterial" to "mica" in desktop-preferences.json and restart DSH.
8. Enable "Mica effect (needs shell patch)" on the skin's settings page. The UI falls back to opaque surfaces, and the wallpaper only shows where no surface paints; Acrylic blur always blurs page content only, do not expect the patch to change that.

Finally run node --test tests/, and tell me whether the plugin and the extension each succeeded, and what blocked anything that did not.
```

## Uninstall

```powershell
# 1. Remove the plugin
dsh plugin --profile desktop remove dsh-winui3-refresh
# 2. Restart DSH

# If the Mica extension was installed, revert the patch first:
optional\install-mica-patch.cmd revert
# and set "windowsMaterial" back to "off" in desktop-preferences.json, then restart
```

## Usage

- Open **Settings → WinUI 3 Refresh**:
  - **Acrylic opacity**, three sliders (menus / dropdowns / composer); the sidebar uses a fixed value and is not adjustable here.
  - **Mica effect (needs shell patch)** switch: lets the window sample the desktop wallpaper. It needs the optional shell patch; without it, enabling it only makes the window transparent. The system-colour tint is not layered on top, and the UI falls back to opaque surfaces.
  - **Theme-colour background** switch: an optional extra. Tints an opaque base with the Windows system accent colour and applies one shared Gaussian blur to every translucent surface; no DSH patch required. Off by default and independent of the ordinary Acrylic skin.
  - The two Mica switches are exclusive: turning one on turns the other off.
  - **Restore defaults** clears the saved opacity values.
- Theme changes, Windows accent changes, and the window losing or regaining focus all follow live, with no restart.
- Under `prefers-reduced-transparency` and forced-colours modes the materials degrade to their opaque fallbacks; do not expect acrylic there.

## Optional extension: Mica effect, sampling the desktop wallpaper

This is a manual patch for native DWM Mica and **not a plugin dependency**. The two background modes differ:

- **Theme-colour background**: painted inside the page (opaque root plus accent tint); acrylic keeps working.
- **Mica effect**: the window material is painted by DWM outside the page, so the real wallpaper shows; the cost is that `backdrop-filter` has no page pixels to sample, so the UI falls back to opaque surfaces (the same degradation as with system transparency off).

How it works: the DSH shell always returns `"off"` on non-macOS platforms and forces `windowsMaterial` `mica/acrylic` back to `off`. The patch changes three places in `lib/main.js` and `lib/system-proxy-*.js` so win32 calls `window.setBackgroundMaterial('mica')`.

Generate and install the candidate (the repository ships no ready-made patched archive; **every DSH update replaces** `app.asar`, so regenerate and update the hash):

```powershell
# 1. Extract the two entries to change
node optional/patch-live-asar.mjs extract "E:\DSH Next\resources\app.asar" .\mica-work
# 2. Patch them (fail-closed: every replacement must match exactly once)
node optional/apply-mica-patch.mjs .\mica-work\lib
# 3. Repack: verifies 4 markers and writes app.asar.new (other entries are copied byte for byte)
node optional/patch-live-asar.mjs repack "E:\DSH Next\resources\app.asar" .\mica-work
# 4. Write the SHA256 of app.asar.new into ExpectedCandidateHash in install-mica-patch.ps1
#    (and CANDIDATE_SHA256 in mica-patch-core.mjs), or the installer refuses it
# 5. Fully quit DSH, then:
optional\install-mica-patch.cmd
```

Afterwards enable "Mica effect (needs shell patch)" in **Settings → WinUI 3 Refresh**. Undo with `optional\install-mica-patch.cmd revert` and set `windowsMaterial` back to `off` in `desktop-preferences.json`.

### Verify the publisher's signature (only when minisign is installed)

The candidate is executable code. A GitHub release (https://github.com/NanQing233/dsh-winui3-refresh/releases) ships `app.asar.new.sha256`, its minisign signature `app.asar.new.sha256.minisig`, and the public key `minisign.pub`. After checking the key fingerprint you can install with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File optional\install-mica-patch.ps1 `
  -ChecksumFile app.asar.new.sha256 -SignatureFile app.asar.new.sha256.minisig -PublicKeyFile minisign.pub
```

- **minisign installed**: the signature is verified first and the SHA256 from the checksum file is used; a failed verification, or a hash that disagrees with the pinned value, aborts without touching any file.
- **minisign missing**: verification is skipped with a note, and the pinned hash is used (the install proceeds).

Details and risks: [optional/README-mica.md](optional/README-mica.md). Note that Windows locks `app.asar` while DSH runs, so installation must happen after fully quitting it.

## Technical details

### Architecture

| Part | File | What it does |
| --- | --- | --- |
| Host half | `index.js` | One job: read the Windows accent ladder and system switches from the registry (`AccentPalette`, the Personalize transparency/animation flags, DWM) and serve them to the page over the loopback route `/dsh-winui3-refresh/system`. It must declare `export const inject = ['webServer']`, otherwise late route registration leaves the colours stuck. |
| Client half | `client.js` (generated by `build.mjs`) | Injects the stylesheet, polls the Host route through `src/accent.js` (every 5 s, plus on window focus), drives the selection indicator, the popover scrollbar and the popover search field. |
| Styles | `src/winui3.css` | Every token and surface material. Both palettes map `--dsw-alias-button-primary-fill/hover/dimmed` to the skin accent explicitly; otherwise host primary buttons such as the settings page's top-up link keep a white fill under white text. |
| Selection indicator | `src/selection-bar.js` | At most one bar per list, appended to `<body>` as `position: fixed`. Selection changes are decided by row identity (not by geometry deltas); the motion is one 600 ms two-curve animation. It rides the row while scrolling, and a transient disappearance keeps the last geometry for 600 ms. |
| Settings page | Registered on `settings.section` | Three Acrylic opacity sliders (menus / dropdowns / composer), the exclusive "Mica effect (needs shell patch)" and "Theme-colour background" switches, and "Restore defaults". |

### Material layers

Opacity maps to Fluent's real hierarchy (0 = fully transparent, 100 = fully opaque), and a family at 0 or 100 drops its Gaussian blur:

- Sidebar body: a single `::before` layer; the body itself **never** carries `backdrop-filter` (it would hijack inner `position: fixed` elements). Nested menu layers are forced transparent and unblurred to avoid double darkening; the composer must clear the host's `will-change`, or Chromium 152 in light mode clears the whole strip to white.
- Menus: the host's own `_material` already paints the material (`--dsw-menu-surface-fill`); the skin only replaces that token with its Acrylic mix instead of repainting a layer. Nested submenu materials are still neutralised to avoid stacking. The blur comes from `--dsw-menu-backdrop-filter`, which the skin defines (the host theme leaves it empty).
- Popovers, hover cards and the composer stack (task panel, goal bar, queue panel, dialogs) each take their Acrylic family, painted on `::before`.
- The compact hover card's labels are white in both themes, so its acrylic must keep a dark base (`--winui-hovercard-base`); following the theme base would put white text on a light sheet in light mode.
- Accent text is white in both themes; every host pair that puts accent text on a `--dsw-alias-label-primary` fill must be neutralised with the inverse token (one known case: the question card's checkbox).
- Mica has two meanings: `data-winui3-mica` is the in-page canvas (opaque root plus tint); `data-winui3-dwm-mica` reveals the window wallpaper and shares the opaque degradation with `data-winui3-opaque` (alpha 100%, no blur), because the page cannot blur the DWM material. The four alpha overrides use `!important` to beat the inline values the settings page writes on `<body>`.
- Degradation paths (transparency off, `prefers-reduced-transparency`, `forced-colors`) must keep the blur off.

### Text and inline controls

- No forced size or background on bare `role` containers (radio / checkbox / switch): the host uses those roles on whole-row option containers, and forced sizes break the layout.
- Containers such as the conversation tabs are not mistaken for list selections; the compaction bar only restyles its collapsed state and leaves the expanded summary's solid sticky header alone.

### Build and tests

```powershell
node build.mjs          # generate client.js (the stylesheet is embedded as a string constant; never edit the output)
node --test tests/      # 170 cases: real-browser computed styles, mini-DOM behaviour, installer,
                        # manifest checks (dsh.client.inject must match modules that exist in this install)
```

> Re-run the build after changes: `client.js` and `src/` must stay in sync, and a test enforces it.

### Troubleshooting

- **Colours do not follow the Windows accent**: first confirm the Host route is registered (`export const inject = ['webServer']` present), then reload the page; without the route the skin falls back to the stock blue.
- **The plugin does not seem to load**: check that every module listed in `dsh.client.inject` exists in the current DSH install; a missing dependency makes the whole plugin silently skip. Host showing ACTIVE does not mean the Browser half is active.

## Repository layout

```text
dsh-winui3-refresh/
├─ index.js            Host half (registry read + system route)
├─ client.js           Client half (build output, do not edit)
├─ src/
│  ├─ winui3.css       all styles and materials
│  ├─ client-body.js   Client entry (accent polling, selection bar)
│  ├─ selection-bar.js selection indicator controller
│  ├─ accent.js        accent ladder parsing
│  ├─ popover-scrollbar.js / popover-search.js  popover enhancements
│  └─ mica.js / opacity.js / edge-fade.js
├─ optional/           Mica extension (patch scripts, installer, notes)
├─ icon-candidates/    icon alternatives and comparison sheets
├─ tests/              tests (170 cases)
├─ docs/               fixtures and verification records
├─ build.mjs           build script
└─ icon.svg            plugin icon
```

## Acknowledgements

- Designed after Microsoft's WinUI 3 and Fluent 2 guidance. This project re-implements the look from the public design specification; no Microsoft code, icon font or asset is bundled or copied.
- The host CSS fragments used as test fixtures (`docs/fixtures`) come from DeepSeek Harness and are only used by the tests.

## Licence

[Mozilla Public License 2.0](LICENSE)

---

<p align="center"><a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white" alt="powered by dsh"></a></p>
