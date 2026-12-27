/**
 * Static sample data for the HID Inspector's "sample device" mode: a made-up
 * gamepad in the shape WebHID uses (32-bit extended usages), a fixed input
 * capture and an example report descriptor. Nothing here comes from hardware.
 */

const u = (page, usage) => page * 0x10000 + usage;

const axis = (usages, extra = {}) => ({
  reportSize: 8, reportCount: usages.length, usages, logicalMinimum: 0, logicalMaximum: 255, isAbsolute: true, ...extra
});

const vendor = (usage, count) => ({
  reportSize: 8, reportCount: count, usages: [u(0xff00, usage)], logicalMinimum: 0, logicalMaximum: 255
});

export const HID_SAMPLE_DEVICE = {
  vendorId: 0x0000,
  productId: 0x0000,
  productName: 'Sample gamepad',
  collections: [
    {
      usagePage: 0x01,
      usage: 0x05,
      type: 1,
      inputReports: [{
        reportId: 1,
        items: [
          { reportSize: 1, reportCount: 16, isRange: true, usageMinimum: u(9, 1), usageMaximum: u(9, 16), logicalMinimum: 0, logicalMaximum: 1 },
          {
            reportSize: 4, reportCount: 1, usages: [u(1, 0x39)], logicalMinimum: 0, logicalMaximum: 7,
            physicalMinimum: 0, physicalMaximum: 315, unitSystem: 'english-rotation', unitFactorLengthExponent: 1, hasNull: true
          },
          { reportSize: 4, reportCount: 1, isConstant: true },
          axis([u(1, 0x30), u(1, 0x31), u(1, 0x32), u(1, 0x35)]),
          axis([u(1, 0x33), u(1, 0x34)])
        ]
      }],
      outputReports: [{ reportId: 2, items: [vendor(0x21, 4)] }],
      featureReports: [{ reportId: 3, items: [vendor(0x30, 4)] }]
    },
    {
      usagePage: 0x0c,
      usage: 0x01,
      type: 1,
      inputReports: [{
        reportId: 4,
        items: [{ reportSize: 8, reportCount: 2, isArray: true, usages: [u(0x0c, 0), u(0x0c, 0xe9), u(0x0c, 0xea), u(0x0c, 0xcd)], logicalMinimum: 0, logicalMaximum: 3 }]
      }],
      outputReports: [],
      featureReports: []
    }
  ]
};

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

/** 240 reports, 4 ms apart: sticks circling, triggers ramping, a few button presses. */
export const HID_SAMPLE_REPORTS = (() => {
  const out = [];
  for (let i = 0; i < 240; i++) {
    const a = (i / 240) * Math.PI * 4.25;
    const buttons = (i % 60 < 20 ? 1 << Math.floor(i / 60) : 0) | (i > 200 ? (1 << 4) | (1 << 7) : 0);
    const hat = i > 150 ? Math.floor((i - 150) / 12) % 8 : 8; // 8 = null (released)
    const bytes = Uint8Array.from([
      buttons & 0xff, buttons >> 8, hat,
      clamp(128 + 110 * Math.cos(a)), clamp(128 + 110 * Math.sin(a)),
      clamp(128 + 70 * Math.sin(a / 2)), clamp(128 - 55 * Math.cos(a / 3)),
      clamp(i * 1.2), clamp(230 - i * 0.9)
    ]);
    out.push({ t: i * 4 + (i % 7 === 3 ? 0.4 : 0), reportId: 1, bytes });
    if (i === 100 || i === 236) out.push({ t: i * 4 + 1, reportId: 4, bytes: Uint8Array.from([i === 236 ? 1 : 3, 0]) });
  }
  return out;
})();

/** Boot mouse descriptor (HID 1.11 appendix E.10), for the decoder's "Load example". */
export const HID_SAMPLE_DESCRIPTOR = `05 01 09 02 A1 01 09 01 A1 00
05 09 19 01 29 03 15 00 25 01 95 03 75 01 81 02
95 01 75 05 81 01 05 01 09 30 09 31 15 81 25 7F
75 08 95 02 81 06 C0 C0`;
