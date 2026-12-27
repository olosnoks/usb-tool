import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ProductShell, ToolbarButton } from '../common/product';
import { EmailTab, CatalogTab, BREACH_NOTE } from './BreachTabs';
import CheckTab, { LAMPS } from './pwnedPasswords/CheckTab';
import ListTab from './pwnedPasswords/ListTab';
import { maskPassword } from '../../utils/breachCheck';

/**
 * Pwned Passwords checker (HaveIBeenPwned range API, k-anonymity model).
 * Each password is hashed locally (SHA-1, or NTLM for the HIBP NTLM range API);
 * only the first 5 hex characters of the hash are sent to the API, which returns
 * all suffixes with that prefix. The full password and full hash never leave the
 * browser. The Add-Padding header is sent so the response size does not leak
 * whether the prefix had many or few matches. Nothing taken from a password goes
 * to the Session Log, browser storage or an export. Switching tabs drops what was
 * typed.
 */
export { maskPassword };

const TABS = [['check', 'Check password'], ['list', 'My password list'], ['email', 'Email'], ['catalog', 'Breach catalog']];

export default function PwnedPasswordsCheckerWorkbench({ onLogMessage, initialTab = 'check', initialSample = false }) {
  const [tab, setTab] = useState(initialTab);
  const [status, setStatus] = useState(initialSample ? LAMPS.sample : LAMPS.idle);
  const pick = (id) => { if (id !== tab) { setStatus(LAMPS.idle); setTab(id); } };
  return (
    <ProductShell
      title="Pwned Passwords" subtitle="Password safety check: has it shown up in a breach?" icon={ShieldCheck}
      accent="rose" surface="flat" brand="BREACH-CHECK" status={status}
      toolbar={(
        <div role="tablist" className="flex flex-wrap gap-1">
          {TABS.map(([id, label]) => <ToolbarButton key={id} label={label} active={tab === id} onClick={() => pick(id)} />)}
        </div>
      )}
      footer={<><span>Passwords are hashed in this tab; only 5 hex characters of a hash are ever sent.</span><span>Not logged, not stored, not exported.</span></>}
    >
      {tab === 'check' && <CheckTab onLogMessage={onLogMessage} onStatus={setStatus} initialSample={initialSample} />}
      {tab === 'list' && <ListTab onLogMessage={onLogMessage} onStatus={setStatus} />}
      {(tab === 'email' || tab === 'catalog') && (
        <>
          <p className="text-slate-300">{BREACH_NOTE}</p>
          {tab === 'email' ? <EmailTab onLogMessage={onLogMessage} onStatus={setStatus} /> : <CatalogTab onLogMessage={onLogMessage} onStatus={setStatus} />}
        </>
      )}
    </ProductShell>
  );
}
