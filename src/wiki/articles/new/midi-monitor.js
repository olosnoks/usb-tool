export default {
  id: 'midi-monitor',
  toolId: 'midi-monitor',
  category: 'utilities',
  title: 'MIDI Monitor — watch, filter, send and back up MIDI, step by step',
  summary: 'A MIDI monitor, sender and SysEx librarian in the browser: event list with type colours and channel filters, held-note piano, controller bars, byte inspector, note / CC / program / SysEx send panel, .syx library and loopback latency test. Runs in Chromium over Web MIDI.',
  tags: ['MIDI', 'Web MIDI', 'MIDI monitor', 'SysEx', '.syx', 'librarian', 'RPN', 'NRPN', 'MIDI clock', 'MTC', 'Identity Request', 'Panic', 'Latency'],
  readTime: '9 min read',
  content: `
# MIDI Monitor

The **MIDI Monitor** stands in for a desktop MIDI monitor utility with a SysEx librarian attached. It shows what your keyboard, controller, synth or virtual port is sending, decodes every message, sends messages back, keeps System Exclusive (SysEx) dumps and times a loopback.

## What you need

- **Chrome, Edge or Opera.** Firefox and Safari are not supported by this tool; it shows a notice there.
- **https or localhost.**
- **A MIDI port:** a USB MIDI instrument, a MIDI interface, or a virtual loopback port (loopMIDI on Windows, the IAC bus on macOS). Devices that need a vendor driver appear once the driver exposes a port.
- No hardware at all? Press **Sample device**.

![The tool before MIDI access is granted](/wiki/shots/midi-monitor-start.png)

## Look around with the sample device

1. Press **Sample device**. An amber banner appears and the lamp reads **SAMPLE**. The keyboard, synth, messages, dumps and latency figures are invented. Nothing is sent or received, and the sample never touches your saved library.
2. Read the list (newest first). The piano strip lights the notes still held: violet for received, amber for sent. **Controllers** shows the last value of each controller, pitch bend, pressure and program. Press **Exit sample** to go back.

![The sample device with held notes and controller bars](/wiki/shots/midi-monitor-sample.png)

## Monitor a device

1. Plug the device in and press **Enable MIDI**. Allow the browser prompt, which covers SysEx too. The lamp reads **Listening**.
2. The toolbar lists every input as a button. All are listened to at first; click one to mute it. Play a note: it appears in the list and lights on the piano.

### Cut the noise

3. Press **Hide clock + sensing**, or click any coloured type chip to hide or show that type. Click a channel number to see only that channel (system and SysEx messages still show). Click it again, or **All**, to clear. A lit number has traffic.

![Clock and sensing hidden, channel 1 only](/wiki/shots/midi-monitor-filter.png)

4. Type in **Find text or hex** to keep only matching rows. It searches the decoded text, the raw bytes and the port name. **Show all** clears every filter.

![Searching the list for program changes](/wiki/shots/midi-monitor-find.png)

### Inspect one message

5. Click a row. The **Inspector** splits it into bytes and says what each one means; SysEx also gets a hex and ASCII dump. **To send box** copies the bytes to the Send tab. **Save to library** (SysEx only) stores the message.

![A SysEx Identity Reply opened in the inspector](/wiki/shots/midi-monitor-inspect.png)

6. **Pause** freezes the list while held notes and controllers keep tracking. Messages that arrive while paused are not added to the list. **Export JSON** saves the stored messages (up to 3000); **Clear** empties the list, piano and bars.

## Decode bytes from somewhere else

1. Press **Decode raw bytes**. No MIDI access is needed.
2. Paste hex, for example \`90 3C 64 40 50 80 3C 00 F8 B0 07 7F F0 7E 7F 06 01 F7\`, and press **Decode**. Running status and real-time bytes are handled. A typing mistake is reported with its character position.

![Pasted bytes decoded into a table](/wiki/shots/midi-monitor-decode.png)

## Send messages

1. Choose an output under **Out** in the toolbar, then open **Send**. Until both are done the controls are disabled and the line at the top says why.
2. Set **Channel**, **Velocity** and the **Lowest key**. Play the on-screen keys, or use the computer keys A W S E D F T G Y H U J K O L P ; while no text box has focus. Releasing sends Note Off on the same channel and port as the Note On.
3. **Control change:** pick a number and drag the slider (each move is sent) or press **Send CC**. **Program change:** pick 0-127 and send.
4. **SysEx / raw hex:** type a message and press **Send hex**. **Identity Request** sends \`F0 7E 7F 06 01 F7\`; devices that support it answer with a reply that the monitor decodes.

![The send panel (shown with the sample device, where sending is off)](/wiki/shots/midi-monitor-send.png)

**Stuck note?** Press **Panic** at the top. It sends sustain off, All Sound Off and All Notes Off on all 16 channels of the selected output.

## Back up and restore SysEx

1. Open **SysEx Library** and leave **Capture incoming SysEx** ticked. Start the dump from the device's own menu. Each message is added, oldest first. Click a dump to see its bytes; edit its name in place.
2. Tick the dumps to keep and press **Export selected**. They are written to one .syx file in list order. The arrow button on a row saves that dump alone.

![Two dumps selected, with the bytes of one shown](/wiki/shots/midi-monitor-library.png)

3. To load a file, press **Import .syx**. It is split at each F0 ... F7. A message with no F7 is kept and marked **truncated**.

![A three-message .syx file imported, one truncated](/wiki/shots/midi-monitor-import.png)

4. To restore, choose the output, tick the dumps and press **Send selected to output**. They go in list order with the **Delay** between them (50 ms to start; raise it if the device drops data). **Stop** ends the run.

## Measure loopback latency

1. Route the chosen output back into an input: a cable from MIDI OUT to MIDI IN, or a virtual loopback port.
2. Open **Latency**, choose that input, set the trial count (1-200) and press **Run loopback test**. Each trial sends Note On 60 on channel 16, waits up to 1 s, then sends Note Off.
3. Read the median first; min, max, mean, standard deviation, timeouts and a bar per trial follow.

![Latency readouts and per-trial bars (sample figures)](/wiki/shots/midi-monitor-latency.png)

## Narrow windows

The panes stack and the table drops its less important columns.

![The monitor in a phone-width window](/wiki/shots/midi-monitor-narrow.png)

## Reference

| Control | What it does |
| --- | --- |
| Lamp | Not enabled, Listening, Paused, Sending, Testing, No ports, Port lost, Error, SAMPLE |
| Middle C | Labels note 60 as C4 (scientific) or C3 (Yamaha, Ableton, Logic). The number is unchanged |
| Refresh ports | Re-reads the port list; plugging and unplugging is also picked up automatically |
| Panic | All sound and notes off on 16 channels |

Decoded messages: note on and off (velocity 0 counts as off), control change with standard names, assembled RPN and NRPN, program change, pitch bend, channel and poly aftertouch, clock with tempo estimate, start / continue / stop, active sensing, MTC quarter frames and full timecode, song position and select, tune request, reset, and SysEx with manufacturer lookup, Identity Request and Reply, master volume, General MIDI on/off and MMC.

## Limits

- It does not record or play back sequences or edit MIDI files.
- Manufacturer-specific SysEx is stored and sent byte for byte; patch formats and checksums are not parsed.
- The manufacturer table is partial. Unknown IDs are shown raw.
- Timing comes from browser timestamps, so tempo and latency include driver and scheduling jitter. They are not hardware-grade measurements.
- The list shows the newest 400 matching rows and stores 3000.
- The library is saved in this browser (about 5 MB of storage) and holds 200 dumps; the oldest are removed past that. Export .syx files to keep copies.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Web MIDI is not available" | Use Chrome, Edge or Opera on https or localhost |
| Lamp reads Access failed | Allow MIDI in the site settings (icon at the left of the address bar), then press Enable MIDI again |
| Device missing | Check the driver and that no other application holds the port, then replug |
| Lamp reads Port lost | The selected port was unplugged. Plug it back in and choose it again |
| Flood of clock messages | Press Hide clock + sensing |
| Notes look an octave off | Change Middle C between C4 = 60 and C3 = 60 |
| Device ignores a restore | Raise the delay and check for truncated dumps |
| Every latency trial times out | The output is not looped back to the chosen input |
`,
};
