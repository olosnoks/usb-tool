export default {
  id: 'smartcard',
  toolId: 'smartcard',
  category: 'pentesting',
  title: 'Smart Card Toolkit: ATR, APDU console, trace and TLV inspector',
  summary: 'Step by step: decode an ATR byte by byte, work through APDUs and status words with your own reader tool, check the PIN retry counter before a VERIFY, load trace logs and read TLV data. A web page cannot drive the reader itself; a labelled sample card lets you try every panel.',
  tags: ['Smart card', 'ATR', 'APDU', 'ISO 7816', 'TLV', 'BER-TLV', 'EMV', 'PIV', 'PC/SC', 'pcsc-tools', 'Proxmark3', 'hf 14a apdu', 'Status word', 'GlobalPlatform', 'OpenPGP'],
  readTime: '10 min read',
  content: `
# Smart Card Toolkit

A card shell and inspector for your own cards, in the style of the desktop programs that ship with a PC/SC reader: a slot with a card lamp, the ATR, an APDU console, a command history and an application list.

**It cannot drive a smart card reader.** Chrome's WebUSB blocks the smart card interface class (0x0B), so a CCID reader, contact or contactless, cannot be opened from a normal web page. The Web Smart Card API exists only for Isolated Web Apps. You send commands with your own reader tool and paste the replies here.

## What you need

- Any modern browser. No hardware permission is used.
- To read a real card: a reader and a tool that talks to it, such as \`pcsc_scan\` and \`scriptor\` from pcsc-tools, or \`hf 14a apdu\` on a Proxmark3.
- Without a reader: the built-in sample card, which has invented data.

![The tool as it opens, with no card data](/wiki/shots/smartcard-start.png)

## How to explore with the sample card

1. Press **Load sample card** (or **Sample card** in the header). The lamp reads SAMPLE and a banner says the data is simulated. **Exit sample** brings your own session back.

![The sample card loaded, with its ATR, history and applications](/wiki/shots/smartcard-sample.png)

## How to read an ATR

1. On the **ATR** tab, paste the ATR from \`pcsc_scan\` or your reader log, or press one of the example buttons.

![An example ATR pasted and decoded](/wiki/shots/smartcard-atr-paste.png)

2. Select any byte to see what it says. Colours group the bytes: header, interface bytes (TA, TB, TC), TD, historical bytes and the check byte.

![TA3 selected, showing the T=1 information field size](/wiki/shots/smartcard-atr-byte.png)

Below the bytes are the convention, the protocols in words, FI and DI with a bit rate estimate, the length, the TCK result, the historical bytes with their category, and a full byte table. "Hint" lines are text or pattern matches, not identification.

## How to select an application and read the reply

1. On the **APDU console** tab, select an application in the **Applications** list. Its SELECT command appears in the command field, split into CLA, INS, P1, P2, Lc, data and Le.

![SELECT for the OpenPGP application, decoded](/wiki/shots/smartcard-app-select.png)

2. With a real card, press **Copy hex**, run the command in your reader tool, paste the reply (data and SW1 SW2) under **Response APDU** and press **Record**. With the sample card, just press **Send**.

![The sample card reply with status 90 00 and decoded data](/wiki/shots/smartcard-app-reply.png)

3. You can also record a refusal. Here a card without the application answered 6A 82.

![A recorded exchange with status 6A 82](/wiki/shots/smartcard-record.png)

The list then shows each application as **Current**, **Selected OK**, **Not on card**, **Refused** or **Not tried**. It reflects only the SELECT commands in your history.

## How to follow up 61 xx and 6C xx

1. When a card answers \`61 xx\` (more data waiting) or \`6C xx\` (wrong Le), a follow-up button appears above the response.

![A 61 xx status with the Get response button](/wiki/shots/smartcard-follow-up.png)

2. Press it to build the next command, then send or record it. Nothing is sent on its own.

![The GET RESPONSE reply decoded as TLV](/wiki/shots/smartcard-follow-up-done.png)

## How to verify your own PIN without locking the card

A wrong PIN uses up a try, and a card with no tries left blocks that PIN. The tool has no PIN generator and never repeats a command.

1. Type your VERIFY command in the command field. The field turns into dots, and **Copy hex** (or **Send**) stays disabled while the retry counter is unknown.

![A VERIFY command blocked because the retry counter is unknown](/wiki/shots/smartcard-pin-unknown.png)

2. Press **Query tries**. It builds a VERIFY with no data (\`00 20 00 xx\`), which asks for the counter without using a try. Run it, paste the reply and **Record** it. \`63 C3\` means three tries left.

![The status query recorded with 63 C3](/wiki/shots/smartcard-pin-query.png)

3. Type the VERIFY command again. The counter is shown beside it before you can copy or send it.

![The retry counter shown above a VERIFY command](/wiki/shots/smartcard-pin-send.png)

4. Run it and record the reply. On the last try, or if the card gave no number, you must tick a box first. A blocked PIN cannot be sent. After copying a PIN command you must record its reply, or query again, before copying another.

The PIN is kept in the history only as \`**\`, and is never written to the Session Log or an export. Selecting an application again, or changing the ATR, forgets the counter. The clipboard does hold the real command after **Copy hex**, and so may your reader tool's own history.

## How to load a trace log

1. On the **Trace** tab, paste a log. Commands start with \`>>\`, \`>\`, \`->\` or \`TX\`; replies and the ATR start with \`<<\`, \`<\`, \`<-\` or \`RX\`. **Example trace** shows the format. Spaced and compact hex both work.

![The example trace read line by line](/wiki/shots/smartcard-trace.png)

2. Press **Load into history** to add the exchanges to the command history and the application list. **Open log** above the history does the same from a file (up to 1 MB).

![The trace loaded into the history](/wiki/shots/smartcard-trace-loaded.png)

**Export** above the history saves a trace log that can be opened again. PIN and key commands are left out, and account numbers are masked.

## How to decode TLV data

1. On the **TLV** tab, paste response data, or press **Open in TLV** in the console.

![An example record decoded, with the account number masked](/wiki/shots/smartcard-tlv.png)

Payment account numbers and track data are masked on screen. The last four digits of a PAN stay visible. **Show account numbers** uncovers them on screen only; exports stay masked and nothing goes to the Session Log. While a field is masked it is read-only.

## Panels and controls

| Part | What it does |
| --- | --- |
| Slot strip | Card lamp, ATR, protocol, current application, PIN tries |
| APDU console | Command builder, command and response decode, status word lookup |
| Command builder | SELECT by AID, GET RESPONSE, READ RECORD, GET DATA, a VERIFY note with the tries query, and a custom APDU with optional extended length |
| ATR, Trace, TLV | The decoders described above |
| Command history | Every exchange; select one to show it again in the console |
| Applications | Well-known AIDs; select one to build its SELECT |
| Clear session | Removes the ATR and history, after a confirmation |

The lamp reads **No card**, **ATR loaded**, **Log loaded**, **Bad ATR** or **SAMPLE**.

![The same tool in a narrow window](/wiki/shots/smartcard-narrow.png)

## Limits

- No reader or card is ever contacted. "Card data present" means an ATR is loaded, not that a card is in a reader.
- The session is not saved. It is lost when the tool is closed or the page reloads; use **Export**.
- The retry counter is what your recorded replies say. It cannot notice tries used elsewhere, or a swapped card with the same ATR. Query again if in doubt.
- Some cards, EMV cards among them, do not answer the empty VERIFY with a counter.
- Masking looks for EMV account and track tags, magnetic stripe text and card-number text. Data in a proprietary layout may not be recognised, so check before you share a screenshot.
- The FI table covers common values only, and the EMV and PIV tag dictionaries are incomplete.
- There is no key attack, PIN guessing, cloning or card emulation.

## Troubleshooting

- **"Not a hex string" or "odd number of digits":** remove labels and check that no byte was cut in half.
- **TCK check failed:** the ATR was altered or cut off. Capture it again.
- **The send button is disabled:** the command or response does not parse, or the PIN guard above explains why.
- **A field is read-only:** it holds a PIN or account number. Press **Clear field** to paste something else.
- **Ignored trace lines:** add one of the direction markers at the start of the line.
- **A tag has no name:** it is outside the dictionaries. Check the card or issuer specification.
`,
};
