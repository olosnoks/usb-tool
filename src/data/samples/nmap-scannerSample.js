// Port Scanner example: two made-up browser-timing scans of a host in the
// documentation range 192.0.2.0/24. No such host was ever contacted.
import { guessService, isBrowserBlockedPort, parsePorts, PORT_PROFILES } from '../../utils/portScan';

export const SAMPLE_HOST = '192.0.2.10';

const PORTS = parsePorts(`${PORT_PROFILES[0].spec},8000,8443,8888,9000`).sort((a, b) => a - b);

function results(special) {
  return PORTS.map((port, i) => {
    const service = guessService(port);
    if (isBrowserBlockedPort(port)) return { port, state: 'blocked', service, ms: null };
    const [state, ms] = special[port] || ['closed', 6 + ((i * 7) % 23)];
    return { port, state, service, ms };
  });
}

const run = (id, startedAt, elapsedMs, special) => ({
  id, sample: true, host: SAMPLE_HOST, startedAt, method: 'browser', total: PORTS.length, elapsedMs, status: 'done',
  settings: { ports: 'top20,8000,8443,8888,9000', timing: 'Normal (T3)', concurrency: 8, scheme: 'auto' },
  warnings: [], results: results(special),
});

/** Newest first, as the saved list shows them. */
export const SAMPLE_RUNS = [
  run('sample-b', '2026-01-15T09:30:00.000Z', 4180, {
    80: ['open', 41], 443: ['open', 58], 3306: ['open|filtered', 2000], 8080: ['open', 37], 8443: ['open|filtered', 2001],
  }),
  run('sample-a', '2026-01-08T09:30:00.000Z', 4050, {
    80: ['open', 44], 443: ['open', 61], 3306: ['open|filtered', 2001], 8000: ['open', 39],
  }),
];
