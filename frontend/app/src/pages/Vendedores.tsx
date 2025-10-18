import { useEffect, useMemo, useRef, useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card'
import { Calendar } from '../components/ui/calendar'
import type { DateRange } from 'react-day-picker'
import { supabase, hasSupabase } from '../lib/supabase'
import { AreaChartInteractive } from '../components/charts/AreaChartInteractive'
import { ChartPieDonutText } from '../components/charts/ChartPieDonutText'
import { cachedFetch, makeKey } from '../lib/cache'
import { getViewCache, setViewCache, makeViewKey } from '../lib/viewCache'

const ONE_HOUR = 60 * 60 * 1000
type Pedido = {
  id: string
  data_pedido?: string
  situacao?: string
  total_pedido?: number
  valor_frete?: number
  id_vendedor?: string
  nome_vendedor?: string
} & Record<string, any>

type Item = {
  pedido_id?: string
  codigo_produto?: string
  quantidade?: number
  valor_unitario?: number
  valor_total?: number
} & Record<string, any>

function normalizeName(name: string): string {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase()
}

const B2B_SELLER_NAMES = [
  'A G M GONCALVES LTDA',
  'B2BVEN - Reginaldo Fernandes',
  'Diego Giansante',
  'Du Haoling',
  'Gustavo Gomes',
  'KAULINO REPRESENTACOES LTDA',
  'RAI MARCOS BARBOSA CHAVES 06183894311',
  'Reginaldo Fernandes',
  'Vania Rodrigues',
  'Rafael Prestes',
  'B2BVEN- Alex da Silva Gouveia',
  'B2BGER - Ana Paula Hass',
  'B2BREP - KAULINO REPRESENTACOES LTDA',
  'Chang',
  'B2BVEN - Rafael Simões de Almeida',
  'B2BVEN - Pricisla Ercilia',
  'B2BVEN- Egídio de Oliveira Costa Aragão',
  'B2BREP - Claudinei Roberto Fonseca',
  'B2BVEN - Nathan Domingues',
  'B2BVEN - Taianny Gomes',
  'B2BREP - M F Veras Representante Comercial LTDA',
  'B2BGER - SILVIO DE PAIVA',
  'B2BREP - Vania Rodrigues',
]
const B2B_SET = new Set(B2B_SELLER_NAMES.map((n) => normalizeName(n)))
function isB2BName(name: string | undefined | null): boolean {
  const raw = String(name || '').trim()
  if (!raw) return false
  return B2B_SET.has(normalizeName(raw))
}

export default function VendedoresPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [itens, setItens] = useState<Item[]>([])
  const [ordersCount, setOrdersCount] = useState<number | null>(null)
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10)
  })
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10))
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const parse = (s: string) => { const [y,m,d] = s.split('-').map(Number); if(!y||!m||!d) return undefined; return new Date(y, m-1, d) }
    return { from: parse(startDate), to: parse(endDate) } as DateRange
  })
  const [calendarDropdownOpen, setCalendarDropdownOpen] = useState(false)
  const calendarDropdownRef = useRef<HTMLDivElement | null>(null)
  const [selectedStatusNames, setSelectedStatusNames] = useState<string[]>([])
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false)
  const statusDropdownRef = useRef<HTMLDivElement | null>(null)
  const [sellerTypeFilter, setSellerTypeFilter] = useState<'all' | 'b2b' | 'b2c'>('all')
  const [selectedSellerNames, setSelectedSellerNames] = useState<string[]>([])
  const [sellerDropdownOpen, setSellerDropdownOpen] = useState(false)
  const sellerDropdownRef = useRef<HTMLDivElement | null>(null)
  const loadTokenRef = useRef(0)

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      const t = e.target as Node
      if (calendarDropdownOpen && calendarDropdownRef.current && !calendarDropdownRef.current.contains(t)) setCalendarDropdownOpen(false)
      if (statusDropdownOpen && statusDropdownRef.current && !statusDropdownRef.current.contains(t)) setStatusDropdownOpen(false)
      if (sellerDropdownOpen && sellerDropdownRef.current && !sellerDropdownRef.current.contains(t)) setSellerDropdownOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [calendarDropdownOpen, statusDropdownOpen, sellerDropdownOpen])

  useEffect(() => {
    const token = ++loadTokenRef.current
    ;(async () => {
      setLoading(true); setError(null)
      try {
        if (hasSupabase && supabase) {
          const sb = supabase!
          // Contagem exata de pedidos no período (em cache)
          const countKey = makeKey('pedidos-count', { startDate, endDate })
          const exactCount = await cachedFetch<number>(countKey, ONE_HOUR, async () => {
            const { count, error } = await sb
              .from('pedidos')
              .select('id', { count: 'exact', head: true })
              .gte('data_pedido', startDate)
              .lte('data_pedido', endDate)
            if (error) throw new Error(error.message)
            return typeof count === 'number' ? count : 0
          })
          if (token !== loadTokenRef.current) return
          setOrdersCount(exactCount)

          // Paginação para obter TODOS os pedidos do período (em cache por página)
          const pageSize = 1000; let offset = 0; const pedidosArr: Pedido[] = []
          while (true) {
            const pageKey = makeKey('pedidos-page', { startDate, endDate, offset, pageSize })
            const batch = await cachedFetch<Pedido[]>(pageKey, ONE_HOUR, async () => {
              const { data, error } = await sb
                .from('pedidos')
                .select('id, data_pedido, situacao, total_pedido, valor_frete, id_vendedor, nome_vendedor')
                .gte('data_pedido', startDate)
                .lte('data_pedido', endDate)
                .range(offset, offset + pageSize - 1)
              if (error) throw new Error(error.message)
              return Array.isArray(data) ? (data as Pedido[]) : []
            })
            if (token !== loadTokenRef.current) return
            pedidosArr.push(...batch)
            if (batch.length < pageSize) break
            offset += pageSize
          }
          setPedidos(pedidosArr)

          // Hidrata itens a partir do cache de sessão antes da busca
          const viewKey = makeViewKey('vendedores-itens-view', {
            startDate,
            endDate,
            sellerTypeFilter,
            sellers: [...selectedSellerNames].map((n) => normalizeName(n)).sort(),
            statuses: [...selectedStatusNames].map((n) => normalizeName(n)).sort(),
          })
          const preItens = getViewCache<Item[]>(viewKey)
          if (preItens && preItens.length > 0) {
            setItens(preItens)
          }

          // Busca itens de todos os pedidos coletados (em chunks e cache)
          const pedidoIds = pedidosArr.map((p) => String(p.id).trim()).filter(Boolean)
          const chunk = (arr: string[], size: number) => arr.reduce<string[][]>((acc,_,i) => (i%size===0?acc.push(arr.slice(i,i+size)):acc, acc), [])
          const chunkSize = 250
          const idsChunks = chunk(pedidoIds, chunkSize)
          const CONCURRENCY = 4
          const itensAcc: Item[] = []
          let lastUpdateTime = performance.now()
          for (let i = 0; i < idsChunks.length; i += CONCURRENCY) {
            if (token !== loadTokenRef.current) return
            const group = idsChunks.slice(i, i + CONCURRENCY)
            const pages = await Promise.all(
              group.map(async (ch) => {
                try {
                  const itensKey = makeKey('pedido-itens-chunk', { ids: ch })
                  const itensData = await cachedFetch<Item[]>(itensKey, ONE_HOUR, async () => {
                    const { data, error } = await sb
                      .from('pedido_itens')
                      .select('pedido_id, codigo_produto, quantidade, valor_unitario, valor_total')
                      .in('pedido_id', ch)
                    if (error) throw new Error(error.message)
                    return Array.isArray(data) ? (data as Item[]) : []
                  })
                  return Array.isArray(itensData) ? itensData : []
                } catch {
                  return []
                }
              })
            )
            if (token !== loadTokenRef.current) return
            for (const page of pages) itensAcc.push(...page)
            const now = performance.now()
            const isLast = i + CONCURRENCY >= idsChunks.length
            if (isLast || now - lastUpdateTime > 300) {
              setItens([...itensAcc])
              lastUpdateTime = now
            }
          }
          setItens(itensAcc)
          setViewCache(viewKey, itensAcc)
        }
      } catch (err: any) {
        if (token !== loadTokenRef.current) return
        setError(String(err?.message || err) || 'Erro ao carregar dados')
      } finally {
        if (token === loadTokenRef.current) setLoading(false)
      }
    })()
  }, [startDate, endDate])

  useEffect(() => {
    const toISO = (d: Date) => d.toISOString().slice(0, 10)
    const parse = (s: string) => { const [y,m,d] = s.split('-').map(Number); if(!y||!m||!d) return undefined; return new Date(y, m-1, d) }
    const from = startDate ? parse(startDate) : undefined
    const to = endDate ? parse(endDate) : from
    setDateRange(from ? { from, to } : undefined)
  }, [startDate, endDate])

  const statusNamesAll = useMemo(() => {
    const seen = new Set<string>(); const arr: string[] = []
    for (const p of pedidos) { const s = String(p.situacao || '').trim(); const k = normalizeName(s); if (!k || seen.has(k)) continue; seen.add(k); arr.push(s) }
    return arr.sort((a,b) => a.localeCompare(b,'pt-BR'))
  }, [pedidos])

  const sellerNamesAll = useMemo(() => {
    const seen = new Set<string>(); const names: string[] = []
    for (const p of pedidos) {
      const sellerId = String(p.id_vendedor || '').trim()
      const rawName = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
      const sellerName = rawName || sellerId
      const key = normalizeName(sellerName)
      if (!key || seen.has(key)) continue
      seen.add(key)
      names.push(sellerName)
    }
    return names.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [pedidos])

  const pedidosFiltrados = useMemo(() => {
    const hasSeller = selectedSellerNames.length > 0
    const hasStatus = selectedStatusNames.length > 0
    const hasType = sellerTypeFilter !== 'all'
    const targetsSeller = new Set(selectedSellerNames.map((n) => normalizeName(n)))
    const targetsStatus = new Set(selectedStatusNames.map((n) => normalizeName(n)))
    return pedidos.filter((p) => {
      let okSeller = true
      if (hasSeller) {
        const sellerId = String(p.id_vendedor || '').trim()
        const rawName = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
        const sellerName = rawName || sellerId
        okSeller = targetsSeller.has(normalizeName(sellerName))
      }
      let okStatus = true
      if (hasStatus) { const s = String(p.situacao || '').trim(); okStatus = targetsStatus.has(normalizeName(s)) }
      let okType = true
      if (hasType) { const rawName = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''; const isB2B = isB2BName(rawName); okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B }
      return okSeller && okStatus && okType
    })
  }, [pedidos, selectedSellerNames, selectedStatusNames, sellerTypeFilter])

  const itensPorPedido = useMemo(() => {
    const map: Record<string, Item[]> = {}
    for (const it of itens) { const pid = String(it.pedido_id || '').trim(); if (!pid) continue; (map[pid] ||= []).push(it) }
    return map
  }, [itens])

  function valorPedido(p: Pedido): number {
    const diretoRaw = p.total_pedido
    const freteRaw = p.valor_frete
    const direto = typeof diretoRaw === 'number' ? diretoRaw : Number(diretoRaw) || 0
    const frete = typeof freteRaw === 'number' ? freteRaw : Number(freteRaw) || 0
    if (direto) return Math.max(0, direto - (frete || 0))
    const pid = String(p.id).trim(); const itensDoPedido = itensPorPedido[pid] || []
    return itensDoPedido.reduce((sum, it) => {
      const name = String(it.codigo_produto || '').toUpperCase()
      if (name.includes('FRETE')) return sum
      const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0
      const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
      return sum + (vt || q * vu)
    }, 0)
  }

  const totalFaturamento = useMemo(() => {
    if (!pedidosFiltrados.length) return 0
    return pedidosFiltrados.reduce((acc, p) => acc + valorPedido(p), 0)
  }, [pedidosFiltrados, itensPorPedido])

  const quantidadeItensVendidos = useMemo(() => {
    if (!pedidosFiltrados.length || !itens.length) return 0
    const ids = new Set(pedidosFiltrados.map((p) => String(p.id).trim()))
    let total = 0
    for (const it of itens) { const pid = String(it.pedido_id || '').trim(); if (!ids.has(pid)) continue; const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0; total += q }
    return total
  }, [pedidosFiltrados, itens])

  const vendedoresResumo = useMemo(() => {
    const source = pedidosFiltrados
    const stats: Record<string, { name: string; pedidos: number; itens: number; valor: number }> = {}
    for (const p of source) {
      const sellerName = String(p.nome_vendedor || '').trim() || String(p.id_vendedor || '').trim()
      const key = normalizeName(sellerName); if (!key) continue
      const pid = String(p.id).trim(); const itensDoPedido = itensPorPedido[pid] || []
      const v = valorPedido(p)
      const itensQuant = itensDoPedido.reduce((s, it) => s + (typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0), 0)
      const s = stats[key] || { name: sellerName, pedidos: 0, itens: 0, valor: 0 }
      s.pedidos += 1; s.itens += itensQuant; s.valor += v; stats[key] = s
    }
    const arr = Object.entries(stats).map(([sellerId, s]) => ({ sellerId, sellerName: s.name, pedidos: s.pedidos, itens: s.itens, valor: s.valor }))
    return arr.sort((a,b) => b.valor - a.valor)
  }, [pedidosFiltrados, itensPorPedido])

  const vendasPorVendedor = useMemo(() => vendedoresResumo.map((v) => ({ name: v.sellerName, value: v.valor })), [vendedoresResumo])
  const vendaDiaria = useMemo(() => {
    const map: Record<string, number> = {}
    for (const p of pedidosFiltrados) {
      const d = String(p.data_pedido || '').slice(0, 10)
      if (!d) continue
      map[d] = (map[d] || 0) + valorPedido(p)
    }
    return Object.entries(map)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, value]) => ({ date, value }))
  }, [pedidosFiltrados])
  const pieParticipacaoVendedores = useMemo(() => vendedoresResumo.map((v) => ({ name: v.sellerName, value: v.pedidos })), [vendedoresResumo])
  const sellerPos = useMemo(() => {
    if (selectedSellerNames.length !== 1) return null
    const keySel = normalizeName(selectedSellerNames[0])
    const idx = vendedoresResumo.findIndex((v) => normalizeName(v.sellerName) === keySel)
    if (idx === -1) return null
    return { index: idx, total: vendedoresResumo.length, name: vendedoresResumo[idx].sellerName }
  }, [selectedSellerNames, vendedoresResumo])
  const topProdutosDoVendedor = useMemo(() => {
    if (selectedSellerNames.length !== 1) return [] as { name: string; quantidade: number }[]
    const keySel = normalizeName(selectedSellerNames[0])
    const pedidoIds = pedidosFiltrados
      .filter((p) => {
        const sellerId = String(p.id_vendedor || '').trim()
        const rawName = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
        const sellerName = rawName || sellerId
        return normalizeName(sellerName) === keySel
      })
      .map((p) => String(p.id).trim())
      .filter(Boolean)
    const idSet = new Set(pedidoIds)
    const byProd: Record<string, { name: string; quantidade: number }> = {}
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim(); if (!pid || !idSet.has(pid)) continue
      const code = String(it.codigo_produto || '').trim().toUpperCase(); if (code.includes('FRETE')) continue
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
      const s = byProd[code] || { name: code, quantidade: 0 }
      s.quantidade += q; byProd[code] = s
    }
    return Object.values(byProd).sort((a, b) => b.quantidade - a.quantidade).slice(0, 5)
  }, [selectedSellerNames, pedidosFiltrados, itens])

  const [sellerPageSize, setSellerPageSize] = useState<number | 'all'>(5)
  const [sellerPageIndex, setSellerPageIndex] = useState<number>(0)
  const vendedoresResumoPage = useMemo(() => {
    if (sellerPageSize === 'all') return vendedoresResumo
    const size = typeof sellerPageSize === 'number' ? sellerPageSize : vendedoresResumo.length
    const start = sellerPageIndex * size
    return vendedoresResumo.slice(start, start + size)
  }, [vendedoresResumo, sellerPageSize, sellerPageIndex])
  useEffect(() => { setSellerPageIndex(0) }, [sellerPageSize, vendedoresResumo.length])

  const pedidosCountKpi = useMemo(() => {
    return (selectedStatusNames.length || sellerTypeFilter !== 'all') ? pedidosFiltrados.length : (ordersCount ?? pedidos.length)
  }, [selectedStatusNames, sellerTypeFilter, pedidosFiltrados.length, ordersCount, pedidos.length])

  return (
    <div className="p-6 space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Vendedores</h1>
        
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm">Período</label>
        <div className="relative" ref={calendarDropdownRef}>
          <button
            type="button"
            className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
            onClick={() => setCalendarDropdownOpen((v) => !v)}
          >
            {(() => {
              const fmt = (s: string) => {
                if (!s) return ''
                const [y, m, d] = s.split('-')
                return `${d}/${m}/${y}`
              }
              return `${fmt(startDate)} – ${fmt(endDate)}`
            })()}
          </button>
          {calendarDropdownOpen && (
            <div className="glass-popover calendar-theme absolute z-30 top-full left-0 mt-2 p-2">
              <Calendar
                mode="range"
                defaultMonth={dateRange?.from}
                selected={dateRange}
                onSelect={(range) => {
                  setDateRange(range as any)
                  const toISO = (d: Date) => d.toISOString().slice(0, 10)
                  const from = range?.from ? toISO(range.from) : ''
                  const to = range?.to ? toISO(range.to) : range?.from ? toISO(range.from) : ''
                  setStartDate(from)
                  setEndDate(to)
                  if (range?.from && range?.to) {
                    setCalendarDropdownOpen(false)
                  }
                }}
                numberOfMonths={2}
                className="rounded-lg"
              />
            </div>
          )}
        </div>
        <button
          type="button"
          className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
          onClick={() => {
            const d = new Date()
            const end = d.toISOString().slice(0, 10)
            d.setDate(d.getDate() - 30)
            const start = d.toISOString().slice(0, 10)
            setStartDate(start)
            setEndDate(end)
          }}
        >
          Últimos 30 dias
        </button>
        <div className="flex items-center gap-2">
          <label className="text-sm">Operação</label>
          <select
            className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
            value={sellerTypeFilter}
            onChange={(e) => setSellerTypeFilter(e.target.value as 'all' | 'b2b' | 'b2c')}
          >
            <option value="all">Todos</option>
            <option value="b2b">B2B</option>
            <option value="b2c">B2C</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm">Filtrar por situação</label>
          <div className="relative" ref={statusDropdownRef}>
            <button
              type="button"
              className="text-xs px-3 py-2 rounded-lg border border-white/40 bg-white/55 backdrop-blur-xl shadow-sm ring-1 ring-white/20 hover:bg-white/60 transition-colors"
              onClick={() => setStatusDropdownOpen((v) => !v)}
            >
              {selectedStatusNames.length > 0 ? `Selecionadas: ${selectedStatusNames.length}` : 'Selecionar situações'}
            </button>
            {statusDropdownOpen && (
              <div className="glass-popover absolute z-10 mt-2 p-2 max-h-64 overflow-auto">
                {statusNamesAll.map((name) => {
                  const checked = selectedStatusNames.some((n) => normalizeName(n) === normalizeName(name))
                  return (
                    <label key={name} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const isOn = e.target.checked
                          setSelectedStatusNames((prev) => (isOn ? [...prev, name] : prev.filter((n) => n !== name)))
                        }}
                      />
                      <span className="text-sm">{name}</span>
                    </label>
                  )
                })}
                {statusNamesAll.length === 0 && <div className="text-xs text-muted-foreground">Sem status no período</div>}
                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    className="glass-field text-xs px-2 py-1 rounded transition-colors"
                    onClick={() => setSelectedStatusNames(statusNamesAll)}
                  >
                    Selecionar todos
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="glass-field text-xs px-2 py-1 rounded transition-colors"
                      onClick={() => setSelectedStatusNames([])}
                    >
                      Limpar
                    </button>
                    <button
                      type="button"
                      className="glass-field text-xs px-2 py-1 rounded transition-colors"
                      onClick={() => setStatusDropdownOpen(false)}
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        <label className="text-sm">Vendedor</label>
        <div className="relative" ref={sellerDropdownRef}>
          <button
            type="button"
            className="text-xs px-3 py-2 rounded-lg border border-white/40 bg-white/55 backdrop-blur-xl shadow-sm ring-1 ring-white/20 hover:bg-white/60 transition-colors"
            onClick={() => setSellerDropdownOpen((v) => !v)}
          >
            {selectedSellerNames.length > 0 ? `Selecionados: ${selectedSellerNames.length}` : 'Selecionar vendedores'}
          </button>
          {sellerDropdownOpen && (
            <div className="glass-popover absolute z-10 mt-2 p-2 max-h-64 overflow-auto">
              {sellerNamesAll.map((name) => {
                const checked = selectedSellerNames.some((n) => normalizeName(n) === normalizeName(name))
                return (
                  <label key={name} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const isOn = e.target.checked
                        setSelectedSellerNames((prev) => (isOn ? [...prev, name] : prev.filter((n) => n !== name)))
                      }}
                    />
                    <span className="text-sm">{name}</span>
                  </label>
                )
              })}
              {sellerNamesAll.length === 0 && <div className="text-xs text-muted-foreground">Sem vendedores no período</div>}
              <div className="flex items-center justify-between gap-2 pt-2">
                <button type="button" className="glass-field text-xs px-2 py-1 rounded transition-colors" onClick={() => setSelectedSellerNames(sellerNamesAll)}>Selecionar todos</button>
                <div className="flex items-center gap-2">
                  <button type="button" className="glass-field text-xs px-2 py-1 rounded transition-colors" onClick={() => setSelectedSellerNames([])}>Limpar</button>
                  <button type="button" className="glass-field text-xs px-2 py-1 rounded transition-colors" onClick={() => setSellerDropdownOpen(false)}>Fechar</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle>Faturamento total</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalFaturamento.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
            
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Quantidade de pedidos</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(pedidosCountKpi || 0).toLocaleString('pt-BR')}</div>
            <div className="text-xs text-muted-foreground">Total de pedidos no período</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Itens vendidos</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{quantidadeItensVendidos.toLocaleString('pt-BR')}</div>
            <div className="text-xs text-muted-foreground">Quantidade somada de itens no período</div>
          </CardContent>
        </Card>
      </section>

      <section className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Vendas diárias</CardTitle>
          </CardHeader>
          <CardContent>
            <AreaChartInteractive data={vendaDiaria} />
          </CardContent>
        </Card>
        <ChartPieDonutText
          data={pieParticipacaoVendedores}
          title="Participação por vendedor (quantitativo)"
          description="Contagem de pedidos no período"
          metricLabel="Pedidos"
        />
      </section>

      <section className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Top 5 vendedores (valor vendido)</CardTitle>
          </CardHeader>
          <CardContent>
            {vendasPorVendedor.length === 0 ? (
              <div className="text-sm text-muted-foreground">Sem dados no período</div>
            ) : (
              <>
                {sellerPos && (
                  <div className="mb-2 text-xs">Posição de {sellerPos.name}: #{sellerPos.index + 1} de {sellerPos.total}</div>
                )}
                <ul className="space-y-2">
                {vendasPorVendedor.slice(0, 5).map((d, idx) => {
                  const podium = [
                    { icon: '🥇', label: 'Campeão', color: 'from-amber-300 to-yellow-200' },
                    { icon: '🥈', label: 'Vice-campeão', color: 'from-zinc-300 to-gray-200' },
                    { icon: '🥉', label: '3º no pódio', color: 'from-orange-300 to-amber-200' },
                  ]
                  const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                  const isPodium = idx < 3
                  return (
                    <li key={d.name} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl border border-white/30 bg-[hsl(var(--card)/0.50)] backdrop-blur-xl ring-1 ring-white/20 shadow-sm px-3 py-2">
                      {isPodium ? (
                        <span className={`grid place-items-center h-8 w-8 rounded-full bg-gradient-to-br ${podium[idx].color}`}>{podium[idx].icon}</span>
                      ) : (
                        <span className="grid place-items-center h-8 w-8 rounded-full border border-white/30 bg-white/40 text-xs font-bold">{idx + 1}</span>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium">{d.name}</span>
                          {isPodium && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/30 bg-white/40 text-muted-foreground">{podium[idx].label}</span>
                          )}
                        </div>
                      </div>
                      <span className="font-semibold text-right">{fmt(d.value)}</span>
                    </li>
                  )
                })}
              </ul>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Top produtos do vendedor filtrado (quantidade)</CardTitle>
          </CardHeader>
          <CardContent>
            {selectedSellerNames.length !== 1 ? (
              <div className="text-sm text-muted-foreground">Selecione um vendedor para ver o ranking</div>
            ) : topProdutosDoVendedor.length === 0 ? (
              <div className="text-sm text-muted-foreground">Sem dados no período</div>
            ) : (
              <ul className="space-y-2">
                {[...topProdutosDoVendedor]
                  .sort((a, b) => b.quantidade - a.quantidade)
                  .slice(0, 5)
                  .map((d, idx) => {
                    const podium = [
                      { icon: '🥇', label: 'Campeão', color: 'from-amber-300 to-yellow-200' },
                      { icon: '🥈', label: 'Vice-campeão', color: 'from-zinc-300 to-gray-200' },
                      { icon: '🥉', label: '3º no pódio', color: 'from-orange-300 to-amber-200' },
                    ]
                    const fmtQtd = (v: number) => v.toLocaleString('pt-BR')
                    const isPodium = idx < 3
                    return (
                      <li key={`${d.name}-${idx}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl border border-white/30 bg-[hsl(var(--card)/0.50)] backdrop-blur-xl ring-1 ring-white/20 shadow-sm px-3 py-2">
                        {isPodium ? (
                          <span className={`grid place-items-center h-8 w-8 rounded-full bg-gradient-to-br ${podium[idx].color}`}>{podium[idx].icon}</span>
                        ) : (
                          <span className="grid place-items-center h-8 w-8 rounded-full border border-white/30 bg-white/40 text-xs font-bold">{idx + 1}</span>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium">{d.name}</span>
                            {isPodium && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/30 bg-white/40 text-muted-foreground">{podium[idx].label}</span>
                            )}
                          </div>
                        </div>
                        <span className="font-semibold text-right">{fmtQtd(d.quantidade)}</span>
                      </li>
                    )
                  })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="mt-4">
        <Card>
          <CardHeader><CardTitle>Resumo por vendedor</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto mt-2">
              <div className="w-full" style={{ minHeight: sellerPageSize === 'all' ? undefined : `${(Number(sellerPageSize) || 5) * 44 + 40}px` }}>
                <table className="w-full caption-bottom text-sm table-fixed">
                  <thead>
                    <tr className="border-b">
                      <th className="h-10 px-2 text-left w-[40%]">Vendedor</th>
                      <th className="h-10 px-2 text-right w-[15%]">Pedidos</th>
                      <th className="h-10 px-2 text-right w-[15%]">Itens</th>
                      <th className="h-10 px-2 text-right w-[30%]">Valor vendido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendedoresResumoPage.map((row) => (
                      <tr key={row.sellerId} className="border-b">
                        <td className="p-2 align-middle w-[40%]">{row.sellerName}</td>
                        <td className="p-2 align-middle text-right w-[15%]">{row.pedidos}</td>
                        <td className="p-2 align-middle text-right w-[15%]">{row.itens.toLocaleString('pt-BR')}</td>
                        <td className="p-2 align-middle text-right w-[30%]">{row.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                      </tr>
                    ))}
                    {vendedoresResumo.length === 0 && (
                      <tr><td className="p-2" colSpan={4}>Sem dados no período</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="mt-2">
                <div className="flex items-center justify-between rounded-xl border border-white/30 bg-[hsl(var(--card)/0.50)] backdrop-blur-xl ring-1 ring-white/20 shadow-sm px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs">Mostrar</span>
                    <select className="text-xs px-2 py-1 rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner" value={sellerPageSize === 'all' ? 'all' : String(sellerPageSize)} onChange={(e) => { const v = e.target.value; setSellerPageSize(v === 'all' ? 'all' : Number(v)) }}>
                      <option value="5">5</option>
                      <option value="10">10</option>
                      <option value="20">20</option>
                      <option value="all">Todos</option>
                    </select>
                  </div>
                  {sellerPageSize !== 'all' && (
                    <div className="flex items-center gap-1">
                      {(() => {
                        const size = typeof sellerPageSize === 'number' ? sellerPageSize : vendedoresResumo.length
                        const totalPages = Math.max(1, Math.ceil(vendedoresResumo.length / size))
                        const canPrev = sellerPageIndex > 0
                        const canNext = sellerPageIndex + 1 < totalPages
                        return (
                          <>
                            <button type="button" className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)]" disabled={!canPrev} aria-label="Primeira página" onClick={() => setSellerPageIndex(0)}>«</button>
                            <button type="button" className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)]" disabled={!canPrev} aria-label="Página anterior" onClick={() => setSellerPageIndex((p) => Math.max(0, p - 1))}>‹</button>
                            <span className="text-xs text-muted-foreground mx-2">Página {sellerPageIndex + 1} de {totalPages}</span>
                            <button type="button" className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)]" disabled={!canNext} aria-label="Próxima página" onClick={() => setSellerPageIndex((p) => Math.min(totalPages - 1, p + 1))}>›</button>
                            <button type="button" className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)]" disabled={!canNext} aria-label="Última página" onClick={() => setSellerPageIndex(totalPages - 1)}>»</button>
                          </>
                        )
                      })()}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {error && <div className="text-sm text-red-600">Erro ao carregar dados: {error}</div>}
    </div>
  )
}