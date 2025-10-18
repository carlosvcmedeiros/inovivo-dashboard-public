import * as React from 'react';
import { Area, AreaChart, CartesianGrid, XAxis, ResponsiveContainer } from 'recharts';
// Removed internal Card wrapper; content renders directly inside parent card
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '../ui/chart';
import type { ChartConfig } from '../ui/chart';
// Removed local time range selector to rely on global date filters

type Datum = { date: string; value: number };

const chartConfig: ChartConfig = {
  value: {
    label: 'Vendas',
    color: '#46ECD5',
  },
};

type Props = {
  data: Datum[];
};

export function AreaChartInteractive({ data }: Props) {
  // Use the data directly; global filters (start/end date) already applied upstream
  const filtered = React.useMemo(() => data, [data]);

  // Evita deslocamento de dia causado por parsing de 'YYYY-MM-DD' como UTC
  const formatDate = (label: string) => {
    const s = String(label);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [y, m, d] = s.split('-');
      return `${d}/${m}/${y}`;
    }
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) return dt.toLocaleDateString('pt-BR');
    return s;
  };

  return (
    <ChartContainer config={chartConfig} className="h-[250px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={filtered} margin={{ left: 12, right: 12 }}>
            <defs>
              <linearGradient id="fillValue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--color-value)" stopOpacity={0.8} />
                <stop offset="95%" stopColor="var(--color-value)" stopOpacity={0.1} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tickFormatter={(v) => formatDate(String(v))}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  indicator="dot"
                  nameFormatter={() => 'Vendas'}
                  valueFormatter={(v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  labelFormatter={(lbl) => formatDate(String(lbl))}
                />
              }
            />
            <Area
              name="Vendas"
              type="monotone"
              dataKey="value"
              stroke="var(--color-value)"
              fill="url(#fillValue)"
            />
            <ChartLegend content={<ChartLegendContent />} />
          </AreaChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

export default AreaChartInteractive;