export default {
  id: 'at-modem',
  toolId: 'at-modem',
  category: 'utilities',
  title: 'AT Modem Console — cellular module diagnostics over AT commands',
  summary: 'A cellular modem diagnostic console for SIMCom, Quectel and u-blox modules: module and SIM identity, signal bars with RSRP and RSRQ, signal log, registration, APN and PDP state, SMS, GNSS and a raw AT console. Step-by-step how-to with a sample mode for trying it without hardware.',
  tags: ['AT commands', 'Cellular modem', 'SIM7600', 'SIM800', 'Quectel EC25', 'BG96', 'u-blox SARA', 'CSQ', 'RSRP', 'RSRQ', 'signal log', 'PDP context', 'SMS text mode', 'APN', 'GNSS'],
  readTime: '9 min read',
  content: `
# AT Modem Console

The **AT Modem Console** drives a cellular module through its AT command port. It does the job of the diagnostic program a modem vendor ships: who the module is, how strong the signal is, whether it is registered, which APN it uses, what is in its SMS store and where its GNSS receiver thinks it is. It is built for SIMCom (SIM7600, SIM800), Quectel (EC25, BG96) and u-blox (SARA) modules.

Every value on screen is the modem's reply to a command the tool sent. The one exception is **sample mode**, which is labelled "Simulated data" the whole time and reads SAMPLE in the status lamp.

## What you need

- Chrome, Edge or Opera on desktop or Android (Web Serial). Firefox and Safari cannot open the port.
- The module's **AT port**. USB modules expose several serial ports; the vendor's documentation names the AT one. Install the vendor's USB serial driver if the port is not listed.
- The baud rate set in the taskbar. SIMCom and Quectel default to 115200.
- A power supply that can take current bursts. A weak USB port can reset a module during registration or SMS.
- A SIM and antenna for anything that involves the network; an open sky for GNSS.

## The screen

- **Header:** status lamp (NOT CONNECTED, Port open, Waiting for reply, No reply, SAMPLE) and the one main action for the current state.
- **Toolbar:** Vendor, Init modem, signal polling, Save report, "IDs in report".
- **Status band:** signal bars, operator, access technology, band, registration and SIM chips, then RSRP, RSRQ, RSSI and SINR.
- **Left:** tabs for Module, Signal, Network, APN / PDP, SMS, GNSS and Commands. Drag the divider to resize.
- **Right:** the AT console and URC log, always visible. In a narrow window it moves below the tabs.

## Connect and read the module

1. Plug in the module, set the baud rate in the taskbar and press **Connect port**. Choose the AT port in the browser's list.

![Before connecting: Connect port is the main action and every readout is empty](/wiki/shots/at-modem-start.png)

2. Press **Read modem**. It sends ATE0, ATV1 and AT+CMEE=1, identifies the module, then reads signal, registration, operator and PDP contexts. It stops after the first command if the port does not answer at all. The screenshot shows the result with sample data.

![The status band and Module tab filled in (sample data)](/wiki/shots/at-modem-sample.png)

3. Check **SIM state** on the Module tab. READY means the SIM is usable. "SIM PIN" means it is locked; you can unlock it from the console with AT+CPIN=, which asks first and is shown as AT+CPIN=**** on screen.

## Watch the signal (antenna placement)

1. Open **Signal**. Press **Read now**, or tick **Poll signal every** 2, 5, 10 or 30 s in the toolbar.
2. Move the antenna and wait for a few readings at each position. The chart draws RSSI and RSRP; the table gives last, minimum, average and maximum. Higher (closer to zero) is better.

![Signal log with chart and statistics (sample data)](/wiki/shots/at-modem-signal.png)

3. Press **CSV** to save the log: time, RSSI, RSRP, RSRQ, SINR, band and cell ID. **Clear** starts a new run, for example after moving the antenna. The last 1000 readings are kept.

| Value | Excellent | Good | Fair | Poor |
|---|---|---|---|---|
| RSRP (dBm) | -80 or higher | -90 or higher | -100 or higher | below -100 |
| RSRQ (dB) | -10 or higher | -15 or higher | -20 or higher | below -20 |
| RSSI (dBm) | -70 or higher | -85 or higher | -100 or higher | below -100 |

These words are a rough guide, not operator thresholds. The bars use RSRP when there is one, otherwise RSSI. SINR is printed as the module reports it; its unit differs between vendors.

## Check registration

1. Open **Network** and press **Read**. CREG, CGREG and CEREG show the circuit, packet and LTE registration state; Operator shows the current network and how it was selected.

![Registration table and current operator (sample data)](/wiki/shots/at-modem-network.png)

2. Leave the tool open: +CREG, +CGREG and +CEREG messages the module sends on its own update the table and appear in the console marked URC. This is not a network scan.

## Set the APN and see the IP address

1. Open **APN / PDP** and press **Read**. Each stored context is listed with its APN, whether it is active, and its IP address; "Packet service" says whether the module is attached.
2. Click a row to copy it into **Set APN**, change the APN to the one your SIM provider gives, and press **Set APN**. The list is read back.

![PDP contexts with state and IP address, and the Set APN form (sample data)](/wiki/shots/at-modem-apn.png)

3. Setting an APN does not attach or activate data. Use AT+CGATT=1 and AT+CGACT=1,1 in the console if your module needs it. Turning the radio off and on (AT+CFUN) asks first.

## Read SMS

1. Open **SMS** and press **Load**. This switches to text mode (AT+CMGF=1) and lists the store.
2. Click a row to read it. Reading marks an unread message as read on the module. You can also type an index and press **Read index**.

![Inbox with one message open (sample data; the numbers are fictional)](/wiki/shots/at-modem-sms.png)

3. **Delete** or **Delete index** removes a message from the module after a confirmation. It cannot be undone.
4. To be told about new messages, send AT+CNMI=2,1,0,0,0 in the console once. A "New message" banner then offers **Read it**.

## Send an SMS

1. On the SMS tab, enter the number in international form (digits with a leading +) and the text.
2. Watch the counter: one part is 160 characters, and the characters ^ { } [ ] ~ | and backslash count twice. Press **Send SMS**. There is no confirmation step, and your operator may charge for it.

![The send form with a number and message (sample data; Send is disabled in sample mode)](/wiki/shots/at-modem-sms-send.png)

3. The line under the button reports the message reference, or the module's CMS error.

## Get a GNSS fix

1. Set **Vendor**, open **GNSS** and press **Start**.
2. Wait outdoors for a minute or more, then press **Read fix**. "No fix yet" is normal just after starting.

![A fix with coordinates in signed decimal degrees (sample data)](/wiki/shots/at-modem-gnss.png)

3. **Copy coordinates** copies latitude and longitude. Press **Stop** to turn the receiver off and save power.

## Send your own commands

1. Type in the console and press Enter. Arrow keys recall earlier commands. For a common query, open **Commands** and press its button.

![Quick commands grouped by topic](/wiki/shots/at-modem-commands.png)

2. For a repeated check, write one command per line in **Your command list** (# starts a comment) and press **Run list**. It runs in order and stops at the first failure. The list is saved in this browser, but a line holding a PIN or password is not.

![Your own command list below the quick commands](/wiki/shots/at-modem-commands-list.png)

## Save a report

1. After reading the module, press **Save report** for a text file with module, operator, registration, signal and PDP details.
2. IMEI, IMSI and ICCID are cut to their last four digits. Tick **IDs in report** only if the recipient needs them in full. SMS text and phone numbers are never included. A report made in sample mode is marked SAMPLE.

![The Save report button and IDs in report option in the toolbar](/wiki/shots/at-modem-report.png)

## Try it without hardware

Press **Load sample**. Every tab fills with an invented modem on the test network 001-01, made-up messages with 555-01xx numbers and a placeholder position. Anything that would use a port is disabled. **Exit sample** clears it, and opening a port does the same.

![Sample mode in a narrow window](/wiki/shots/at-modem-narrow.png)

## Commands that ask first

AT+CFUN=, AT+QPOWD, AT+CPOF, AT+QRST, AT+CRESET, AT&F, AT+CPIN=, AT+CLCK=, AT+CPWD= and AT+CMGD= ask before they are sent, from the console, the quick commands or your list, including when chained after another command with a semicolon. Your answer is noted in the Session Log with any PIN or password hidden.

## Privacy

SMS text, phone numbers and SIM PINs are never written to the Session Log. The console on screen does show the modem's replies, including message text you read, so clear it before sharing your screen. The app's taskbar terminal records the raw bytes received on the port, which include those replies.

## Limits

- Text-mode SMS only, plain ASCII. No PDU mode, no Unicode decoding, and messages the module stored in UCS2 may appear as hex.
- A stored message with a line reading exactly OK or ERROR can cut a listing short, because text mode does not mark where a message ends.
- No data session setup (PPP, QMI), calls, USSD, phonebook or firmware update.
- Cell information and GNSS buttons cover SIMCom and Quectel. Choose **Other / u-blox** for other modules and use the console.
- SIMCom firmware differs in the layout of AT+CPSI?. The tool takes the lower of the two LTE values as RSRP and divides by ten when the module reports tenths. Compare with the raw reply if a number looks wrong.
- The parsers are tested against reply strings in the vendors' documented formats. This screen has not been checked against a live module in this build.

## Troubleshooting

- **No reply.** Wrong port or baud rate, the port is open elsewhere, or the module is still booting. Send AT and expect OK.
- **+CME ERROR 10 or 11.** No SIM, or the SIM needs a PIN.
- **+CME ERROR 30 or no RSSI.** No service. Check the antenna and the SIM plan.
- **SMS not sent.** Check the number format and remove accents or symbols outside ASCII.
- **"The modem asked for message text".** AT+CMGS was typed in the console. The tool cancelled it; use the SMS tab.

## Related

The taskbar **Terminal** shows raw serial traffic, and **Modbus Master** covers another protocol on the same kind of port.
`,
};
