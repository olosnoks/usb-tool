import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import AdbWorkbench from '../src/components/tools/AdbWorkbench.jsx';
import FastbootWorkbench from '../src/components/tools/FastbootWorkbench.jsx';
import AndroidWorkbench from '../src/components/tools/AndroidWorkbench.jsx';
import { droidStatus, watchUnplug } from '../src/components/tools/android/deviceState';
import { SAMPLE_SERIAL, SAMPLE_PROPS, SAMPLE_FASTBOOT_VARS } from '../src/data/samples/androidSample';
import {
  sideload, parsePackageDetails, isRiskyDelete, makeFolder, renameEntry, gestureCommand, dumpsysSnapshot
} from '../src/utils/adbTools';
import { parseSize, logicalCommand, runLogical } from '../src/utils/fastbootTools';

describe('empty state', () => {
  it('says what to plug in, offers one connect action and a sample device', () => {
    for (const [ui, connect] of [[<AdbWorkbench />, 'CONNECT ADB (WEBUSB)'], [<FastbootWorkbench />, 'CONNECT FASTBOOT (WEBUSB)'], [<AndroidWorkbench initialMode="fastboot" />, 'CONNECT FASTBOOT (WEBUSB)']]) {
      const html = renderToString(ui);
      expect(html).toContain('data-empty-state');
      expect(html).toContain('DROID-LINK');
      expect(html).toContain('data-state="offline"');
      expect(html).toContain(connect);
      expect(html).toContain('Load sample device');
      expect(html).not.toContain(SAMPLE_SERIAL);
    }
  });
});

describe('sample device', () => {
  const tabs = ['device', 'shell', 'files', 'apps', 'logcat', 'screen', 'wireless', 'sideload'];
  it('labels every ADB section as sample data and never reads "connected"', () => {
    for (const tab of tabs) {
      const html = renderToString(<AdbWorkbench sample initialTab={tab} />);
      expect(html).toContain('Simulated data');
      expect(html).toContain('SAMPLE');
      expect(html).not.toContain('ADB CONNECTED');
      expect(html).toContain(SAMPLE_PROPS['ro.product.model']);
      expect(html).toContain('there is no phone to talk to');
    }
    expect(renderToString(<AdbWorkbench sample initialTab="files" />)).toContain('wifi-survey.csv');
    expect(renderToString(<AdbWorkbench sample initialTab="apps" />)).toContain('com.example.notes');
    expect(renderToString(<AdbWorkbench sample initialTab="logcat" />)).toContain('UnknownHostException');
  });

  it('labels every fastboot section and disables hardware actions', () => {
    for (const tab of ['info', 'flash', 'factory', 'slots', 'unlock', 'reboot']) {
      const html = renderToString(<FastbootWorkbench sample initialTab={tab} />);
      expect(html).toContain('Simulated data');
      expect(html).toContain('SAMPLE');
      expect(html).not.toContain('FASTBOOT CONNECTED');
    }
    const unlock = renderToString(<FastbootWorkbench sample initialTab="unlock" />);
    expect(unlock).toContain('BOOTLOADER LOCKED');
    expect(unlock).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Unlock bootloader/);
    expect(SAMPLE_FASTBOOT_VARS.serialno).toBe(SAMPLE_SERIAL);
  });
});

describe('status lamp and unplug', () => {
  it('goes offline when the device is unplugged', () => {
    const listeners = new Set();
    const usb = { addEventListener: (t, f) => listeners.add(f), removeEventListener: (t, f) => listeners.delete(f) };
    const device = {};
    const onGone = vi.fn();
    const stop = watchUnplug(usb, device, onGone);
    listeners.forEach((f) => f({ device: {} }));
    expect(onGone).not.toHaveBeenCalled();
    listeners.forEach((f) => f({ device }));
    expect(onGone).toHaveBeenCalledOnce();
    stop();
    expect(listeners.size).toBe(0);
    expect(droidStatus({ connected: false, unplugged: true })).toEqual({ state: 'offline', label: 'UNPLUGGED' });
    expect(droidStatus({ connected: true, mode: 'ADB' }).state).toBe('ready');
    expect(droidStatus({ sample: true, connected: false })).toEqual({ state: 'idle', label: 'SAMPLE' });
  });
});

/** A sync-like stream that plays the recovery's side of sideload-host. */
function sideloadConn(requests) {
  const writes = [];
  const opened = [];
  return {
    writes, opened,
    async open(service) {
      opened.push(service);
      return {
        async readBytes() { return new TextEncoder().encode(requests.shift()); },
        async write(b) { writes.push([...b]); },
        async close() {}
      };
    }
  };
}

describe('sideload', () => {
  const file = new Blob([Uint8Array.from({ length: 10 }, (_, i) => i)]);
  it('serves the blocks the recovery asks for', async () => {
    const conn = sideloadConn(['00000002', '00000000', '00000001', 'DONEDONE']);
    const seen = [];
    await sideload(conn, file, { blockSize: 4, onProgress: (f) => seen.push(f) });
    expect(conn.opened).toEqual(['sideload-host:10:4']);
    expect(conn.writes).toEqual([[8, 9], [0, 1, 2, 3], [4, 5, 6, 7]]);
    expect(seen.at(-1)).toBe(1);
  });
  it('reports a rejected package and a nonsense request', async () => {
    await expect(sideload(sideloadConn(['FAILFAIL']), file, { blockSize: 4 })).rejects.toThrow(/rejected/);
    await expect(sideload(sideloadConn(['00000009']), file, { blockSize: 4 })).rejects.toThrow(/Unexpected/);
  });
});

describe('app details and file operations', () => {
  it('reads versions and permission grants', () => {
    const d = parsePackageDetails(`    versionCode=42 minSdk=24 targetSdk=33
    versionName=1.4.2
    requested permissions:
      android.permission.INTERNET
      android.permission.CAMERA
    install permissions:
      android.permission.INTERNET: granted=true
    runtime permissions:
      android.permission.CAMERA: granted=false, flags=[ ]`);
    expect(d).toMatchObject({ versionName: '1.4.2', versionCode: '42', targetSdk: '33' });
    expect(d.permissions).toEqual([{ name: 'android.permission.CAMERA', granted: false }, { name: 'android.permission.INTERNET', granted: true }]);
  });

  it('flags deletes outside shared storage', () => {
    expect(isRiskyDelete('/sdcard/DCIM/a.jpg')).toBe(false);
    expect(isRiskyDelete('/data/local/tmp/x')).toBe(false);
    for (const p of ['/system/bin/sh', '/sdcard', '/data/app/x', '/sdcard/../system']) expect(isRiskyDelete(p)).toBe(true);
  });

  it('quotes names and refuses paths', async () => {
    const cmds = [];
    const conn = { shell: async (c) => { cmds.push(c); return ''; } };
    await makeFolder(conn, '/sdcard/', "Bob's");
    await renameEntry(conn, '/sdcard/', 'a', 'b');
    expect(cmds[0]).toBe("mkdir '/sdcard/Bob'\\''s'");
    expect(cmds[1]).toContain("mv '/sdcard/a' '/sdcard/b'");
    await expect(makeFolder(conn, '/sdcard/', '../x')).rejects.toThrow(/without/);
    await expect(makeFolder({ shell: async () => 'mkdir: File exists' }, '/sdcard/', 'x')).rejects.toThrow(/File exists/);
    await expect(dumpsysSnapshot(conn, 'battery; reboot')).rejects.toThrow(/Unknown/);
  });

  it('tells a tap from a swipe', () => {
    expect(gestureCommand({ x: 10, y: 10 }, { x: 12, y: 11 })).toBe('input tap 10 10');
    expect(gestureCommand({ x: 10, y: 400 }, { x: 10, y: 100 })).toBe('input swipe 10 400 10 100 300');
  });
});

describe('fastbootd logical partitions', () => {
  it('parses sizes and builds commands, naming bad input', () => {
    expect(parseSize('512M')).toBe(536870912);
    expect(parseSize('4096')).toBe(4096);
    expect(() => parseSize('12Q')).toThrow(/"12Q"/);
    expect(logicalCommand('create', 'product_b', '1K')).toBe('create-logical-partition:product_b:1024');
    expect(logicalCommand('delete', 'product_b')).toBe('delete-logical-partition:product_b');
    expect(logicalCommand('snapshot-cancel')).toBe('snapshot-update:cancel');
    expect(() => logicalCommand('delete', 'a:b')).toThrow(/partition name/);
  });
  it('only runs in fastbootd', async () => {
    const sent = [];
    const fb = (userspace) => ({ getVar: async () => userspace, command: async (c) => { sent.push(c); } });
    await expect(runLogical(fb('no'), 'delete', 'x_b')).rejects.toThrow(/fastbootd/);
    expect(sent).toEqual([]);
    await runLogical(fb('yes'), 'delete', 'x_b');
    expect(sent).toEqual(['delete-logical-partition:x_b']);
  });
});
