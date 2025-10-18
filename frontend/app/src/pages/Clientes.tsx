import { useEffect, useMemo, useRef, useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card'

import { Calendar } from '../components/ui/calendar'
import type { DateRange } from 'react-day-picker'
import { supabase, hasSupabase } from '../lib/supabase'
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
  total_produtos?: number
  id_vendedor?: string
  nome_vendedor?: string
  cpf_cnpj_cliente?: string

} & Record<string, any>

type Item = {
  pedido_id?: string
  codigo_produto?: string
  quantidade?: number
  valor_unitario?: number
  valor_total?: number
} & Record<string, any>

type Produto = { codigo: string; descricao?: string }

function normalizeName(name: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s*[-–—]\s*/g, '-')
    .replace(/^[a-z0-9]*\d[a-z0-9]*-/, '')
    .replace(/\s+/g, ' ')
}

// Operação B2B/B2C (lista igual às páginas Geral/Produto)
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
  const key = normalizeName(String(name || ''))
  return key ? B2B_SET.has(key) : false
}

export default function ClientesPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Período padrão: últimos 30 dias
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  })
  const [endDate, setEndDate] = useState<string>(() => {
    const d = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  })
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined)
  const calendarDropdownRef = useRef<HTMLDivElement>(null)
  const [calendarDropdownOpen, setCalendarDropdownOpen] = useState(false)

  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [itens, setItens] = useState<Item[]>([])
  const [produtosMap, setProdutosMap] = useState<Record<string, string>>({})
  // mapas para cruzamento de nomes
  const [vendedoresMap, setVendedoresMap] = useState<Record<string, string>>({})
  const [clientesMap, setClientesMap] = useState<Record<string, string>>({})
  const [ordersCount, setOrdersCount] = useState<number | null>(null)

  const [selectedClientNames, setSelectedClientNames] = useState<string[]>([])
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false)
  const clientDropdownRef = useRef<HTMLDivElement>(null)
  const loadTokenRef = useRef(0)
  const loadDebounceRef = useRef<number | null>(null)
  const dataCacheRef = useRef<{ produtosMap?: Record<string, string>; vendedoresMap?: Record<string, string>; clientesMap?: Record<string, string> } | null>(null)

  // Filtro de Operação (Todos/B2B/B2C)
  const [sellerTypeFilter, setSellerTypeFilter] = useState<'all' | 'b2b' | 'b2c'>('all')

  useEffect(() => {
    if (loadDebounceRef.current) {
      clearTimeout(loadDebounceRef.current)
    }
    loadDebounceRef.current = window.setTimeout(() => {
      const token = ++loadTokenRef.current
      ;(async () => {
        setLoading(true)
        setError(null)
        try {
          if (hasSupabase && supabase) {
            const sb = supabase!
            // Contagem exata de pedidos no período (sem aplicar filtro de operação)
            const countKey = makeKey('pedidos-count', { startDate, endDate })
            const exactCount = await cachedFetch<number>(countKey, ONE_HOUR, async () => {
              let q = sb.from('pedidos').select('id', { count: 'exact', head: true })
              q = q.gte('data_pedido', startDate).lte('data_pedido', endDate)
              const { count, error } = await q
              if (error) throw new Error(error.message)
              return typeof count === 'number' ? count : 0
            })
            if (token !== loadTokenRef.current) return
            setOrdersCount(exactCount)

            // Busca paginada de pedidos no período
            const pageSize = 1000
            let offset = 0
            const pedidosArr: Pedido[] = []
            while (true) {
              const pageKey = makeKey('pedidos-page', { startDate, endDate, offset, pageSize })
              const batch = await cachedFetch<Pedido[]>(pageKey, ONE_HOUR, async () => {
                const { data, error } = await sb
                  .from('pedidos')
                  .select('id, data_pedido, situacao, total_pedido, valor_frete, total_produtos, id_vendedor, nome_vendedor, cpf_cnpj_cliente')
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

            // Mapa de vendedores (cache de 1 hora)
            const vendedoresKey = 'vendedores-all'
            const vmap = await cachedFetch<Record<string, string>>(vendedoresKey, ONE_HOUR, async () => {
              const { data, error } = await sb
                .from('vendedores')
                .select('id_vendedor, nome_vendedor')
                .limit(5000)
              if (error) throw new Error(error.message)
              const tmp: Record<string, string> = {}
              for (const v of (data as any[] | null) ?? []) {
                const id = String(v?.id_vendedor || '').trim()
                if (id) tmp[id] = (v?.nome_vendedor || id).trim()
              }
              return tmp
            })
            setVendedoresMap(vmap)

            // Mapa de clientes (tenta tabela clientes; cai para nomes de pedidos)
            let clientesMapCached = dataCacheRef.current?.clientesMap
            if (!clientesMapCached) {
              clientesMapCached = {}
              try {
                const { data: clientesData, error: clientesError } = await sb
                  .from('clientes')
                  .select('cpf_cnpj, nome, nome_fantasia')
                  .limit(5000)
                if (clientesError) throw new Error(clientesError.message)
                if (token !== loadTokenRef.current) return
                for (const c of (clientesData as any[] | null) ?? []) {
                  const id = String(c?.cpf_cnpj || '').trim()
                  if (id) clientesMapCached[id] = String(c?.nome || c?.nome_fantasia || id).trim()
                }
                // Preenche lacunas com nomes vindos dos pedidos quando disponíveis
                for (const p of pedidosArr) {
                  const id = String(p.cpf_cnpj_cliente || '').trim()
                  if (id && !clientesMapCached[id]) clientesMapCached[id] = id
                }
              } catch {
                // se tabela não existir, usa nomes vindos dos pedidos
                for (const p of pedidosArr) {
                  const id = String(p.cpf_cnpj_cliente || '').trim()
                  if (id) clientesMapCached[id] = id
                }
              }
              dataCacheRef.current = { ...(dataCacheRef.current || {}), clientesMap: clientesMapCached }
            }
            setClientesMap(clientesMapCached || {})

            // Guarda todos pedidos (sem pré-filtro de operação)
            setPedidos(pedidosArr)

            // Ids de pedidos para busca de itens (restringe quando houver filtros ativos)
            const hasTypeFilter = sellerTypeFilter !== 'all'
            const hasClientFilter = selectedClientNames.length > 0
            const targets = new Set(selectedClientNames.map((n) => normalizeName(n)))

            const pedidoIds = pedidosArr.map((p) => String(p.id).trim()).filter(Boolean)
            let idsForItems = pedidoIds
            if (hasTypeFilter || hasClientFilter) {
              idsForItems = pedidosArr.filter((p) => {
                let okClient = true
                if (hasClientFilter) {
                  const id = String(p.cpf_cnpj_cliente || '').trim()
                  const fromMap = id ? (clientesMapCached || {})[id] || '' : ''
                  const raw = String(fromMap || id || '')
                  okClient = targets.has(normalizeName(raw))
                }
                let okType = true
                if (hasTypeFilter) {
                  const sellerId = String(p.id_vendedor || '').trim()
                  const rawNameFromPedido = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
                  const sellerName = (vmap || {})[sellerId] || rawNameFromPedido || sellerId
                  const isB2B = isB2BName(sellerName)
                  okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B
                }
                return okClient && okType
              }).map((p) => String(p.id).trim()).filter(Boolean)
            }

            // Hidrata itens a partir do cache de sessão antes da busca
            const viewKey = makeViewKey('clientes-itens-view', {
              startDate,
              endDate,
              sellerTypeFilter,
              clients: [...selectedClientNames].map((n) => normalizeName(n)).sort(),
            })
            const preItens = getViewCache<Item[]>(viewKey)
            if (preItens && preItens.length > 0) {
              setItens(preItens)
            }

            // Busca itens para os pedidos escolhidos
            if (idsForItems.length > 0) {
              const allItems: Item[] = []
              const chunkSize = 250
              const CONCURRENCY = 4
              const chunks: string[][] = []
              for (let i = 0; i < idsForItems.length; i += chunkSize) {
                chunks.push(idsForItems.slice(i, i + chunkSize))
              }
              let lastUpdateTime = performance.now()
              for (let i = 0; i < chunks.length; i += CONCURRENCY) {
                if (token !== loadTokenRef.current) return
                const group = chunks.slice(i, i + CONCURRENCY)
                const pages = await Promise.all(
                  group.map(async (chunk) => {
                    try {
                      const itemsKey = makeKey('pedido-itens-chunk', { ids: chunk })
                      const itemsPage = await cachedFetch<Item[]>(itemsKey, ONE_HOUR, async () => {
                        const { data, error } = await sb
                          .from('pedido_itens')
                          .select('pedido_id, codigo_produto, quantidade, valor_unitario, valor_total')
                          .in('pedido_id', chunk)
                        if (error) throw new Error(error.message)
                        return Array.isArray(data) ? (data as Item[]) : []
                      })
                      return Array.isArray(itemsPage) ? itemsPage : []
                    } catch {
                      return []
                    }
                  })
                )
                if (token !== loadTokenRef.current) return
                for (const page of pages) allItems.push(...page)
                const now = performance.now()
                const isLast = i + CONCURRENCY >= chunks.length
                if (isLast || now - lastUpdateTime > 300) {
                  setItens([...allItems])
                  lastUpdateTime = now
                }
              }
              setItens(allItems)
              setViewCache(viewKey, allItems)
            } else {
              setItens([])
              setViewCache(viewKey, [])
            }

            // Mapa de produtos com cache por sessão
            let produtosMapCached = dataCacheRef.current?.produtosMap
            if (!produtosMapCached) {
              const { data: produtosData, error: produtosError } = await sb
                .from('produtos')
                .select('codigo, descricao, ean')
                .limit(5000)
              if (produtosError) throw new Error(produtosError.message)
              if (token !== loadTokenRef.current) return
              const pmap: Record<string, string> = {}
              for (const p of (produtosData as any[] | null) ?? []) {
                if (p?.codigo) pmap[p.codigo] = p.descricao || p.codigo
              }
              produtosMapCached = pmap
              dataCacheRef.current = { ...(dataCacheRef.current || {}), produtosMap: produtosMapCached }
            }
            setProdutosMap(produtosMapCached || {})
          }
          setLoading(false)
        } catch (err: any) {
          if (token !== loadTokenRef.current) return
          setError(err?.message || 'Erro ao carregar dados')
          setLoading(false)
        }
      })()
    }, 250)
    return () => {
      if (loadDebounceRef.current) {
        clearTimeout(loadDebounceRef.current)
        loadDebounceRef.current = null
      }
    }
  }, [startDate, endDate, sellerTypeFilter])

  // Sincroniza seleção do calendário com startDate/endDate
  useEffect(() => {
    const parse = (s: string) => {
      const [y, m, d] = s.split('-').map((n) => Number(n))
      if (!y || !m || !d) return undefined
      return new Date(y, m - 1, d)
    }
    const from = startDate ? parse(startDate) : undefined
    const to = endDate ? parse(endDate) : from
    setDateRange(from ? { from, to } : undefined)
  }, [startDate, endDate])

  const itensPorPedido = useMemo(() => {
    const map: Record<string, Item[]> = {}
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim()
      if (!pid) continue
      ;(map[pid] ||= []).push(it)
    }
    return map
  }, [itens])

  // Lista de clientes disponíveis por período (usando mapa de clientes quando possível)
  const clienteNamesAll = useMemo(() => {
    const seen = new Set<string>()
    const names: string[] = []
    for (const p of pedidos) {
      const id = String(p.cpf_cnpj_cliente || '').trim()
      const fromMap = id ? (clientesMap[id] || '') : ''
      const rawName = String(fromMap || id || '').trim()
      const key = normalizeName(rawName)
      if (!key || seen.has(key)) continue
      seen.add(key)
      names.push(rawName)
    }
    return names.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [pedidos, clientesMap])

  // Filtra pedidos pelos clientes selecionados + Operação
  const pedidosFiltrados = useMemo(() => {
    const hasClientFilter = selectedClientNames.length > 0
    const hasTypeFilter = sellerTypeFilter !== 'all'
    const targets = new Set(selectedClientNames.map((n) => normalizeName(n)))
    return pedidos.filter((p) => {
      // cliente
      let okClient = true
      if (hasClientFilter) {
        const id = String(p.cpf_cnpj_cliente || '').trim()
        const fromMap = id ? (clientesMap[id] || '') : ''
        const raw = String(fromMap || id || '')
        okClient = targets.has(normalizeName(raw))
      }
      // operação
      let okType = true
      if (hasTypeFilter) {
        const sellerId = String(p.id_vendedor || '').trim()
        const rawNameFromPedido = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
        const sellerName = vendedoresMap[sellerId] || rawNameFromPedido || sellerId
        const isB2B = isB2BName(sellerName)
        okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B
      }
      return okClient && okType
    })
  }, [pedidos, selectedClientNames, clientesMap, sellerTypeFilter, vendedoresMap])

  const pedidoIdsFiltrados = useMemo(() => {
    return new Set(
      pedidosFiltrados.map((p) => String(p.id || '').trim()).filter(Boolean)
    )
  }, [pedidosFiltrados])

  // Valor do pedido sem frete, usando direto ou via itens
  function valorPedido(p: Pedido): number {
    const diretoRaw = p.total_pedido as number | undefined
    const direto = typeof diretoRaw === 'number' ? diretoRaw : Number(diretoRaw) || 0
    const freteRaw = p.valor_frete
    const frete = typeof freteRaw === 'number' ? freteRaw : Number(freteRaw) || 0
    if (direto) return Math.max(0, direto - (frete || 0))
    const pid = String(p.id || '').trim()
    const itensDoPedido = itensPorPedido[pid] || []
    return itensDoPedido.reduce((sum, it) => {
      const code = String(it.codigo_produto || '')
      const name = String(produtosMap[code] || code).toUpperCase()
      if (name.includes('FRETE')) return sum
      const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0
      const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
      return sum + (vt || q * vu)
    }, 0)
  }

  const totalFaturamento = useMemo(() => {
    return pedidosFiltrados.reduce((acc, p) => acc + valorPedido(p), 0)
  }, [pedidosFiltrados])

  const quantidadeItensVendidos = useMemo(() => {
    if (!itens.length || pedidoIdsFiltrados.size === 0) return 0
    let total = 0
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim()
      if (pid && pedidoIdsFiltrados.has(pid)) {
        const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
        total += q
      }
    }
    return total
  }, [itens, pedidoIdsFiltrados])

  // Ranking por cliente (valor) usando mapa de clientes
  const rankClientes = useMemo(() => {
    const stats: Record<string, { name: string; valor: number }> = {}
    for (const p of pedidosFiltrados) {
      const id = String(p.cpf_cnpj_cliente || '').trim()
      const fromMap = id ? (clientesMap[id] || '') : ''
      const rawName = String(fromMap || id || 'Sem cliente').trim() || 'Sem cliente'
      const key = normalizeName(rawName) || 'sem-cliente'
      const s = stats[key] || { name: rawName, valor: 0 }
      s.valor += valorPedido(p)
      stats[key] = s
    }
    const arr = Object.values(stats)
      .map((s) => ({ name: s.name, value: s.valor }))
      .sort((a, b) => b.value - a.value)
    return arr
  }, [pedidosFiltrados, clientesMap])

  // Resumo tabular por cliente (usando mapa de clientes)
  const clientesResumo = useMemo(() => {
    const stats: Record<string, { name: string; pedidosSet: Set<string>; itens: number; valor: number }> = {}
    for (const p of pedidosFiltrados) {
      const id = String(p.cpf_cnpj_cliente || '').trim()
      const fromMap = id ? (clientesMap[id] || '') : ''
      const rawName = String(fromMap || id || 'Sem cliente').trim() || 'Sem cliente'
      const key = normalizeName(rawName) || 'sem-cliente'
      const pid = String(p.id || '').trim()
      const itensDoPedido = itensPorPedido[pid] || []
      const itensQuant = itensDoPedido.reduce((sum, it) => {
        const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
        return sum + q
      }, 0)
      const s = stats[key] || { name: rawName, pedidosSet: new Set<string>(), itens: 0, valor: 0 }
      if (pid) s.pedidosSet.add(pid)
      s.itens += itensQuant
      s.valor += valorPedido(p)
      stats[key] = s
    }
    return Object.entries(stats)
      .map(([idKey, s]) => ({ id: idKey, clienteName: s.name, pedidos: s.pedidosSet.size, itens: s.itens, valor: s.valor }))
      .sort((a, b) => b.valor - a.valor)
  }, [pedidosFiltrados, itensPorPedido, clientesMap])

  // Página simples sem paginação avançada por enquanto
  const [clientPageSize, setClientPageSize] = useState<number | 'all'>(5)
const [clientPageIndex, setClientPageIndex] = useState<number>(0)

const clientesResumoPage = useMemo(() => {
  if (clientPageSize === 'all') return clientesResumo
  const size = typeof clientPageSize === 'number' ? clientPageSize : clientesResumo.length
  const start = clientPageIndex * size
  return clientesResumo.slice(start, start + size)
}, [clientesResumo, clientPageSize, clientPageIndex])

useEffect(() => {
  setClientPageIndex(0)
}, [clientPageSize, clientesResumo.length])

  // Fechar dropdown ao clicar fora
  useEffect(() => {
    function onClickOutside(ev: MouseEvent) {
      if (!clientDropdownOpen) return
      const el = clientDropdownRef.current
      if (el && ev.target instanceof Node && !el.contains(ev.target)) {
        setClientDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [clientDropdownOpen])

  return (
    <div className="p-6 space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Clientes</h1>
        
      </header>

      {/* Filtro de período com calendário de intervalo (igual à página Geral) */}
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
                  setDateRange(range)
                  const toISO = (d: Date) => {
                    const y = d.getFullYear()
                    const m = String(d.getMonth() + 1).padStart(2, '0')
                    const day = String(d.getDate()).padStart(2, '0')
                    return `${y}-${m}-${day}`
                  }
                  const from = range?.from
                  const to = range?.to || range?.from
                  if (from) setStartDate(toISO(from))
                  if (to) setEndDate(toISO(to))
                  if (range?.from && range?.to) {
                    setCalendarDropdownOpen(false)
                  }
                }}
              />
            </div>
          )}
        </div>
        <button
          type="button"
          className="glass-field text-xs px-2 py-2 rounded-lg transition-colors"
          onClick={() => {
            const now = new Date()
            const d30 = new Date(now)
            d30.setDate(d30.getDate() - 30)
            const fmt = (d: Date) => {
              const y = d.getFullYear()
              const m = String(d.getMonth() + 1).padStart(2, '0')
              const day = String(d.getDate()).padStart(2, '0')
              return `${y}-${m}-${day}`
            }
            setStartDate(fmt(d30))
            setEndDate(fmt(now))
          }}
        >
          Últimos 30 dias
        </button>

        {/* Operação e clientes no topo, como Vendedores */}
        <div className="flex items-center gap-2">
          <label className="text-sm">Operação</label>
          <select
            className="glass-field text-xs px-2 py-2 rounded-lg transition-colors"
            value={sellerTypeFilter}
            onChange={(e) => setSellerTypeFilter(e.target.value as 'all' | 'b2b' | 'b2c')}
          >
            <option value="all">Todos</option>
            <option value="b2b">B2B</option>
            <option value="b2c">B2C</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-sm">Filtrar por clientes</label>
          <div className="relative" ref={clientDropdownRef}>
            <button
              type="button"
              className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
              onClick={() => setClientDropdownOpen((v) => !v)}
            >
              {selectedClientNames.length > 0 ? `Selecionar clientes (${selectedClientNames.length})` : 'Selecionar clientes'}
            </button>
            {clientDropdownOpen && (
              <div className="glass-popover absolute z-30 top-full left-0 mt-2 p-2 w-64 max-h-64 overflow-y-auto">
                {clienteNamesAll.map((name) => {
                  const checked = selectedClientNames.some((n) => normalizeName(n) === normalizeName(name))
                  return (
                    <label key={name} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const isOn = e.target.checked
                          setSelectedClientNames((prev) => {
                            if (isOn) return [...prev, name]
                            return prev.filter((n) => n !== name)
                          })
                        }}
                      />
                      <span className="text-sm">{name}</span>
                    </label>
                  )
                })}
                {clienteNamesAll.length === 0 && (
                  <div className="text-xs text-muted-foreground">Sem clientes no período</div>
                )}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    className="glass-field text-xs px-2 py-1 rounded transition-colors"
                    onClick={() => setSelectedClientNames([])}
                  >
                    Limpar
                  </button>
                  <button
                    type="button"
                    className="glass-field text-xs px-2 py-1 rounded transition-colors"
                    onClick={() => setClientDropdownOpen(false)}
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cards simples com KPIs principais */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Faturamento total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalFaturamento.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
            
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quantidade de pedidos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(selectedClientNames.length > 0 || sellerTypeFilter !== 'all' ? pedidosFiltrados.length : (ordersCount ?? pedidos.length)).toLocaleString('pt-BR')}</div>
            <div className="text-xs text-muted-foreground">Total de pedidos no período</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Itens vendidos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{quantidadeItensVendidos.toLocaleString('pt-BR')}</div>
            <div className="text-xs text-muted-foreground">Quantidade somada de itens no período</div>
          </CardContent>
        </Card>
      </section>

      {/* Ranking principal + Pie chart Top 3 */}
      <section className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Ranking de clientes (valor comprado)</CardTitle>
          </CardHeader>
          <CardContent>
            {(() => {
              const top = rankClientes.slice(0, 5)
              const podium = [
                { icon: '🥇', label: 'Campeão', color: 'from-amber-300 to-yellow-200' },
                { icon: '🥈', label: 'Vice-campeão', color: 'from-zinc-300 to-gray-200' },
                { icon: '🥉', label: '3º no pódio', color: 'from-orange-300 to-amber-200' },
              ]
              const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
              return (
                <ol className="space-y-2">
                  {top.map((d, idx) => {
                    const p = podium[idx] || { icon: String(idx + 1), label: `${idx + 1}º`, color: 'from-blue-200 to-indigo-200' }
                    return (
                      <li key={d.name} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl border border-white/30 bg-[hsl(var(--card)/0.50)] backdrop-blur-xl ring-1 ring-white/20 shadow-sm px-3 py-2">
                        <span className={`grid place-items-center h-8 w-8 rounded-full bg-gradient-to-br ${p.color}`}>{p.icon}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium">{d.name}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full border border-white/30 bg-white/40 text-muted-foreground">{p.label}</span>
                          </div>
                        </div>
                        <span className="font-semibold text-right">{fmt(d.value)}</span>
                      </li>
                    )
                  })}
                  {top.length === 0 && <div className="text-xs text-muted-foreground">Sem dados no período</div>}
                </ol>
              )
            })()}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top 3 clientes (valor)</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartPieDonutText
              title="Top 3 clientes"
              description="Base no período e filtros"
              metricLabel="Valor"
              data={rankClientes.slice(0, 3)}
            />
          </CardContent>
        </Card>
      </section>

      {/* Tabela por cliente com seletor de filtro */}
      <section>
        <Card>
          <CardHeader>
            <CardTitle>Vendas por cliente</CardTitle>
          </CardHeader>
          <CardContent>


            <div className="overflow-x-auto mt-2">
              <div
                className="w-full"
                style={{ minHeight: clientPageSize === 'all' ? undefined : `${(Number(clientPageSize) || 5) * 44 + 40}px` }}
              >
              <table className="w-full caption-bottom text-sm table-fixed">
                <thead>
                  <tr className="border-b">
                    <th className="h-10 px-2 text-left w-[40%]">Cliente</th>
                    <th className="h-10 px-2 text-right w-[15%]">Pedidos</th>
                    <th className="h-10 px-2 text-right w-[15%]">Itens</th>
                    <th className="h-10 px-2 text-right w-[30%]">Valor comprado</th>
                  </tr>
                </thead>
                <tbody>
                  {clientesResumoPage.map((row) => (
                    <tr key={row.id} className="border-b">
                      <td className="p-2 align-middle w-[40%]">{row.clienteName}</td>
                      <td className="p-2 align-middle text-right w-[15%]">{row.pedidos}</td>
                      <td className="p-2 align-middle text-right w-[15%]">{row.itens.toLocaleString('pt-BR')}</td>
                      <td className="p-2 align-middle text-right w-[30%]">{row.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                    </tr>
                  ))}
                  {clientesResumo.length === 0 && (
                    <tr>
                      <td className="p-2" colSpan={4}>Sem dados no período</td>
                    </tr>
                  )}
                </tbody>
              </table>
              </div>
              <div className="mt-2">
                <div className="flex items-center justify-between rounded-xl border border-white/30 bg-[hsl(var(--card)/0.50)] backdrop-blur-xl ring-1 ring-white/20 shadow-sm px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs">Mostrar</span>
                    <select
                      className="text-xs px-2 py-1 rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner focus:outline-none hover:bg-[hsl(var(--card)/0.60)] transition-colors"
                      value={clientPageSize === 'all' ? 'all' : String(clientPageSize)}
                      onChange={(e) => {
                        const v = e.target.value
                        setClientPageSize(v === 'all' ? 'all' : Number(v))
                      }}
                    >
                      <option value="5">5</option>
                      <option value="10">10</option>
                      <option value="20">20</option>
                      <option value="all">Todos</option>
                    </select>
                  </div>
                  {clientPageSize !== 'all' && (
                    <div className="flex items-center gap-1">
                      {(() => {
                        const totalPages = Math.max(1, Math.ceil(clientesResumo.length / (typeof clientPageSize === 'number' ? clientPageSize : clientesResumo.length)))
                        const canPrev = clientPageIndex > 0
                        const canNext = clientPageIndex + 1 < totalPages
                        return (
                          <>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canPrev}
                              aria-label="Primeira página"
                              onClick={() => setClientPageIndex(0)}
                            >
                              «
                            </button>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canPrev}
                              aria-label="Página anterior"
                              onClick={() => setClientPageIndex((p) => Math.max(0, p - 1))}
                            >
                              ‹
                            </button>
                            <span className="text-xs text-muted-foreground mx-2">
                              Página {clientPageIndex + 1} de {totalPages}
                            </span>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canNext}
                              aria-label="Próxima página"
                              onClick={() => setClientPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                            >
                              ›
                            </button>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canNext}
                              aria-label="Última página"
                              onClick={() => setClientPageIndex(totalPages - 1)}
                            >
                              »
                            </button>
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

      {error && (
        <div className="text-sm text-red-600">Erro ao carregar dados: {error}</div>
      )}

      {loading && <div className="text-sm text-muted-foreground">Carregando...</div>}
    </div>
  )
}