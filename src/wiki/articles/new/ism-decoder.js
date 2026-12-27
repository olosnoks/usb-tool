export default {
  id: 'ism-decoder',
  toolId: 'ism-decoder',
  category: 'rf',
  title: 'ISM Signal Decoder: analyzing 433 / 868 / 915 MHz IQ recordings',
  summary: 'Step-by-step guide to the offline signal analysis bench: load an IQ recording, read the waveform and bursts, measure with cursors, check pulse timing and bit rows, read decoded weather sensors and export them.',
  tags: ['433 MHz', 'ISM band', 'rtl_433', 'OOK', 'FSK', 'IQ recording', 'pulse analyzer', 'weather sensor', 'Manchester', 'PWM', 'PPM'],
  readTime: '9 min read',
  content: `
# ISM Signal Decoder

The **ISM Signal Decoder** is an offline signal analysis bench. It reads a recorded IQ capture from a software-defined radio, finds the short bursts that weather stations and other low-power devices send in the 433, 868 and 915 MHz bands, measures their timing and decodes several sensor protocols. It stands in for tools such as rtl_433 in analyzer mode and a desktop signal inspector.

It reads files. It does not control a radio and it does not transmit. The file stays in your browser.

## What you need

- A browser. No drivers, no USB permissions.
- An IQ recording made with other software (for example rtl_sdr for an RTL-SDR, or the HackRF Receiver recorder in this app). Record only signals you are allowed to receive.
- Or nothing at all: **Load example** opens a built-in recording so you can try every panel.

| Extension | Sample format | Typical source |
|---|---|---|
| \`.cu8\` | unsigned 8-bit I/Q | RTL-SDR (rtl_sdr, rtl_433) |
| \`.cs8\` | signed 8-bit I/Q | HackRF |
| \`.cs16\` | signed 16-bit little-endian I/Q | many SDR tools |
| \`.complex16u\` | unsigned 16-bit little-endian I/Q | some GNU Radio and SoapySDR dumps |
| \`.cf32\` | 32-bit float little-endian I/Q | GNU Radio, SDR++ |

The size limit is 64 MiB.

## Load and analyze a recording

1. Open the tool. The status lamp reads **No recording**.

![The empty bench](/wiki/shots/ism-decoder-start.png)

2. Click **Load IQ recording** and choose the file. A name in the rtl_433 style, such as \`g001_433.92M_250k.cu8\`, fills in the centre frequency and sample rate. The extension sets the format. If the name has no rate, a notice asks you to check the **Rate** box; the presets are 250.0 kS/s and 2.048 MS/s.

![A recording loaded and waiting to be analyzed](/wiki/shots/ism-decoder-loaded.png)

3. Click **Analyze**. The information strip shows duration, sample count, peak level, noise floor, SNR and the share of clipped samples. Below it are the waveform, the burst list, the timing panel and the decoded messages.

![The analyzed recording](/wiki/shots/ism-decoder-analyzed.png)

4. If you change the format, rate, demodulation, threshold or minimum pulse, the lamp reads **Settings changed**. The results on screen still belong to the old settings until you click **Analyze** again. **Readings CSV** is disabled until then.

![Settings changed after an analysis](/wiki/shots/ism-decoder-stale.png)

## Try the example recording

Click **Load example**. The file is synthesized by the app and holds four made-up weather sensors. The lamp reads **SAMPLE** and a banner says so for as long as it is loaded. It is not a capture from a radio.

![The example recording](/wiki/shots/ism-decoder-example.png)

## Look at bursts and measure them

1. A burst is a group of pulses with no gap longer than 8 ms. Each has a numbered flag above the waveform and a row in **Bursts**. Click a flag or a row to zoom to it.

![Zoomed to the third burst](/wiki/shots/ism-decoder-burst.png)

2. Zoom with the mouse wheel or the zoom buttons. Click the overview strip to jump, or drag the position slider. **Fit** shows the whole file again.
3. Drag across the waveform to place cursors **A** and **B**. The line below shows the time between them, the same value as a rate in Hz, and the signal level under each cursor. **clear cursors** removes them.

![Two cursors measuring part of a burst](/wiki/shots/ism-decoder-measure.png)

On the waveform, the dashed line is the adaptive threshold and the green ticks under it are the detected pulses.

## Work out the timing of an unknown signal

1. Select a burst and open **Timing**. The panel names the detected coding and shows short and long widths, the slicing threshold, the half-bit clock and the reset gap. The histograms show pulse widths and gap widths; a clean signal has two or three narrow peaks. The dashed line marks the threshold.

![Timing of the first burst](/wiki/shots/ism-decoder-timing.png)

2. Open **Bits** to see each packet of the burst as hex and as bits grouped in bytes.

![Demodulated bit rows of a Manchester burst](/wiki/shots/ism-decoder-bits.png)

3. Press **All** to analyze the whole recording instead of one burst. A file with several different transmitters often reads as unknown there, which is why the burst view is the default.

Codings the analyzer can suggest:

- **OOK PWM**: the pulse width carries the bit.
- **OOK PPM**: the gap width carries the bit.
- **OOK Manchester**: every duration is one or two half-bit clocks.
- **FSK PCM**: NRZ bits at the shortest run length (FSK mode).

## Read the sensors and export

1. **Decoded messages** lists each message with its time, protocol, ID, channel, battery, temperature, humidity, repeat count and check result. Click a row to zoom to its burst and see every field, every check, the raw row and the times it was seen.

![A decoded message with its checks](/wiki/shots/ism-decoder-decoded.png)

2. Click **Readings CSV** for one line per received sensor message. The columns are time_ms, protocol, id, channel, battery, temperature_c, humidity_pct and checks. Remote-control codes are not included in this file.
3. Click **Export JSON** for the full analysis: settings, analyzer output, bit rows, decoded messages with checks and the pulse list.

## FSK recordings

Set **Demod** to **FSK** and click **Analyze**. A second lane shows the FM discriminator. Pulses are only taken where there is a carrier, and the slicing level is halfway between the two tones seen there, so a tuning offset does not spoil it. There are no FSK frame decoders: read the bit rows.

![An FSK recording with the discriminator lane](/wiki/shots/ism-decoder-fsk.png)

## Narrow windows

In a narrow window the toolbar wraps and the panes stack.

![The bench in a narrow window](/wiki/shots/ism-decoder-narrow.png)

## Controls

| Control | Meaning |
|---|---|
| Format | How the bytes of the file are read |
| Rate | Samples per second used when the file was recorded |
| Demod | AM / OOK (signal magnitude) or FSK (frequency) |
| Threshold | Where the switching level sits between noise floor and peak (0.50 is halfway) |
| Min pulse | Shorter glitches are dropped (default 30 us) |

## Device decoders

| Decoder | Coding | Checks |
|---|---|---|
| Acurite 592TXR / Tower (type 0x04) | PWM | byte sum, humidity range |
| Ambient Weather F007TH | Manchester | preamble, LFSR digest, ranges |
| Fine Offset WH2 / WH2A | PWM | preamble, type, CRC-8 |
| Nexus / Rubicson temperature | PPM | constant nibble, humidity range (no checksum in the protocol) |
| Prologue temperature / humidity | PPM | type nibble, humidity range (no checksum in the protocol) |
| EV1527 / PT2262 24-bit remote | PWM | none in the chip; reported as unverified |

## Limits

- Offline only: record with other software first.
- No decoders for tyre-pressure sensors, LaCrosse TX141x or Oregon Scientific, and no FSK frame decoders.
- The decoders were tested on frames synthesized from the same layouts, not on captures from real sensors. A real sensor may need a different polarity or timing.
- A part of the recording with no signal at least about 12 dB above its noise floor is treated as noise.
- The burst list shows the first 500 bursts and the pulse list is capped at 50,000 pulses.
- Analysis runs on the page, so a large file can freeze it for a few seconds.

## Troubleshooting

- **No bursts**: check the format and rate, confirm you tuned to the right frequency, and try a lower threshold. A very weak signal may be under the noise squelch: record again closer or with more gain.
- **Clipped is high (amber)**: the gain was too high while recording. Lower it.
- **Bursts but no match**: the protocol may not be supported. Read the widths on the Timing tab and the rows on the Bits tab.
- **Garbage bit rows**: the sample rate is probably wrong, which scales every width.
- **File over 64 MiB**: trim it or record at a lower rate.
`,
};
