// Everything the two calculator views show, from one set of inputs (strings or numbers).

import {
  timeOnAir, bitRateBps, sensitivityDbm, linkBudget, dutyCycleAllowance, symbolTimeMs,
} from './rnodeLora.js';

export const DEFAULT_CALC = {
  sf: 7, bwHz: 125000, cr: 5, payload: 20, preamble: 8, implicit: false, crc: true, ldro: 'auto',
  txPower: 14, txGain: 2.15, rxGain: 2.15, cable: 0, freqMhz: 868, nf: 6, fade: 10, duty: 1,
};

const LINK_FIELDS = [
  ['freqMhz', 'Frequency'], ['txPower', 'TX power'], ['txGain', 'TX antenna gain'], ['rxGain', 'RX antenna gain'],
  ['cable', 'Cable loss'], ['nf', 'Noise figure'], ['fade', 'Fade margin'],
];
const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

export function computeLink(f) {
  try {
    for (const [key, label] of LINK_FIELDS) {
      if (!Number.isFinite(num(f[key]))) throw new Error(`${label} needs a number.`);
    }
    if (!(num(f.freqMhz) > 0)) throw new Error('Frequency must be above 0 MHz.');
    const sf = Number(f.sf);
    const bwHz = Number(f.bwHz);
    const cr = Number(f.cr);
    const args = { payloadBytes: num(f.payload), bwHz, cr, preamble: num(f.preamble), implicitHeader: f.implicit, crc: f.crc, ldro: f.ldro };
    const dutyFraction = num(f.duty) / 100;
    const toa = timeOnAir({ ...args, sf });
    const sens = sensitivityDbm({ bwHz, sf, noiseFigureDb: num(f.nf) });
    const lb = linkBudget({
      txPowerDbm: num(f.txPower), txGainDbi: num(f.txGain), rxGainDbi: num(f.rxGain), cableLossDb: num(f.cable),
      freqMhz: num(f.freqMhz), sensitivity: sens, fadeMarginDb: num(f.fade),
    });
    const perSf = [7, 8, 9, 10, 11, 12].map((s) => {
      const ms = timeOnAir({ ...args, sf: s }).totalMs;
      return { sf: s, toa: ms, perHour: dutyCycleAllowance({ toaMs: ms, dutyFraction }).maxMessagesPerHour };
    });
    return {
      error: '', toa, sens, lb, perSf,
      duty: dutyCycleAllowance({ toaMs: toa.totalMs, dutyFraction }),
      symbolMs: symbolTimeMs(sf, bwHz),
      bitrate: bitRateBps({ sf, bwHz, cr }),
      warn: sf === 6 && !f.implicit ? 'SF6 is normally used with an implicit header only.' : '',
    };
  } catch (e) {
    return { error: e.message };
  }
}
