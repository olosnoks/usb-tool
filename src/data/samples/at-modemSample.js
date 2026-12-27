// Sample modem for the AT Modem tool: invented reply lines, run through the same parsers as a
// real module's. Nothing here was read from hardware. MCC 001 / MNC 01 is the test network,
// the identifiers are placeholders and the phone numbers are from the fictional 555-01xx range.
import {
  parseCsq, parseCesq, parseCpsi, parseRegistration, parseCops, parseCgdcont, parseCgact,
  parseCgpaddr, parseCgatt, parseCmgl, parseCgpsinfo,
} from '../../utils/atModem.js';

export const SAMPLE_REPLIES = {
  ati: ['Manufacturer: SAMPLE VENDOR', 'Model: SAMPLE-LTE', 'Revision: SAMPLE_1.0'],
  manufacturer: 'SAMPLE VENDOR',
  model: 'SAMPLE-LTE',
  revision: 'SAMPLE_1.0',
  imei: '000000000000000',
  imsi: '001010000000000',
  iccid: '8900000000000000000',
  cpin: 'READY',
  csq: '+CSQ: 19,0',
  cesq: '+CESQ: 99,99,255,255,20,48',
  cpsi: '+CPSI: LTE,Online,001-01,0x1A2B,123456789,101,EUTRAN-BAND3,1300,5,5,-95,-930,-624,14',
  creg: '+CREG: 2,1,"1A2B","075BCD15",7',
  cgreg: '+CGREG: 2,1,"1A2B","075BCD15",7',
  cereg: '+CEREG: 2,1,"1A2B","075BCD15",7',
  cops: '+COPS: 0,0,"Sample Network",7',
  cgatt: ['+CGATT: 1'],
  cgdcont: ['+CGDCONT: 1,"IP","internet.example","0.0.0.0"', '+CGDCONT: 2,"IPV4V6","ims","0.0.0.0"'],
  cgact: ['+CGACT: 1,1', '+CGACT: 2,0'],
  cgpaddr: ['+CGPADDR: 1,"192.0.2.45"', '+CGPADDR: 2,"0.0.0.0"'],
  cmgl: [
    '+CMGL: 1,"REC READ","+15550100","","26/01/15,08:12:00+00"',
    'Sample message: the pump house sensor is back online.',
    '+CMGL: 2,"REC UNREAD","+15550142","","26/01/15,09:47:00+00"',
    'Sample message: daily data use 12 MB of 500 MB.',
    'This is a second line.',
    '+CMGL: 3,"STO SENT","+15550199","",""',
    'Sample reply: STATUS OK',
  ],
  cgpsinfo: '+CGPSINFO: 3900.000000,N,09800.000000,W,150126,101500.0,412.0,0.0,0.0',
};

// Twenty-four static readings: [rssi index, RSRP dBm, RSRQ dB]
const SERIES = [
  [15, -101, -13], [15, -100, -13], [16, -99, -12], [16, -99, -12], [17, -97, -11], [17, -98, -12],
  [18, -96, -11], [18, -95, -11], [17, -97, -12], [18, -95, -10], [19, -94, -10], [19, -93, -10],
  [20, -92, -9], [19, -94, -10], [19, -93, -10], [20, -91, -9], [20, -92, -9], [19, -94, -10],
  [19, -93, -10], [20, -92, -9], [19, -93, -10], [19, -94, -10], [19, -93, -9], [19, -93, -10],
];

const TRANSCRIPT = [
  ['tx', 'ATE0'], ['rx', 'OK'],
  ['tx', 'AT+CPIN?'], ['rx', `+CPIN: ${SAMPLE_REPLIES.cpin}`], ['rx', 'OK'],
  ['tx', 'AT+CSQ'], ['rx', SAMPLE_REPLIES.csq], ['rx', 'OK'],
  ['tx', 'AT+CPSI?'], ['rx', SAMPLE_REPLIES.cpsi], ['rx', 'OK'],
  ['tx', 'AT+COPS?'], ['rx', SAMPLE_REPLIES.cops], ['rx', 'OK'],
  ['urc', '+CMTI: "SM",2'],
];

/** Everything the workbench needs to fill every panel. */
export function sampleState() {
  const r = SAMPLE_REPLIES;
  const csq = parseCsq(r.csq);
  const cesq = parseCesq(r.cesq);
  const cell = parseCpsi(r.cpsi);
  const active = parseCgact(r.cgact);
  const ips = parseCgpaddr(r.cgpaddr);
  return {
    identity: {
      ati: r.ati, atiError: '', manufacturer: r.manufacturer, model: r.model, revision: r.revision,
      imei: r.imei, imsi: r.imsi, iccid: r.iccid, sim: r.cpin, simError: '', family: 'simcom',
    },
    signal: { at: '10:15:00', csq, csqError: '', cesq, cesqError: '', cell, cellError: '' },
    history: SERIES.map(([idx, rsrp, rsrq], i) => ({
      time: `10:${String(13 + Math.floor((i * 5) / 60)).padStart(2, '0')}:${String((i * 5) % 60).padStart(2, '0')}`,
      rssi: -113 + 2 * idx, rsrp, rsrq, sinr: cell.sinr, band: cell.band, cellId: cell.cellId,
    })),
    reg: {
      CREG: parseRegistration(r.creg, { query: true }),
      CGREG: parseRegistration(r.cgreg, { query: true }),
      CEREG: parseRegistration(r.cereg, { query: true }),
    },
    operator: parseCops(r.cops),
    attached: parseCgatt(r.cgatt),
    contexts: parseCgdcont(r.cgdcont).map((c) => ({ ...c, active: active[c.cid], ip: ips[c.cid] })),
    messages: parseCmgl(r.cmgl),
    newSms: { mem: 'SM', index: 2 },
    gnss: { ...parseCgpsinfo(r.cgpsinfo), raw: r.cgpsinfo },
    log: TRANSCRIPT.map(([dir, text], i) => ({ id: -(i + 1), ts: '10:15:00', dir, text })),
  };
}
