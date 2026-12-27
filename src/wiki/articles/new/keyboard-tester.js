export default {
  id: 'keyboard-tester',
  toolId: 'keyboard-tester',
  category: 'utilities',
  title: 'Keyboard Tester & VIA Configurator — key events, rollover, chatter and VIA keymaps',
  summary: 'Test any keyboard in the browser (held and tested keys, rollover, chatter, timed event log) and, with a VIA keyboard over WebHID, view its keymap on the real layout, change single keys and test the switch matrix.',
  tags: ['keyboard', 'keyboard tester', 'VIA', 'QMK', 'WebHID', 'keymap', 'rollover', 'NKRO', '6KRO', 'chatter', 'ISO', 'ANSI', '60%', 'TKL', 'keycode picker', 'key matrix', 'keycode'],
  readTime: '7 min read',
  content: `
# Keyboard Tester & VIA Configurator

A keyboard test page and a keymap configurator in one window. It stands in for an online key tester plus a VIA-style configurator.

- **Key test** runs entirely in the browser. It shows the keys your browser receives. No device or permission is needed.
- **Keymap** and **Matrix** talk to a VIA-enabled keyboard over WebHID.

## What you need

- Key test: any keyboard and any modern browser.
- Keymap and Matrix: Chrome or Edge over HTTPS or localhost, and a keyboard running VIA-enabled QMK firmware (raw HID usage page \`0xFF60\`, usage \`0x61\`). No driver is needed. Firefox and Safari have no WebHID.
- No hardware: press **Sample device** to fill all three views with made-up data. While it is on, a "Simulated data" notice is shown, the lamp reads SAMPLE, and everything that would talk to a keyboard is off.

## Test every key

1. Open the tool. The lamp reads **Click to test**.

![The key test before any key is pressed](/wiki/shots/keyboard-tester-start.png)

2. Press **Start test** (or click the drawn keyboard) and press keys. The lamp reads **Listening**. Held keys are pink, and keys you have released stay green. Every key stays in the test, Tab included, so click outside the keyboard or press **Stop** to leave.

![Keys held in pink and keys already tested in green](/wiki/shots/keyboard-tester-listening.png)

3. Choose the board that matches yours: **Full**, **TKL** or **60%**, and **ANSI** or **ISO**. The counter "Keys tested" follows the board you pick.

![A 60% ISO board selected](/wiki/shots/keyboard-tester-layout.png)

Keys you press that are not drawn (F13, media keys) are listed under **Also seen**.

## Check rollover and chatter

1. Hold six or more keys together and read **Most at once**. Fewer than 6 is inconclusive, 6 means at least 6-key rollover (6KRO), and 7 or more is consistent with N-key rollover (NKRO).
2. Press each suspect key many times. A key that goes down again within the **Chatter** window of its own release turns amber and is counted. The default is 20 ms; type a whole number from 1 to 200. Use 5 to 15 ms when hunting real switch bounce, because a fast double tap can be flagged if the window is wide.

The picture below is the sample device: E has bounced once and eight keys were held together.

![A chattering E key and the rollover figures in the sample](/wiki/shots/keyboard-tester-chatter.png)

3. Scroll to the **Event log** and the list of keys not yet tested. **Reset** clears everything.

![Event log with timings and the keys still to test](/wiki/shots/keyboard-tester-log.png)

| Column | Meaning |
|---|---|
| Type | down or up; auto-repeat is marked and never counted as a press |
| Code | physical key, for example \`KeyA\` or \`NumpadEnter\` |
| Key | the character or name your OS layout produced |
| Side | standard, left, right or numpad |
| Time ms | page clock |
| + ms | time since the previous event |
| Held ms | on a release, how long the key was down |
| Flag | CHATTER and the gap in ms |

The log holds up to 300 events (the newest 150 are shown). It exists only in this window: it is not saved, sent, written to the Session Log or exported. It does show the characters of keys you press in the test area, so do not type a password there.

## Read a keymap

1. Choose the **Keymap** view. Press **Load definition** and pick your keyboard's VIA definition JSON, or paste it. Rows, columns and the physical key shapes come from the file. Without a definition, type the rows and columns yourself and the keys are drawn as a grid by matrix position.

![A definition loaded before connecting](/wiki/shots/keyboard-tester-definition.png)

2. Press **Open VIA keyboard** and choose the keyboard in the browser's list, then press **Read keymap**. The picture shows the sample device after a read. The footer carries the VIA protocol version, layer count, uptime and layout options.

![Layer 0 drawn as the physical keyboard](/wiki/shots/keyboard-tester-keymap.png)

3. Choose a layer with the numbered buttons and click a key. The bar below the board shows its full name, hex code and kind. \`▽\` is a transparent key (\`KC_TRNS\`).

![Layer 1 with a key selected](/wiki/shots/keyboard-tester-layer.png)

4. Optional: **Save keymap** downloads every layer as a JSON file, as a record to go back to. It holds the keyboard name, matrix size and keycode names, and nothing you typed. The tool cannot load it back into a keyboard.

## Change one key

1. Click the key, then pick a new keycode from the tabs (Basic, Nav & edit, F keys, Numpad, Modifiers, Layers, Media, Special), or type it: \`KC_A\`, \`0x0004\`, \`MO(1)\`, \`LT(2, KC_ENT)\`, \`MT(LSFT, KC_A)\` or \`LCTL(KC_C)\`. Picking only fills the field.

![A keycode picked from the Modifiers tab](/wiki/shots/keyboard-tester-pick.png)

2. Press **Write to keyboard...**, check the position and code, then press **Confirm write**. The keyboard saves the change. The tool reads the key back and warns if it does not match. In sample mode Confirm write is disabled.

![The confirmation before a key is written](/wiki/shots/keyboard-tester-confirm.png)

To undo, write the old code back.

## Test the switch matrix

1. Choose the **Matrix** view, set the matrix size (or load the definition), open the keyboard and press **Start polling**.
2. Press switches one at a time. Pink is pressed now and green was pressed since **Clear seen**. Press **Stop polling** when done.

![The switch matrix in the sample](/wiki/shots/keyboard-tester-matrix.png)

## Narrow windows

In a narrow window the controls wrap and the board shrinks to fit.

![The key test in a narrow window](/wiki/shots/keyboard-tester-narrow.png)

## Decoded keycodes

- Basic, editing, navigation, F1 to F24, numpad, modifier and media keys.
- Modified keys such as \`LCTL|LSFT(KC_A)\`, mod-tap, layer-tap, and \`MO\`, \`TO\`, \`DF\`, \`TG\`, \`OSL\`, \`TT\`.
- Anything else (tap dance, unicode, custom codes) is shown as hex with no guessed name.

\`KC_MUTE\`, \`KC_VOLU\` and \`KC_VOLD\` mean the media codes (\`0x00A8\` to \`0x00AA\`), as in QMK. The keyboard-page volume codes show as \`KC_KB_MUTE\`, \`KC_KB_VOLUME_UP\` and \`KC_KB_VOLUME_DOWN\`.

## Limits

- The key test sees browser events, not electrical signals. Chatter is an approximation, and a ghosted key looks like a dropped one.
- Some OS and browser shortcuts (Alt+F4, Ctrl+W) never reach the page. The Fn key is usually handled inside the keyboard and sends nothing.
- The ISO board is simplified: the codes are right, but Enter is not drawn tall.
- From a definition, only the default choice of each layout option is drawn, and encoders are not drawn.
- One key is written at a time. There is no bulk write or restore, and no macro editing.
- The VIA code is unit-tested against a simulated keyboard that follows the QMK byte layout. It has not been run against a physical keyboard from this build, so check one known key after your first read.

## Troubleshooting

- **No VIA device in the picker.** The firmware has no VIA support, or another app holds the interface. Close other VIA or Vial tabs and try again.
- **"No VIA reply (timeout)".** Reconnect the cable and open the keyboard again.
- **"unhandled".** The firmware does not support that command.
- **The lamp reads Keyboard unplugged.** Plug it back in and press Open VIA keyboard.
- **Keys are wrong or misplaced in the keymap.** The rows and columns do not match the board. Load its definition and read again.
- **Keys missing in the key test.** Check the lamp reads Listening; otherwise the OS or a shortcut took the key.

## Related tools

- **HID Inspector**: raw reports and descriptors of any HID device.
- **USB Descriptor Explorer**: the descriptors of the same keyboard.
`,
};
