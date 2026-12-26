/**
 * ptpSession.js — the state behind the PTP camera workbench: what is connected, which
 * folder is open, which files are loaded and selected. Kept outside React so that
 * connecting, paging, unplugging and camera events can be tested with a fake camera.
 */
import { PTP_EVENT, PTP_OP, objectFormatName } from './ptpDriver';
import { parseExif } from './ptpExif';
import { imageMime } from './scpiTools';

export const PAGE_SIZE = 48;
const FOLDER_FORMAT = 0x3001;
const ROOT = 0xffffffff;

const KINDS = {
  jpeg: /\.(jpe?g|heic|heif|hif)$/i,
  raw: /\.(cr2|cr3|crw|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|dng|raw|3fr|iiq|x3f)$/i,
  video: /\.(mov|mp4|m4v|avi|mts|m2ts|3gp|mpg)$/i
};
/** 'jpeg' | 'raw' | 'video' | 'other', from the file name and then the format code. */
export function fileKind(info) {
  const name = info?.filename || '';
  for (const [kind, re] of Object.entries(KINDS)) if (re.test(name)) return kind;
  const fmt = objectFormatName(info?.objectFormat ?? 0);
  if (/JPEG|JFIF/.test(fmt)) return 'jpeg';
  if (/RAW/.test(fmt)) return 'raw';
  if (/MP4|AVI|MPEG|QuickTime|3GP|ASF/.test(fmt)) return 'video';
  return 'other';
}

/** items are { handle, info }. sort: 'newest' | 'oldest' | 'name' | 'size'. */
export function arrangeFiles(items, { kind = 'all', sort = 'newest' } = {}) {
  const list = items.filter((o) => kind === 'all' || fileKind(o.info) === kind);
  const date = (a, b) => (a.info.captureDate || '').localeCompare(b.info.captureDate || '') || a.handle - b.handle;
  const by = {
    newest: (a, b) => date(b, a),
    oldest: date,
    name: (a, b) => (a.info.filename || '').localeCompare(b.info.filename || '', undefined, { numeric: true }),
    size: (a, b) => b.info.compressedSize - a.info.compressedSize
  };
  return list.sort(by[sort] || by.newest);
}

const newestPicture = (files) => arrangeFiles(files.filter((f) => fileKind(f.info) === 'jpeg'))[0]?.handle ?? files[0]?.handle ?? null;

/** Status lamp for the current state. */
export function ptpStatus(s) {
  if (s.phase === 'sample') return { state: 'idle', label: 'SAMPLE' };
  if (s.phase === 'connecting') return { state: 'busy', label: 'CONNECTING' };
  if (s.phase === 'ready') return s.busy ? { state: 'busy', label: 'BUSY' } : { state: 'ready', label: 'CONNECTED' };
  if (s.phase === 'lost') return { state: 'offline', label: 'UNPLUGGED' };
  if (s.phase === 'failed') return { state: 'error', label: 'FAILED' };
  return { state: 'offline', label: 'NO CAMERA' };
}

/** Errors from claiming the USB device mean another driver or program owns the camera. */
export function connectError(err) {
  const msg = err?.message || String(err);
  if (/claim|access denied|unable to open|securityerror|failed to open/i.test(msg)) {
    return `${msg} Another program or driver holds the camera: close photo importers (macOS: ptpcamerad), eject it in the file manager (Linux), or on Windows give it the WinUSB driver.`;
  }
  return msg;
}

const blank = () => ({
  phase: 'idle', info: null, storages: [], battery: null, props: [], folders: [], folderId: 'all',
  handles: [], items: {}, selected: new Set(), focus: null, thumbs: {}, exif: {}, preview: null,
  busy: '', progress: null, notice: '', error: '', events: [], listening: false, sample: null
});

export class PtpSession {
  constructor({ onError = () => {} } = {}) {
    this.state = blank();
    this.listeners = new Set();
    this.onError = onError;
    this.onNewShot = null; // (handle, info) for tethered auto-save
    this.dev = null;
    this.poll = null;
    this.gen = 0; // bumped whenever the listed files stop being valid
    this.seenShots = new Set();
  }

  getState = () => this.state;
  subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  set(patch) { this.state = { ...this.state, ...patch }; this.listeners.forEach((fn) => fn()); }
  fail(err) {
    const message = typeof err === 'string' ? err : err.message;
    this.set({ error: message });
    this.onError(message);
  }

  get live() { return this.state.phase === 'ready' && !!this.dev; }
  supports(op) { return !!this.state.info?.operationsSupported?.includes(op); }

  async run(busy, fn) {
    if (this.state.busy) return undefined;
    this.set({ busy, error: '', notice: '' });
    const gen = this.gen;
    try { return await fn(); }
    catch (err) { if (gen === this.gen) this.fail(err); return undefined; }
    finally { if (gen === this.gen) this.set({ busy: '', progress: null }); }
  }

  // --- connection ---

  /** dev: a PtpDevice that has not been opened yet. */
  async connect(dev) {
    await this.disconnect();
    const gen = this.gen;
    this.set({ phase: 'connecting' });
    try {
      await dev.open();
      await dev.openSession();
      const info = await dev.getDeviceInfo();
      if (gen !== this.gen) return;
      this.dev = dev;
      const storages = [];
      const ids = await dev.getStorageIds().catch(() => []);
      for (const id of ids) {
        try { storages.push({ id, ...(await dev.getStorageInfo(id)) }); } catch (e) { storages.push({ id }); }
      }
      const props = await dev.getCommonProps().catch(() => []);
      const battery = await dev.getBatteryLevel();
      if (gen !== this.gen) return;
      this.set({ phase: 'ready', info, storages, props, battery });
      this.listen(true);
      await this.run('list', () => this.relist());
    } catch (err) {
      if (gen !== this.gen) return;
      this.dev = null;
      this.set({ phase: 'failed' });
      this.fail(connectError(err));
      try { await dev.close(); } catch (e) { /* already gone */ }
    }
  }

  _drop(phase, error = '') {
    this.gen++;
    this.poll?.stop();
    this.poll = null;
    this.dev = null;
    this.seenShots.clear();
    Object.values(this.state.thumbs).forEach((u) => u.startsWith('blob:') && URL.revokeObjectURL(u));
    if (this.state.preview?.url.startsWith('blob:')) URL.revokeObjectURL(this.state.preview.url);
    this.state = blank();
    this.set({ phase, error });
  }

  async disconnect() {
    const dev = this.dev;
    this._drop('idle');
    if (dev) { try { await dev.closeSession(); await dev.close(); } catch (e) { /* camera already gone */ } }
  }

  /** The camera was unplugged or switched off: forget it without talking to it. */
  lost() {
    if (!this.dev) return;
    const dev = this.dev;
    const message = 'The camera was unplugged or switched off.';
    this._drop('lost', message);
    this.onError(message);
    Promise.resolve(dev.close()).catch(() => {});
  }

  loadSample(sample) {
    const dev = this.dev;
    this._drop('sample');
    if (dev) dev.closeSession().then(() => dev.close()).catch(() => {});
    const { info, storages, battery, props, folders, files, thumbs, exif, events } = sample;
    const items = Object.fromEntries(files.map((f) => [f.handle, f.info]));
    this.set({
      sample, info, storages, battery, props, folders, thumbs: { ...thumbs }, exif: { ...exif }, events,
      items, handles: files.map((f) => f.handle), focus: newestPicture(files)
    });
  }

  // --- listing: handles first, ObjectInfo only for the page on screen ---

  async relist() {
    if (!this.live) return;
    const dev = this.dev;
    const gen = this.gen;
    let folders = [];
    try {
      for (const handle of await dev.getObjectHandles(ROOT, FOLDER_FORMAT, 0)) {
        const info = await dev.getObjectInfo(handle);
        // Some cameras ignore the format filter and return everything.
        if (info.objectFormat !== FOLDER_FORMAT) break;
        folders.push({ handle, name: info.filename, parent: info.parentObject, storageId: info.storageId });
      }
    } catch (e) { folders = []; /* format filter not supported: one flat list */ }
    if (gen !== this.gen) return;
    this.set({ folders });
    await this.openFolder(this.state.folderId, true);
  }

  /** id: 'all', 'root' or a folder handle. */
  async openFolder(id, force = false) {
    if (this.state.sample) {
      const all = this.state.sample.files;
      const list = all.filter((f) => id === 'all' || f.info.parentObject === (id === 'root' ? 0 : id));
      this.set({ folderId: id, handles: list.map((f) => f.handle), selected: new Set(), focus: newestPicture(list) });
      return;
    }
    if (!this.live || (!force && id === this.state.folderId)) return;
    const dev = this.dev;
    const gen = this.gen;
    const parent = id === 'all' ? 0 : id === 'root' ? ROOT : id;
    const folderSet = new Set(this.state.folders.map((f) => f.handle));
    const handles = (await dev.getObjectHandles(ROOT, 0, parent)).filter((h) => !folderSet.has(h));
    if (gen !== this.gen) return;
    this.set({ folderId: id, handles, items: {}, selected: new Set(), focus: null });
    await this.loadMore();
  }

  /** ObjectInfo for the given handles (skips loaded ones). Folders found on the way are dropped. */
  async loadInfos(handles) {
    const dev = this.dev;
    const gen = this.gen;
    const added = [];
    for (const [i, h] of handles.entries()) {
      if (this.state.items[h]) continue;
      let info;
      try { info = await dev.getObjectInfo(h); }
      catch (e) {
        if (e.responseCode === undefined) throw e; // transport failure, not one bad object
        this.set({ handles: this.state.handles.filter((x) => x !== h) });
        continue;
      }
      if (gen !== this.gen) return added;
      if (info.objectFormat === FOLDER_FORMAT) this.set({ handles: this.state.handles.filter((x) => x !== h) });
      else { this.set({ items: { ...this.state.items, [h]: info } }); added.push(h); }
      if (i % 8 === 7) this.set({ progress: { done: i + 1, total: handles.length, label: 'Reading file list' } });
    }
    return added;
  }

  /** Handles not yet described, newest (highest) first. */
  pending() { return this.state.handles.filter((h) => !this.state.items[h]).sort((a, b) => b - a); }

  async loadMore(count = PAGE_SIZE) {
    if (!this.live) return;
    const gen = this.gen;
    const added = await this.loadInfos(this.pending().slice(0, count));
    if (gen !== this.gen) return;
    if (this.state.focus === null && added.length) this.focus(added[0]);
    await this.loadThumbs(added);
  }

  loaded() { return this.state.handles.filter((h) => this.state.items[h]).map((h) => ({ handle: h, info: this.state.items[h] })); }

  /** Every file in the open folder, reading any missing ObjectInfo first. */
  async everything() {
    if (this.live) await this.loadInfos(this.pending());
    return this.loaded();
  }

  async loadThumbs(handles) {
    const dev = this.dev;
    const gen = this.gen;
    for (const h of handles) {
      if (gen !== this.gen) return;
      if (this.state.thumbs[h] || !this.state.items[h]?.thumbCompressedSize) continue;
      const data = await dev.getThumb(h);
      if (gen !== this.gen) return;
      const type = data && imageMime(data);
      if (type) this.set({ thumbs: { ...this.state.thumbs, [h]: URL.createObjectURL(new Blob([data], { type })) } });
    }
  }

  // --- selection and the large view ---

  toggle(h) {
    const selected = new Set(this.state.selected);
    if (selected.has(h)) selected.delete(h); else selected.add(h);
    this.set({ selected });
  }
  select(handles) { this.set({ selected: new Set(handles) }); }
  focus(h) { this.set({ focus: h }); }

  /** EXIF of a JPEG from its first 64 KiB, when the camera can send part of a file. */
  async readExif(h) {
    const info = this.state.items[h];
    if (!this.live || !info || this.state.exif[h] || fileKind(info) !== 'jpeg' || !this.supports(PTP_OP.GetPartialObject)) return;
    const gen = this.gen;
    try {
      const head = await this.dev.getPartialObject(h, 0, 64 * 1024);
      if (gen === this.gen) this.set({ exif: { ...this.state.exif, [h]: parseExif(head) } });
    } catch (e) { if (gen === this.gen) this.fail(e); }
  }

  /** Fetch a whole JPEG and keep it (one at a time) for the large view. */
  async loadPreview(h) {
    if (!this.live) return;
    await this.run('preview', async () => {
      const gen = this.gen;
      const data = await this.dev.getObject(h);
      if (gen !== this.gen) return;
      const type = imageMime(data);
      if (!type) throw new Error('This file is not an image the browser can show. Download it instead.');
      if (this.state.preview?.url) URL.revokeObjectURL(this.state.preview.url);
      this.set({
        preview: { handle: h, url: URL.createObjectURL(new Blob([data], { type })) },
        exif: { ...this.state.exif, [h]: parseExif(data) }
      });
    });
  }

  // --- camera settings, events and capture ---

  async refreshProps() {
    if (!this.live) return;
    const gen = this.gen;
    const props = await this.dev.getCommonProps();
    if (gen !== this.gen) return;
    const level = props.find((p) => p.code === 0x5001);
    this.set({ props, battery: level ? level.value : this.state.battery });
  }

  async setProp(code, raw) {
    if (!this.live) return;
    await this.run('prop', async () => {
      const gen = this.gen;
      const next = await this.dev.setDeviceProp(code, raw);
      if (gen === this.gen) this.set({ props: this.state.props.map((p) => (p.code === code ? next : p)) });
    });
  }

  listen(on) {
    this.poll?.stop();
    this.poll = null;
    if (on && this.live) {
      this.poll = this.dev.startEventPolling((ev) => this.handleEvent(ev), {
        onError: (e) => { this.listen(false); this.fail(`Event polling stopped: ${e.message}`); }
      });
    }
    this.set({ listening: !!this.poll });
  }

  async handleEvent(ev) {
    if (!this.live) return;
    const at = new Date().toLocaleTimeString();
    this.set({ events: [{ ...ev, at }, ...this.state.events].slice(0, 100) });
    const gen = this.gen;
    try {
      if (ev.code === PTP_EVENT.DevicePropChanged) await this.refreshProps();
      else if (ev.code === PTP_EVENT.ObjectAdded) await this.addShots([ev.params[0]]);
      else if (ev.code === PTP_EVENT.ObjectRemoved) this.forget([ev.params[0]]);
    } catch (e) { if (gen === this.gen) this.fail(e); }
  }

  /** New files from a capture or an ObjectAdded event: list, focus and announce each once. */
  async addShots(handles) {
    const fresh = handles.filter((h) => h !== undefined && !this.seenShots.has(h));
    if (!fresh.length) return;
    fresh.forEach((h) => this.seenShots.add(h));
    const gen = this.gen;
    const { folderId } = this.state;
    const added = [];
    for (const h of fresh) {
      const info = await this.dev.getObjectInfo(h);
      if (gen !== this.gen) return;
      if (info.objectFormat === FOLDER_FORMAT) continue;
      const here = folderId === 'all' || info.parentObject === (folderId === 'root' ? 0 : folderId);
      if (here) {
        this.set({
          handles: this.state.handles.includes(h) ? this.state.handles : [...this.state.handles, h],
          items: { ...this.state.items, [h]: info }, focus: h
        });
      }
      added.push(h);
      if (this.onNewShot) await this.onNewShot(h, info);
    }
    await this.loadThumbs(added);
  }

  forget(handles) {
    const gone = new Set(handles);
    const items = { ...this.state.items };
    gone.forEach((h) => delete items[h]);
    this.set({
      items,
      handles: this.state.handles.filter((h) => !gone.has(h)),
      selected: new Set([...this.state.selected].filter((h) => !gone.has(h))),
      focus: gone.has(this.state.focus) ? null : this.state.focus
    });
  }

  async capture(options) {
    if (!this.live) return;
    await this.run('capture', async () => {
      const gen = this.gen;
      const fresh = await this.dev.capture(options);
      if (gen !== this.gen) return;
      await this.addShots(fresh);
      this.select(fresh.filter((h) => this.state.folderId === 'all' || this.state.items[h]));
    });
  }

  async remove(handles) {
    if (!this.live || !handles.length) return;
    await this.run('delete', async () => {
      const gen = this.gen;
      for (const h of handles) {
        await this.dev.deleteObject(h);
        if (gen !== this.gen) return;
        this.forget([h]);
      }
    });
  }

  async upload(filename, bytes) {
    if (!this.live) return;
    await this.run('upload', async () => {
      const [storageId] = this.state.storages.length ? [this.state.storages[0].id] : await this.dev.getStorageIds();
      await this.dev.uploadObject({ storageId, filename, bytes });
      await this.relist();
      this.set({ notice: `Copied ${filename} to the camera.` });
    });
  }
}
