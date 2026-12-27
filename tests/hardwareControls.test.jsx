import { describe, it, expect, vi, afterEach } from 'vitest';

let serial;
vi.mock('react', async (orig) => (await import('./helpers/hardwareControlsHarness.js')).mockReactHooks(await orig()));
vi.mock('../src/context/SerialContext', () => ({ useSerial: () => serial }));
const { mount } = await import('./helpers/hardwareControlsHarness.js');
const { default: HardwareControlsTab } = await import('../src/components/tabs/HardwareControlsTab');
const { timingSegments } = await import('../src/utils/resetProfiles');

function fakeSerial(connected) {
  const port = new EventTarget();
  port.calls = [];
  port.setSignals = async (s) => { port.calls.push(s); };
  const listeners = new Set();
  return {
    port: connected ? port : null,
    isConnected: connected,
    hardwareSignals: { dtr: false, rts: false, cts: true, dsr: false, dcd: false, ri: false },
    setSignals: vi.fn(async () => {}),
    sendRawBytes: vi.fn(async () => {}),
    sendString: vi.fn(async () => {}),
    addLog: vi.fn(),
    subscribeRx: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    rx: (text, id = 'board-1') => [...listeners].forEach((fn) => fn(new TextEncoder().encode(text), id)),
    portInfo: connected ? { usbVendorId: 0x0483 } : null,
    transportType: 'serial',
    activeBoardId: 'board-1',
    reconfigureActivePort: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    connect: vi.fn()
  };
}

let panel;
const open = (props) => { panel = mount(HardwareControlsTab, props); return panel; };
const rocker = (name) => panel.find((n) => n.props.name === name && n.props.onSet);
const catchState = () => panel.text(panel.byTestId('catch-state'));
afterEach(() => { panel?.unmount(); vi.useRealTimers(); });

describe('Hardware Controls panel', () => {
  it('is explorable with no port: diagram and profiles shown, actions disabled with a reason', () => {
    serial = fakeSerial(false);
    open();
    expect(panel.status()).toEqual({ state: 'offline', label: 'No port' });
    expect(panel.find((n) => n.props.steps).props.steps.map((s) => s.waitMs)).toEqual([150, 50, 0]);
    expect(panel.text(panel.byTestId('disabled-reason'))).toContain('plug in a USB-UART adapter');
    expect(panel.button('Enter bootloader').props.disabled).toBe(true);
    expect(rocker('DTR').props.disabled).toBe(true);
    expect(panel.find((n) => n.props.name === 'CTS').props.active).toBeNull();
    panel.find((n) => n.props.label === 'RP2040 & co').props.onClick();
    expect(panel.button('Send 1200-baud touch').props.disabled).toBe(true);
  });

  it('rocker sets the line explicitly, without toggling', async () => {
    serial = fakeSerial(true);
    open();
    expect(rocker('DTR').props.driven).toBe(false);
    await rocker('DTR').props.onSet(true);
    expect(serial.setSignals).toHaveBeenCalledWith({ dataTerminalReady: true });
    expect(rocker('DTR').props.driven).toBe(true);
  });

  it('sends both lines on WebUSB, where an omitted line would be asserted', async () => {
    serial = { ...fakeSerial(true), transportType: 'webusb' };
    open();
    await rocker('DTR').props.onSet(true);
    expect(serial.setSignals).toHaveBeenCalledWith({ dataTerminalReady: true, requestToSend: false });
  });

  it('runs the suggested profile on the port and syncs the lamps to the final levels', async () => {
    serial = fakeSerial(true);
    open();
    await panel.button('Enter bootloader').props.onClick();
    expect(serial.port.calls).toEqual([{ dataTerminalReady: false, requestToSend: true }, { dataTerminalReady: false, requestToSend: false }]);
    expect(serial.setSignals).toHaveBeenCalledWith({ dataTerminalReady: false, requestToSend: false });
    expect(panel.text(panel.byTestId('measured'))).toContain('Measured holds');
  });

  it('shows a failed sequence in the status lamp', async () => {
    serial = fakeSerial(true);
    serial.port.setSignals = async () => { throw new Error('device lost'); };
    open();
    await panel.button('Reset board').props.onClick();
    expect(panel.status()).toEqual({ state: 'error', label: 'Action failed' });
    expect(panel.text(panel.find((n) => n.props.role === 'alert'))).toContain('device lost');
  });

  it('catches a split prompt from this port only, then stops', async () => {
    vi.useFakeTimers();
    serial = fakeSerial(true);
    open({ initialTab: 'catch' });
    panel.button('Start catcher').props.onClick();
    expect(panel.status().label).toBe('Catching prompt');
    await vi.advanceTimersByTimeAsync(100);
    serial.rx('=>', 'board-2');
    expect(catchState()).toBe('SENDING');
    serial.rx('boot in 3\r\n=');
    serial.rx('> ');
    expect(catchState()).toBe('CAUGHT');
    expect(panel.text(panel.byTestId('catch-rx'))).toContain('boot in 3');
    const sent = serial.sendRawBytes.mock.calls.length;
    await vi.advanceTimersByTimeAsync(200);
    expect(serial.sendRawBytes.mock.calls.length).toBe(sent);
  });

  it('gives up after the chosen time', async () => {
    vi.useFakeTimers();
    serial = fakeSerial(true);
    open({ initialTab: 'catch' });
    panel.button('Start catcher').props.onClick();
    panel.all();
    await vi.advanceTimersByTimeAsync(61000);
    expect(catchState()).toBe('NO PROMPT');
  });

  it('goes offline and stops sending when the adapter is unplugged', async () => {
    vi.useFakeTimers();
    serial = fakeSerial(true);
    open({ initialTab: 'catch' });
    panel.button('Start catcher').props.onClick();
    panel.all();
    serial.port.dispatchEvent(new Event('disconnect'));
    expect(panel.status()).toEqual({ state: 'offline', label: 'Adapter unplugged' });
    expect(catchState()).toBe('PORT LOST');
    const sent = serial.sendRawBytes.mock.calls.length;
    await vi.advanceTimersByTimeAsync(200);
    expect(serial.sendRawBytes.mock.calls.length).toBe(sent);
  });

  it('reports malformed sequence JSON without throwing', () => {
    serial = fakeSerial(false);
    open({ initialTab: 'sequence' });
    panel.button('Import JSON').props.onClick();
    expect(panel.text(panel.find((n) => n.props.role === 'alert'))).toContain('Invalid JSON');
  });

  it('keeps an empty state on the line log with nothing connected', () => {
    serial = fakeSerial(false);
    open({ initialTab: 'log' });
    expect(panel.find((n) => n.props.title === 'No line events yet')).toBeTruthy();
  });
});

describe('timingSegments', () => {
  it('carries levels forward and marks lines no step has set', () => {
    expect(timingSegments([{ rts: true, waitMs: 10 }, { dtr: false, waitMs: 5 }])).toEqual([
      { dtr: null, rts: true, waitMs: 10 },
      { dtr: false, rts: true, waitMs: 5 }
    ]);
  });
});
