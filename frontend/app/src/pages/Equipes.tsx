import { useEffect, useMemo, useRef, useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card'
import { supabase, hasSupabase } from '../lib/supabase'
import { Calendar } from '../components/ui/calendar'
import type { DateRange } from 'react-day-picker'
import { cachedFetch, makeKey } from '../lib/cache'
import { getViewCache, setViewCache, makeViewKey } from '../lib/viewCache'

// Tipos básicos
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
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const fmtDateParam = (d: Date) => d.toISOString().slice(0, 10)

// Equipe São Paulo
const TEAM_SP_NAME = 'São Paulo'
const TEAM_SP_MANAGER = 'Ana Paula Hass'
const TEAM_SP_MANAGER_PHOTO = '/gestores/ana-paula-hass.jpg'
const TEAM_SP_SELLERS = [
  'B2BGER - Ana Paula Hass',
  'B2BVEN- Alex da Silva Gouveia',
  'B2BVEN - Alex da Silva Gouveia',
  'B2BVEN - Rafael Simões de Almeida',
  'B2BREP - Vania Rodrigues',
  'B2BVEN- Egídio de Oliveira Costa Aragão',
  'B2BVEN - Egídio de Oliveira Costa Aragão',
  'B2BVEN - Priscila Ercilia',
  'B2BVEN - Pricisla Ercilia',
]
const TEAM_SP_SET = new Set(TEAM_SP_SELLERS.map((n) => normalizeName(n)))

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (!parts.length) return ''
  const first = parts[0]?.[0]?.toUpperCase() || ''
  const last = parts[parts.length - 1]?.[0]?.toUpperCase() || ''
  return `${first}${last}`
}

export default function EquipesPage() {
  // Período com estados iguais às outras páginas (strings YYYY-MM-DD)
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  })
  const [endDate, setEndDate] = useState<string>(() => {
    const d = new Date()
    return d.toISOString().slice(0, 10)
  })
  const [dateRange, setDateRange] = useState<DateRange | undefined>()
  const [calendarDropdownOpen, setCalendarDropdownOpen] = useState<boolean>(false)
  const calendarDropdownRef = useRef<HTMLDivElement | null>(null)

  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [itemsMap, setItemsMap] = useState<Record<string, Item[]>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [managerImgError, setManagerImgError] = useState(false)

  const loadTokenRef = useRef(0)
  const itemsTokenRef = useRef(0)

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      const t = e.target as Node
      if (calendarDropdownOpen && calendarDropdownRef.current && !calendarDropdownRef.current.contains(t)) {
        setCalendarDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [calendarDropdownOpen])

  // Carregar pedidos do período
  useEffect(() => {
    let cancelled = false
    const token = ++loadTokenRef.current

    async function loadPedidos() {
      if (!hasSupabase || !supabase) return
      const s = supabase!
      setLoading(true)
      setError(null)
      try {
        const all: Pedido[] = []
        let page = 0
        const pageSize = 1000
        while (true) {
          const key = makeKey('pedidos-page', { startDate, endDate, page, pageSize })
          const batch = await cachedFetch<Pedido[]>(key, ONE_HOUR, async () => {
            const { data, error } = await s
              .from('pedidos')
              .select('id, data_pedido, total_pedido, valor_frete, id_vendedor, nome_vendedor')
              .gte('data_pedido', startDate)
              .lte('data_pedido', endDate)
              .order('data_pedido', { ascending: true })
              .range(page * pageSize, page * pageSize + pageSize - 1)
            if (error) throw new Error(error.message)
            return (data || []) as Pedido[]
          })
          all.push(...batch)
          if (batch.length < pageSize) break
          page++
        }
        if (!cancelled && token === loadTokenRef.current) {
          setPedidos(all)
        }
      } catch (e: any) {
        if (!cancelled && token === loadTokenRef.current) setError(e?.message || 'Falha ao carregar pedidos')
      } finally {
        if (!cancelled && token === loadTokenRef.current) setLoading(false)
      }
    }

    loadPedidos()
    return () => {
      cancelled = true
    }
  }, [startDate, endDate])

  // Se faltar total_pedido, buscar itens por pedido
  useEffect(() => {
    let cancelled = false
    const token = ++itemsTokenRef.current

    async function loadMissingItems() {
      if (!hasSupabase || !supabase) return
      const s = supabase!

      // Pré-hidrata itemsMap a partir do cache de sessão para o período
      const viewKey = makeViewKey('equipes-itemsmap-view', { startDate, endDate })
      const preMap = getViewCache<Record<string, Item[]>>(viewKey)
      if (preMap && Object.keys(preMap).length > 0) {
        setItemsMap(preMap)
      }

      const missing = pedidos.filter((p) => !p.total_pedido || p.total_pedido === 0)
      if (!missing.length) return
      const newMap: Record<string, Item[]> = { ...itemsMap }
      try {
        // Buscar itens faltantes em chunks para reduzir requisições
        const ids = missing.map((p) => String(p.id).trim()).filter(Boolean)
        const chunkSize = 250
        const CONCURRENCY = 4
        const chunks: string[][] = []
        for (let i = 0; i < ids.length; i += chunkSize) {
          chunks.push(ids.slice(i, i + chunkSize))
        }
        let lastUpdateTime = performance.now()
        for (let i = 0; i < chunks.length; i += CONCURRENCY) {
          if (cancelled || token !== itemsTokenRef.current) return
          const group = chunks.slice(i, i + CONCURRENCY)
          const pages = await Promise.all(
            group.map(async (chunk) => {
              try {
                const key = makeKey('pedido-itens-chunk', { ids: chunk })
                const itensPage = await cachedFetch<Item[]>(key, ONE_HOUR, async () => {
                  const { data, error } = await s
                    .from('pedido_itens')
                    .select('pedido_id, quantidade, valor_unitario, valor_total')
                    .in('pedido_id', chunk)
                  if (error) throw new Error(error.message)
                  return (data || []) as Item[]
                })
                return Array.isArray(itensPage) ? itensPage : []
              } catch {
                return []
              }
            })
          )
          if (cancelled || token !== itemsTokenRef.current) return
          for (const itensPage of pages) {
            for (const it of itensPage) {
              const pid = String(it.pedido_id || '').trim()
              if (!pid) continue
              const arr = newMap[pid] || []
              arr.push(it)
              newMap[pid] = arr
            }
          }
          const now = performance.now()
          const isLast = i + CONCURRENCY >= chunks.length
          if (isLast || now - lastUpdateTime > 300) {
            setItemsMap({ ...newMap })
            lastUpdateTime = now
          }
        }
        setItemsMap(newMap)
        setViewCache(viewKey, newMap)
      } catch (e: any) {
        console.error('Erro ao carregar itens:', e?.message || e)
      }
    }

    loadMissingItems()
    return () => { cancelled = true }
  }, [pedidos, startDate, endDate])

  const currencyBRL = (v: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0)
  }

  const teamPedidos = useMemo(() => {
    return pedidos.filter((p) => TEAM_SP_SET.has(normalizeName(p.nome_vendedor || '')))
  }, [pedidos])

  const teamValorTotal = useMemo(() => {
    let total = 0
    for (const p of teamPedidos) {
      const pedidoTotal = p.total_pedido || 0
      const frete = p.valor_frete || 0
      let valor = 0
      if (pedidoTotal > 0 && pedidoTotal >= frete) {
        valor = pedidoTotal - frete
      } else {
        const itens = itemsMap[p.id] || []
        if (itens.length) {
          valor = itens.reduce((acc, it) => acc + (it.valor_total || (it.quantidade || 0) * (it.valor_unitario || 0)), 0)
        }
      }
      total += valor
    }
    return total
  }, [teamPedidos, itemsMap])

  return (
    <div className="p-6 space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Equipes de Vendas</h1>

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
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Equipe {TEAM_SP_NAME}</CardTitle>
          </CardHeader>
          <CardContent>
            {error && (
              <div className="text-sm text-red-600 mb-2">Erro ao carregar dados: {error}</div>
            )}
            <div className="flex items-center w-full gap-6">
              <div className="space-y-1">
                <div className="text-sm">Gestor: <span className="font-medium">{TEAM_SP_MANAGER}</span></div>
              </div>
              {managerImgError ? (
                <div className="ml-auto h-14 w-14 rounded-full bg-white/70 backdrop-blur border border-white/50 text-muted-foreground flex items-center justify-center font-semibold">
                  {getInitials(TEAM_SP_MANAGER)}
                </div>
              ) : (
                <img
                  src={TEAM_SP_MANAGER_PHOTO}
                  alt={`Gestor: ${TEAM_SP_MANAGER}`}
                  className="ml-auto h-14 w-14 rounded-full object-cover shadow-sm"
                  loading="lazy"
                  decoding="async"
                  onError={() => setManagerImgError(true)}
                />
              )}
            </div>
            <div className="mt-4">
              <div className="text-sm">Valor vendido no período</div>
              <div className="text-2xl font-semibold">{currencyBRL(teamValorTotal)}</div>
              {loading && <div className="text-xs text-muted-foreground mt-1">Carregando...</div>}
              {!loading && !teamPedidos.length && (
                <div className="text-xs text-muted-foreground mt-1">Sem vendas para esta equipe no período.</div>
              )}
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

const ONE_HOUR = 60 * 60 * 1000