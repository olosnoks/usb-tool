import React, { forwardRef } from 'react';
import { DIAGRAM_WIDTH, layoutRecipe, wrapText } from '../../utils/pinoutDiagram';
import { PIN_COLORS } from './pinColors';

function Terminal({ t, side }) {
  const x = side === 'left' ? t.x - 158 : t.x;
  return (
    <g>
      <rect data-role="box" x={x} y={t.y - 13} width={158} height={26} rx={4} className="fill-slate-900 stroke-slate-500" />
      <text data-role="ink" x={side === 'left' ? t.x - 8 : t.x + 8} y={t.y + 4} textAnchor={side === 'left' ? 'end' : 'start'} fontSize={12} fontWeight={700} className="fill-slate-100">{t.label}</text>
      <circle cx={t.x} cy={t.y} r={4} className="fill-cyan-300" />
    </g>
  );
}

function Resistor({ x, y, label, vertical }) {
  return (
    <g>
      <rect data-role="box" x={x - (vertical ? 9 : 24)} y={y - (vertical ? 20 : 9)} width={vertical ? 18 : 48} height={vertical ? 40 : 18} rx={2} strokeWidth={1.5} className="fill-slate-950 stroke-amber-300" />
      <text data-role="ink" x={vertical ? x + 16 : x} y={vertical ? y + 4 : y - 15} textAnchor={vertical ? 'start' : 'middle'} fontSize={11} fontWeight={700} className="fill-amber-200">{label}</text>
    </g>
  );
}

function Wire({ wire, layout, recipe }) {
  const a = layout.left[wire.from];
  const b = layout.right[wire.to];
  const line = PIN_COLORS[wire.kind].line;
  const straight = wire.series || wire.shunt;
  const d = straight ? `M${a.x} ${a.y} L${b.x} ${b.y}` : `M${a.x} ${a.y} C ${a.x + 140} ${a.y}, ${b.x - 140} ${b.y}, ${b.x} ${b.y}`;
  const ground = layout.right[recipe.wires.find((x) => x.kind === 'ground')?.to];
  const tap = b.x - 55;
  return (
    <g data-wire={`${wire.from}>${wire.to}`}>
      <path d={d} fill="none" strokeWidth={2.5} strokeDasharray={wire.optional ? '7 5' : undefined} className={line} />
      {wire.series && <Resistor x={a.x + 90} y={a.y} label={wire.series} />}
      {wire.shunt && ground && (
        <>
          <path d={`M${tap} ${b.y} V${ground.y}`} fill="none" strokeWidth={2.5} className={line} />
          <Resistor x={tap} y={(b.y + ground.y) / 2} label={wire.shunt} vertical />
          <circle cx={tap} cy={b.y} r={4} className="fill-amber-300" />
          <circle cx={tap} cy={ground.y} r={4} className="fill-slate-300" />
        </>
      )}
    </g>
  );
}

/** A wiring recipe drawn as two parts with wires between them. */
const RecipeDiagram = forwardRef(function RecipeDiagram({ recipe }, ref) {
  const layout = layoutRecipe(recipe);
  const lines = recipe.warnings.flatMap((w) => wrapText(`! ${w}`));
  const height = layout.height + lines.length * 15 + 12;
  const boxH = layout.height - 58;
  return (
    <svg ref={ref} viewBox={`0 0 ${DIAGRAM_WIDTH} ${height}`} role="img" aria-label={`Wiring diagram: ${recipe.title}`} className="block h-auto w-full font-mono" data-testid="recipe-diagram">
      <rect data-role="bg" x={0} y={0} width={DIAGRAM_WIDTH} height={height} className="fill-slate-950" />
      <text data-role="ink" x={12} y={22} fontSize={14} fontWeight={700} className="fill-slate-50">{recipe.label}</text>
      <text data-role="ink" x={DIAGRAM_WIDTH - 12} y={22} textAnchor="end" fontSize={13} fontWeight={700} className="fill-cyan-300">{`LEVEL ${recipe.level}`}</text>
      {['left', 'right'].map((side) => {
        const x = side === 'left' ? 12 : 450;
        return (
          <g key={side}>
            <rect x={x} y={42} width={178} height={boxH} rx={10} strokeWidth={1.5} className="fill-transparent stroke-cyan-500/60" />
            <text data-role="ink" x={x + 89} y={62} textAnchor="middle" fontSize={12} fontWeight={700} className="fill-cyan-200">{recipe[side].title}</text>
          </g>
        );
      })}
      {Object.values(layout.left).map((t) => <Terminal key={t.id} t={t} side="left" />)}
      {Object.values(layout.right).map((t) => <Terminal key={t.id} t={t} side="right" />)}
      {recipe.wires.map((wire) => <Wire key={`${wire.from}>${wire.to}`} wire={wire} layout={layout} recipe={recipe} />)}
      {(recipe.jumpers || []).map((j) => {
        const a = layout[j.side][j.from];
        const b = layout[j.side][j.to];
        const x = j.side === 'right' ? a.x - 40 : a.x + 40;
        return (
          <g key={j.label}>
            <path d={`M${a.x} ${a.y} H${x} V${b.y} H${b.x}`} fill="none" strokeWidth={2.5} strokeDasharray="4 3" className="stroke-orange-400" />
            <text data-role="ink" x={j.side === 'right' ? x - 6 : x + 6} y={(a.y + b.y) / 2 + 4} textAnchor={j.side === 'right' ? 'end' : 'start'} fontSize={11} fontWeight={700} className="fill-orange-200">{j.label}</text>
          </g>
        );
      })}
      {lines.map((line, i) => (
        <text key={line} data-role="ink" x={12} y={layout.height + 4 + i * 15} fontSize={11} className="fill-rose-300">{line}</text>
      ))}
    </svg>
  );
});

export default RecipeDiagram;
