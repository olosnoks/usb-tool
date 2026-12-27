import React, { useState, useMemo } from 'react';
import { Send, BookmarkPlus } from 'lucide-react';
import { 
  parseHexInput, 
  formatBytesToHex, 
  calculateModbusCRC16, 
  calculateSum8, 
  calculateTwoComplementSum8, 
  calculateXOR,
  calculateCRC16CCITT
} from '../utils/checksums';
import { BTN, BTN_ON, BTN_OFF, FIELD, LABEL } from './terminal/styles';

const PRESET_FRAMES = [
  {
    name: 'Modbus RTU: Read Holding Registers (Reg 0x0000, Count 2)',
    payload: '01 03 00 00 00 02',
    algorithm: 'modbus-le'
  },
  {
    name: 'Modbus RTU: Read Input Status (Coils 0x0000, Count 8)',
    payload: '01 02 00 00 00 08',
    algorithm: 'modbus-le'
  },
  {
    name: 'Modbus RTU: Write Single Register (Reg 0x0001, Val 0x0064)',
    payload: '01 06 00 01 00 64',
    algorithm: 'modbus-le'
  },
  {
    name: 'ESP ROM Bootloader Sync Frame (0x08)',
    payload: '08 00 00 00 00 00 00 00',
    algorithm: 'none'
  },
  {
    name: 'Standard Hardware Ping Frame (0x55 0xAA 0x01)',
    payload: '55 AA 01 00',
    algorithm: 'xor'
  }
];

export default function FrameInjector({
  isConnected,
  onSendRawBytes,
  onLogMessage,
  disabledReason = ''
}) {
  const [hexInput, setHexInput] = useState('01 03 00 00 00 02');
  const [algorithm, setAlgorithm] = useState('modbus-le'); // 'modbus-le' | 'modbus-be' | 'sum8' | 'twos-sum8' | 'xor' | 'ccitt' | 'none'
  const [savedPresets, setSavedPresets] = useState(() => {
    try {
      const stored = localStorage.getItem('skon_saved_frames');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Calculate parsed bytes and checksum
  const calculation = useMemo(() => {
    try {
      const payloadBytes = parseHexInput(hexInput);
      if (payloadBytes.length === 0) {
        return { valid: false, error: 'Empty input', payloadBytes: new Uint8Array(0), checksumBytes: new Uint8Array(0), finalFrame: new Uint8Array(0) };
      }

      let checksumBytes = new Uint8Array(0);
      let checksumDesc = '';

      if (algorithm === 'modbus-le') {
        const { lowByte, highByte, hexLE } = calculateModbusCRC16(payloadBytes);
        checksumBytes = new Uint8Array([lowByte, highByte]);
        checksumDesc = `Modbus CRC-16 (LE): 0x${hexLE}`;
      } else if (algorithm === 'modbus-be') {
        const { lowByte, highByte, hexBE } = calculateModbusCRC16(payloadBytes);
        checksumBytes = new Uint8Array([highByte, lowByte]);
        checksumDesc = `Modbus CRC-16 (BE): 0x${hexBE}`;
      } else if (algorithm === 'sum8') {
        const { sum, hex } = calculateSum8(payloadBytes);
        checksumBytes = new Uint8Array([sum]);
        checksumDesc = `Sum8 (Mod 256): 0x${hex}`;
      } else if (algorithm === 'twos-sum8') {
        const { sum, hex } = calculateTwoComplementSum8(payloadBytes);
        checksumBytes = new Uint8Array([sum]);
        checksumDesc = `Two's Complement Sum8: 0x${hex}`;
      } else if (algorithm === 'xor') {
        const { xor, hex } = calculateXOR(payloadBytes);
        checksumBytes = new Uint8Array([xor]);
        checksumDesc = `XOR Checksum (LRC): 0x${hex}`;
      } else if (algorithm === 'ccitt') {
        const { crc } = calculateCRC16CCITT(payloadBytes);
        checksumBytes = new Uint8Array([(crc >> 8) & 0xff, crc & 0xff]);
        checksumDesc = `CRC-16 CCITT: 0x${crc.toString(16).padStart(4, '0').toUpperCase()}`;
      }

      // Combine payload + checksum
      const finalFrame = new Uint8Array(payloadBytes.length + checksumBytes.length);
      finalFrame.set(payloadBytes, 0);
      if (checksumBytes.length > 0) {
        finalFrame.set(checksumBytes, payloadBytes.length);
      }

      return {
        valid: true,
        error: null,
        payloadBytes,
        checksumBytes,
        checksumDesc,
        finalFrame,
        payloadHex: formatBytesToHex(payloadBytes),
        checksumHex: formatBytesToHex(checksumBytes),
        finalHex: formatBytesToHex(finalFrame)
      };
    } catch (err) {
      return {
        valid: false,
        error: err.message,
        payloadBytes: new Uint8Array(0),
        checksumBytes: new Uint8Array(0),
        finalFrame: new Uint8Array(0)
      };
    }
  }, [hexInput, algorithm]);

  const handleTransmit = async () => {
    if (!calculation.valid || calculation.finalFrame.length === 0) return;
    if (!isConnected || disabledReason) return;

    try {
      await onSendRawBytes(calculation.finalFrame);
      onLogMessage?.(`[FRAME INJECTED] Transmitted ${calculation.finalFrame.length} bytes: ${calculation.finalHex}`, 'tx', calculation.finalFrame);
    } catch (err) {
      console.error(err);
      onLogMessage?.(`[INJECT ERROR] ${err.message}`, 'sys');
    }
  };

  const [presetName, setPresetName] = useState('');
  const handleSavePreset = () => {
    if (!calculation.valid) return;
    const name = presetName.trim() || `Frame ${calculation.finalHex.slice(0, 12)}`;
    setPresetName('');

    const newPreset = {
      name,
      payload: calculation.payloadHex,
      algorithm
    };

    const updated = [newPreset, ...savedPresets.slice(0, 19)];
    setSavedPresets(updated);
    try {
      localStorage.setItem('skon_saved_frames', JSON.stringify(updated));
    } catch (e) {}
  };

  const handleDeleteSavedPreset = (idx) => {
    const updated = savedPresets.filter((_, i) => i !== idx);
    setSavedPresets(updated);
    try {
      localStorage.setItem('skon_saved_frames', JSON.stringify(updated));
    } catch (e) {}
  };

  const applyPreset = (preset) => {
    setHexInput(preset.payload);
    setAlgorithm(preset.algorithm);
  };

  const blocked = disabledReason || (!isConnected ? 'Connect a port to send frames.' : '');

  return (
    <div data-testid="terminal-injector" className="@container flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-950 text-xs">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-900/80 px-2 py-1.5">
        <span className="font-bold uppercase tracking-wider text-slate-100">Frame sender</span>
        <span className="text-slate-300">hex bytes plus checksum</span>
      </div>
      <div className="flex min-h-0 flex-1 basis-0 flex-col gap-2 overflow-auto p-2">
        <label className="flex flex-col gap-1">
          <span className={LABEL}>Payload bytes (hex, \x or comma)</span>
          <input type="text" value={hexInput} onChange={(e) => setHexInput(e.target.value)} placeholder="01 03 00 00 00 02" className={`${FIELD} py-1.5 text-sm font-bold tracking-widest`} />
        </label>
        {calculation.error && <p role="alert" className="text-rose-300">{calculation.error}</p>}
        <label className="flex flex-col gap-1">
          <span className={LABEL}>Checksum</span>
          <select value={algorithm} onChange={(e) => setAlgorithm(e.target.value)} className={FIELD}>
            <option value="modbus-le">Modbus CRC-16 (Little Endian)</option>
            <option value="modbus-be">Modbus CRC-16 (Big Endian)</option>
            <option value="sum8">Sum8 (Additive Modulo 256)</option>
            <option value="twos-sum8">Two's Complement Sum8</option>
            <option value="xor">XOR Checksum (LRC)</option>
            <option value="ccitt">CRC-16 CCITT (XMODEM)</option>
            <option value="none">None (Raw Payload Only)</option>
          </select>
        </label>
        <div data-testid="frame-preview" className="rounded border border-slate-700 bg-slate-900/60 p-2">
          <div className="text-slate-300">Frame: {calculation.payloadBytes.length} B payload + {calculation.checksumBytes.length} B checksum = <b className="text-slate-100">{calculation.finalFrame.length} B</b></div>
          {calculation.valid ? (
            <div className="mt-1 break-words text-sm leading-6">
              <span className="text-slate-100">{calculation.payloadHex}</span>{' '}
              {calculation.checksumHex && <span className="rounded bg-emerald-500/20 px-1 font-bold text-emerald-300">{calculation.checksumHex}</span>}
            </div>
          ) : <div className="mt-1 text-slate-300">Enter valid hex bytes to see the frame.</div>}
          {calculation.checksumDesc && <div className="mt-1 text-emerald-300">{calculation.checksumDesc}</div>}
        </div>
        <button type="button" onClick={handleTransmit} disabled={!calculation.valid || !!blocked} title={blocked || undefined} className={`${BTN} ${BTN_ON} justify-center py-1.5`}>
          <Send className="h-3.5 w-3.5" /> INJECT HEX FRAME TO SERIAL BUS
        </button>
        {blocked && <p className="text-amber-300">{blocked}</p>}
        <div className="flex gap-1.5">
          <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Preset name (optional)" aria-label="Preset name" className={`${FIELD} min-w-0 flex-1`} />
          <button type="button" onClick={handleSavePreset} disabled={!calculation.valid} title="Save as custom preset" className={`${BTN} ${BTN_OFF}`}><BookmarkPlus className="h-3.5 w-3.5" /> SAVE</button>
        </div>
        <span className={LABEL}>Frame presets</span>
        <ul className="divide-y divide-slate-800 rounded border border-slate-800">
          {PRESET_FRAMES.map((preset) => (
            <li key={preset.name}>
              <button type="button" onClick={() => applyPreset(preset)} className="w-full px-2 py-1 text-left text-slate-200 hover:bg-slate-800">{preset.name}</button>
            </li>
          ))}
          {savedPresets.map((preset, idx) => (
            <li key={`custom-${idx}`} className="flex items-center">
              <button type="button" onClick={() => applyPreset(preset)} className="min-w-0 flex-1 truncate px-2 py-1 text-left font-bold text-emerald-300 hover:bg-slate-800">{preset.name}</button>
              <button type="button" onClick={() => handleDeleteSavedPreset(idx)} aria-label={`Delete preset ${preset.name}`} className="px-2 py-1 text-slate-300 hover:text-rose-300">&times;</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
