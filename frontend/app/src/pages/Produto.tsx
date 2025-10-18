import { useEffect, useMemo, useRef, useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card'
import { ChartPieDonutText } from '../components/charts/ChartPieDonutText'
import { supabase, hasSupabase } from '../lib/supabase'
import { Calendar } from '../components/ui/calendar'
import type { DateRange } from 'react-day-picker'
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

type Produto = { codigo: string; descricao?: string }

function normalizeName(name: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

// Vendedores considerados B2B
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

export default function ProdutoPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Período padrão: últimos 30 dias
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  })
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10))
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const parse = (s: string) => {
      const [y, m, d] = s.split('-').map((n) => Number(n))
      if (!y || !m || !d) return undefined
      return new Date(y, m - 1, d)
    }
    const from = parse(startDate)
    const to = parse(endDate)
    return { from, to } as DateRange
  })

  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [itens, setItens] = useState<Item[]>([])
  const [produtosMap, setProdutosMap] = useState<Record<string, string>>({})
  const [vendedoresMap, setVendedoresMap] = useState<Record<string, string>>({})
  const [ordersCount, setOrdersCount] = useState<number | null>(null)

  const [sortBy, setSortBy] = useState<'quantidade' | 'valor'>('quantidade')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')

  const filtersRef = useRef<HTMLDivElement>(null)
  const calendarDropdownRef = useRef<HTMLDivElement>(null)
  const [calendarDropdownOpen, setCalendarDropdownOpen] = useState(false)
  // Filtros adicionais: vendedores e situação
  const [selectedSellerNames, setSelectedSellerNames] = useState<string[]>([])
  const [sellerDropdownOpen, setSellerDropdownOpen] = useState(false)
  const sellerDropdownRef = useRef<HTMLDivElement>(null)
  const [selectedStatusNames, setSelectedStatusNames] = useState<string[]>([])
  const [statusDropdownOpen, setStatusDropdownOpen] = useState<boolean>(false)
  const statusDropdownRef = useRef<HTMLDivElement>(null)
  const [productPageSize, setProductPageSize] = useState<number | 'all'>(5)
  const [productPageIndex, setProductPageIndex] = useState(0)
  const [sellerTypeFilter, setSellerTypeFilter] = useState<'all' | 'b2b' | 'b2c'>('all')
  const loadTokenRef = useRef(0)
  const loadDebounceRef = useRef<number | null>(null)
  const dataCacheRef = useRef<{ produtosMap?: Record<string, string>; vendedoresMap?: Record<string, string> } | null>(null)

  /* Spotlight removido: fundo com degradês estáticos (header e rodapé) */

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
            const dateCol = 'data_pedido'
            // Contagem exata de pedidos no período
            const countKey = makeKey('pedidos-count', { startDate, endDate })
            const exactCount = await cachedFetch<number>(countKey, ONE_HOUR, async () => {
              let countQuery = sb.from('pedidos').select('id', { count: 'exact', head: true })
              if (startDate) countQuery = countQuery.gte(dateCol, startDate)
              if (endDate) countQuery = countQuery.lte(dateCol, endDate)
              const { count, error } = await countQuery
              if (error) throw new Error(error.message)
              return typeof count === 'number' ? count : 0
            })
            if (token !== loadTokenRef.current) return
            setOrdersCount(exactCount)
            
            // Pré-hidratar pedidos e itens da sessão para exibir imediatamente
            const pedidosViewKey = makeViewKey('produtos-pedidos-view', { startDate, endDate })
            const prePedidos = getViewCache<Pedido[]>(pedidosViewKey)
            if (prePedidos && prePedidos.length > 0) {
              setPedidos(prePedidos)
            }
            const viewKey = makeViewKey('produtos-itens-view', {
              startDate,
              endDate,
              sellerTypeFilter,
              sellers: [...selectedSellerNames].map((n) => normalizeName(n)).sort(),
            })
            const preItens = getViewCache<Item[]>(viewKey)
            if (preItens && preItens.length > 0) {
              setItens(preItens)
            }
            
            // Paginação para obter TODOS os pedidos do período (evita limite de 1000)
            const pageSize = 1000
            let offset = 0
            const pedidosArr: Pedido[] = []
            while (true) {
              const pageKey = makeKey('pedidos-page', { startDate, endDate, offset, pageSize })
              const batch = await cachedFetch<Pedido[]>(pageKey, ONE_HOUR, async () => {
                let pageQuery = sb
                  .from('pedidos')
                  .select('id, data_pedido, situacao, total_pedido, valor_frete, id_vendedor, nome_vendedor')
                  .order(dateCol, { ascending: false })
                  .range(offset, offset + pageSize - 1)
                if (startDate) pageQuery = pageQuery.gte(dateCol, startDate)
                if (endDate) pageQuery = pageQuery.lte(dateCol, endDate)
                const { data, error } = await pageQuery
                if (error) throw new Error(error.message)
                return Array.isArray(data) ? (data as Pedido[]) : []
              })
              if (token !== loadTokenRef.current) return
              pedidosArr.push(...batch)
              if (batch.length < pageSize) break
              offset += pageSize
            }
            // Mantém todos os pedidos do período; itens serão buscados com base no filtro ativo
            setPedidos(pedidosArr)
            setViewCache(pedidosViewKey, pedidosArr)
            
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
            
            // IDs para itens com base no filtro (replicando a página Geral, usando vendedoresMap)
            const hasTypeFilter = sellerTypeFilter !== 'all'
            const hasSellerFilter = selectedSellerNames.length > 0
            let idsForItems = pedidosArr.map((p) => String(p.id).trim()).filter(Boolean)
            if (hasTypeFilter || hasSellerFilter) {
              const targetsSeller = new Set(selectedSellerNames.map((n) => normalizeName(n)))
              idsForItems = pedidosArr
                .filter((p) => {
                  let okSeller = true
                  if (hasSellerFilter) {
                    const sellerId = String(p.id_vendedor || '').trim()
                    const rawNameFromPedido = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
                    const sellerName = (vmap || {})[sellerId] || rawNameFromPedido || sellerId
                    okSeller = targetsSeller.has(normalizeName(sellerName))
                  }
                  let okType = true
                  if (hasTypeFilter) {
                    const sellerId = String(p.id_vendedor || '').trim()
                    const rawNameFromPedido = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
                    const sellerName = (vmap || {})[sellerId] || rawNameFromPedido || sellerId
                    const isB2B = isB2BName(sellerName)
                    okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B
                  }
                  return okSeller && okType
                })
                .map((p) => String(p.id).trim())
                .filter(Boolean)
            }

            // Busca itens relacionados aos pedidos filtrados
            const pedidoIds = idsForItems
            // Pré-hidratação já feita acima; segue busca com concorrência e throttle
            if (pedidoIds.length > 0) {
              const allItems: Item[] = []
              const chunkSize = 250
              const CONCURRENCY = 4
              const chunks: string[][] = []
              for (let i = 0; i < pedidoIds.length; i += chunkSize) {
                chunks.push(pedidoIds.slice(i, i + chunkSize))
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
                      return [] as Item[]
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
            
            // Mapa de produtos (cache de 1 hora)
            const produtosKey = 'produtos-all'
            const pmap = await cachedFetch<Record<string, string>>(produtosKey, ONE_HOUR, async () => {
              const { data, error } = await sb
                .from('produtos')
                .select('codigo, descricao')
                .limit(5000)
              if (error) throw new Error(error.message)
              const map: Record<string, string> = {}
              for (const p of (data as Produto[] | null) ?? []) {
                if (p?.codigo) map[p.codigo] = p.descricao || p.codigo
              }
              return map
            })
            setProdutosMap(pmap)

            // (vendedoresMap já carregado acima)
          } else {
            // Fallback local quando Supabase não está configurado
            const pedidosArr: Pedido[] = []
            const now = new Date()
            for (let i = 0; i < 25; i++) {
              const d = new Date(now)
              d.setDate(d.getDate() - i)
              pedidosArr.push({ id: String(i + 1), data_pedido: d.toISOString(), situacao: i % 2 === 0 ? 'Faturado' : 'Pendente', total_pedido: 100 + i * 5, valor_frete: 10, nome_vendedor: i % 3 === 0 ? 'A G M GONCALVES LTDA' : 'Vendedor Casa' })
            }
            // Mantém todos os pedidos; itens serão carregados com base no filtro
            setPedidos(pedidosArr)
            setOrdersCount(pedidosArr.length)
            // Itens de exemplo considerando filtro
            const hasTypeLocal = sellerTypeFilter !== 'all'
            const hasSellerLocal = selectedSellerNames.length > 0
            const hasStatusLocal = selectedStatusNames.length > 0
            const targetSellerSetLocal = new Set(selectedSellerNames.map((n) => normalizeName(n)))
            const targetStatusSetLocal = new Set(selectedStatusNames.map((n) => normalizeName(n)))
            const idsForItemsLocal = pedidosArr
              .filter((p) => {
                let okSeller = true
                if (hasSellerLocal) okSeller = targetSellerSetLocal.has(normalizeName(String(p.nome_vendedor || '')))
                let okStatus = true
                if (hasStatusLocal) okStatus = targetStatusSetLocal.has(normalizeName(String(p.situacao || '')))
                let okType = true
                if (hasTypeLocal) {
                  const isB2B = isB2BName(p.nome_vendedor)
                  okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B
                }
                return okSeller && okStatus && okType
              })
              .map((p) => String(p.id).trim())
            setItens([
              { pedido_id: '1', codigo_produto: 'A', quantidade: 120, valor_unitario: 10, valor_total: 1200 },
              { pedido_id: '2', codigo_produto: 'B', quantidade: 95, valor_unitario: 8, valor_total: 760 },
              { pedido_id: '3', codigo_produto: 'C', quantidade: 80, valor_unitario: 11, valor_total: 880 },
              { pedido_id: '4', codigo_produto: 'D', quantidade: 60, valor_unitario: 12, valor_total: 720 },
              { pedido_id: '5', codigo_produto: 'E', quantidade: 45, valor_unitario: 9, valor_total: 405 },
              { pedido_id: '6', codigo_produto: 'A', quantidade: 30, valor_unitario: 10, valor_total: 300 },
              { pedido_id: '7', codigo_produto: 'B', quantidade: 20, valor_unitario: 8, valor_total: 160 },
              { pedido_id: '8', codigo_produto: 'C', quantidade: 10, valor_unitario: 11, valor_total: 110 },
            ].filter((it) => idsForItemsLocal.length === 0 || idsForItemsLocal.includes(String(it.pedido_id || ''))))
            setProdutosMap({ A: 'Produto A', B: 'Produto B', C: 'Produto C', D: 'Produto D', E: 'Produto E' })
          }
        } catch (err: any) {
          if (token !== loadTokenRef.current) return
          setError(err?.message || 'Erro ao carregar dados')
        } finally {
          if (token === loadTokenRef.current) setLoading(false)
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

  // Pedidos filtrados por vendedores, situação e tipo
  const pedidosFiltrados = useMemo(() => {
    const hasType = sellerTypeFilter !== 'all'
    const hasSeller = selectedSellerNames.length > 0
    const hasStatus = selectedStatusNames.length > 0
    const targetSellerSet = new Set(selectedSellerNames.map((n) => normalizeName(n)))
    const targetStatusSet = new Set(selectedStatusNames.map((n) => normalizeName(n)))
    return pedidos.filter((p) => {
      let okSeller = true
      if (hasSeller) {
        const sellerId = String(p.id_vendedor || '').trim()
        const rawNameFromPedido = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
        const sellerName = vendedoresMap[sellerId] || rawNameFromPedido || sellerId
        okSeller = targetSellerSet.has(normalizeName(sellerName))
      }
      let okStatus = true
      if (hasStatus) okStatus = targetStatusSet.has(normalizeName(String(p.situacao || '')))
      let okType = true
      if (hasType) {
        const sellerId = String(p.id_vendedor || '').trim()
        const rawNameFromPedido = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
        const sellerName = vendedoresMap[sellerId] || rawNameFromPedido || sellerId
        const isB2B = isB2BName(sellerName)
        okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B
      }
      return okSeller && okStatus && okType
    })
  }, [pedidos, vendedoresMap, sellerTypeFilter, selectedSellerNames, selectedStatusNames])

  // Conjunto de IDs para limitar itens às ordens filtradas
  const pedidoIdsFiltrados = useMemo(() => {
    return new Set(pedidosFiltrados.map((p) => String(p.id).trim()))
  }, [pedidosFiltrados])


  // Fechar dropdown ao clicar fora (consistente com página Geral)
  useEffect(() => {
    function onClickOutside(ev: MouseEvent) {
      const targets = [
        { open: calendarDropdownOpen, ref: calendarDropdownRef, close: () => setCalendarDropdownOpen(false) },
        { open: sellerDropdownOpen, ref: sellerDropdownRef, close: () => setSellerDropdownOpen(false) },
        { open: statusDropdownOpen, ref: statusDropdownRef, close: () => setStatusDropdownOpen(false) },
      ]
      for (const t of targets) {
        if (!t.open) continue
        const el = t.ref.current
        if (el && ev.target instanceof Node && !el.contains(ev.target)) {
          t.close()
        }
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [calendarDropdownOpen, sellerDropdownOpen, statusDropdownOpen])

  // Sincroniza seleção do calendário com startDate/endDate
  useEffect(() => {
    const toISO = (d: Date) => d.toISOString().slice(0, 10)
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

  // Listas para dropdowns de filtros
  const sellerNamesAll = useMemo(() => {
    const seen = new Set<string>()
    const names: string[] = []
    for (const p of pedidos) {
      const sellerId = String(p.id_vendedor || '').trim()
      const rawName = p.nome_vendedor ? String(p.nome_vendedor).trim() : ''
      const sellerName = vendedoresMap[sellerId] || rawName || sellerId
      const key = normalizeName(sellerName)
      if (!key || seen.has(key)) continue
      seen.add(key)
      names.push(sellerName)
    }
    return names.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [pedidos, vendedoresMap])

  const statusNamesAll = useMemo(() => {
    const seen = new Set<string>()
    const arr: string[] = []
    for (const p of pedidos) {
      const s = String(p.situacao || '').trim()
      const key = normalizeName(s)
      if (!key || seen.has(key)) continue
      seen.add(key)
      arr.push(s)
    }
    return arr.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [pedidos])

  // Faturamento total (pedido direto - frete, ou soma via itens ignorando FRETE)
  const totalFaturamento = useMemo(() => {
    if (!pedidosFiltrados.length) return 0
    return pedidosFiltrados.reduce((acc, p) => {
      const direto = typeof p.total_pedido === 'number' ? p.total_pedido : Number(p.total_pedido) || 0
      const frete = typeof p.valor_frete === 'number' ? p.valor_frete : Number(p.valor_frete) || 0
      if (direto) return acc + Math.max(0, direto - (frete || 0))
      const pid = String(p.id).trim()
      const itensDoPedido = itensPorPedido[pid] || []
      const viaItens = itensDoPedido.reduce((sum, it) => {
        const code = String(it.codigo_produto || '')
        const name = String(produtosMap[code] || code).toUpperCase()
        if (name.includes('FRETE')) return sum
        const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0
        const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0
        const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
        return sum + (vt || q * vu)
      }, 0)
      return acc + viaItens
    }, 0)
  }, [pedidosFiltrados, itensPorPedido, produtosMap])

  const quantidadeItensVendidos = useMemo(() => {
    if (!pedidosFiltrados.length || !itens.length) return 0
    const ids = pedidoIdsFiltrados
    let total = 0
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim()
      if (!ids.has(pid)) continue
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
      total += q
    }
    return total
  }, [pedidosFiltrados, itens, pedidoIdsFiltrados])

  // Agregação por produto
  const resumoProdutos = useMemo(() => {
    const stats: Record<string, { name: string; quantidade: number; valor: number }> = {}
    const ids = pedidoIdsFiltrados
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim()
      if (!ids.has(pid)) continue
      const code = String(it.codigo_produto || '')
      const nameRaw = produtosMap[code] || code
      const nameUp = String(nameRaw).toUpperCase()
      if (nameUp.includes('FRETE')) continue
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0
      const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0
      const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0
      const valor = vt || q * vu
      const key = normalizeName(nameRaw)
      const s = stats[key] || { name: nameRaw, quantidade: 0, valor: 0 }
      s.quantidade += q
      s.valor += valor
      stats[key] = s
    }
    let arr = Object.values(stats)
    arr = arr.sort((a, b) => {
      const cmp = sortBy === 'quantidade' ? a.quantidade - b.quantidade : a.valor - b.valor
      return sortDir === 'asc' ? cmp : -cmp
    })
    return arr
  }, [itens, pedidoIdsFiltrados, produtosMap, sortBy, sortDir])

  // Ajusta índice da página quando muda tamanho ou dados agregados
  useEffect(() => {
    if (productPageSize === 'all') {
      setProductPageIndex(0)
      return
    }
    const totalPages = Math.max(1, Math.ceil(resumoProdutos.length / productPageSize))
    setProductPageIndex((p) => Math.min(Math.max(0, p), totalPages - 1))
  }, [productPageSize, resumoProdutos])

  // Ranking Top 5 alinhado com a ordenação atual da tabela
  const top5Ranking = useMemo(() => {
    const ordered = [...resumoProdutos].sort((a, b) => {
      const cmp = sortBy === 'quantidade' ? a.quantidade - b.quantidade : a.valor - b.valor
      return sortDir === 'asc' ? cmp : -cmp
    })
    return ordered.slice(0, 3).map((p) => ({ name: p.name, value: sortBy === 'quantidade' ? p.quantidade : p.valor }))
  }, [resumoProdutos, sortBy, sortDir])

  const pieReceitaPorProduto = useMemo(() => {
    const byValor = [...resumoProdutos].sort((a, b) => b.valor - a.valor)
    const top = byValor.slice(0, 5)
    return top.map((p) => ({ name: p.name, value: p.valor }))
  }, [resumoProdutos])

  // Página atual da tabela de resumo por produto
  const resumoProdutosPage = useMemo(() => {
    if (productPageSize === 'all') return resumoProdutos
    const size = typeof productPageSize === 'number' ? productPageSize : resumoProdutos.length
    const start = productPageIndex * size
    return resumoProdutos.slice(start, start + size)
  }, [resumoProdutos, productPageSize, productPageIndex])

  return (
    <div className="space-y-6">
      <main className="space-y-6 pt-4">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">Análise de Produto</h1>
          
        </header>

        {/* Filtro de período com calendário de intervalo (igual à página Geral) */}
        <div className="flex flex-wrap items-center gap-3" ref={filtersRef}>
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
                    const toISO = (d: Date) => d.toISOString().slice(0, 10)
                    const from = range?.from
                    const to = range?.to || range?.from
                    if (from) setStartDate(toISO(from))
                    if (to) setEndDate(toISO(to))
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

          {/* Ordenação */}
          <div className="glass-field flex items-center gap-2 p-2 rounded-lg">
            <label className="text-sm">Ordenar por</label>
            <select
              className="text-sm rounded-md border border-white/40 bg-white/55 backdrop-blur-xl px-2 py-1"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'quantidade' | 'valor')}
            >
              <option value="quantidade">Quantidade</option>
              <option value="valor">Valor vendido</option>
            </select>
            <select
              className="text-sm rounded-md border border-white/40 bg-white/55 backdrop-blur-xl px-2 py-1"
              value={sortDir}
              onChange={(e) => setSortDir(e.target.value as 'asc' | 'desc')}
            >
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>
          </div>

          {/* Filtro B2B/B2C */}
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

          {/* Filtro por vendedores */}
          <div className="relative" ref={sellerDropdownRef}>
            <button
              type="button"
              className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
              onClick={() => setSellerDropdownOpen((v) => !v)}
            >
              {selectedSellerNames.length > 0 ? `Vendedores (${selectedSellerNames.length})` : 'Vendedores'}
            </button>
            {sellerDropdownOpen && (
              <div className="glass-popover absolute z-30 top-full left-0 mt-2 p-2 w-64 max-h-64 overflow-y-auto">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground">Filtrar por vendedor</span>
                  <button
                    type="button"
                    className="text-[11px] px-2 py-1 rounded-md border border-white/30 bg-white/40"
                    onClick={() => setSelectedSellerNames([])}
                  >
                    Limpar
                  </button>
                </div>
                <ul className="space-y-1">
                  {sellerNamesAll.map((name) => {
                    const checked = selectedSellerNames.includes(name)
                    return (
                      <li key={name} className="flex items-center gap-2">
                        <input
                          id={`seller-${normalizeName(name)}`}
                          type="checkbox"
                          className="h-3 w-3"
                          checked={checked}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setSelectedSellerNames((prev) => {
                              if (checked) return [...prev, name]
                              return prev.filter((n) => n !== name)
                            })
                          }}
                        />
                        <label htmlFor={`seller-${normalizeName(name)}`} className="text-xs cursor-pointer">
                          {name}
                        </label>
                      </li>
                    )
                  })}
                  {sellerNamesAll.length === 0 && (
                    <li className="text-xs text-muted-foreground">Sem vendedores no período</li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Filtro por situação */}
          <div className="relative" ref={statusDropdownRef}>
            <button
              type="button"
              className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
              onClick={() => setStatusDropdownOpen((v) => !v)}
            >
              {selectedStatusNames.length > 0 ? `Situação (${selectedStatusNames.length})` : 'Situação'}
            </button>
            {statusDropdownOpen && (
              <div className="glass-popover absolute z-30 top-full left-0 mt-2 p-2 w-56 max-h-64 overflow-y-auto">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-muted-foreground">Filtrar por situação</span>
                  <button
                    type="button"
                    className="text-[11px] px-2 py-1 rounded-md border border-white/30 bg-white/40"
                    onClick={() => setSelectedStatusNames([])}
                  >
                    Limpar
                  </button>
                </div>
                <ul className="space-y-1">
                  {statusNamesAll.map((name) => {
                    const checked = selectedStatusNames.includes(name)
                    return (
                      <li key={name} className="flex items-center gap-2">
                        <input
                          id={`status-${normalizeName(name)}`}
                          type="checkbox"
                          className="h-3 w-3"
                          checked={checked}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setSelectedStatusNames((prev) => {
                              if (checked) return [...prev, name]
                              return prev.filter((n) => n !== name)
                            })
                          }}
                        />
                        <label htmlFor={`status-${normalizeName(name)}`} className="text-xs cursor-pointer">
                          {name}
                        </label>
                      </li>
                    )
                  })}
                  {statusNamesAll.length === 0 && (
                    <li className="text-xs text-muted-foreground">Sem situações no período</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        </div>

      {/* KPIs */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Faturamento total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalFaturamento.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
            <div className="text-xs text-muted-foreground">Receita no período</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quantidade de pedidos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(((selectedSellerNames.length || selectedStatusNames.length || sellerTypeFilter !== 'all') ? pedidosFiltrados.length : (ordersCount ?? pedidos.length)) || 0).toLocaleString('pt-BR')}</div>
            <div className="text-xs text-muted-foreground">Total de pedidos no período</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Itens vendidos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{quantidadeItensVendidos.toLocaleString('pt-BR')}</div>
            <div className="text-xs text-muted-foreground">Quantidade somada de itens</div>
          </CardContent>
        </Card>
      </section>

      {/* Ranking e Pie Chart */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{`Top 3 produtos (${sortBy === 'quantidade' ? 'quantidade' : 'valor'})`}</CardTitle>
          </CardHeader>
          <CardContent>
            {top5Ranking.length === 0 ? (
              <div className="text-sm text-muted-foreground">Sem dados no período</div>
            ) : (
              <ul className="space-y-2">
                {top5Ranking.map((d, idx) => {
                  const podium = [
                    { icon: '🥇', label: 'Campeão', color: 'from-amber-300 to-yellow-200' },
                    { icon: '🥈', label: 'Vice-campeão', color: 'from-zinc-300 to-gray-200' },
                    { icon: '🥉', label: '3º no pódio', color: 'from-orange-300 to-amber-200' },
                  ]
                  const fmt = (v: number) => sortBy === 'valor'
                    ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                    : v.toLocaleString('pt-BR')
                  const p = podium[idx]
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
              </ul>
            )}
          </CardContent>
        </Card>

        <ChartPieDonutText
          data={pieReceitaPorProduto}
          title="Participação por produto (receita)"
          description="Top 5 por valor"
          metricLabel="Valor"
        />
      </section>

      {/* Tabela de itens por produto com largura e paginação igual à página Geral */}
      <section>
        <Card>
          <CardHeader>
            <CardTitle>Itens por produto</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto mt-2">
              <div
                className="w-full"
                style={{ minHeight: productPageSize === 'all' ? undefined : `${(Number(productPageSize) || 5) * 44 + 40}px` }}
              >
              <table className="w-full caption-bottom text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="p-2 text-left">Produto</th>
                    <th className="p-2 text-right cursor-pointer" onClick={() => setSortBy('quantidade')}>Quantidade</th>
                    <th className="p-2 text-right cursor-pointer" onClick={() => setSortBy('valor')}>Valor vendido</th>
                  </tr>
                </thead>
                <tbody>
                  {resumoProdutosPage.map((p) => (
                    <tr key={p.name} className="border-b">
                      <td className="p-2">{p.name}</td>
                      <td className="p-2 text-right">{p.quantidade.toLocaleString('pt-BR')}</td>
                      <td className="p-2 text-right">{p.valor.toLocaleString('pt-BR')}</td>
                    </tr>
                  ))}
                  {resumoProdutosPage.length === 0 && (
                    <tr>
                      <td className="p-2 text-muted-foreground" colSpan={3}>Sem dados no período</td>
                    </tr>
                  )}
                </tbody>
              </table>
              </div>

              {/* Rodapé com exibição por página (igual à página Geral) */}
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Mostrar</span>
                  <select
                    className="text-xs px-2 py-1 rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner focus:outline-none hover:bg-[hsl(var(--card)/0.60)] transition-colors"
                    value={productPageSize === 'all' ? 'all' : String(productPageSize)}
                    onChange={(e) => {
                      const v = e.target.value
                      setProductPageSize(v === 'all' ? 'all' : Number(v))
                    }}
                  >
                    <option value="5">5</option>
                    <option value="10">10</option>
                    <option value="20">20</option>
                    <option value="all">Todos</option>
                  </select>
                </div>
                {productPageSize !== 'all' && (
                  <div className="flex items-center gap-1">
                    {(() => {
                      const totalPages = Math.max(1, Math.ceil(resumoProdutos.length / productPageSize))
                      const canPrev = productPageIndex > 0
                      const canNext = productPageIndex + 1 < totalPages
                      return (
                        <>
                          <button
                            type="button"
                            className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                            disabled={!canPrev}
                            aria-label="Primeira página"
                            onClick={() => setProductPageIndex(0)}
                          >
                            «
                          </button>
                          <button
                            type="button"
                            className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                            disabled={!canPrev}
                            aria-label="Página anterior"
                            onClick={() => setProductPageIndex((p) => Math.max(0, p - 1))}
                          >
                            ‹
                          </button>
                          <span className="text-xs text-muted-foreground mx-2">
                            Página {productPageIndex + 1} de {totalPages}
                          </span>
                          <button
                            type="button"
                            className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                            disabled={!canNext}
                            aria-label="Próxima página"
                            onClick={() => setProductPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                          >
                            ›
                          </button>
                          <button
                            type="button"
                            className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                            disabled={!canNext}
                            aria-label="Última página"
                            onClick={() => setProductPageIndex(Math.max(0, totalPages - 1))}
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
          </CardContent>
        </Card>
      </section>

      </main>

      {loading && (
        <div className="text-sm text-muted-foreground">Carregando…</div>
      )}
      {error && (
        <div className="text-sm text-red-600">{error}</div>
      )}
    </div>
  )
}