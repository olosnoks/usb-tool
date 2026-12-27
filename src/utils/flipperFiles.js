// File manager helpers for the Flipper Zero Suite: paths, names, downloads and
// whole-folder backup to a zip.

export const MAX_BACKUP_FILES = 2000;

export const joinPath = (dir, name) => `${dir}/${name}`.replace(/\/+/g, '/');
export const parentPath = (path) => path.slice(0, path.lastIndexOf('/')) || '/';
export const isStorageRoot = (path) => path === '/ext' || path === '/int' || path === '/';

/** A reason the name cannot be used, or null when it is fine. */
export function nameProblem(name, siblings = []) {
  const n = String(name || '').trim();
  if (!n) return 'Type a name.';
  if (n === '.' || n === '..') return `"${n}" is not a name.`;
  const bad = n.search(/[<>:"/\\|?*\u0000-\u001f]/);
  if (bad >= 0) return `Character ${bad + 1} ("${n[bad]}") is not allowed on the SD card.`;
  if (siblings.some((s) => s.toLowerCase() === n.toLowerCase())) return `"${n}" already exists here.`;
  return null;
}

export function formatStamp(seconds) {
  if (!seconds) return '';
  // The Flipper keeps local time and has no time zone, so show the value as is.
  return new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

export function saveBytes(name, bytes, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Every file under `root`, depth first. `list(path)` must throw on failure. */
export async function walkFolder(list, root, isCancelled = () => false) {
  const files = [];
  const dirs = [root];
  while (dirs.length) {
    if (isCancelled()) throw new Error('Cancelled.');
    const dir = dirs.pop();
    for (const item of await list(dir)) {
      if (item.isDir) dirs.push(item.path);
      else files.push(item);
      if (files.length > MAX_BACKUP_FILES) throw new Error(`More than ${MAX_BACKUP_FILES} files: back up a smaller folder.`);
    }
  }
  return files;
}

/**
 * Read `files` and pack them into a zip, keeping the folder structure under
 * `root`. A file that fails to read, or comes back shorter or longer than its
 * listed size, is left out and reported rather than stored damaged.
 */
export async function zipFiles(read, root, files, { onProgress, isCancelled = () => false } = {}) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const failed = [];
  for (let i = 0; i < files.length; i++) {
    if (isCancelled()) throw new Error('Cancelled.');
    const f = files[i];
    onProgress?.(i + 1, files.length, f);
    try {
      const bytes = await read(f.path);
      if (f.sizeBytes !== undefined && bytes.length !== f.sizeBytes) {
        throw new Error(`got ${bytes.length} of ${f.sizeBytes} bytes`);
      }
      zip.file(f.path.slice(root.length).replace(/^\//, ''), bytes);
    } catch (err) {
      failed.push({ path: f.path, message: err.message });
    }
  }
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return { bytes, failed, count: files.length - failed.length };
}
