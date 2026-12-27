import React, { useState } from 'react';
import AdbWorkbench from './AdbWorkbench';
import FastbootWorkbench from './FastbootWorkbench';

/**
 * Android — one device manager for a single Android device over WebUSB in its
 * two modes: ADB (booted, USB debugging) and fastboot (bootloader). They are
 * never active at once on the same device, so only the selected mode is mounted;
 * the other unmounts and releases its WebUSB claim when you switch.
 */
export default function AndroidWorkbench({ initialMode = 'adb' }) {
  const [mode, setMode] = useState(initialMode === 'fastboot' ? 'fastboot' : 'adb');
  const [sample, setSample] = useState(false);
  const Mode = mode === 'adb' ? AdbWorkbench : FastbootWorkbench;
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 max-w-full flex-col">
      <Mode sample={sample} onSample={setSample} onMode={setMode} />
    </div>
  );
}
