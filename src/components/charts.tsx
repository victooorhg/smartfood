import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { brl } from '../lib/format';

/** Paleta categórica validada (dataviz/palette.md). Uma série por gráfico => cor 1. */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const AXIS = { fontSize: 12, fill: '#4b5563' };
const GRID = '#e5e7eb';

type Fmt = 'money' | 'int';
const fmt = (v: number, f: Fmt) => (f === 'money' ? brl(v) : String(v));

export function ChartCard({ title, children, empty, table }: { title: string; children: React.ReactNode; empty?: boolean; table?: { label: string; value: string }[] }) {
  return (
    <figure className="card p-4">
      <figcaption className="mb-2 font-bold text-dark">{title}</figcaption>
      {empty ? <p className="py-10 text-center text-sm text-gray-500">Sem dados no período.</p> : children}
      {!empty && table && (
        <details className="mt-2 text-sm"><summary className="cursor-pointer text-gray-500">Ver tabela</summary>
          <table className="mt-1 w-full"><tbody>{table.map((r) => <tr key={r.label} className="border-t border-gray-100"><td className="py-1">{r.label}</td><td className="text-right tabular-nums">{r.value}</td></tr>)}</tbody></table>
        </details>
      )}
    </figure>
  );
}

export function HBars({ data, k, v, f = 'int', height }: { data: Record<string, unknown>[]; k: string; v: string; f?: Fmt; height?: number }) {
  const h = height ?? Math.max(120, data.length * 36 + 20);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 64, top: 4, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tick={AXIS} tickFormatter={(x) => (f === 'money' ? `R$ ${(x / 100).toLocaleString('pt-BR')}` : String(x))} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey={k} tick={AXIS} width={120} axisLine={false} tickLine={false} />
        <Tooltip formatter={(x) => fmt(Number(x), f)} cursor={{ fill: '#00000008' }} />
        <Bar dataKey={v} fill={SERIES[0]} radius={[0, 4, 4, 0]} isAnimationActive={false}>
          <LabelList dataKey={v} position="right" formatter={(x: unknown) => fmt(Number(x), f)} style={{ fontSize: 12, fill: '#1f2937' }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function VBars({ data, k, v, f = 'int', height = 220 }: { data: Record<string, unknown>[]; k: string; v: string; f?: Fmt; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: 0, right: 8, top: 16, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={k} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} width={56} tickFormatter={(x) => (f === 'money' ? `R$ ${(x / 100).toLocaleString('pt-BR')}` : String(x))} allowDecimals={false} />
        <Tooltip formatter={(x) => fmt(Number(x), f)} cursor={{ fill: '#00000008' }} />
        <Bar dataKey={v} fill={SERIES[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TimeLine({ data, k, v, f = 'int', height = 220 }: { data: Record<string, unknown>[]; k: string; v: string; f?: Fmt; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={k} tick={AXIS} axisLine={false} tickLine={false} minTickGap={24} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} width={56} allowDecimals={false} tickFormatter={(x) => (f === 'money' ? `R$ ${(x / 100).toLocaleString('pt-BR')}` : String(x))} />
        <Tooltip formatter={(x) => fmt(Number(x), f)} />
        <Line dataKey={v} stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
