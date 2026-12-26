import React, { useMemo, useState } from 'react';
import { LifeBuoy } from 'lucide-react';
import { ProductShell, ToolbarButton } from '../common/product';
import { OS_LIST, DISTROS, EXAMPLE_LSUSB } from '../../data/setupDrivers.js';
import { UDEV_RULES_FILE, buildRulesFile, installCommand } from '../../data/udevRules.js';
import {
  SYMPTOMS, DEFAULT_PORT, detectOs, checklist, checklistText, identifyAdapters, browserCapabilities, grantedDevices,
  ruleEntries, parseCustomId
} from '../../utils/setupKit.js';
import { downloadBlob } from '../../utils/httpSend.js';
import { FIELD, TroubleshootView, RulesView, MatrixView, IdentifyView, BrowserView } from './SetupViews';

const TABS = [['fix', 'Troubleshoot'], ['rules', 'udev rules'], ['matrix', 'Driver matrix'], ['identify', 'Identify'], ['browser', 'Browser check']];
const OS_KEY = 'usbtool_setup_os';

function savedChoice() {
  try {
    const v = JSON.parse(localStorage.getItem(OS_KEY) || 'null');
    if (OS_LIST.some((o) => o.id === v?.os) && DISTROS.some((d) => d.id === v?.distro)) return v;
  } catch { /* unreadable or blocked storage: use the detected OS */ }
  return { os: detectOs(typeof navigator !== 'undefined' ? navigator.userAgent : ''), distro: 'debian' };
}

/** The initial* props exist for tests. */
export default function HelpTroubleshootingTab({ initialTab = 'fix', initialOs, initialText = '' }) {
  const [choice, setChoice] = useState(() => ({ ...savedChoice(), ...(initialOs && { os: initialOs }) }));
  const { os, distro } = choice;
  const family = DISTROS.find((d) => d.id === distro);
  const [tab, setTab] = useState(initialTab);
  const [symptom, setSymptom] = useState('not-listed');
  const [done, setDone] = useState(() => new Set());
  const [port, setPort] = useState(DEFAULT_PORT[os]);
  const [copied, setCopied] = useState(null);
  const [copyError, setCopyError] = useState('');

  const [picked, setPicked] = useState(() => new Set());
  const [allVendors, setAllVendors] = useState(true);
  const [custom, setCustom] = useState([]);
  const [customText, setCustomText] = useState('');
  const [customKind, setCustomKind] = useState('tty');
  const [customError, setCustomError] = useState('');
  const [options, setOptions] = useState({ group: family.group, mode: '0660', uaccess: true, mmIgnore: true });

  const [filter, setFilter] = useState('');
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [text, setText] = useState(initialText);
  const [results, setResults] = useState(() => identifyAdapters(initialText));
  const [ran, setRan] = useState(!!initialText);
  const [granted, setGranted] = useState(null);

  const caps = useMemo(() => browserCapabilities(), []);
  const steps = checklist(symptom, os, { distro, port });
  const title = SYMPTOMS.find((s) => s.id === symptom).label;

  const rules = useMemo(() => {
    const entries = ruleEntries(picked, allVendors, custom);
    return entries.length ? buildRulesFile(entries, options) : '';
  }, [picked, allVendors, custom, options]);

  const choose = (patch) => {
    const next = { ...choice, ...patch };
    setChoice(next);
    setDone(new Set());
    if (patch.os) setPort(DEFAULT_PORT[patch.os]);
    if (patch.distro) setOptions((o) => ({ ...o, group: DISTROS.find((d) => d.id === patch.distro).group }));
    try { localStorage.setItem(OS_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  };

  const copyToClipboard = async (value, mark = value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyError('');
      setCopied(mark);
      setTimeout(() => setCopied((c) => (c === mark ? null : c)), 2000);
    } catch {
      setCopyError('The browser did not allow clipboard access. Select the text and press Ctrl+C (Cmd+C on macOS).');
    }
  };

  const useInRules = (keys) => {
    setPicked(new Set(keys));
    setAllVendors(false);
    setTab('rules');
  };

  const addCustom = () => {
    const entry = parseCustomId(customText, customKind);
    if (!entry) { setCustomError('Enter a vendor id, or vendor:product, in hex: 10c4 or 10c4:ea60.'); return; }
    setCustomError('');
    setCustomText('');
    setCustom((list) => (list.some((c) => c.vid === entry.vid && c.pid === entry.pid && c.kind === entry.kind) ? list : [...list, entry]));
  };

  const sample = tab === 'identify' && text === EXAMPLE_LSUSB;
  const serialOk = caps[0].ok;
  const status = sample
    ? { state: 'idle', label: 'SAMPLE' }
    : serialOk ? { state: 'ready', label: 'Web Serial ready' } : { state: 'error', label: 'No Web Serial' };

  return (
    <ProductShell
      title="Linux Setup & Drivers"
      subtitle="Driver and permission assistant for Linux, Windows, macOS and ChromeOS"
      icon={LifeBuoy}
      accent="orange"
      surface="paper"
      brand="SETUP-KIT"
      status={status}
      toolbar={(
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
          <div role="group" aria-label="Operating system" className="flex flex-wrap items-center gap-1">
            {OS_LIST.map((o) => <ToolbarButton key={o.id} label={o.label} active={os === o.id} onClick={() => choose({ os: o.id })} />)}
          </div>
          {os === 'linux' && (
            <select aria-label="Distribution family" className={`${FIELD} max-w-full`} value={distro} onChange={(e) => choose({ distro: e.target.value })}>
              {DISTROS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          )}
          <div role="tablist" aria-label="Setup sections" className="flex flex-wrap items-center gap-1 @md:ml-auto">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`border-b-2 px-2 py-1 text-xs font-bold uppercase tracking-wide ${
                  tab === id ? 'border-orange-400 text-orange-300' : 'border-transparent text-slate-300 hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      footer={(
        <>
          {caps.map((c) => (
            <span key={c.id} title={c.reason} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${c.ok ? 'bg-emerald-400' : 'bg-rose-400'}`} />
              {c.label}: {c.ok ? 'yes' : 'no'}
            </span>
          ))}
          {copyError && <span role="alert" className="text-rose-300">{copyError}</span>}
        </>
      )}
    >
      {tab === 'fix' && (
        <TroubleshootView
          symptom={symptom} title={title} steps={steps} done={done}
          onSymptom={(id) => { setSymptom(id); setDone(new Set()); }}
          onToggle={(i) => setDone((d) => { const n = new Set(d); if (!n.delete(i)) n.add(i); return n; })}
          port={port} onPort={setPort} showPort={os === 'linux' || os === 'macos'}
          onGoto={setTab}
          copied={copied} onCopy={(v) => copyToClipboard(v)}
          onCopyAll={() => copyToClipboard(checklistText(`${title} (${OS_LIST.find((o) => o.id === os).label})`, steps, done), 'all')}
        />
      )}
      {tab === 'rules' && (
        <RulesView
          os={os} picked={picked} custom={custom} customText={customText} onCustomText={setCustomText}
          customKind={customKind} onCustomKind={setCustomKind} customError={customError} onAdd={addCustom}
          onRemove={(c) => setCustom((list) => list.filter((x) => x !== c))}
          onPick={(key) => setPicked((p) => { const n = new Set(p); if (!n.delete(key)) n.add(key); return n; })}
          allVendors={allVendors} onAllVendors={setAllVendors}
          options={options} onOptions={setOptions}
          rules={rules} command={rules ? installCommand(rules) : ''}
          onDownload={() => downloadBlob(`${rules}\n`, UDEV_RULES_FILE, 'text/plain')}
          copied={copied} onCopy={(v) => copyToClipboard(v)}
        />
      )}
      {tab === 'matrix' && (
        <MatrixView os={os} filter={filter} onFilter={setFilter} selected={selectedDriver} onSelect={setSelectedDriver} onUseInRules={useInRules} />
      )}
      {tab === 'identify' && (
        <IdentifyView
          os={os} text={text} results={results} ran={ran}
          onText={(v) => { setText(v); setResults([]); setRan(false); }}
          onIdentify={() => { setResults(identifyAdapters(text)); setRan(true); }}
          onUseInRules={useInRules}
        />
      )}
      {tab === 'browser' && <BrowserView caps={caps} granted={granted} onCheckGranted={async () => setGranted(await grantedDevices())} />}
    </ProductShell>
  );
}
