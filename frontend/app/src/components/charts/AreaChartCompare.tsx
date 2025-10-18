import { ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid, AreaChart as RCAreaChart, Area, Legend } from 'recharts';

type Datum = { label: string; current: number; previous: number };
type Props = {
  data: Datum[];
  colors?: { current: string; previous: string };
};

function hexToHsl(hex: string) {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let hue = 0;
  const l = (max + min) / 2;
  const d = max - min;
  let s = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        hue = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        hue = (bn - rn) / d + 2;
        break;
      default:
        hue = (rn - gn) / d + 4;
        break;
    }
    hue *= 60;
  }
  return { h: hue, s: s * 100, l: l * 100 };
}

function monochromePair(baseHex: string) {
  const base = hexToHsl(baseHex);
  const current = `hsl(${Math.round(base.h)}, ${Math.round(base.s)}%, 45%)`;
  const previous = `hsl(${Math.round(base.h)}, ${Math.round(base.s)}%, 70%)`;
  return { current, previous };
}

const defaultColors = monochromePair('#46ECD5');

export function AreaChartCompare({ data, colors = defaultColors }: Props) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <RCAreaChart data={data} margin={{ left: 16, right: 16, top: 16, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} />
          <Tooltip />
          <Legend />
          <Area type="monotone" dataKey="current" name="Mês atual" stroke={colors.current} fill={colors.current} strokeWidth={2} fillOpacity={0.25} />
          <Area type="monotone" dataKey="previous" name="Mês anterior" stroke={colors.previous} fill={colors.previous} strokeWidth={2} fillOpacity={0.25} />
        </RCAreaChart>
      </ResponsiveContainer>
    </div>
  );
}