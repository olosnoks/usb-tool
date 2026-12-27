export default {
  id: 'rtl-sdr',
  toolId: 'rtl-sdr',
  category: 'rf',
  title: 'RTL-SDR Receiver — RTL2832U and R820T over WebUSB',
  summary: 'Receive with an RTL-SDR dongle in the browser: digit tuning, spectrum and waterfall with a draggable channel marker, WFM, NFM and AM audio, bookmarks, ADS-B 1090 and raw .cu8 recording.',
  tags: ['RTL-SDR', 'SDR', 'RTL2832U', 'R820T', 'R828D', 'WebUSB', 'Zadig', 'WinUSB', 'Spectrum', 'Waterfall', 'FM', 'AM', 'ADS-B', 'cu8', 'IQ'],
  readTime: '8 min read',
  content: `
# RTL-SDR Receiver

The **RTL-SDR Receiver** turns a cheap RTL-SDR dongle (an RTL2832U USB demodulator with a Rafael Micro R820T, R820T2 or R828D tuner) into a software-defined radio in the browser, in the spirit of a desktop SDR receiver program: a large tunable frequency readout, a spectrum over a waterfall, a draggable channel marker, demodulator modes, bookmarks and raw IQ recording. It only receives. Samples stay on your machine.

## What you need

| Item | Notes |
|---|---|
| Dongle | VID 0x0BDA with PID 0x2838 or 0x2832, R82xx tuner, plus an antenna. |
| Browser | Chrome, Edge or Opera, on https or localhost. Firefox and Safari have no WebUSB. |
| Windows driver | Install **WinUSB** for the dongle with **Zadig**: run Zadig, pick the RTL2832U device (it may be listed as "Bulk-In, Interface (Interface 0)"), choose WinUSB, click Replace Driver, then replug. Other software that used the old driver will no longer see the dongle. |
| Linux | A udev rule that gives your user access to the device. |

Only one program can own the dongle, so close other SDR software first. No hardware? Every screenshot below (except the first) uses the built-in **sample mode**: a synthetic spectrum with made-up carriers.

## Open the tool

1. Open the tool. The lamp reads **NOT CONNECTED**. Frequency, mode, filter, gain and rate can be set now and are applied when you connect.

![The receiver before a dongle is connected](/wiki/shots/rtl-sdr-idle.png)

2. With a dongle, press **CONNECT RTL-SDR (WEBUSB)**, pick it in the browser dialog, then press **START** to stream. The footer shows the tuner chip-ID (0x69 for the R82xx family). Without a dongle, press **Load sample**: the lamp reads **SAMPLE**, a notice stays on screen, and everything that would talk to hardware is disabled.

![Sample mode with spectrum, waterfall and channel marker](/wiki/shots/rtl-sdr-sample.png)

## Tune to a station

1. Type a frequency in MHz (24 to 1766) in the **MHz** box.

![A frequency typed into the MHz box](/wiki/shots/rtl-sdr-typed.png)

2. Press **TUNE** (or Enter). The dongle is retuned so the channel sits in the centre.

![Tuned to the typed frequency](/wiki/shots/rtl-sdr-tuned.png)

You can also tune with the large readout. Each digit steps by its own place value: scroll the mouse wheel over it, click its top or bottom half, or focus it and use the arrow keys (left and right move between digits).

## Move the channel marker

1. Click or drag on the spectrum or waterfall. The red line is the tuned channel and the shaded band is the filter width. The dongle is not retuned, so nothing in the display jumps. The readout shows the offset from centre. Arrow keys on the focused display move 1 kHz.

![The marker dragged to another carrier](/wiki/shots/rtl-sdr-marker.png)

2. **Centre on marker** retunes the dongle to the marked channel. A digit step that would leave the usable part of the span (40 percent either side of centre) does this automatically.

## Choose a mode and listen

1. Pick **WFM** (broadcast FM), **NFM** or **AM**, then a **Filter** width. NFM offers 8, 10, 16 and 25 kHz besides its default; AM offers 6, 8 and 15 kHz; WFM has one fixed filter.

![NFM with a 25 kHz filter](/wiki/shots/rtl-sdr-filter.png)

2. With a dongle streaming, press **AUDIO ON** and set **Volume**. **Squelch** mutes audio while the channel power is below the threshold; fully left is off. The threshold appears as an amber tick on the signal meter.

## Find weak or brief signals

1. Press **Peak hold**. A second, fainter trace keeps the highest level seen in each bin. It is cleared by a retune or a sample-rate change; press the button again to hide it.

![Peak hold trace above the live spectrum](/wiki/shots/rtl-sdr-peak-hold.png)

## Bookmarks

1. Open the **Bookmarks** tab. It starts with three generic points across the FM broadcast band. Click a row to tune it with its mode.

![The bookmark list](/wiki/shots/rtl-sdr-bookmarks.png)

2. Type a name (optional) and press **Save** to keep the tuned frequency and mode. The bin icon removes a row. Bookmarks are stored in this browser only.

![A bookmark saved from the tuned channel](/wiki/shots/rtl-sdr-bookmark-saved.png)

## Record raw IQ

1. While streaming, press **RECORD IQ (.CU8)**. The toolbar counts the megabytes captured.
2. Press **STOP & SAVE .CU8**. The browser downloads the file. Stopping the stream, disconnecting or unplugging the dongle also saves what was captured.

No screenshot is shown for recording because it needs a real dongle. Files are unsigned 8-bit interleaved I/Q (zero level 127.5), the same format rtl_sdr writes, readable by GNU Radio or inspectrum. The name holds the centre frequency and rate at the start of the capture, not the marker frequency. The sample rate is locked while recording. Retuning is allowed but is not noted in the file. The cap is 1 GiB, about four and a half minutes at 2.048 MS/s.

## ADS-B 1090

The **ADS-B 1090** button tunes 1090 MHz at 2.0 MS/s, turns audio off and lists aircraft from Mode-S DF17/18 frames. Choosing WFM, NFM or AM again restores your previous frequency and rate. It is disabled in sample mode. Limits: the decoder handles each USB chunk separately (frames split across chunks are missed) and does **not** check the CRC, so corrupt frames can appear. Treat the table as a quick look. Positions are listed only when decoded from the aircraft's own frames; without your browser location they can be wrong.

## Narrow windows

In a narrow window the display comes first and the controls follow below.

![The receiver at phone width](/wiki/shots/rtl-sdr-narrow.png)

## Panels and controls

| Control | What it does |
|---|---|
| Frequency readout | The tuned channel in Hz; each digit tunes. |
| Signal meter | Channel power while audio is on, otherwise the peak inside the filter, in dBFS. |
| Demodulator / Filter | WFM, NFM, AM, ADS-B and the channel filter width. |
| Gain, Tuner AGC | Manual gain 0 to 49 dB, or the tuner's automatic gain. |
| RTL2832U digital AGC | The demodulator's own gain control; it changes what the level means. |
| Rate | 1.024 to 3.2 MS/s. The span shown equals the sample rate. |
| PPM | Crystal error correction, -200 to 200. Press APPLY. |
| Footer | Centre, span, USB throughput, peak and noise floor, squelch state. |

## Limits

- **None of this has been verified on a physical dongle.** Register programming is ported from librtlsdr and webrtlsdr and tested against a simulated bus.
- No transmit. No bias-tee, direct sampling (HF without an upconverter) or RTL-SDR Blog V4 HF path. No E4000 or FC0012/FC0013 tuners.
- No digital protocol decoding beyond the ADS-B table, and no recording of demodulated audio.
- The DSP runs on the page's main thread, so very wide spans on a slow machine can stutter.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| "Unable to claim interface" or "Access denied" | Default Windows driver, or another program has the dongle. | Install WinUSB with Zadig; close other SDR software. |
| Nothing in the device picker | Different USB ID or the port is not working. | Confirm it is an RTL2832U; try another port. |
| Lamp reads DONGLE LOST | The dongle was unplugged. | Plug it back in and connect again. |
| "PLL did not lock" | Frequency outside the synthesiser range, or a large PPM error. | Try another frequency; check PPM. |
| Flat or very noisy spectrum | Gain or antenna. | Try Tuner AGC, then manual gain. |
| No sound | Audio off, squelch too high, or ADS-B mode. | Press AUDIO ON and move Squelch to off. |
| Audio stutters | The main thread is busy. | Lower the sample rate; close heavy pages. |

## Attribution and licensing

- **librtlsdr** (tuner_r82xx.c, librtlsdr.c), GPL-2.0-or-later, Copyright (C) 2012-2013 Steve Markgraf, Hoernchen, Mauro Carvalho Chehab and contributors.
- **webrtlsdr** by Jacobo Tarrio (rtl2832u.ts), Apache License 2.0.
- Spectrum, demodulator and ADS-B decoder are the project's shared modules.
`,
};
