import * as React from 'react'
import { Label, Pie, PieChart } from 'recharts'

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../ui/chart'
import type { ChartConfig } from '../ui/chart'

type Datum = { name: string; value: number }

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
  metricLabel?: string // texto abaixo do número no centro do donut
}

export function ChartPieDonutText({ data, title = 'Ranking de itens (quantidade)', description, metricLabel = 'Itens' }: Props) {
  const categories = React.useMemo(() => {
    // Limita para evitar excesso visual; mantém coerência com ranking atual
    return (Array.isArray(data) ? data : []).slice(0, 8)
  }, [data])

  // Destaque suave ao passar o mouse
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null)

  function hexToHsl(hex: string) {
    let h = hex.trim().replace('#', '')
    if (h.length === 3) h = h.split('').map((c) => c + c).join('')
    const r = parseInt(h.slice(0, 2), 16)
    const g = parseInt(h.slice(2, 4), 16)
    const b = parseInt(h.slice(4, 6), 16)
    const rn = r / 255, gn = g / 255, bn = b / 255
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
    let hue = 0
    const l = (max + min) / 2
    const d = max - min
    let s = 0
    if (d !== 0) {
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
      switch (max) {
        case rn:
          hue = (gn - bn) / d + (gn < bn ? 6 : 0)
          break
        case gn:
          hue = (bn - rn) / d + 2
          break
        default:
          hue = (rn - gn) / d + 4
          break
      }
      hue *= 60
    }
    return { h: hue, s: s * 100, l: l * 100 }
  }

  function makeMonochromePalette(baseHex: string, count: number) {
    const base = hexToHsl(baseHex)
    const minL = 35
    const maxL = 75
    if (count <= 1) return [`hsl(${Math.round(base.h)}, ${Math.round(base.s)}%, 55%)`]
    const shades = Array.from({ length: count }, (_, i) => minL + ((maxL - minL) * i) / (count - 1))
    return shades.map((L) => `hsl(${Math.round(base.h)}, ${Math.round(base.s)}%, ${Math.round(L)}%)`)
  }

  const labelsMap = React.useMemo(() => {
    const m: Record<string, string> = {}
    for (const d of categories) {
      const key = slugify(d.name)
      m[key] = d.name
    }
    return m
  }, [categories])

  // Config cria variáveis CSS --color-<slug> com paleta padrão do ChartContainer
  const chartConfig = React.useMemo(() => {
    const cfg: ChartConfig = {
      visitors: { label: metricLabel },
    }
    const palette = makeMonochromePalette('#46ECD5', categories.length)
    for (let idx = 0; idx < categories.length; idx++) {
      const d = categories[idx]
      const key = slugify(d.name)
      cfg[key] = { label: d.name, color: palette[idx] }
    }
    return cfg
  }, [categories, metricLabel])

  // Conforma à estrutura do exemplo: browser/visitors + fill com var(--color-<slug>)
  const chartData = React.useMemo(() => {
    return categories.map((d, idx) => {
      const key = slugify(d.name)
      return {
        browser: key,
        visitors: d.value,
        fill: `var(--color-${key})`,
        // aumenta suavemente a fatia ativa sem usar props não tipadas
        outerRadius: activeIndex === idx ? 108 : 100,
      }
    })
  }, [categories, activeIndex])

  const totalVisitors = React.useMemo(() => {
    const arr = Array.isArray(data) ? data : []
    return arr.reduce((acc, curr) => acc + (Number(curr.value) || 0), 0)
  }, [data])

  if (categories.length === 0) {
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
        <ChartContainer config={chartConfig} className="mx-auto aspect-square max-h-[250px]">
          <PieChart width={250} height={250}>
            <ChartTooltip
              cursor={false}
              content={
                <ChartTooltipContent
                  nameFormatter={(n) => labelsMap[String(n)] || String(n)}
                  valueFormatter={(v) => Number(v).toLocaleString('pt-BR')}
                />
              }
            />
            <Pie
              data={chartData}
              dataKey="visitors"
              nameKey="browser"
              innerRadius={75}
              paddingAngle={2}
              stroke="none"
              strokeWidth={0}
              onMouseEnter={(_, idx) => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
            >
              <Label
                content={({ viewBox }) => {
                  if (viewBox && 'cx' in viewBox && 'cy' in viewBox) {
                    return (
                      <text x={(viewBox as any).cx} y={(viewBox as any).cy} textAnchor="middle" dominantBaseline="middle">
                        <tspan x={(viewBox as any).cx} y={(viewBox as any).cy} className="fill-[hsl(var(--foreground))] text-2xl font-light">
                          {totalVisitors.toLocaleString('pt-BR')}
                        </tspan>
                        <tspan x={(viewBox as any).cx} y={((viewBox as any).cy || 0) + 18} className="fill-[hsl(var(--muted-foreground))] text-sm">
                          {metricLabel}
                        </tspan>
                      </text>
                    )
                  }
                  return null
                }}
              />
            </Pie>
          </PieChart>
        </ChartContainer>
      </CardContent>
      {/* Rodapé informativo removido conforme solicitado */}
    </Card>
  )
}