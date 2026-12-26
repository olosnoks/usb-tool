import React, { useState } from 'react';
import { Send, FileCode, Crosshair, ArrowLeftRight, Binary, Globe, FlaskConical, LogOut } from 'lucide-react';
import ProxyConfig from './common/ProxyConfig';
import BurpProxyWorkbench from './BurpProxyWorkbench';
import ApiClientWorkbench from './ApiClientWorkbench';
import { ProductShell, Toolbar, ToolbarButton, ToolbarSeparator } from '../common/product';
import { DemoBanner } from '../common/DemoNotice';
import { isProxyEnabled } from '../../utils/netClient';

/**
 * HTTP Workbench: an API client / request workbench. One shell around the
 * Repeater, Intruder, Comparer and Decoder, and the OpenAPI API client, with a
 * single proxy setting.
 *
 * All requests go through fetch and are CORS-limited; set a proxy to reach
 * arbitrary hosts. Test only targets you own or are authorized to assess.
 *
 * "Load example" shows a second, throwaway copy of the panes filled with static
 * data. It cannot send or save anything, and leaving it returns the user's own
 * requests untouched.
 */
const MODES = [
  { id: 'repeater', label: 'Repeater', icon: Send },
  { id: 'intruder', label: 'Intruder', icon: Crosshair },
  { id: 'comparer', label: 'Comparer', icon: ArrowLeftRight },
  { id: 'decoder', label: 'Decoder', icon: Binary },
  { id: 'api', label: 'API client', icon: FileCode },
];
const IDLE = { state: 'idle', label: 'Idle' };

export default function HttpWorkbench({ onLogMessage, initialSection = 'request', initialExample = false }) {
  const [mode, setMode] = useState(initialSection === 'api' ? 'api' : 'repeater');
  const [example, setExample] = useState(initialExample);
  const [proxyOpen, setProxyOpen] = useState(false);
  const [, setProxyVersion] = useState(0);
  const [toolkitStatus, setToolkitStatus] = useState(IDLE);
  const [apiStatus, setApiStatus] = useState(IDLE);
  const api = mode === 'api';
  const proxied = isProxyEnabled();

  // Keep both sections mounted so switching preserves their state.
  const panes = (sample) => (
    <>
      <div className={api ? 'hidden' : 'flex min-w-0 flex-col @3xl:min-h-0 @3xl:flex-1'}>
        <BurpProxyWorkbench
          onLogMessage={onLogMessage}
          hideProxyConfig
          sample={sample}
          tab={api ? 'repeater' : mode}
          onTabChange={setMode}
          onStatus={sample ? undefined : setToolkitStatus}
        />
      </div>
      <div className={api ? 'flex min-w-0 flex-col @3xl:min-h-0 @3xl:flex-1' : 'hidden'}>
        <ApiClientWorkbench onLogMessage={onLogMessage} hideProxyConfig sample={sample} onStatus={sample ? undefined : setApiStatus} />
      </div>
    </>
  );

  return (
    <ProductShell
      title="HTTP Workbench"
      subtitle="Build, send and inspect HTTP requests"
      brand="REQ-LAB"
      icon={Send}
      accent="orange"
      surface="flat"
      status={example ? { state: 'idle', label: 'SAMPLE' } : api ? apiStatus : toolkitStatus}
      toolbar={(
        <Toolbar>
          {MODES.map((m) => <ToolbarButton key={m.id} icon={m.icon} label={m.label} active={mode === m.id} onClick={() => setMode(m.id)} />)}
          <ToolbarSeparator />
          <ToolbarButton icon={Globe} label={proxied ? 'Proxy: on' : 'Proxy: direct'} active={proxyOpen} onClick={() => setProxyOpen((o) => !o)} title="Choose how requests leave the browser" />
          <ToolbarButton
            icon={example ? LogOut : FlaskConical}
            label={example ? 'Exit example' : 'Load example'}
            variant={example ? 'primary' : 'ghost'}
            onClick={() => setExample((v) => !v)}
          />
        </Toolbar>
      )}
      footer={(
        <>
          <span>{proxied ? 'Requests go through your proxy.' : 'Direct browser requests: only CORS-permitting servers can be read.'}</span>
          <span className="ml-auto text-slate-400">Test only systems you own or are authorised to assess.</span>
        </>
      )}
    >
      {proxyOpen && (
        <div className="shrink-0">
          <ProxyConfig onLogMessage={(m) => { setProxyVersion((v) => v + 1); onLogMessage?.(m); }} />
        </div>
      )}
      {example && (
        <>
          <DemoBanner className="shrink-0 !py-1.5">Made-up requests and responses for example.com. Nothing is sent or saved; Send is disabled.</DemoBanner>
          {panes(true)}
        </>
      )}
      <div className={example ? 'hidden' : 'flex min-w-0 flex-col @3xl:min-h-0 @3xl:flex-1'}>{panes(false)}</div>
    </ProductShell>
  );
}
