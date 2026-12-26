/** State rules of the CH341A programmer window, kept apart from the React code. */

/** The status lamp. Sample mode never reads as connected. */
export function lampFor({ sample, unplugged, busy, percent, error, connected }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (unplugged) return { state: 'offline', label: 'Unplugged' };
  if (busy) return { state: 'busy', label: `${busy.label.split(' (')[0]} ${percent ? `${percent}%` : ''}`.trim() };
  if (!connected) return { state: 'offline', label: 'Not connected' };
  return error ? { state: 'error', label: 'Error' } : { state: 'ready', label: 'CH341A ready' };
}

/** The one button to light: the next sensible step. */
export function nextAction({ sample, connected, needsDetect, image, modified, verified }) {
  if (sample) return 'save';
  if (!connected) return 'connect';
  if (needsDetect) return 'detect';
  if (image && (image.origin === 'file' || modified) && !verified) return 'write';
  if (image && image.origin === 'chip' && !image.saved) return 'save';
  return 'read';
}

/** True when replacing the buffer would lose edits or a chip read that was never saved. */
export function wouldLose(image, modified) {
  if (!image || image.saved) return false;
  return modified > 0 || image.origin === 'chip';
}

/**
 * The reference the hex view marks against after a Verify: the buffer with the bytes
 * read from the chip laid over it, so bytes outside the verified range never show as
 * differences.
 */
export function verifyReference(data, onChip) {
  const ref = data.slice();
  ref.set(onChip.subarray(0, data.length));
  return ref;
}

/** Call `onGone` when the claimed programmer is unplugged. Returns the unsubscribe function. */
export function watchUnplug(usb, client, onGone) {
  if (!usb?.addEventListener) return () => {};
  const listener = (e) => {
    if (client.connected && e.device === client.transport?.device) onGone();
  };
  usb.addEventListener('disconnect', listener);
  return () => usb.removeEventListener('disconnect', listener);
}
