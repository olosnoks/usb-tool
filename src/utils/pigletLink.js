// The status lamp of the Warhog/Piglet suite, from the real link state.
export function linkStatus({ sample, supported, connected, connecting, busy, lost, error }) {
  if (sample) return { state: 'idle', label: 'SAMPLE' };
  if (!supported) return { state: 'offline', label: 'No Web Serial' };
  if (connecting) return { state: 'busy', label: 'Connecting' };
  if (connected) return busy ? { state: 'busy', label: 'Transferring' } : { state: 'ready', label: 'Connected' };
  if (lost) return { state: 'offline', label: 'Link lost' };
  if (error) return { state: 'error', label: 'Connect failed' };
  return { state: 'idle', label: 'Not connected' };
}
