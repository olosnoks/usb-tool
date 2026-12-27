// WebHID view of a Sony controller's raw input reports (read only).
import { useCallback, useEffect, useRef, useState } from 'react';
import { SONY_VENDOR_ID, sonyFamily } from '../../../utils/inputTester.js';

export function useSonyHid(log) {
  const supported = typeof navigator !== 'undefined' && !!navigator.hid;
  const [device, setDevice] = useState(null);
  const [error, setError] = useState('');
  const [report, setReport] = useState({ count: 0, bytes: null });
  const store = useRef({ device: null, handler: null, last: null, count: 0, seenCount: -1 });
  const logRef = useRef(log);
  logRef.current = log;

  const detach = useCallback(() => {
    const s = store.current;
    if (s.device) {
      try { s.device.removeEventListener('inputreport', s.handler); } catch { /* already gone */ }
      s.device.close?.().catch?.(() => {});
    }
    Object.assign(s, { device: null, handler: null, last: null, count: 0, seenCount: -1 });
  }, []);

  const close = useCallback(() => {
    detach();
    setDevice(null);
    setReport({ count: 0, bytes: null });
  }, [detach]);

  useEffect(() => {
    if (!supported) return undefined;
    const onDisconnect = (e) => {
      if (store.current.device && e.device === store.current.device) {
        logRef.current?.('Sony HID device disconnected.', 'info');
        close();
      }
    };
    navigator.hid.addEventListener('disconnect', onDisconnect);
    const timer = setInterval(() => {
      const s = store.current;
      if (!s.device || s.count === s.seenCount) return;
      s.seenCount = s.count;
      setReport({ count: s.count, bytes: s.last });
    }, 150);
    return () => {
      navigator.hid.removeEventListener('disconnect', onDisconnect);
      clearInterval(timer);
      detach();
    };
  }, [supported, close, detach]);

  const connect = async () => {
    setError('');
    try {
      const [dev] = await navigator.hid.requestDevice({ filters: [{ vendorId: SONY_VENDOR_ID }] });
      if (!dev) return;
      detach();
      if (!dev.opened) await dev.open();
      const s = store.current;
      s.device = dev;
      s.handler = (ev) => {
        const data = new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength);
        const bytes = new Uint8Array(data.length + 1);
        bytes[0] = ev.reportId;
        bytes.set(data, 1);
        s.last = bytes;
        s.count++;
      };
      dev.addEventListener('inputreport', s.handler);
      setDevice({ name: dev.productName || 'Sony HID device', productId: dev.productId, family: sonyFamily(dev.productId) });
      setReport({ count: 0, bytes: null });
      logRef.current?.(`WebHID opened ${dev.productName || 'Sony device'} (PID 0x${dev.productId.toString(16)}).`, 'info');
    } catch (e) {
      setError(e.name === 'NotFoundError' ? 'No device selected.' : e.message);
    }
  };

  return { supported, device, error, count: report.count, bytes: report.bytes, connect, close };
}
