/**
 * dfuSession.js — the DFU flasher's operations and state rules, free of React:
 * download / verify / erase against a DfuDevice, the status lamp, and why each
 * action is off. Callers pass callbacks for logging and progress.
 */
import { addr, fmtSize } from './dfuImage';

export const SAMPLE_REASON = 'Sample device: transfers are disabled. Exit the sample to use real hardware.';

/** Call `onGone` when this WebUSB device is unplugged; returns the unsubscribe. */
export function watchUnplug(usb, device, onGone) {
  if (!usb?.addEventListener || !device) return () => {};
  const handler = (event) => {
    if (event.device === device) onGone();
  };
  usb.addEventListener('disconnect', handler);
  return () => usb.removeEventListener('disconnect', handler);
}

/** Read every element back and compare; throws naming the first differing address. */
export async function verifyElements({ driver, elements, switchAlt, log, progress, mark }) {
  const total = elements.reduce((a, e) => a + e.data.length, 0);
  let base = 0;
  for (const el of elements) {
    await switchAlt(el.alt);
    log(driver.dfuse ? `Verifying @ ${addr(el.address)}…` : 'Verifying…');
    const v = await driver.verify(el.data, { address: el.address }, ({ read }) => {
      progress('Verify', base + read, total);
      mark(el, read, 'verified');
    });
    if (!v.ok) {
      const at = el.address + v.mismatchOffset;
      mark(el, v.mismatchOffset, 'failed', at);
      throw new Error(`Verify mismatch at ${addr(at)} (offset ${v.mismatchOffset})`);
    }
    base += el.data.length;
  }
  log('✓ Verify OK (read back matches).', 'ok');
}

/**
 * Write the elements to the device. DfuSe: erase what each covers, program,
 * optionally verify, optionally leave DFU. Plain DFU 1.1: one image, no address.
 */
export async function downloadElements(ctx) {
  const { driver, elements, switchAlt, log, progress, mark, onErase, onLeaving, dfuse, massErase, pageSize, verify, leave } = ctx;
  const total = elements.reduce((a, e) => a + e.data.length, 0);
  if (!dfuse) {
    if (elements.length > 1) throw new Error('Plain DFU 1.1 has no addresses: load a single image.');
    log('Starting plain DFU 1.1 download…');
    // After the last block the device manifests and may reset: from there a
    // disconnect is expected.
    await driver.download(elements[0].data, ({ written }) => {
      if (written >= total) onLeaving();
      progress('Download', written, total);
    });
    log('✓ Download + manifest complete.', 'ok');
    return;
  }
  const erased = {}; // one set of erased sector addresses per alt setting
  let base = 0;
  let first = true;
  for (const el of elements) {
    await switchAlt(el.alt);
    driver.dfuse = true;
    const layout = el.alt?.region?.sectors;
    const wiped = !layout && massErase && !first;
    log(
      `DfuSe element @ ${addr(el.address)} (${el.data.length} bytes), erase: ${
        layout ? 'per sector (layout)' : massErase ? (first ? 'mass' : 'done by the mass erase') : pageSize ? `${pageSize} B pages` : 'none possible'
      }`
    );
    await driver.dfuseDownloadElement(
      el.address,
      el.data,
      {
        layout,
        erasePageSize: layout || massErase ? 0 : pageSize,
        massErase: massErase && first && !layout,
        skipErase: wiped,
        erased: (erased[el.alternate] ||= new Set()),
        leave: false,
        onErase: (sector, done) => onErase(el, sector, done)
      },
      ({ written }) => {
        progress('Download', base + written, total);
        mark(el, written, 'written');
      }
    );
    base += el.data.length;
    first = false;
  }
  if (verify) await verifyElements(ctx);
  if (!leave) {
    log('✓ Download complete. Staying in DFU mode (leave not requested).', 'ok');
    return;
  }
  await switchAlt(elements[0].alt);
  onLeaving();
  await driver.dfuseLeave(elements[0].address);
  log('✓ Download + manifest complete. The device is starting the application.', 'ok');
}

/** Erase the given sectors of the selected alt setting, one DfuSe command each. */
export async function eraseSectors({ driver, sectors, log, progress, onSector }) {
  await driver.ensureIdle();
  for (let i = 0; i < sectors.length; i++) {
    const s = sectors[i];
    onSector(s, 'erasing');
    log(`Erasing sector @ ${addr(s.start)} (${fmtSize(s.size)})`);
    await driver.dfuseErasePage(s.start);
    onSector(s, 'erased');
    progress('Erase', i + 1, sectors.length);
  }
  log(`✓ Erased ${sectors.length} sector(s).`, 'ok');
}

export function lampFor({ sample, connecting, job, runtimeOnly, outcome, connected, dfuState, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (connecting) return { state: 'busy', label: 'Selecting' };
  if (job) return { state: 'busy', label: job.total ? `${job.label} ${Math.floor((job.done / job.total) * 100)}%` : job.label };
  if (runtimeOnly) return { state: 'error', label: 'Runtime mode' };
  if (outcome) return { state: outcome.state, label: outcome.text };
  if (connected) return dfuState === 'dfuERROR' ? { state: 'error', label: 'dfuERROR' } : { state: 'ready', label: 'Ready' };
  return error ? { state: 'error', label: 'Error' } : { state: 'offline', label: 'No device' };
}

/** Why each action is disabled; '' means it can run. */
export function actionReasons({ sample, connected, runtimeOnly, busy, hasFile, fileProblem, attrs = {}, region, dfuse, picked }) {
  const blocked = sample
    ? SAMPLE_REASON
    : !connected
      ? 'Select a DFU device first.'
      : runtimeOnly
        ? 'The device is in runtime mode: detach to DFU mode first.'
        : busy
          ? 'An operation is running.'
          : '';
  const noFile = !hasFile && 'Open a firmware file first.';
  return {
    download: blocked || noFile || (attrs.canDownload === false && 'The device does not accept downloads.') || fileProblem || '',
    verify: blocked || noFile || (attrs.canUpload === false && 'The device does not support upload, so nothing can be read back.') || fileProblem || '',
    upload:
      blocked ||
      (attrs.canUpload === false && 'The device does not support upload.') ||
      (region && !region.sectors.some((s) => s.readable) && 'This memory is not readable.') ||
      '',
    erase: blocked || (!region && 'No sector layout: nothing to pick.') || (!picked && 'Click sectors in the memory map to pick them.') || '',
    leave: blocked || (!dfuse && 'Plain DFU restarts by itself after a download.') || ''
  };
}
