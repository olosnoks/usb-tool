import React, { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { ToolbarButton } from '../common/product';

export const SKETCHES = [
  {
    id: 'arduino',
    label: 'Arduino C++ (ESP32 / Uno)',
    code: `// Arduino / ESP32 3-channel ADC scope
void setup() {
  Serial.begin(115200);
}

void loop() {
  int ch0 = analogRead(A0);
  int ch1 = analogRead(A1);
  float volt = ch0 * (3.3 / 4095.0); // ESP32 12-bit; use 5.0 / 1023.0 on an Uno

  // One comma-separated line per sample
  Serial.print(ch0);
  Serial.print(",");
  Serial.print(ch1);
  Serial.print(",");
  Serial.println(volt);

  delay(20); // about 50 samples per second
}`
  },
  {
    id: 'micropython',
    label: 'MicroPython (ESP32 / Pico)',
    code: `# MicroPython 2-channel ADC streamer (ESP32)
import time
from machine import ADC, Pin

adc0 = ADC(Pin(34))
adc1 = ADC(Pin(35))
adc0.atten(ADC.ATTN_11DB)  # 0 - 3.3 V range
adc1.atten(ADC.ATTN_11DB)

while True:
    raw0 = adc0.read()
    raw1 = adc1.read()
    voltage = raw0 * (3.3 / 4095)
    print(f"{raw0},{raw1},{voltage:.2f}")
    time.sleep_ms(20)  # about 50 samples per second`
  },
  {
    id: 'labeled',
    label: 'Key:Value Named Channels',
    code: `// Named channels: "temp:24.5 vcc:3.31"
void setup() {
  Serial.begin(115200);
}

void loop() {
  float temp = readInternalTemp(); // your sensor functions
  float vcc = readVccVoltage();
  Serial.print("temp:");
  Serial.print(temp, 1);
  Serial.print(" vcc:");
  Serial.println(vcc, 2);
  delay(50);
}`
  }
];

export default function SketchDialog({ onClose }) {
  const [tab, setTab] = useState('arduino');
  const [copied, setCopied] = useState(false);
  const sketch = SKETCHES.find((s) => s.id === tab);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sketch.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  };
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-3">
      <div role="dialog" aria-label="Firmware sketches" className="flex max-h-full w-full max-w-2xl flex-col gap-2 rounded-xl border border-teal-500/40 bg-slate-900 p-4 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold uppercase tracking-wider text-slate-50">Firmware sketches</h3>
          <button type="button" onClick={onClose} aria-label="Close sketches" className="rounded p-1 text-slate-300 hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        <p className="text-xs leading-relaxed text-slate-300">Flash one of these, then connect at 115200 baud. Each line your board prints becomes one sample.</p>
        <div className="flex flex-wrap gap-1.5">
          {SKETCHES.map((s) => (
            <ToolbarButton key={s.id} label={s.label} active={tab === s.id} onClick={() => setTab(s.id)} />
          ))}
        </div>
        <pre className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-emerald-300">{sketch.code}</pre>
        <div className="flex justify-end">
          <ToolbarButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy code'} onClick={copy} />
        </div>
      </div>
    </div>
  );
}
