// Pure helpers shared by the ADB and fastboot halves of the Android tool.

/** The status lamp for either mode. */
export function droidStatus({ sample, connected, busy, failed, unplugged, mode }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (connected && busy) return { state: 'busy', label: `BUSY: ${busy}` };
  if (connected) return { state: 'ready', label: `${mode} CONNECTED` };
  if (busy === 'connect') return { state: 'busy', label: 'CONNECTING' };
  if (failed) return { state: 'error', label: 'CONNECT FAILED' };
  return { state: 'offline', label: unplugged ? 'UNPLUGGED' : 'NO DEVICE' };
}

/** Call `onGone` when `device` is unplugged. Returns the unsubscribe function. */
export function watchUnplug(usb, device, onGone) {
  if (!usb?.addEventListener || !device) return () => {};
  const listener = (ev) => { if (ev.device === device) onGone(); };
  usb.addEventListener('disconnect', listener);
  return () => usb.removeEventListener('disconnect', listener);
}

export const fmtBytes = (n) => {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < 4) { v /= 1024; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
};
