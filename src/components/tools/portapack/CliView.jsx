// Console page of the PortaPack workbench: the driver log, the command line
// (HackRF verbs over WebUSB, the Mayhem shell over serial) and quick commands.
// State and handlers come in as props.

const QUICK = [
  { label: 'version', cmd: 'version' },
  { label: 'amp 1', cmd: 'amp 1' },
  { label: 'amp 0', cmd: 'amp 0' },
  { label: 'agc on', cmd: 'agc on' },
  { label: 'rate 2000000', cmd: 'rate 2000000' },
  { label: 'info (serial)', cmd: 'info' },
  { label: 'applist (serial)', cmd: 'applist' },
  { label: 'reboot (serial)', cmd: 'reboot' },
  { label: 'dfu (serial)', cmd: 'dfu' }
];
const TONE = { error: 'text-rose-300 font-bold', warning: 'text-amber-300', success: 'text-emerald-300', sent: 'text-sky-300' };

export default function CliView({
  cliInput,
  driver,
  handleSendCli,
  logContainerRef,
  logs,
  setCliInput
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 text-xs">
      <div ref={logContainerRef} className="h-56 space-y-0.5 overflow-y-auto rounded-md border border-slate-800 bg-slate-950 p-2 @md:h-auto @md:min-h-0 @md:flex-1">
        {logs.length === 0 ? (
          <div className="py-8 text-center text-slate-400">
            No activity yet. Connect a HackRF (WebUSB) or a PortaPack console (serial).
          </div>
        ) : (
          logs.map((l, i) => (
            <div key={i} className={`break-words leading-relaxed ${TONE[l.type] || 'text-slate-200'}`}>
              <span className="mr-2 text-slate-400">[{l.time}]</span>
              {l.text}
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSendCli} className="flex shrink-0 gap-2">
        <input
          type="text"
          value={cliInput}
          onChange={(e) => setCliInput(e.target.value)}
          aria-label="Command"
          placeholder="freq 433920000 · lna 32 · rate 8000000  |  serial: info, applist, setfreq <Hz>"
          className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 focus:border-amber-500 focus:outline-none"
        />
        <button type="submit" className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 font-bold text-slate-100 hover:border-amber-500/60">
          SEND
        </button>
      </form>

      <div className="flex shrink-0 flex-wrap gap-1.5">
        {QUICK.map((b) => (
          <button key={b.label} type="button" onClick={() => driver.sendCommand(b.cmd)}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-amber-500/60">
            {b.label}
          </button>
        ))}
      </div>
    </div>
  );
}
