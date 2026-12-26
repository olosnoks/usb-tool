# Product UI refresh, functionality gaps and wiki how-tos: design

Date: 2026-12-25. Status: approved in conversation by the owner (approach and pilot order).

## Intent

The tools work, but several stop short of what their real-world counterparts do, and
nearly every tool is the same slate card with small grey text. The owner wants each tool
to read as a real product, the open functionality gaps closed, and the wiki brought up to
date with details, how-tos and rendered screenshots for every tool.

## Goals

- Each tool has its own identity: a layout and accent modelled on the kind of product it
  stands in for (in the spirit of that product, never a copy of its artwork or name).
- Open gaps and bugs from `docs/audits/*.md` are closed where a browser can do them; each
  tool is re-checked against its audit section because many tickets are already merged.
- Every tool's wiki article describes the tool as it now is, has a step-by-step how-to,
  and shows screenshots rendered from the real app.

## Non-goals

- No new offensive capability or payload presets (the audits already draw this line).
- No features the web platform cannot do (the audits' "not feasible" rows stay closed).
- No deploy. No change to hosted CI.

## Anti-goals

- A tool that looks finished but reports results it did not get from hardware
  (`tests/demoHonesty.test.jsx` must keep passing; sample data is labelled).
- Breaking the app themes: all colour goes through the themed Tailwind hues.
- Layouts that break inside a narrow tool window (use container queries, not viewport).

## Constraints

- No hardware in the build environment: behaviour changes are proven by Vitest with
  mocked transports; screenshots show idle, sample-data or file-driven states.
- Repo rules: branch and PR, never push to `main`; `npm run test` and `npm run build`
  pass before a PR; conventional commits; no assistant attribution lines on commits.
- New runtime dependencies need the owner's approval. A dev-only browser driver for the
  screenshot script is the one addition this design makes.

## Approaches considered

1. **One sharper house style for every tool.** Cheapest and most consistent, but it keeps
   the sameness the owner is complaining about.
2. **Per-tool product identity on a small shared kit (picked).** A kit of product-grade
   parts (title strip with device status, toolbars, readouts, empty states, split panes)
   keeps tools themeable and consistent in quality, while each tool gets its own layout
   and accent. More work per tool, which is why it is split one agent per tool.
3. **Free-form redesign per tool with no shared kit.** Most distinct, but quality and
   theming drift, and every later change has to be made sixty times.

The owner picked 2, delivered one Start-menu group at a time with USB Devices as the
pilot, reviewed before the other five groups run.

## Design

**Shared kit** (`src/components/common/product/`): `ProductShell` (title strip: tool
name, product-style subtitle, accent, connection/status lamp, primary actions),
`Toolbar`, `Readout` (large numeric/status display), `Panel`, `SplitPane`, `EmptyState`,
`DataTable`. Each takes an `accent` hue from the themed palette.

**Screenshots**: `scripts/wiki-shots.mjs` drives headless Chrome against the dev server,
one manifest per tool in `scripts/shots/<tool-id>.mjs` (states to capture, optional
clicks or sample input). Output goes to `public/wiki/shots/<tool-id>-<state>.png`. The
wiki renderer gains image support so articles can embed them.

**Per tool** (one agent each): re-audit against its audit section, close open items with
tests, rebuild the UI on the kit with its own identity, update `ToolGuide`, the wiki
article (what it does, how-to, limits, screenshots) and the README row.

**Pilot identities, USB Devices group**

| Tool | Identity |
|---|---|
| USB Explorer and Autopsy | Device-tree viewer: tree on the left, decoded descriptor and hex pane on the right |
| USB Protocol RE | Capture analyser: packet list, detail tree, hex pane |
| HID Inspector | Input monitor: live report bars and bit lamps, descriptor tree |
| USB-PD Trigger | Bench instrument faceplate: large voltage/current readouts, PDO selector keys |
| Chip Intelligence | Parts-catalogue lookup: search bar, result card with spec table |
| Mass Storage Inspector | Forensic imager: evidence tree, sector viewer, hash strip |
| Android (ADB and Fastboot) | Device manager: device header card, tabbed panes, console |
| PTP / MTP Camera | Camera tether app: thumbnail grid, capture bar, property side panel |
| FIDO2 Security Key | Key manager: key card with capability chips, WebAuthn lab |
| BadUSB and Payload Studio | Script IDE: line-numbered editor, diagnostics gutter, simulated keyboard |

## Owner decisions (2026-12-25, multiple-choice round)

- **Look:** each tool is laid out like its real counterpart.
- **Finish:** per-tool skins. Each tool has its own colour identity, surface texture
  (`ProductShell` `surface`) and model-plate `brand`, while still following the app themes.
- **Features:** open audit items plus the next tier of useful features for each tool
  (for example PTP device property control). The audits' large items (scrcpy-style
  mirroring, NTFS/ext browsing) and anything needing a new runtime library stay out.
- **Wiki:** step-by-step how-tos for each main job with a screenshot at every step,
  plus limits and troubleshooting.

- **No device:** every hardware tool gets a clearly labelled sample-device mode
  (`DemoNotice` visible the whole time it is on) so people can explore it without
  hardware; wiki screenshots use it for populated states.
- **Density:** pro-dense, like a packet analyser or logic analyser.
- **Pain points to remove:** tiny grey text, everything-is-a-card layouts, no clear main
  action, no personality. Content text is at least 12 px and high contrast; labels are
  never the dimmest grey on the dark background.
- **Rollout:** all six groups run now, one PR per group, stacked in order (USB Devices,
  Serial and Console, Flash and Buses, Radio and Wireless, Network and Web, Crypto, Data
  and Reference) because they share the wiki and guide files.

## Left to the builder

Exact component props, per-tool accent choice, which screenshot states best explain each
tool, and how to split large workbenches into files.
