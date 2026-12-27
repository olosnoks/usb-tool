const win = '[data-window="gcode-sender"]';
const load = { upload: { selector: `${win} [data-testid="gcode-file"]`, file: 'tests/fixtures/gcode-sender/bracket.nc' } };
const cnc = [{ clickText: 'Sample CNC (GRBL)' }, { wait: 300 }];
const printer = [{ clickText: 'Sample printer (Marlin)' }, { wait: 300 }];
// Scroll the tool body so the pane with this heading is at the top.
const scrollTo = (title) => ({ eval: `[...document.querySelectorAll('${win} h3')].find((h) => h.textContent.trim() === '${title}').closest('section').scrollIntoView({ block: 'start' })` });

export default {
  tool: 'gcode-sender',
  shots: [
    { name: 'start' },
    { name: 'file', steps: [load, { wait: 500 }] },
    { name: 'sample', steps: cnc },
    { name: 'program', steps: [...cnc, scrollTo('Program')] },
    { name: 'jog', height: 900, steps: [...cnc, scrollTo('Job'), { clickText: '10' }] },
    { name: 'settings', steps: [...cnc, scrollTo('Controller settings')] },
    { name: 'printer', steps: printer },
    { name: 'temperature', height: 900, steps: [...printer, scrollTo('Temperature')] },
    { name: 'narrow', width: 420, height: 900, steps: cnc },
  ],
};
