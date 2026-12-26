# USB Devices Product UI Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the ten USB Devices tools their own product identity on a shared kit, close their open audit gaps, and give each a wiki how-to with rendered screenshots.

**Architecture:** Task 0 builds the shared kit, the screenshot script and wiki image support, and must merge first. Tasks 1 to 10 are one tool each, with disjoint file sets, run in parallel in the same working tree. Task 11 integrates: shared files, full test run, build, commits, PR.

**Tech Stack:** Vite 5, React 18, Tailwind 3 with themed hues and container queries, lucide-react, Vitest 2, puppeteer-core (dev only) driving the system Chrome.

**Spec:** `docs/superpowers/specs/2026-12-25-product-ui-refresh-design.md`

## Global Constraints

- Branch `feat/usb-devices-product-ui`; never push to `main`; no deploy.
- Conventional commits; no assistant attribution lines of any kind.
- No new runtime dependencies. `puppeteer-core` as a devDependency is the only addition.
- Colour only through the themed Tailwind hues (`slate`, `cyan`, `amber`, `emerald`, `rose`, `violet`, ...) and the `cyber.*` tokens; no raw hex in components.
- Responsive rules use container queries (`@md:` etc.), never viewport breakpoints.
- A tool never shows results it did not get from hardware or a user file; sample data is labelled with `DemoNotice`. `tests/demoHonesty.test.jsx` keeps passing.
- No new offensive capability or payload presets.
- Parallel-run rules for Tasks 1 to 10: do not run `git`; do not edit `README.md`, `Sidebar.jsx`, `ToolRegistry.jsx`, `package.json` or anything under `src/components/common/product/`; in shared files (`ToolGuide.jsx`, `src/wiki/articles/*.js`) change only your own tool's entry; run only your own test files, not the whole suite and not the build.

## Review Focus

- Device unplugged mid-operation: the status lamp goes to offline and nothing throws. Test in each tool task that owns a WebUSB/WebHID connection.
- Narrow tool window (about 420 px wide): panes stack, nothing is clipped. Each tool's manifest includes one narrow shot.
- A non-default app theme: accents follow the theme. Task 0 kit test asserts no raw colour values.
- Empty state on first open with no device: an `EmptyState` says what to plug in or load. Each tool task renders it in a test.
- Malformed user input (hex, files): a message with the position, never an exception. Each tool task keeps or adds this test for its parsers.

---

### Task 0: Shared kit, screenshot script, wiki images

**Files:**
- Create: `src/components/common/product/{ProductShell,Panel,Readout,Toolbar,SplitPane,EmptyState,DataTable,StatusLamp,Chip,accents}.jsx|js`, `src/components/common/product/index.js`
- Create: `scripts/wiki-shots.mjs`, `scripts/shots/README.md`
- Modify: `src/wiki/WikiApp.jsx` (image rendering), `package.json` (devDependency, `"shots": "node scripts/wiki-shots.mjs"`), `docs/FEATURE_TOOL_HANDOFF.md` (kit and shots section), `.gitignore` if needed
- Test: `tests/productKit.test.jsx`, `tests/wikiImages.test.jsx`

**Interfaces (Produces):**
- `accents.js`: `ACCENTS` keyed by `'cyan'|'amber'|'emerald'|'rose'|'violet'|'sky'|'orange'|'teal'|'indigo'|'pink'`, each `{ text, border, bg, glow, solid }` as full static Tailwind class strings.
- `ProductShell({ title, subtitle, icon, accent='cyan', surface='flat', brand, status, actions, toolbar, footer, children })`; `surface` is `'flat'|'brushed'|'grid'|'scanline'|'paper'|'carbon'`; `brand` is a short model-plate string; the accent is provided through context (`useAccent()`), so kit parts default to it; `status` is `{ state: 'idle'|'ready'|'busy'|'error'|'offline', label }`. Root element carries `data-product-shell`.
- `StatusLamp({ state, label })`, `Chip({ accent, icon, children })`.
- `Panel({ title, icon, actions, accent, padded=true, className, children })`.
- `Readout({ label, value, unit, accent, size='md', hint })`, sizes `'sm'|'md'|'lg'`, tabular mono digits.
- `Toolbar({ children })`, `ToolbarButton({ icon, label, onClick, variant='ghost', active, disabled, title })`, variants `'primary'|'ghost'|'danger'`, `ToolbarSeparator()`.
- `SplitPane({ left, right, initial=0.35, min=160, vertical=false })`, draggable divider, stacks below `@md`.
- `EmptyState({ icon, title, body, action })`.
- `DataTable({ columns, rows, rowKey, onRowClick, selectedKey, dense, maxHeight, empty })`, `columns` is `[{ key, label, align, width, render }]`.
- `scripts/wiki-shots.mjs [tool-id ...]`: with no `SHOT_BASE` it starts its own Vite dev server on a free port and stops it after; Chrome from `CHROME_PATH` or `/usr/bin/google-chrome`. Reads `scripts/shots/<tool-id>.mjs`, default export `{ tool, shots: [{ name, width=1280, height=800, steps }] }`; steps are `{ click: selector }`, `{ clickText: string }`, `{ type: { selector, text } }`, `{ upload: { selector, file } }`, `{ eval: jsString }`, `{ wait: ms }`. Opens `/?tool=<tool>`, dismisses first-run dialogs, maximises the tool window, writes `public/wiki/shots/<tool>-<name>.png`, exits non-zero on a page error.
- Wiki markdown `![caption](/wiki/shots/x.png)` on its own line renders `<figure>` with lazy `<img>` and `<figcaption>`.

- [ ] Write `tests/productKit.test.jsx`: each component renders its props; `ProductShell` shows title, status label and `data-product-shell`; `DataTable` calls `onRowClick` with the row and marks `selectedKey`; no file under `product/` contains `#` followed by 3 to 8 hex digits or `rgb(`.
- [ ] Write `tests/wikiImages.test.jsx`: an article body with an image line renders one `figure img[src="/wiki/shots/x.png"]` with the caption.
- [ ] Run both, expect failures; implement; run again, expect pass.
- [ ] Add a throwaway manifest for `hash-calculator`, run the script, confirm a non-blank PNG, then delete the manifest and PNG.
- [ ] `npx vitest run tests/productKit.test.jsx tests/wikiImages.test.jsx tests/wikiCoverage.test.js tests/wikiAndSearch.test.js` passes.

### Tasks 1 to 10: one tool each

Every tool task follows the same steps; the table gives files, identity and known open work. "Audit" is the tool's section in `docs/audits/usb-devices.md`.

| # | Tool id | Workbench files | Wiki article | Identity | Known open work |
|---|---|---|---|---|---|
| 1 | `usb-inspector` | `tools/UsbInspectorWorkbench.jsx`, `tools/UsbDescriptorExplorer.jsx`, `UsbReconDeck.jsx` | find by `toolId` | Device-tree viewer | re-check audit section 1 |
| 2 | `usb-rea` | `tools/UsbReaWorkbench.jsx`, `tools/usbrea/*` | find by `toolId` | Capture analyser | re-check section 2 |
| 3 | `hid` | `tools/HidInspectorWorkbench.jsx`, `tools/hid/*` | `utilityArticles.js` `hid` | Input monitor | re-check section 3 |
| 4 | `usb-pd` | `tools/UsbPdWorkbench.jsx` | `hardwareArticles.js` `usb-pd` | Bench instrument faceplate | re-check section 4 |
| 5 | `intel-modal` | `HardwareIntelligenceModal.jsx` | find by `toolId` | Parts-catalogue lookup | re-check section 5 |
| 6 | `mass-storage` | `tools/MassStorageWorkbench.jsx` | find by `toolId` | Forensic imager | re-check section 6 |
| 7 | `android` | `tools/AndroidWorkbench.jsx`, `tools/AdbWorkbench.jsx`, `tools/FastbootWorkbench.jsx` | `hardwareArticles.js` `adb`, `fastboot` | Device manager | re-check section 7 |
| 8 | `ptp` | `tools/PtpWorkbench.jsx`, `utils/ptpDriver.js` | find by `toolId` | Camera tether app | device property get/set, event polling (audit section 8) |
| 9 | `fido2` | `tools/Fido2Workbench.jsx`, `tools/fido2/*` | find by `toolId` | Key manager | AAGUID names (`src/data/aaguids.json`), section 9 |
| 10 | `ducky` | `tools/DuckyScriptStudio.jsx`, new `utils/duckyScript.js` | find by `toolId` | Script IDE | ticket USB-8 in full |

**Interfaces:** Consumes the Task 0 kit and shots script. Produces nothing other tasks use.

- [ ] Read the workbench, its utils and tests, its audit section and its current wiki article. List which audit gaps and bugs are still open in the code.
- [ ] For each open, feasible item: write the failing Vitest test with a mocked transport, implement, pass. Skip rows the audit marks not feasible.
- [ ] Add the next tier: the one to three most useful features a user of the real counterpart would miss, sized S or M, with tests. No L items, no new runtime libraries.
- [ ] Rebuild the UI on the kit with the identity above and its own skin (accent, `surface`, `brand` that no other tool uses): `ProductShell` with a real status, an `EmptyState` for no device, kit panels and tables in a layout no other tool shares. Keep every existing capability and every `data-testid` the tests use.
- [ ] Add a component test: renders with no device (empty state visible), and a disconnect sets the status to offline where the tool holds a connection.
- [ ] Write `scripts/shots/<tool-id>.mjs` with one shot per how-to step (typically 6 to 12: overview, then each step of each main job using sample data or a fixture file where the tool offers one, plus one narrow 420 px shot). Run `node scripts/wiki-shots.mjs <tool-id>`, open the PNGs and fix what looks wrong.
- [ ] Rewrite the wiki article: what it is, what you need, a numbered how-to for each main job with a screenshot embedded at every step, limits and troubleshooting. Update the tool's `TOOL_GUIDES` entry to match.
- [ ] Run the tool's own tests plus `tests/demoHonesty.test.jsx`, `tests/wikiCoverage.test.js`.
- [ ] Report: files changed, audit items closed, items left open and why, the one-line README/Sidebar description if it should change.

### Task 11: Integration

- [ ] Apply reported README and Sidebar description changes; add `puppeteer-core` and any new data file attributions to `docs/ACKNOWLEDGMENTS.md`.
- [ ] `npm run test` and `npm run build` pass.
- [ ] Re-run `node scripts/wiki-shots.mjs` for all ten tools from the final tree.
- [ ] Commit per tool, push the branch, open a PR with before/after notes and the list of items left open.
