#!/usr/bin/env node
// Renders the wiki screenshots from the real app: node scripts/wiki-shots.mjs [tool-id ...]
// Manifest format and environment variables: scripts/shots/README.md
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFESTS = join(ROOT, 'scripts', 'shots');
const OUT = join(ROOT, 'public', 'wiki', 'shots');
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const STEP_TIMEOUT = 15000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadManifest(id) {
  const file = join(MANIFESTS, `${id}.mjs`);
  if (!existsSync(file)) throw new Error(`No manifest ${file}`);
  const m = (await import(pathToFileURL(file).href)).default;
  if (!m?.tool || !Array.isArray(m.shots)) throw new Error(`${file}: default export must be { tool, shots: [] }`);
  return m;
}

const freePort = () => new Promise((res, rej) => {
  const s = createServer();
  s.on('error', rej);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
});

/**
 * A private Vite dev server: its own port and dependency cache, and no file
 * watching, so edits made while shots are running cannot reload the page.
 */
async function startVite() {
  const port = await freePort();
  const cache = join(ROOT, 'node_modules', `.vite-shots-${process.pid}`);
  const config = join(MANIFESTS, 'vite.shots.config.mjs');
  const child = spawn(process.execPath, [
    join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { cwd: ROOT, env: { ...process.env, BROWSER: 'none', SHOT_CACHE_DIR: cache }, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  const stop = () => {
    child.kill('SIGKILL');
    rmSync(cache, { recursive: true, force: true });
  };
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i++) {
    if (child.exitCode !== null) break;
    try { if ((await fetch(`${base}/`)).ok) return { base, stop }; } catch { /* not up yet */ }
    await sleep(250);
  }
  stop();
  throw new Error(`Vite did not start on ${base}\n${stderr}`);
}

/** Wait until the tool is on screen: its window (or modal) and no lazy-load spinner. */
async function waitForTool(page, tool) {
  if (!tool.endsWith('-modal')) await page.waitForSelector(`[data-window="${tool}"]`, { timeout: STEP_TIMEOUT });
  await page.waitForFunction(() => !document.body.innerText.includes('LOADING WORKBENCH MODULE'), { timeout: 60000 });
}

/** Desktop widths: maximise the window. Phone widths (forced full): undo the 70% phone zoom. */
async function frameTool(page, tool, width) {
  if (tool.endsWith('-modal')) return;
  const win = `[data-window="${tool}"]`;
  if (width >= 768) {
    await page.click(`${win} button[title="Maximize window"]`);
  } else {
    await page.click(`${win} button[aria-label="Window options"]`);
    await (await page.waitForSelector(`${win} button[title="Reset zoom to 100%"]`)).click();
  }
}

/** The element showing `text`: a control if possible, exact match before partial. */
async function findByText(page, tool, text) {
  const handle = await page.waitForFunction((id, wanted) => {
    const root = document.querySelector(`[data-window="${id}"]`) || document.body;
    const clean = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const visible = (el) => el.getClientRects().length > 0;
    const want = wanted.replace(/\s+/g, ' ').trim().toLowerCase();
    const controls = 'button, a, summary, label, [role="button"], [role="tab"], [role="menuitem"], [role="option"]';
    for (const selector of [controls, '*']) {
      const els = [...root.querySelectorAll(selector)].filter(visible);
      const exact = els.filter((el) => clean(el) === want);
      const hits = exact.length ? exact : els.filter((el) => clean(el).includes(want));
      // the innermost match
      const best = hits.find((el) => !hits.some((o) => o !== el && el.contains(o)));
      if (best) return best;
    }
    return null;
  }, { timeout: STEP_TIMEOUT }, tool, text);
  return handle.asElement();
}

const find = (page, selector) => page.waitForSelector(selector, { timeout: STEP_TIMEOUT });

async function runStep(page, tool, step) {
  if (step.click) await (await find(page, step.click)).click();
  else if (step.clickText) await (await findByText(page, tool, step.clickText)).click();
  else if (step.type) {
    const el = await find(page, step.type.selector);
    await el.focus();
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    if (step.type.text) await page.keyboard.type(step.type.text);
    else await page.keyboard.press('Backspace');
  } else if (step.upload) {
    const file = resolve(ROOT, step.upload.file);
    if (!existsSync(file)) throw new Error(`upload file not found: ${step.upload.file}`);
    // The file input is usually hidden, so wait for presence, not visibility.
    await (await find(page, step.upload.selector)).uploadFile(file);
  } else if (step.eval) await page.evaluate(step.eval);
  else if (step.wait) await sleep(step.wait);
  else throw new Error(`unknown step ${JSON.stringify(step)}`);
  await sleep(150);
}

async function takeShot(browser, base, tool, shot, errors) {
  const { name, width = 1280, height = 800, steps = [] } = shot;
  // A fresh context per shot: no stored layout, settings or earlier input.
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(`${tool}/${name}: page error: ${e.message}`));
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await page.goto(`${base}/?tool=${encodeURIComponent(tool)}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await waitForTool(page, tool);
    await frameTool(page, tool, width);
    for (const [i, step] of steps.entries()) {
      try { await runStep(page, tool, step); }
      catch (e) { throw new Error(`step ${i + 1} ${JSON.stringify(step)}: ${e.message}`); }
    }
    await page.addStyleTag({ content: '* { caret-color: transparent !important; }' });
    await page.mouse.move(1, 1);
    await page.evaluate(() => document.fonts.ready);
    await sleep(500);
    const path = join(OUT, `${tool}-${name}.png`);
    await page.screenshot({ path });
    console.log(path);
  } finally {
    await context.close();
  }
}

async function main() {
  const ids = process.argv.slice(2).length
    ? process.argv.slice(2)
    : readdirSync(MANIFESTS).filter((f) => f.endsWith('.mjs') && !f.startsWith('vite.')).map((f) => f.slice(0, -4));
  if (!ids.length) { console.log('No manifests in scripts/shots/'); return; }
  const manifests = [];
  for (const id of ids) manifests.push(await loadManifest(id));
  mkdirSync(OUT, { recursive: true });

  const errors = [];
  let server;
  let browser;
  const cleanup = async () => {
    await browser?.close().catch(() => {});
    server?.stop();
  };
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => cleanup().then(() => process.exit(130)));
  try {
    server = process.env.SHOT_BASE ? { base: process.env.SHOT_BASE.replace(/\/$/, ''), stop() {} } : await startVite();
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
    for (const { tool, shots } of manifests) {
      // Warm-up load: the dev server may re-optimise dependencies and reload once.
      const warm = await browser.newPage();
      await warm.goto(`${server.base}/?tool=${encodeURIComponent(tool)}`, { waitUntil: 'networkidle0', timeout: 120000 }).catch(() => {});
      await sleep(1500);
      await warm.close();
      for (const shot of shots) {
        // Window framing can lose a click race on a loaded machine; one retry settles it.
        for (let attempt = 1; attempt <= 2; attempt++) {
          const shotErrors = [];
          try {
            await takeShot(browser, server.base, tool, shot, shotErrors);
            errors.push(...shotErrors);
            break;
          } catch (e) {
            if (attempt === 2) errors.push(...shotErrors, `${tool}/${shot.name}: ${e.message}`);
          }
        }
      }
    }
  } finally {
    await cleanup();
  }
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
