import * as React from 'react';
import { Tooltip as RTooltip, Legend as RLegend } from 'recharts';

export type ChartConfig = Record<string, { label?: string; color?: string }>;

const defaultPalette = [
  '#14b8a6', // teal
  '#6366f1', // indigo
  '#22d3ee', // cyan
  '#a78bfa', // violet
  '#60a5fa', // blue
];

type ChartContainerProps = {
  config: ChartConfig;
  className?: string;
  children: React.ReactNode;
};

export function ChartContainer({ config, className = '', children }: ChartContainerProps) {
  const styleVars: React.CSSProperties = {};
  let i = 0;
  for (const [key, value] of Object.entries(config)) {
    const color = value.color ?? defaultPalette[i % defaultPalette.length];
    (styleVars as any)[`--color-${key}`] = color;
    i++;
  }
  return (
    <div className={`relative ${className}`} style={styleVars}>
      {children}
    </div>
  );
}

// Tooltip wrapper to keep API consistent with the original block
export function ChartTooltip(props: any) {
  return <RTooltip {...props} />;
}

type ChartTooltipRuntimeProps = {
  active?: boolean;
  payload?: any[];
  label?: any;
};

type ChartTooltipContentProps = ChartTooltipRuntimeProps & {
  labelFormatter?: (label: string | number) => string;
  valueFormatter?: (value: number) => string;
  nameFormatter?: (name: string) => string;
  indicator?: 'dot' | 'line';
};

export function ChartTooltipContent({ labelFormatter, valueFormatter, nameFormatter, indicator = 'dot', active, payload, label }: ChartTooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const fmtLabel = labelFormatter ? labelFormatter(label) : String(label);
  return (
    <div className="glass-popover p-2 text-xs">
      <div className="mb-1 font-medium">{fmtLabel}</div>
      <div className="flex flex-col gap-1">
        {payload.map((entry: any, idx: number) => (
          <div key={idx} className="flex items-center gap-2">
            <span
              className={`inline-block ${indicator === 'dot' ? 'h-2 w-2 rounded-full' : 'h-2 w-3'}`}
              style={{ background: entry.color }}
            />
            <span className="text-muted-foreground">{nameFormatter ? nameFormatter(entry.name) : entry.name}</span>
            <span className="font-medium">{valueFormatter ? valueFormatter(entry.value as number) : entry.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Legend wrapper and custom content compatible with Recharts
export function ChartLegend(props: any) {
  return <RLegend {...props} />;
}

export function ChartLegendContent({ payload }: any) {
  if (!payload || payload.length === 0) return null;
  return (
    <div className="mt-2 flex items-center gap-4 px-2 text-xs">
      {payload.map((entry: any) => (
        <div key={entry.value} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: entry.color }} />
          <span>{entry.value}</span>
        </div>
      ))}
    </div>
  );
}