// Static example data for the HTTP Workbench's "Load example" mode. Everything is
// made up: example.com hosts and documentation IP ranges. Nothing here was sent
// or received, and the workbench disables sending while it is shown.

import { NO_AUTH } from '../../utils/httpRequest';

const HOST = 'https://api.example.com';

const json = (value, extra = {}) => {
  const body = JSON.stringify(value);
  const bytes = new TextEncoder().encode(body);
  return {
    status: 200,
    statusText: 'OK',
    headers: [
      ['content-type', 'application/json; charset=utf-8'],
      ['cache-control', 'no-store'],
      ['x-request-id', 'example-0001'],
      ['x-ratelimit-remaining', '57'],
      ['server', 'example-gateway'],
    ],
    contentType: 'application/json; charset=utf-8',
    body,
    bytes,
    size: bytes.length,
    isBinary: false,
    timeMs: 84,
    ...extra,
  };
};

const request = {
  method: 'GET',
  url: `${HOST}/v1/devices?site=lab&limit=3&sort=name`,
  headers: 'Accept: application/json\nX-Client: req-lab',
  body: '',
  auth: { ...NO_AUTH, type: 'bearer', token: 'example-token' },
};

const devices = {
  site: 'lab',
  total: 3,
  devices: [
    { id: 1001, name: 'bench-psu', ip: '192.0.2.10', online: true, firmware: '2.4.1' },
    { id: 1002, name: 'door-sensor', ip: '192.0.2.11', online: true, firmware: '1.9.0' },
    { id: 1003, name: 'label-printer', ip: '192.0.2.12', online: false, firmware: '3.0.2' },
  ],
};

const post = { method: 'POST', url: `${HOST}/v1/devices`, headers: 'Content-Type: application/json', body: '{"name":"spare-hub","ip":"192.0.2.13"}', auth: NO_AUTH };
const missing = { method: 'GET', url: `${HOST}/v1/devices/1999`, headers: 'Accept: application/json', body: '', auth: NO_AUTH };
const health = { method: 'GET', url: `${HOST}/health`, headers: '', body: '', auth: NO_AUTH };

const entry = (req, res, minutesAgo) => ({
  req, res, status: res.status, statusText: res.statusText, size: res.size, timeMs: res.timeMs, startedAt: Date.UTC(2026, 0, 15, 12, 0) - minutesAgo * 60000,
});

export const SAMPLE_REQUEST = request;
export const SAMPLE_RESPONSE = json(devices);

export const SAMPLE_HISTORY = [
  entry(request, SAMPLE_RESPONSE, 0),
  entry(post, json({ id: 1004, name: 'spare-hub' }, { status: 201, statusText: 'Created', timeMs: 132 }), 3),
  entry(missing, json({ error: 'device not found' }, { status: 404, statusText: 'Not Found', timeMs: 41 }), 5),
  entry(health, json({ ok: true }, { timeMs: 22 }), 9),
];

export const SAMPLE_COLLECTION = [
  { name: 'List lab devices', req: request },
  { name: 'Register a device', req: post },
  { name: 'Health check', req: health },
];

export const SAMPLE_INTRUDER = {
  request: { method: 'GET', url: `${HOST}/v1/devices/{{1001}}`, headers: 'Accept: application/json', body: '', auth: NO_AUTH },
  payloads: '1001\n1002\n1003\n1999',
  grep: '"online":false',
  results: [
    [1, '1001', 200, 84, 46, false],
    [2, '1002', 200, 86, 51, false],
    [3, '1003', 200, 89, 44, true],
    [4, '1999', 404, 28, 39, false],
  ].map(([idx, id, status, length, timeMs, match]) => ({
    idx, label: `p1=${id}`, status, length, timeMs, match, body: status === 200 ? JSON.stringify(devices.devices[idx - 1]) : '{"error":"device not found"}',
  })),
};

export const SAMPLE_COMPARE = {
  a: JSON.stringify(devices, null, 2),
  b: JSON.stringify({ ...devices, total: 4, devices: [devices.devices[0], { ...devices.devices[1], firmware: '2.0.0' }, { ...devices.devices[2], online: true }, { id: 1004, name: 'spare-hub', ip: '192.0.2.13', online: true, firmware: '1.0.0' }] }, null, 2),
};

// Header and payload only say "example"; the signature is the word "signature".
export const SAMPLE_DECODER_INPUT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJleGFtcGxlLXVzZXIiLCJzY29wZSI6ImRldmljZXM6cmVhZCIsImlhdCI6MTc2ODQ3ODQwMCwiZXhwIjoxNzY4NDgyMDAwfQ.signature';

export const SAMPLE_SPEC = JSON.stringify({
  openapi: '3.0.0',
  info: { title: 'Example Devices API', version: '1.0.0' },
  servers: [{ url: `${HOST}/v1` }],
  paths: {
    '/devices': {
      get: { summary: 'List devices', parameters: [{ name: 'site', in: 'query', example: 'lab', schema: { type: 'string' } }, { name: 'limit', in: 'query', example: 3, schema: { type: 'integer' } }] },
      post: {
        summary: 'Register a device',
        requestBody: { content: { 'application/json': { schema: { type: 'object', properties: {
          name: { type: 'string', example: 'spare-hub' },
          ip: { type: 'string', example: '192.0.2.13' },
        } } } } },
      },
    },
    '/devices/{id}': {
      get: { summary: 'Get one device', parameters: [{ name: 'id', in: 'path', required: true, example: 1001, schema: { type: 'integer' } }] },
      delete: { summary: 'Remove a device', parameters: [{ name: 'id', in: 'path', required: true, example: 1001, schema: { type: 'integer' } }] },
    },
    '/health': { get: { summary: 'Health check' } },
  },
}, null, 2);

export const SAMPLE_API_RESPONSE = json(devices.devices[0], { timeMs: 47 });

export const SAMPLE_FUZZ_ROWS = [
  { label: 'omit required "id"', status: 404, length: 28, flag: false },
  { label: '"id" = non-numeric', status: 500, length: 96, flag: true },
];
