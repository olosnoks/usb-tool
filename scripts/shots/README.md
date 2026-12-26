# Wiki screenshots

`npm run shots -- [tool-id ...]` (or `node scripts/wiki-shots.mjs [tool-id ...]`) renders the
real app in headless Chrome and writes `public/wiki/shots/<tool-id>-<shot>.png`. With no ids,
every manifest here is run. Commit the PNGs.

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHROME_PATH` | `/usr/bin/google-chrome` | Browser to drive |
| `SHOT_BASE` | (unset) | Use an already running server, e.g. `http://localhost:3000`. Unset, the script starts its own Vite dev server on a free port and stops it afterwards |

## Manifest

One file per tool, `scripts/shots/<tool-id>.mjs`:

```js
export default {
  tool: 'hash-calculator',            // opened as /?tool=<tool>
  shots: [
    { name: 'typed', steps: [
      { type: { selector: '[data-window="hash-calculator"] textarea', text: 'hello' } },
      { clickText: 'HMAC' },
      { wait: 300 },
    ] },
    { name: 'narrow', width: 420 },   // width defaults to 1280, height to 800
  ],
};
```

| Step | Effect |
| --- | --- |
| `{ click: selector }` | Click the first match |
| `{ clickText: string }` | Click the control (else any element) in the tool window showing this text; case-insensitive, exact match first |
| `{ type: { selector, text } }` | Replace the field's content by typing |
| `{ upload: { selector, file } }` | Give a file input a file; `file` is relative to the repo root |
| `{ eval: jsString }` | Run JavaScript in the page |
| `{ wait: ms }` | Pause |

Each shot starts with fresh browser storage. At widths of 768 and above the tool window is
maximised; below that the app forces it full size and the script resets the phone zoom to 100%.
`*-modal` tool ids open their modal. `confirm()`/`alert()` dialogs are accepted automatically.

The run exits non-zero on an uncaught page error or a failed step.

## Rules

- Never fake hardware (no stubbed `navigator.usb`/`hid` posing as a device). Use the idle
  state, the tool's labelled sample data, or a fixture file.
- Do not click a control that opens the browser's device chooser; nothing can answer it.
- Fonts come from Google Fonts. Where that is blocked, shots use fallback fonts.
