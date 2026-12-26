import React, { useState, useEffect } from 'react';
import { setCurrentTool } from '../../utils/sessionLog';
import Ch341aProgrammer from './Ch341aProgrammer';
import CmsisDapDebugger from './CmsisDapDebugger';
import JtagWorkbench from './JtagWorkbench';
import AvrIspWorkbench from './AvrIspWorkbench';

// The suite is only a programmer switcher: each programmer brings its own shell.
const PROGRAMMERS = [
  { id: 'ch341a', label: 'CH341A flash', log: 'CH341A', View: Ch341aProgrammer },
  { id: 'cmsis-dap', label: 'CMSIS-DAP', log: 'CMSIS-DAP', View: CmsisDapDebugger },
  { id: 'jtag', label: 'JTAG / SVF', log: 'JTAG', View: JtagWorkbench },
  { id: 'avr', label: 'AVR ISP', log: 'AVR ISP', View: AvrIspWorkbench }
];

/** Tool ids (`jtag-programmer`, `avr-isp`, ...) to a tab id; anything else gives ''. */
const tabFor = (toolId) => {
  const id = String(toolId || '').replace('-programmer', '').replace('-isp', '');
  return PROGRAMMERS.some((p) => p.id === id) ? id : '';
};

export default function HardwareProgrammersSuite({ initialTab = 'ch341a' }) {
  const [active, setActive] = useState(() => tabFor(initialTab) || 'ch341a');

  useEffect(() => {
    if (tabFor(initialTab)) setActive(tabFor(initialTab));
  }, [initialTab]);

  const current = PROGRAMMERS.find((p) => p.id === active);
  useEffect(() => { setCurrentTool(current.log); }, [current]);

  const View = current.View;
  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-1.5 font-mono">
      <div role="tablist" aria-label="Programmer" className="flex shrink-0 flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
        {PROGRAMMERS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={active === p.id} onClick={() => setActive(p.id)}
            className={`rounded px-3 py-1 text-xs font-bold ${active === p.id ? 'bg-slate-700 text-slate-50' : 'text-slate-300 hover:bg-slate-800 hover:text-slate-50'}`}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        <View />
      </div>
    </div>
  );
}
