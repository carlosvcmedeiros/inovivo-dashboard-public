import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';

type Datum = { name: string; value: number };
type Props = {
  data: Datum[];
  colors?: string[];
};

const defaultColors = ['#2563eb', '#16a34a', '#f59e0b', '#ef4444', '#8b5cf6'];

export function DonutChart({ data, colors = defaultColors }: Props) {
  const total = data.reduce((acc, d) => acc + d.value, 0);
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={70}
            outerRadius={110}
            paddingAngle={2}
          >
            {data.map((entry, i) => (
              <Cell key={`slice-${i}`} fill={colors[i % colors.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(v: any) => `${v} (${Math.round(((v as number) / total) * 100)}%)`} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}