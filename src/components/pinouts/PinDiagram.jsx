import React, { forwardRef } from 'react';
import { DIAGRAM_WIDTH, layoutBoard, orderTags, pinLabel, wrapText } from '../../utils/pinoutDiagram';
import { PIN_COLORS } from './pinColors';
import { pinHasFunction } from '../../data/pinouts';

const chipText = (pin, tag) => (tag === 'power' && pin.volt === '5 V' ? '5V' : tag === 'power' && pin.volt === '3.3 V' ? '3V3' : PIN_COLORS[tag].short);

function Chips({ pin, x, count, towardsLeft }) {
  return orderTags(pin.tags).slice(0, count).map((tag, i) => {
    const cx = towardsLeft ? x - (i + 1) * 48 : x + i * 48;
    return (
      <g key={tag}>
        <rect x={cx + 2} y={-9} width={44} height={18} rx={3} strokeWidth={1} className={PIN_COLORS[tag].svg} />
        <text data-role="ink" x={cx + 24} y={3.5} textAnchor="middle" fontSize={10} fontWeight={700} className="fill-slate-50">{chipText(pin, tag)}</text>
      </g>
    );
  });
}

function Pin({ item, filter, active, onSelect, onHover }) {
  const { pin, side, y } = item;
  const left = side === 'left';
  const padX = side === 'single' ? 174 : left ? 250 : 390;
  const boxX = left ? 108 : padX + 14;
  const boxW = 128;
  const dim = !pinHasFunction(pin, filter);
  const color = PIN_COLORS[orderTags(pin.tags)[0]];
  return (
    <g
      transform={`translate(0 ${y})`}
      role="button"
      tabIndex={0}
      aria-label={`${pin.pos ? `Position ${pin.pos}, ` : ''}${pin.pin} ${pin.name}`}
      aria-pressed={active}
      data-pin={pin.pin}
      data-dim={dim || undefined}
      opacity={dim ? 0.22 : 1}
      className="cursor-pointer outline-none [&:focus-visible_.hit]:stroke-cyan-300"
      onClick={() => onSelect(pin.pin)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(pin.pin); } }}
      onMouseEnter={() => onHover(pin.pin)}
      onMouseLeave={() => onHover(null)}
    >
      <rect className={`hit ${active ? 'fill-cyan-500/25 stroke-cyan-300' : 'fill-transparent stroke-transparent'}`} x={left ? 4 : padX - 12} y={-ROW_HALF} width={left ? 258 : side === 'single' ? 458 : 250} height={ROW_HALF * 2} rx={4} strokeWidth={1.5} />
      <rect data-role="box" x={boxX} y={-10} width={boxW} height={20} rx={3} strokeWidth={pin.warn ? 1.5 : 1} strokeDasharray={pin.warn ? '4 2' : undefined} className={`fill-slate-900 ${pin.warn ? 'stroke-rose-400' : 'stroke-slate-600'}`} />
      <text data-role="ink" x={left ? boxX + boxW - 6 : boxX + 6} y={4} textAnchor={left ? 'end' : 'start'} fontSize={12} fontWeight={700} className="fill-slate-100">{pinLabel(pin)}</text>
      <circle data-role="box" cx={padX} cy={0} r={10} strokeWidth={2} className={`fill-slate-950 ${color.line}`} />
      <text data-role="ink" x={padX} y={3.5} textAnchor="middle" fontSize={pin.pos ? 10 : 12} fontWeight={700} className="fill-slate-100">{pin.pos || '\u2022'}</text>
      <Chips pin={pin} x={left ? boxX - 2 : boxX + boxW + 2} towardsLeft={left} count={side === 'single' ? 4 : 2} />
    </g>
  );
}

const ROW_HALF = 11.5;

/** The drawing of one board or connector. The ref is the <svg>, used for export. */
const PinDiagram = forwardRef(function PinDiagram({ board, filter, activeId, onSelect, onHover }, ref) {
  const layout = layoutBoard(board);
  if (!layout) return null;
  const { body, bodyText, items, kind, single } = layout;
  const lines = board.warnings.flatMap((w) => wrapText(`! ${w}`));
  const height = layout.height + lines.length * 15 + 8;
  const cx = body.x + body.w / 2;
  const cy = body.y + body.h / 2;
  return (
    <svg ref={ref} viewBox={`0 0 ${DIAGRAM_WIDTH} ${height}`} role="group" aria-label={`Pin diagram: ${board.title}`} className="block h-auto w-full font-mono" data-testid="pin-diagram">
      <rect data-role="bg" x={0} y={0} width={DIAGRAM_WIDTH} height={height} className="fill-slate-950" />
      <text data-role="ink" x={12} y={20} fontSize={14} fontWeight={700} className="fill-slate-50">{board.label}</text>
      <text data-role="ink" x={DIAGRAM_WIDTH - 12} y={20} textAnchor="end" fontSize={13} fontWeight={700} className="fill-cyan-300">{`LEVEL ${board.level}`}</text>
      <text data-role="ink" x={12} y={38} fontSize={11} className="fill-slate-300">{kind === 'signals' ? 'Signal map: listed by GPIO, NOT physical header positions' : bodyText}</text>
      <rect data-role="box" x={body.x} y={body.y} width={body.w} height={body.h} rx={10} strokeWidth={1.5} strokeDasharray={kind === 'signals' ? '6 4' : undefined} className="fill-slate-900 stroke-cyan-500/70" />
      {kind !== 'signals' && <circle cx={single ? body.x + 14 : body.x + 16} cy={body.y + 12} r={3.5} className="fill-cyan-300" />}
      {/* Only when it fits inside the body; the line above the drawing always says it. */}
      {bodyText.length * 9 < body.h && (
        <text data-role="ink" x={cx} y={cy} textAnchor="middle" fontSize={13} fontWeight={700} letterSpacing={1} transform={`rotate(-90 ${cx} ${cy})`} className="fill-slate-400">{bodyText}</text>
      )}
      {items.map((item) => (
        <Pin key={`${item.side}:${item.pin.pin}`} item={item} filter={filter} active={activeId === item.pin.pin} onSelect={onSelect} onHover={onHover} />
      ))}
      {lines.map((line, i) => (
        <text key={line} data-role="ink" x={12} y={layout.height + 12 + i * 15} fontSize={11} className="fill-rose-300">{line}</text>
      ))}
    </svg>
  );
});

export default PinDiagram;
