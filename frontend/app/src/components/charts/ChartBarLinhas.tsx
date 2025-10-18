import * as React from 'react'
import { Bar, BarChart, XAxis, YAxis, Cell } from 'recharts'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../ui/chart'
import type { ChartConfig } from '../ui/chart'

type Datum = { line: string; value: number }

function slugify(input: string): string {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'categoria'
}

type Props = {
  data: Datum[]
  title?: string
  description?: string
  metricLabel?: string
  valueType?: 'currency' | 'number'
}

export function ChartBarLinhas({
  data,
  title = 'Faturamento por linha',
  description,
  metricLabel = 'Faturamento',
  valueType = 'currency',
}: Props) {
  const hasData = Array.isArray(data) && data.length > 0
  const categories = React.useMemo(() => (hasData ? data : []), [hasData, data])

  // Config de cores e labels para linhas específicas
  const chartConfig = React.useMemo(() => {
    const cfg: ChartConfig = {
      visitors: { label: metricLabel },
      huawei: { label: 'HUAWEI', color: '#59EEDA' },
      '1hora': { label: '1HORA', color: '#83F3E8' },
      realme: { label: 'REALME', color: '#6FECE2' },
      outros: { label: 'OUTROS', color: '#A4F5EF' },
    }
    return cfg
  }, [metricLabel])

  const labelsMap = React.useMemo(() => {
    const m: Record<string, string> = {}
    for (const d of categories) {
      const key = slugify(d.line)
      m[key] = d.line
    }
    return m
  }, [categories])

  const chartData = React.useMemo(() => {
    return categories.map((d) => {
      const key = slugify(d.line)
      return { browser: key, visitors: d.value, fill: `var(--color-${key})` }
    })
  }, [categories])

  if (!hasData) {
    return (
      <Card className="flex flex-col">
        <CardHeader className="items-center pb-0">
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
        <CardContent className="flex items-center justify-center h-[250px]">
          <div className="text-sm text-muted-foreground">Sem dados no período</div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="flex flex-col">
      <CardHeader className="items-center pb-0">
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="flex-1 pb-0">
        <ChartContainer config={chartConfig} className="mx-auto max-h-[250px]">
          <BarChart accessibilityLayer data={chartData} layout="vertical" margin={{ left: 40 }} width={420} height={250}>
            <YAxis
              dataKey="browser"
              type="category"
              tickLine={false}
              tickMargin={10}
              axisLine={false}
              width={80}
              tickFormatter={(value, _index) => labelsMap[String(value)] ?? (chartConfig[value as keyof typeof chartConfig]?.label ?? String(value))}
            />
            <XAxis dataKey="visitors" type="number" hide />
            <ChartTooltip
              cursor={false}
              content={
                <ChartTooltipContent
                  labelFormatter={(label) => labelsMap[String(label)] ?? String(label)}
                  nameFormatter={() => metricLabel}
                  valueFormatter={(v) =>
                    valueType === 'currency'
                      ? Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                      : Number(v).toLocaleString('pt-BR')
                  }
                />
              }
            />
            <Bar dataKey="visitors" radius={5}>
              {chartData.map((d) => (
                <Cell key={d.browser} fill={d.fill as string} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}