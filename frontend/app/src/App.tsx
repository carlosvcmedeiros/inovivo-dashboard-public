import { useEffect, useMemo, useState, useRef } from 'react';
import './index.css';
import { supabase, hasSupabase } from './lib/supabase';
import { Card, CardHeader, CardTitle, CardContent } from './components/ui/card';
import { LineChart } from './components/charts/LineChart';
import { AreaChartInteractive } from './components/charts/AreaChartInteractive';
import { ChartPieDonutText } from './components/charts/ChartPieDonutText';
import { ChartBarLinhas } from './components/charts/ChartBarLinhas';
import { Calendar } from './components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { cachedFetch, makeKey } from './lib/cache';
import { getViewCache, setViewCache, makeViewKey } from './lib/viewCache';

type Pedido = { id: string; total_pedido?: number; valor_frete?: number; data_pedido?: string; data_faturamento?: string; situacao?: string; deposito?: string } & Record<string, any>;
type Item = {
  pedido_id?: string;
  codigo_produto?: string;
  quantidade?: number;
  valor_unitario?: number;
  valor_total?: number;
} & Record<string, any>;
type Produto = { codigo: string; descricao?: string };
type Vendedor = { id_vendedor: string; nome_vendedor?: string };

const ONE_HOUR = 60 * 60 * 1000;
const TOTAL_KEY = 'total_pedido';
// Usaremos data_faturamento quando "Somente faturados" estiver ativo; caso contrário, data_pedido

// (movido para dentro do componente App)

// Normalização de nomes (remove acentos, espaços extras e case)
function normalizeName(name: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    // Unifica espaços e tipos de hífen (" - ", en dash, em dash)
    .replace(/\s*[-–—]\s*/g, '-')
    // Remove prefixo de código antes do hífen (ex.: "b2brep-", "b2bven-")
    // Regra: requer ao menos um dígito no token para evitar nomes como "maria-luiza"
    .replace(/^[a-z0-9]*\d[a-z0-9]*-/, '')
    .replace(/\s+/g, ' ');
}
// Normalização de SKU (case-insensitive, remove espaços e hífens irregulares)
function normalizeSku(code: string): string {
  return String(code || '')
    .toUpperCase()
    .replace(/[“”"']/g, '')
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-')
    .trim();
}

function makeSkuSet(list: string[]): Set<string> {
  return new Set(list.map(normalizeSku));
}

// Vendedores considerados B2B (nomes fornecidos pelo usuário)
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
];

const B2B_NAME_SET = new Set(B2B_SELLER_NAMES.map((n) => normalizeName(n)));
function isB2BName(name: string | undefined | null): boolean {
  const key = normalizeName(String(name || ''));
  return key ? B2B_NAME_SET.has(key) : false;
}

// Listas oficiais de SKUs por linha fornecidas pelo usuário
const SKUS_1HORA = makeSkuSet([
  'BOC241-51-1-CAIXA',
  'BOC241-51',
  'BOC241-51-1',
  'CAB267-14-1-CAIXA',
  'CAB252-14-1-CAIXA',
  'CAB252-14-1-CAIXA-MINI',
  'CAB252-14',
  'CAB252-14-1',
  'CAB267-14',
  'CAB267-14-1',
  'CAB267-14-1-CAIXA-MINI',
  'CAB258-14-2-CAIXA',
  'CAB258-14-2-CAIXA-MINI',
  'CAB258-14',
  'CAB258-14-2',
  'CAB244-14',
  'CAB244-14-2',
  'CAB244-14-2-CAIXA',
  'CAB244-14-2-POTE',
  'CAB249-14-1-CAIXA',
  'CAB249-14-1-CAIXA-MINI',
  'CAB249-14',
  'CAB249-14-1',
  'CAB250-14-1-CAIXA',
  'CAB250-14-1-CAIXA-MINI',
  'CAB250-14',
  'CAB250-14-1',
  'CAB238-14-2-CAIXA',
  'CAB238-14-2-CAIXA-MINI',
  'CAB238-14',
  'CAB238-14-2',
  'CAB236-14-1-CAIXA',
  'CAB236-14-1-CAIXA-MINI',
  'CAB236-14',
  'CAB236-14-1',
  'CAB242-14',
  'CAB242-14-2',
  'CAB242-14-2-CAIXA',
  'CAB242-14-2-POTE',
  'GAR142-50-1-CAIXA',
  'GAR142-50',
  'GAR142-50-1',
  'GAR142-50-1-CAIXA-MINI',
  'GAR143-50-2-CAIXA',
  'GAR143-50',
  'GAR143-50-2',
  'GAR143-50-2-CAIXA-MINI',
  'GAR124-50-1-CAIXA',
  'GAR124-50',
  'GAR124-50-1',
  'GAR124-50-1-CAIXA-MINI',
  'GAR241-20',
  'GAR241-20-6',
  'GAR241-20-6-CAIXA-MINI',
  'GAR241-20-6-CAIXA',
  'GAR128-20-2-CAIXA-MINI',
  'GAR128-20-2-CAIXA',
  'GAR128-20',
  'GAR128-20-2',
  'GAR163-50',
  'GAR163-50-2',
  'GAR153-50-2-CAIXA-MINI',
  'GAR153-50-2-CAIXA',
  'GAR153-50',
  'GAR153-50-2',
  'GAR154-50-2-CAIXA-MINI',
  'GAR154-50-2-CAIXA',
  'GAR154-50',
  'GAR154-50-2',
  'GAR152-50-2-CAIXA-MINI',
  'GAR152-50-2-CAIXA',
  'GAR152-50',
  'GAR152-50-2',
  'GAR162-50-2-CAIXA-MINI',
  'GAR162-50',
  'GAR162-50-2',
  'GAR162-50-2-CAIXA',
  'GAR163-50-2-CAIXA-MINI',
  'GAR161-50-2-CAIXA-MINI',
  'GAR161-50-2-CAIXA',
  'GAR161-50',
  'GAR161-50-2',
  'GAR163-50-2-CAIXA',
  'GAR151-62',
  'GAR151-62-1',
  'GAR322-50',
  'GAR322-50-1',
  'AUT117-22-2-CAIXA',
  'AUT117-22-2-CAIXA-MINI',
  'AUT117-22-1-CAIXA',
  'AUT117-22-1-CAIXA-MINI',
  'AUT117-22',
  'AUT117-22-2',
  'AUT117-22-1',
  'AUT114-22-1-CAIXA',
  'AUT114-22',
  'AUT114-22-1',
  'AUT203-22-2-CAIXA',
  'AUT203-22-1-CAIXA',
  'AUT203-22',
  'AUT203-22-2',
  'AUT203-22-1',
  'AUT201-22-2-CAIXA',
  'AUT201-22-1-CAIXA',
  'AUT201-22',
  'AUT201-22-2',
  'AUT201-22-1',
  'AUT205-22-1-CAIXA',
  'AUT205-22',
  'AUT205-22-1',
  'AUT206-22-1-CAIXA',
  'AUT206-22',
  'AUT206-22-1',
  'AUT202-22-1-CAIXA',
  'AUT202-22',
  'AUT202-22-1',
  'AUT119-22-4-CAIXA',
  'AUT119-22-18-CAIXA',
  'AUT119-22-2-CAIXA',
  'AUT119-22-19-CAIXA',
  'AUT119-22-20-CAIXA',
  'AUT119-22-1-CAIXA',
  'AUT119-22-8-CAIXA',
  'AUT119-22-15-CAIXA',
  'AUT119-22',
  'AUT119-22-4',
  'AUT119-22-18',
  'AUT119-22-2',
  'AUT119-22-19',
  'AUT119-22-20',
  'AUT119-22-1',
  'AUT119-22-8',
  'AUT119-22-15',
  'AUT119-22-3',
  'AUT119-22-3-CAIXA',
  'AUT124-22-2-CAIXA',
  'AUT124-22-2-CAIXA-MINI',
  'AUT124-22-1-CAIXA',
  'AUT124-22-1-CAIXA-MINI',
  'AUT124-22',
  'AUT124-22-2',
  'AUT124-22-1',
  'GAR148-28-1-CAIXA',
  'GAR148-28',
  'GAR148-28-1',
  'GAR094-28-1-CAIXA',
  'GAR094-28',
  'GAR094-28-1',
  'GAR158-28-1-CAIXA',
  'GAR158-28',
  'GAR158-28-1',
  'GAR159-28',
  'GAR159-28-1',
  'AUT207-22-2-CAIXA',
  'AUT207-22-1-CAIXA',
  'AUT207-22',
  'AUT207-22-2',
  'AUT207-22-1',
  'GAR135-71-4',
  'GAR136-71-4',
  'BOC242-51',
  'BOC242-51-1',
  'AUT208-22',
  'AUT208-22-4',
  'AUT208-22-2',
  'AUT208-22-1',
  'AUT209-22',
  'AUT209-22-2',
  'AUT209-22-1',
  'PJ098N-72',
  'PJ098N-72-1',
]);

const SKUS_HUAWEI = makeSkuSet([
  'HUMX651212-44',
  'HUMX651212-44-1',
  'HUMX651212-44-3',
  'HUMXT51212-44-DF',
  'HUMXT51212KIT-44-1',
  'HUMXT51212KIT-44-3',
  'HUMXT1TB16RAM-44-1-DF',
  'HUMXT1TB16RAM-44-3-DF',
  'HUPU80PRO12512-44-DF',
  'HUPU80PRO12512-44-2-DF',
  'HUPU80PRO12512-44-1-DF',
  'HUPU80PRO12512-44-3-DF',
  'HUPU80ULT16512-44-DF',
  'HUPU80ULT16512-44-9-DF',
  'HUPU80ULT16512-44-1-DF',
  'HUFREEBUDS6-22',
  'HUFREEBUDS6-22-2',
  'HUFREEBUDS6-22-1',
  'HUFREEBUDS6-22-15',
  'HUFREEBUDS5I-22',
  'HUFREEBUDS5I-22-4-DF',
  'HUFREEBUDS5I-22-2-DF',
  'HUFREEBUDS5I-22-1-DF',
  'HUFREEBUDS6I-22',
  'HUFREEBUDS6I-22-2',
  'HUFREEBUDS6I-22-25',
  'HUFREEBUDS6I-22-1',
  'HUFREEBUDSPRO4',
  'HUFREEBUDSPRO4-22-2',
  'HUFREEBUDSPRO4-22-1',
  'HUFREEBUDSPRO4-22-7',
  'HUFREEBUDSSE2-22',
  'HUFREEBUDSSE2-22-4',
  'HUFREEBUDSSE2-22-2',
  'HUFREEBUDSSE2-22-1',
  'HUFREEBUDSSE3-22',
  'HUFREEBUDSSE3-22-17',
  'HUFREEBUDSSE3-22-1-DF',
  'HUFREEBUDSSE3-22-1',
  'HUFREEARC-22',
  'HUFREEARC-22-6',
  'HUFREECLIP-22',
  'HUFREECLIP-22-17',
  'HUFREECLIP-22-1',
  'HUFREECLIP-22-8-DF',
  'HUFREECLIP-22-15',
  'HUBAND10-65',
  'HUBAND10-65-1',
  'HUBAND10-65-8-DF',
  'HUBAND10-65-DF',
  'HUBAND10-65-1-DF',
  'HUBAND10-65-8',
  'HUBAND10AL-65',
  'HUBAND10AL-65-4',
  'HUBAND10AL-65-2',
  'HUBAND10AL-65-1',
  'HUBAND10AL-65-15',
  'HUBAND10AL-65-7',
  'HUD2-46',
  'HUD2-46-2',
  'HUD2-46-1-DF',
  'HUD2-46-1',
  'HUGT541MM-46',
  'HUGT541MM-46-4',
  'HUGT541MM-46-23',
  'HUGT541MM-46-22',
  'HUGT541MM-46-25',
  'HUGT5PRO42MM-46',
  'HUGT5PRO42MM-46-2',
  'HUGT5PRO42MM-46-21',
  'HUGT641MM-46',
  'HUGT641MM-46-2-DF',
  'HUGT641MM-46-1-DF',
  'HUGT641MM-46-15-DF',
  'HUGT646MM-46',
  'HUGT646MM-46-1-DF',
  'HUGT646MM-46-7-DF',
  'HUGT6PRO46MM-46',
  'HUGT6PRO46MM-46-6-DF',
  'HUGT6PRO46MM-46-10-DF',
  'HUGT6PRO46MM-46-1-DF',
  'HUULTIMATE-46',
  'HUULTIMATE-46-4',
  'HUULTIMATE-46-1',
  'HUULTIMATE-46-7',
  'HUULTIMATE2-46',
  'HUULTIMATE2-46-1-DF',
  'HUWATCH542MM-46',
  'HUWATCH542MM-46-17',
  'HUWATCH542MM-46-DF',
  'HUWATCH542MM-46-17-DF',
  'HUWATCH546MM-46',
  'HUWATCH546MM-46-11',
  'HUWATCH546MM-46-1',
  'HUWATCH546MM-46-15',
  'HUWATCH546MM-46-DF',
  'HUWATCH546MM-46-11-DF',
  'HUWATCH546MM-46-1-DF',
  'HUWATCH546MM-46-15-DF',
  'HUFIT3-46',
  'HUFIT3-46-2',
  'HUFIT3-46-6',
  'HUFIT3-46-1',
  'HUFIT3-46-8',
  'HUFIT3-46-7',
  'HUFIT4-46',
  'HUFIT4-46-2',
  'HUFIT4-46-1',
  'HUFIT4-46-15',
  'HUFIT4-46-DF',
  'HUFIT4-46-2-DF',
  'HUFIT4-46-15-DF',
  'HUFIT4PRO-46',
  'HUFIT4PRO-46-4',
  'HUFIT4PRO-46-1',
  'HUFIT4PRO-46-DF',
  'HUFIT4PRO-46-4-DF',
  'HUFIT4PRO-46-1-DF',
  'HUFITSE-46',
  'HUFITSE-46-1',
  'HUFITSE-46-8',
  'HUGT546MM-46',
  'HUGT546MM-46-4',
  'HUGT546MM-46-10',
  'HUGT546MM-46-1',
  'HUGT5PRO46MM-46',
  'HUGT5PRO46MM-46-1',
  'HUGT5PRO46MM-46-24',
  'HUAX3000-66',
  'HUAX3000-66-2',
  'HUAX1WS5203-66',
  'HUAX1WS5203-66-2',
  'HUAX2WS7001-66',
  'HUAX2WS7001-66-2',
  'HUAX2SWS7000-66',
  'HUAX2SWS7000-66-2',
  'HUAX3SAX3000-66',
  'HUAX3SAX3000-66-1',
  'HUBE3-66',
  'HUBE3-66-2',
  'HUBE3-66-1',
  'HUBE3-66-DF',
  'HUBE3-66-2-DF',
  'HUBE3-66-1-DF',
  'HUMESHX1PRO-66-DF',
  'HUMESHX1PRO-66-1-DF',
  'HUAX2SWS7000V2-66',
  'HUAX2SWS7000V2-66-2',
  'HUAX2SWS7000V2-66-1',
  'HUMP1286GB-80',
  'HUMP1286GB-80-6',
  'HUMPSE1284GB-80',
  'HUMPSE1284GB-80-6',
  'HUMPSE1286GB-80',
  'HUMPSE1286GB-80-6',
  'HUMPSE1286GB-80-6-DF',
]);

export default function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [itens, setItens] = useState<Item[]>([]);
  const [ordersCount, setOrdersCount] = useState<number | null>(null);
  const [produtosMap, setProdutosMap] = useState<Record<string, string>>({});
  const [vendedoresMap, setVendedoresMap] = useState<Record<string, string>>({});
  const [skuLinhaMap, setSkuLinhaMap] = useState<Record<string, string>>({});
  const [salesBySeller, setSalesBySeller] = useState<{ sellerId: string; sellerName: string; value: number }[]>([]);
  const [selectedSellerNames, setSelectedSellerNames] = useState<string[]>([]);
  const [sellerDropdownOpen, setSellerDropdownOpen] = useState<boolean>(false);
  const sellerDropdownRef = useRef<HTMLDivElement | null>(null);
  const [selectedStatusNames, setSelectedStatusNames] = useState<string[]>([]);
  const [statusDropdownOpen, setStatusDropdownOpen] = useState<boolean>(false);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);
  // Filtro B2B/B2C
  const [sellerTypeFilter, setSellerTypeFilter] = useState<'all' | 'b2b' | 'b2c'>('all');
  const [calendarDropdownOpen, setCalendarDropdownOpen] = useState<boolean>(false);
const calendarDropdownRef = useRef<HTMLDivElement | null>(null);
// Ordenação para ranking de itens (alinha com Produto)
const [sortBy, setSortBy] = useState<'quantidade' | 'valor'>('quantidade');
const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  // Controle de concorrência e cache de dados estáticos
  const loadTokenRef = useRef(0);
  const loadDebounceRef = useRef<number | null>(null);
  const dataCacheRef = useRef({ produtosLoaded: false, vendedoresLoaded: false, linhasLoaded: false });
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => {
    const parse = (s: string) => {
      const [y, m, d] = s.split('-').map((n) => Number(n));
      if (!y || !m || !d) return undefined;
      return new Date(y, m - 1, d);
    };
    const from = parse(
      (() => {
        const d = new Date();
        d.setDate(d.getDate() - 30);
        return d.toISOString().slice(0, 10);
      })()
    );
    const to = parse(new Date().toISOString().slice(0, 10));
    return { from, to } as DateRange;
  });

  /* Spotlight removido: fundo usa degradês estáticos de header e rodapé */

  // Paginação da tabela de vendedores
  const [sellerPageSize, setSellerPageSize] = useState<number | 'all'>(5);
  const [sellerPageIndex, setSellerPageIndex] = useState<number>(0);

  // Mantemos agregações e carregamento baseados em data_pedido (período sempre por data do pedido)
  const isOnlyFaturado = useMemo(() => {
    if (!selectedStatusNames.length) return false;
    return selectedStatusNames.every((s) => normalizeName(s) === 'faturado');
  }, [selectedStatusNames]);


  async function loadData() {
    // Cancela execuções anteriores quando filtros mudam rápido
    const token = ++loadTokenRef.current;
    setLoading(true);
    setError(null);
    try {
      if (hasSupabase && supabase) {
        const sb = supabase!;
        // Período SEMPRE por data_pedido para manter consistência entre filtros
        const dateCol = 'data_pedido';
        let countQuery = sb.from('pedidos').select('id', { count: 'exact', head: true });
        if (startDate) countQuery = countQuery.gte(dateCol, startDate);
        if (endDate) countQuery = countQuery.lte(dateCol, endDate);
        const countRes = await countQuery;
        if (token !== loadTokenRef.current) return;
        setOrdersCount(countRes.count ?? null);

        // Pedidos filtrados por período (sem limitação de exibição: paginação)
        const pageSize = 1000;
        let offset = 0;
        const pedidosArr: Pedido[] = [];
        while (true) {
          let pageQuery = sb
            .from('pedidos')
            .select('id, total_pedido, valor_frete, data_pedido, data_faturamento, id_vendedor, nome_vendedor, situacao, deposito')
            .order(dateCol, { ascending: false })
            .range(offset, offset + pageSize - 1);
          if (startDate) pageQuery = pageQuery.gte(dateCol, startDate);
          if (endDate) pageQuery = pageQuery.lte(dateCol, endDate);
          const { data: pageData } = await pageQuery;
          if (token !== loadTokenRef.current) return;
          const batch = Array.isArray(pageData) ? pageData : [];
          pedidosArr.push(...batch);
          if (batch.length < pageSize) break;
          offset += pageSize;
        }
        if (token !== loadTokenRef.current) return;
        setPedidos(pedidosArr);

        // Busca itens APENAS dos pedidos coletados, em chunks por pedido_id, para evitar aborts e URLs longas
        const pedidoIds = pedidosArr
          .map((p) => String(p.id).trim())
          .filter((id) => Boolean(id));

        // Se há filtros ativos de vendedor/situação/tipo, restrinja os ids para reduzir volume
        let idsForItems = pedidoIds;
        try {
          const hasSellerFilter = selectedSellerNames.length > 0;
          const hasStatusFilter = selectedStatusNames.length > 0;
          const hasTypeFilter = sellerTypeFilter !== 'all';
          if (hasSellerFilter || hasStatusFilter || hasTypeFilter) {
            const sellerTargets = new Set(selectedSellerNames.map((n) => normalizeName(n)));
            const statusTargets = new Set(selectedStatusNames.map((n) => normalizeName(n)));
            idsForItems = pedidosArr
              .filter((p) => {
                let okSeller = true;
                if (hasSellerFilter) {
                  const rawName = String(p.nome_vendedor || '').trim();
                  const k = normalizeName(rawName);
                  okSeller = sellerTargets.has(k);
                }
                let okStatus = true;
                if (hasStatusFilter) {
                  const s = String(p.situacao || '').trim();
                  const k = normalizeName(s);
                  okStatus = statusTargets.has(k);
                }
                let okType = true;
                if (hasTypeFilter) {
                  const rawName = String(p.nome_vendedor || '').trim();
                  const isB2B = isB2BName(rawName);
                  okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B;
                }
                return okSeller && okStatus && okType;
              })
              .map((p) => String(p.id).trim())
              .filter((id) => Boolean(id));
          }
        } catch {}

        if (token !== loadTokenRef.current) return;
        if (idsForItems.length > 0) {
          const allItems: Item[] = [];
          const chunkSize = 100; // mantém URL curta
          for (let i = 0; i < idsForItems.length; i += chunkSize) {
            const chunk = idsForItems.slice(i, i + chunkSize);
            try {
              const { data: itemsPage } = await sb
                .from('vw_itens_periodo')
                .select('pedido_id, codigo_produto, quantidade, valor_unitario, valor_total')
                .in('pedido_id', chunk);
              if (token !== loadTokenRef.current) return;
              const batch = Array.isArray(itemsPage) ? itemsPage : [];
              allItems.push(...batch);
            } catch (err) {
              // Em caso de erro/abort, segue para o próximo chunk
            }
          }
          if (token !== loadTokenRef.current) return;
          setItens(allItems);
        } else {
          setItens([]);
        }
        // Cacheia dados estáticos para evitar refetch em cada mudança de filtro
        if (!dataCacheRef.current.produtosLoaded) {
          const { data: produtosData } = await sb
            .from('produtos')
            .select('codigo, descricao')
            .limit(5000);
          if (token !== loadTokenRef.current) return;
          const map: Record<string, string> = {};
          for (const p of (produtosData as Produto[] | null) ?? []) {
            if (p?.codigo) map[p.codigo] = p.descricao || p.codigo;
          }
          setProdutosMap(map);
          dataCacheRef.current.produtosLoaded = true;
        }

        if (!dataCacheRef.current.vendedoresLoaded) {
          // Vendedores para mapear nomes
          const { data: vendedoresData } = await sb
            .from('vendedores')
            .select('id_vendedor, nome_vendedor')
            .limit(5000);
          if (token !== loadTokenRef.current) return;
          const vmap: Record<string, string> = {};
          for (const v of (vendedoresData as Vendedor[] | null) ?? []) {
            const id = String(v?.id_vendedor || '').trim();
            if (id) vmap[id] = (v?.nome_vendedor || id).trim();
          }
          setVendedoresMap(vmap);
          dataCacheRef.current.vendedoresLoaded = true;
        }

        if (!dataCacheRef.current.linhasLoaded) {
          // Mapeamento de SKU -> Linha vindo do Supabase (tabela produtos_linha)
          try {
            const { data: linhasData } = await sb
              .from('produtos_linha')
              .select('sku, linha')
              .limit(20000);
            if (token !== loadTokenRef.current) return;
            const lm: Record<string, string> = {};
            for (const row of (linhasData as { sku?: string; linha?: string }[] | null) ?? []) {
              const sku = normalizeSku(String(row?.sku || ''));
              const ln = String(row?.linha || '').trim().toUpperCase();
              if (sku && ln) lm[sku] = ln;
            }
            setSkuLinhaMap(lm);
            dataCacheRef.current.linhasLoaded = true;
          } catch {}
        }
      } else {
        // Fallback local para preview sem .env
        const today = new Date();
        const statuses = ['Aprovado', 'Faturado', 'Cancelado', 'Em Aberto', 'Separação'];
        const mockPedidos = Array.from({ length: 30 }).map((_, i) => {
          const d = new Date(today);
          d.setDate(today.getDate() - i);
          return {
            id: String(i + 1),
            data_pedido: d.toISOString().slice(0, 10),
            total_pedido: Math.round(200 + Math.random() * 800),
            situacao: statuses[i % statuses.length],
            id_vendedor: i % 2 === 0 ? '100' : '200',
            nome_vendedor: i % 2 === 0 ? 'Vendedor Alpha' : 'Vendedor Beta',
          };
        });
        const mockItens = [
          { pedido_id: '1', codigo_produto: 'A', quantidade: 120, valor_unitario: 10, valor_total: 1200 },
          { pedido_id: '2', codigo_produto: 'B', quantidade: 95, valor_unitario: 8, valor_total: 760 },
          { pedido_id: '3', codigo_produto: 'C', quantidade: 80, valor_unitario: 11, valor_total: 880 },
          { pedido_id: '4', codigo_produto: 'D', quantidade: 60, valor_unitario: 12, valor_total: 720 },
          { pedido_id: '5', codigo_produto: 'E', quantidade: 45, valor_unitario: 9, valor_total: 405 },
        ];
        // Aplica filtro por data
        const filteredPedidos = mockPedidos.filter((p) => {
          const d = p.data_pedido || '';
          return (!startDate || d >= startDate) && (!endDate || d <= endDate);
        });
        setPedidos(filteredPedidos);
        const idsSet = new Set(filteredPedidos.map((p) => String(p.id)));
        setItens(mockItens.filter((it) => idsSet.has(String(it.pedido_id))));
        setOrdersCount(filteredPedidos.length);
        setProdutosMap({ A: 'Produto A', B: 'Produto B', C: 'Produto C', D: 'Produto D', E: 'Produto E' });
        setVendedoresMap({
          '100': 'Vendedor Alpha',
          '200': 'Vendedor Beta',
        });
      }
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadDataFast() {
    const token = ++loadTokenRef.current;
    setLoading(true);
    setError(null);
    try {
      if (hasSupabase && supabase) {
        const sb = supabase!;
        const dateCol = 'data_pedido';
        const countKey = makeKey('pedidos-count', { startDate, endDate });
        const count = await cachedFetch<number>(countKey, ONE_HOUR, async () => {
          let q = sb.from('pedidos').select('id', { count: 'exact', head: true });
          if (startDate) q = q.gte(dateCol, startDate);
          if (endDate) q = q.lte(dateCol, endDate);
          const { count, error } = await q;
          if (error) throw new Error(error.message);
          return typeof count === 'number' ? count : 0;
        });
        if (token !== loadTokenRef.current) return;
        setOrdersCount(count);

        const pedidosViewKey = makeViewKey('geral-pedidos-view', { startDate, endDate });
        const prePedidos = getViewCache<Pedido[]>(pedidosViewKey);
        if (prePedidos && prePedidos.length > 0) setPedidos(prePedidos);

        const itensViewKey = makeViewKey('geral-itens-view', { startDate, endDate, sellerTypeFilter, sellers: selectedSellerNames.map((n)=>normalizeName(n)).sort(), statuses: selectedStatusNames.map((n)=>normalizeName(n)).sort() });
        const preItens = getViewCache<Item[]>(itensViewKey);
        if (preItens && preItens.length > 0) setItens(preItens);

        const pageSize = 1000;
        let offset = 0;
        const pedidosArr: Pedido[] = [];
        while (true) {
          const pageKey = makeKey('pedidos-page', { startDate, endDate, offset, pageSize });
          const batch = await cachedFetch<Pedido[]>(pageKey, ONE_HOUR, async () => {
            let pageQuery = sb
              .from('pedidos')
              .select('id, total_pedido, valor_frete, data_pedido, data_faturamento, id_vendedor, nome_vendedor, situacao, deposito')
              .order(dateCol, { ascending: false })
              .range(offset, offset + pageSize - 1);
            if (startDate) pageQuery = pageQuery.gte(dateCol, startDate);
            if (endDate) pageQuery = pageQuery.lte(dateCol, endDate);
            const { data, error } = await pageQuery;
            if (error) throw new Error(error.message);
            return Array.isArray(data) ? (data as Pedido[]) : [];
          });
          if (token !== loadTokenRef.current) return;
          pedidosArr.push(...batch);
          if (batch.length < pageSize) break;
          offset += pageSize;
        }
        if (token !== loadTokenRef.current) return;
        setPedidos(pedidosArr);
        setViewCache(pedidosViewKey, pedidosArr);

        const produtosKey = makeKey('produtos-map', {});
        const pmap = await cachedFetch<Record<string, string>>(produtosKey, ONE_HOUR, async () => {
          const { data, error } = await sb.from('produtos').select('codigo, descricao').limit(5000);
          if (error) throw new Error(error.message);
          const map: Record<string, string> = {};
          for (const p of (data as Produto[] | null) ?? []) {
            if (p?.codigo) map[p.codigo] = p.descricao || p.codigo;
          }
          return map;
        });
        if (token !== loadTokenRef.current) return;
        setProdutosMap(pmap);

        const vendedoresKey = makeKey('vendedores-map', {});
        const vmap = await cachedFetch<Record<string, string>>(vendedoresKey, ONE_HOUR, async () => {
          const { data, error } = await sb.from('vendedores').select('id_vendedor, nome_vendedor').limit(5000);
          if (error) throw new Error(error.message);
          const vm: Record<string, string> = {};
          for (const v of (data as Vendedor[] | null) ?? []) {
            const id = String(v?.id_vendedor || '').trim();
            if (id) vm[id] = (v?.nome_vendedor || id).trim();
          }
          return vm;
        });
        if (token !== loadTokenRef.current) return;
        setVendedoresMap(vmap);

        const linhasKey = makeKey('sku-linha-map', {});
        const lm = await cachedFetch<Record<string, string>>(linhasKey, ONE_HOUR, async () => {
          const { data, error } = await sb.from('produtos_linha').select('sku, linha').limit(20000);
          if (error) throw new Error(error.message);
          const lm: Record<string, string> = {};
          for (const row of (data as { sku?: string; linha?: string }[] | null) ?? []) {
            const sku = normalizeSku(String(row?.sku || ''));
            const ln = String(row?.linha || '').trim().toUpperCase();
            if (sku && ln) lm[sku] = ln;
          }
          return lm;
        }).catch(() => ({}));
        if (token !== loadTokenRef.current) return;
        setSkuLinhaMap(lm);

        let idsForItems = pedidosArr.map((p) => String(p.id).trim()).filter(Boolean);
        const hasSellerFilter = selectedSellerNames.length > 0;
        const hasStatusFilter = selectedStatusNames.length > 0;
        const hasTypeFilter = sellerTypeFilter !== 'all';
        if (hasSellerFilter || hasStatusFilter || hasTypeFilter) {
          const targetsSeller = new Set(selectedSellerNames.map((n) => normalizeName(n)));
          const targetsStatus = new Set(selectedStatusNames.map((n) => normalizeName(n)));
          idsForItems = pedidosArr
            .filter((p) => {
              let okSeller = true;
              if (hasSellerFilter) {
                const id = String(p.id_vendedor || '').trim();
                const nameFromPedidos = String(p.nome_vendedor || '').trim();
                const sellerName = vmap[id] || nameFromPedidos || id;
                okSeller = targetsSeller.has(normalizeName(sellerName));
              }
              let okStatus = true;
              if (hasStatusFilter) {
                okStatus = targetsStatus.has(normalizeName(String(p.situacao || '').trim()));
              }
              let okType = true;
              if (hasTypeFilter) {
                const rawName = String(p.nome_vendedor || '').trim();
                const isB2B = isB2BName(rawName);
                okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B;
              }
              return okSeller && okStatus && okType;
            })
            .map((p) => String(p.id).trim())
            .filter(Boolean);
        }

        const allItems: Item[] = [];
        const chunkSize = 100;
        const chunks: string[][] = [];
        for (let i = 0; i < idsForItems.length; i += chunkSize) chunks.push(idsForItems.slice(i, i + chunkSize));
        const CONCURRENCY = 6;
        let lastUpdate = performance.now();
        for (let i = 0; i < chunks.length; i += CONCURRENCY) {
          const group = chunks.slice(i, i + CONCURRENCY);
          const pages = await Promise.all(
            group.map(async (chunk) => {
              try {
                const itemsKey = makeKey('pedido-itens-chunk', { ids: chunk });
                const page = await cachedFetch<Item[]>(itemsKey, ONE_HOUR, async () => {
                  const { data, error } = await sb
                    .from('vw_itens_periodo')
                    .select('pedido_id, codigo_produto, quantidade, valor_unitario, valor_total')
                    .in('pedido_id', chunk);
                  if (error) throw new Error(error.message);
                  return Array.isArray(data) ? (data as Item[]) : [];
                });
                return page;
              } catch {
                return [];
              }
            })
          );
          if (token !== loadTokenRef.current) return;
          for (const page of pages) allItems.push(...page);
          const now = performance.now();
          const isLast = i + CONCURRENCY >= chunks.length;
          if (isLast || now - lastUpdate > 300) {
            setItens([...allItems]);
            lastUpdate = now;
          }
        }
        if (token !== loadTokenRef.current) return;
        setItens(allItems);
        setViewCache(itensViewKey, allItems);
      } else {
        // Fallback local para preview sem .env
        const today = new Date();
        const statuses = ['Aprovado', 'Faturado', 'Cancelado', 'Em Aberto', 'Separação'];
        const mockPedidos = Array.from({ length: 30 }).map((_, i) => {
          const d = new Date(today);
          d.setDate(today.getDate() - i);
          return {
            id: String(i + 1),
            data_pedido: d.toISOString().slice(0, 10),
            total_pedido: Math.round(200 + Math.random() * 800),
            situacao: statuses[i % statuses.length],
            id_vendedor: i % 2 === 0 ? '100' : '200',
            nome_vendedor: i % 2 === 0 ? 'Vendedor Alpha' : 'Vendedor Beta',
          };
        });
        const mockItens = [
          { pedido_id: '1', codigo_produto: 'A', quantidade: 120, valor_unitario: 10, valor_total: 1200 },
          { pedido_id: '2', codigo_produto: 'B', quantidade: 95, valor_unitario: 8, valor_total: 760 },
          { pedido_id: '3', codigo_produto: 'C', quantidade: 80, valor_unitario: 11, valor_total: 880 },
          { pedido_id: '4', codigo_produto: 'D', quantidade: 60, valor_unitario: 12, valor_total: 720 },
          { pedido_id: '5', codigo_produto: 'E', quantidade: 45, valor_unitario: 9, valor_total: 405 },
        ];
        const filteredPedidos = mockPedidos.filter((p) => {
          const d = p.data_pedido || '';
          return (!startDate || d >= startDate) && (!endDate || d <= endDate);
        });
        setPedidos(filteredPedidos);
        const idsSet = new Set(filteredPedidos.map((p) => String(p.id)));
        setItens(mockItens.filter((it) => idsSet.has(String(it.pedido_id))));
        setOrdersCount(filteredPedidos.length);
        setProdutosMap({ A: 'Produto A', B: 'Produto B', C: 'Produto C', D: 'Produto D', E: 'Produto E' });
        setVendedoresMap({
          '100': 'Vendedor Alpha',
          '200': 'Vendedor Beta',
        });
      }
    } catch (e: any) {
      if (token !== loadTokenRef.current) return;
      setError(e?.message ?? String(e));
    } finally {
      if (token === loadTokenRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (hasSupabase && supabase) {
      const sb = supabase!;
      const channel = sb
        .channel('orders_dashboard')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => {
          loadDataFast();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'pedido_itens' }, () => {
          loadDataFast();
        })
        .subscribe();

      return () => {
        try { sb.removeChannel(channel); } catch {}
      };
    }
  }, []);

  // Debounce para evitar múltiplos carregamentos concorrentes em mudanças rápidas de filtros
  useEffect(() => {
    if (loadDebounceRef.current) {
      clearTimeout(loadDebounceRef.current);
    }
    loadDebounceRef.current = window.setTimeout(() => {
      loadDataFast();
    }, 250);
    return () => {
      if (loadDebounceRef.current) {
        clearTimeout(loadDebounceRef.current);
        loadDebounceRef.current = null;
      }
    };
  }, [startDate, endDate, selectedStatusNames, isOnlyFaturado, sellerTypeFilter, selectedSellerNames]);

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    function onClickOutside(ev: MouseEvent) {
      const targets = [
        { open: sellerDropdownOpen, ref: sellerDropdownRef, close: () => setSellerDropdownOpen(false) },
        { open: statusDropdownOpen, ref: statusDropdownRef, close: () => setStatusDropdownOpen(false) },
        { open: calendarDropdownOpen, ref: calendarDropdownRef, close: () => setCalendarDropdownOpen(false) },
      ];
      for (const t of targets) {
        if (!t.open) continue;
        const el = t.ref.current;
        if (el && ev.target instanceof Node && !el.contains(ev.target)) {
          t.close();
        }
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [sellerDropdownOpen, statusDropdownOpen, calendarDropdownOpen]);

  // Sincroniza a seleção do calendário com os estados de startDate/endDate
  useEffect(() => {
    const toISO = (d: Date) => d.toISOString().slice(0, 10);
    const parse = (s: string) => {
      const [y, m, d] = s.split('-').map((n) => Number(n));
      if (!y || !m || !d) return undefined;
      return new Date(y, m - 1, d);
    };
    const from = startDate ? parse(startDate) : undefined;
    const to = endDate ? parse(endDate) : from;
    setDateRange(from ? { from, to } : undefined);
  }, [startDate, endDate]);

  const itensPorPedido = useMemo(() => {
    const map: Record<string, Item[]> = {};
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim();
      if (!pid) continue;
      (map[pid] ||= []).push(it);
    }
    return map;
  }, [itens]);

  // Lista de vendedores disponíveis (por período), unificados por nome para o seletor da tabela
  const sellerNamesAll = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const p of pedidos) {
      const sellerId = String(p.id_vendedor || '').trim();
      const nameFromPedidos = p.nome_vendedor ? String(p.nome_vendedor).trim() : '';
      const sellerName = vendedoresMap[sellerId] || nameFromPedidos || sellerId;
      const key = normalizeName(sellerName);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      names.push(sellerName);
    }
    return names.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [pedidos, vendedoresMap]);

  // Lista de situações disponíveis (por período)
  const statusNamesAll = useMemo(() => {
    const seen = new Set<string>();
    const arr: string[] = [];
    for (const p of pedidos) {
      const s = String(p.situacao || '').trim();
      const key = normalizeName(s);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      arr.push(s);
    }
    return arr.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [pedidos]);


  // Pedidos filtrados por vendedores, situações e tipo selecionados
  const pedidosFiltrados = useMemo(() => {
    const hasSeller = selectedSellerNames.length > 0;
    const hasStatus = selectedStatusNames.length > 0;
    const hasType = sellerTypeFilter !== 'all';
    const targetsSeller = new Set(selectedSellerNames.map((n) => normalizeName(n)));
    const targetsStatus = new Set(selectedStatusNames.map((n) => normalizeName(n)));
    return pedidos.filter((p) => {
      let okSeller = true;
      if (hasSeller) {
        const sellerId = String(p.id_vendedor || '').trim();
        const nameFromPedidos = p.nome_vendedor ? String(p.nome_vendedor).trim() : '';
        const sellerName = vendedoresMap[sellerId] || nameFromPedidos || sellerId;
        const key = normalizeName(sellerName);
        okSeller = targetsSeller.has(key);
      }
      let okStatus = true;
      if (hasStatus) {
        const s = String(p.situacao || '').trim();
        const k = normalizeName(s);
        okStatus = targetsStatus.has(k);
      }
      let okType = true;
      if (hasType) {
        const rawName = p.nome_vendedor ? String(p.nome_vendedor).trim() : (vendedoresMap[String(p.id_vendedor || '').trim()] || '');
        const isB2B = isB2BName(rawName);
        okType = sellerTypeFilter === 'b2b' ? isB2B : !isB2B;
      }
      return okSeller && okStatus && okType;
    });
  }, [pedidos, vendedoresMap, selectedSellerNames, selectedStatusNames, sellerTypeFilter]);

  const totalFaturamento = useMemo(() => {
    if (!pedidosFiltrados.length) return 0;
    return pedidosFiltrados.reduce((acc, p) => {
      const diretoRaw = p[TOTAL_KEY as keyof Pedido];
      const direto = typeof diretoRaw === 'number' ? diretoRaw : Number(diretoRaw) || 0;
      const freteRaw = p['valor_frete'];
      const frete = typeof freteRaw === 'number' ? freteRaw : Number(freteRaw) || 0;
      if (direto) {
        return acc + Math.max(0, direto - (frete || 0));
      }
      // Fallback: soma via itens, ignorando itens cujo nome contenha FRETE
      const pid = String(p.id).trim();
      const itensDoPedido = itensPorPedido[pid] || [];
      const viaItens = itensDoPedido.reduce((s, it) => {
        const code = String(it.codigo_produto || '');
        const name = String(produtosMap[code] || code).toUpperCase();
        if (name.includes('FRETE')) return s;
        const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0;
        const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0;
        const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
        return s + (vt || q * vu);
      }, 0);
      return acc + viaItens;
    }, 0);
  }, [pedidosFiltrados, itensPorPedido, produtosMap]);

  // Quantidade total de itens vendidos no período
  const quantidadeItensVendidos = useMemo(() => {
    if (!pedidosFiltrados.length || !itens.length) return 0;
    const ids = new Set(pedidosFiltrados.map((p) => String(p.id).trim()));
    let total = 0;
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim();
      if (!ids.has(pid)) continue;
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
      total += q;
    }
    return total;
  }, [pedidosFiltrados, itens]);

  const vendaDiaria = useMemo(() => {
    const dateKey = 'data_pedido';
    const byDay: Record<string, number> = {};
    if (!pedidosFiltrados.length) return [] as { date: string; value: number }[];
    for (const p of pedidosFiltrados) {
      const raw = p[dateKey as keyof Pedido];
      const s = raw ? String(raw) : '';
      const day = s
        ? (s.length >= 10 ? s.slice(0, 10) : new Date(s).toISOString().slice(0, 10))
        : 'N/A';
      const diretoRaw = p[TOTAL_KEY as keyof Pedido];
      const direto = typeof diretoRaw === 'number' ? diretoRaw : Number(diretoRaw) || 0;
      const freteRaw = p['valor_frete'];
      const frete = typeof freteRaw === 'number' ? freteRaw : Number(freteRaw) || 0;
      let valor = 0;
      if (direto) {
        valor = Math.max(0, direto - (frete || 0));
      } else {
        const pid = String(p.id).trim();
        const itensDoPedido = itensPorPedido[pid] || [];
        valor = itensDoPedido.reduce((sum, it) => {
          const code = String(it.codigo_produto || '');
          const name = String(produtosMap[code] || code).toUpperCase();
          if (name.includes('FRETE')) return sum;
          const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0;
          const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0;
          const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
          return sum + (vt || q * vu);
        }, 0);
      }
      byDay[day] = (byDay[day] ?? 0) + valor;
    }
    return Object.entries(byDay)
      .sort(([a], [b]) => (a > b ? 1 : -1))
      .map(([date, value]) => ({ date, value }));
  }, [pedidosFiltrados, itensPorPedido, produtosMap, isOnlyFaturado]);

  // Venda diária comparativa: mês atual vs mês anterior (por dia do mês)
  const vendaDiariaComparativa = useMemo(() => {
    const dateKey = 'data_pedido';
    const end = endDate ? new Date(endDate) : new Date();
    const currentYear = end.getFullYear();
    const currentMonth = end.getMonth(); // 0-11
    const prevDate = new Date(currentYear, currentMonth - 1, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonth = prevDate.getMonth();

    function valorPedido(p: Pedido): number {
      const diretoRaw = p[TOTAL_KEY as keyof Pedido];
      const direto = typeof diretoRaw === 'number' ? diretoRaw : Number(diretoRaw) || 0;
      const freteRaw = p['valor_frete'];
      const frete = typeof freteRaw === 'number' ? freteRaw : Number(freteRaw) || 0;
      if (direto) return Math.max(0, direto - (frete || 0));
      const pid = String(p.id).trim();
      const itensDoPedido = itensPorPedido[pid] || [];
      const viaItens = itensDoPedido.reduce((sum, it) => {
        const code = String(it.codigo_produto || '');
        const name = String(produtosMap[code] || code).toUpperCase();
        if (name.includes('FRETE')) return sum;
        const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0;
        const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0;
        const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
        return sum + (vt || q * vu);
      }, 0);
      return viaItens;
    }

    const byDayCurrent: Record<number, number> = {};
    const byDayPrev: Record<number, number> = {};

    for (const p of pedidosFiltrados) {
      const raw = p[dateKey as keyof Pedido];
      const s = raw ? String(raw) : '';
      const d = s ? new Date(s) : null;
      if (!d || isNaN(d.getTime())) continue;
      const y = d.getFullYear();
      const m = d.getMonth();
      const day = d.getDate();
      const val = valorPedido(p);
      if (y === currentYear && m === currentMonth) {
        byDayCurrent[day] = (byDayCurrent[day] ?? 0) + val;
      } else if (y === prevYear && m === prevMonth) {
        byDayPrev[day] = (byDayPrev[day] ?? 0) + val;
      }
    }

    const daysInCurrentMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const data: { label: string; current: number; previous: number }[] = [];
    for (let day = 1; day <= daysInCurrentMonth; day++) {
      const label = String(day).padStart(2, '0');
      data.push({ label, current: byDayCurrent[day] ?? 0, previous: byDayPrev[day] ?? 0 });
    }
    return data;
  }, [pedidosFiltrados, itensPorPedido, endDate, isOnlyFaturado]);

  // Vendas por vendedor dentro do período (usa total_pedido com fallback via itens)
  const vendasPorVendedor = useMemo(() => {
    const totalsByName: Record<string, number> = {};
    const displayByName: Record<string, string> = {};
    const source = pedidosFiltrados;
    if (!source.length) return [] as { sellerId: string; sellerName: string; value: number }[];
    for (const p of source) {
      const sellerId = String(p.id_vendedor || '').trim();
      const sellerNameRaw = p.nome_vendedor ? String(p.nome_vendedor).trim() : '';
      const sellerName = vendedoresMap[sellerId] || sellerNameRaw || sellerId;
      const key = normalizeName(sellerName);
      if (!key) continue;
      const diretoRaw = p[TOTAL_KEY as keyof Pedido];
      const direto = typeof diretoRaw === 'number' ? diretoRaw : Number(diretoRaw) || 0;
      const freteRaw = p['valor_frete'];
      const frete = typeof freteRaw === 'number' ? freteRaw : Number(freteRaw) || 0;
      let valor = 0;
      if (direto) {
        valor = Math.max(0, direto - (frete || 0));
      } else {
        const pid = String(p.id).trim();
        const itensDoPedido = itensPorPedido[pid] || [];
        valor = itensDoPedido.reduce((sum, it) => {
          const code = String(it.codigo_produto || '');
          const name = String(produtosMap[code] || code).toUpperCase();
          if (name.includes('FRETE')) return sum;
          const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0;
          const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0;
          const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
          return sum + (vt || q * vu);
        }, 0);
      }
      totalsByName[key] = (totalsByName[key] ?? 0) + valor;
      if (!displayByName[key]) displayByName[key] = sellerName;
    }
    const arr = Object.entries(totalsByName).map(([key, value]) => ({
      sellerId: key,
      sellerName: displayByName[key] || key,
      value,
    }));
    return arr.sort((a, b) => b.value - a.value);
  }, [pedidosFiltrados, itensPorPedido, vendedoresMap, produtosMap]);

  // Resumo por vendedor seguindo layout com colunas: Vendedor, Pedidos, Itens, Valor
  const vendedoresResumo = useMemo(() => {
    const source = pedidosFiltrados;
    if (!source.length) return [] as { sellerId: string; sellerName: string; pedidos: number; itens: number; valor: number }[];
    const stats: Record<string, { name: string; pedidos: number; itens: number; valor: number }> = {};
    for (const p of source) {
      const sellerId = String(p.id_vendedor || '').trim();
      const sellerNameRaw = p.nome_vendedor ? String(p.nome_vendedor).trim() : '';
      const sellerName = vendedoresMap[sellerId] || sellerNameRaw || sellerId;
      const key = normalizeName(sellerName);
      if (!key) continue;
      const pid = String(p.id).trim();
      const itensDoPedido = itensPorPedido[pid] || [];
      const diretoRaw = p[TOTAL_KEY as keyof Pedido];
      const direto = typeof diretoRaw === 'number' ? diretoRaw : Number(diretoRaw) || 0;
      const freteRaw = p['valor_frete'];
      const frete = typeof freteRaw === 'number' ? freteRaw : Number(freteRaw) || 0;
      const valorPedidoAtual = direto
        ? Math.max(0, direto - (frete || 0))
        : itensDoPedido.reduce((sum, it) => {
            const code = String(it.codigo_produto || '');
            const name = String(produtosMap[code] || code).toUpperCase();
            if (name.includes('FRETE')) return sum;
            const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0;
            const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0;
            const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
            return sum + (vt || q * vu);
          }, 0);
      const itensQuant = itensDoPedido.reduce((sum, it) => {
        const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
        return sum + q;
      }, 0);
      const s = stats[key] || { name: sellerName, pedidos: 0, itens: 0, valor: 0 };
      s.pedidos += 1;
      s.itens += itensQuant;
      s.valor += valorPedidoAtual;
      stats[key] = s;
    }
    const arr = Object.entries(stats).map(([sellerId, s]) => ({
      sellerId,
      sellerName: s.name,
      pedidos: s.pedidos,
      itens: s.itens,
      valor: s.valor,
    }));
    return arr.sort((a, b) => b.valor - a.valor);
  }, [pedidosFiltrados, itensPorPedido, vendedoresMap, produtosMap]);

  // Página atual de vendedores conforme page size/index
  const vendedoresResumoPage = useMemo(() => {
    if (sellerPageSize === 'all') return vendedoresResumo;
    const start = sellerPageIndex * sellerPageSize;
    const end = start + sellerPageSize;
    return vendedoresResumo.slice(start, end);
  }, [vendedoresResumo, sellerPageSize, sellerPageIndex]);

  // Reset de página ao mudar page size ou os dados
  useEffect(() => {
    setSellerPageIndex(0);
  }, [sellerPageSize, vendedoresResumo.length]);

  const rankItens = useMemo(() => {
    const counts: Record<string, { quantidade: number; valor: number }> = {};
    const sourceItems: Item[] = (() => {
      const acc: Item[] = [];
      for (const p of pedidosFiltrados) {
        const pid = String(p.id).trim();
        acc.push(...(itensPorPedido[pid] || []));
      }
      return acc;
    })();
    for (const it of sourceItems) {
      const code = it.codigo_produto || 'Desconhecido';
      const name = produtosMap[code] || code;
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
      const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0;
      const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0;
      const valor = vt || q * vu;
      const s = counts[name] || { quantidade: 0, valor: 0 };
      s.quantidade += q;
      s.valor += valor;
      counts[name] = s;
    }
    const arr = Object.entries(counts).map(([name, s]) => ({ name, value: sortBy === 'quantidade' ? s.quantidade : s.valor }));
    return arr.sort((a, b) => (sortDir === 'asc' ? a.value - b.value : b.value - a.value));
  }, [pedidosFiltrados, itensPorPedido, produtosMap, sortBy, sortDir]);

  // Linhas de produto: HUAWEI e 1HORA
  const linhasResumo = useMemo(() => {
    const stats: Record<string, { faturamento: number; quantidade: number }> = {};
    if (!pedidosFiltrados.length) return stats;
    const ids = new Set(pedidosFiltrados.map((p) => String(p.id).trim()));
    for (const it of itens) {
      const pid = String(it.pedido_id || '').trim();
      if (!ids.has(pid)) continue;
      const code = String(it.codigo_produto || '');
      const name = produtosMap[code] || code;
      const text = `${code} ${name}`.toUpperCase();
      const textNoSpace = text.replace(/\s+/g, '');
      // Primeiro, tenta classificar por SKU com listas oficiais
      const codeNorm = normalizeSku(code);
      let linha: string | null = null;
      // Mapeamento vindo do banco tem prioridade
      const fromDb = skuLinhaMap[codeNorm];
      if (fromDb) {
        linha = fromDb;
      } else if (SKUS_HUAWEI.has(codeNorm)) {
        linha = 'HUAWEI';
      } else if (SKUS_1HORA.has(codeNorm)) {
        linha = '1HORA';
      } else {
        // Fallback por heurística no nome/código
        if (/HUA\s*-?\s*WEI/.test(text) || text.includes('HUAWEI') || text.includes('HUAVEI')) linha = 'HUAWEI';
        else if (textNoSpace.includes('1HORA') || /1\s*-?\s*HORA/.test(text)) linha = '1HORA';
        else linha = 'OUTROS';
      }
      const q = typeof it.quantidade === 'number' ? it.quantidade : Number(it.quantidade) || 0;
      const vu = typeof it.valor_unitario === 'number' ? it.valor_unitario : Number(it.valor_unitario) || 0;
      const vt = typeof it.valor_total === 'number' ? it.valor_total : Number(it.valor_total) || 0;
      const valor = vt || q * vu;
      const s = stats[linha] || { faturamento: 0, quantidade: 0 };
      s.faturamento += valor;
      s.quantidade += q;
      stats[linha] = s;
    }
    return stats;
  }, [pedidosFiltrados, itens, produtosMap, skuLinhaMap]);

  const quantidadePorLinha = useMemo(() => {
    return Object.entries(linhasResumo)
      .map(([linha, s]) => ({ line: linha, value: s.quantidade }))
      .sort((a, b) => b.value - a.value);
  }, [linhasResumo]);

  return (
    <div className="space-y-6">
      {/* Conteúdo principal com filtros no topo dos cards */}
      <main className="space-y-6 pt-4">
          {/* Filtro de período com calendário de intervalo */}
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
                    if (!s) return '';
                    const [y, m, d] = s.split('-');
                    return `${d}/${m}/${y}`;
                  };
                  return `${fmt(startDate)} – ${fmt(endDate)}`;
                })()}
              </button>
              {calendarDropdownOpen && (
                <div className="glass-popover calendar-theme absolute z-30 top-full left-0 mt-2 p-2" ref={calendarDropdownRef}>
                  <Calendar
                    mode="range"
                    defaultMonth={dateRange?.from}
                    selected={dateRange}
                    onSelect={(range) => {
                      setDateRange(range);
                      const toISO = (d: Date) => d.toISOString().slice(0, 10);
                      const from = range?.from ? toISO(range.from) : '';
                      const to = range?.to ? toISO(range.to) : range?.from ? toISO(range.from) : '';
                      setStartDate(from);
                      setEndDate(to);
                      if (range?.from && range?.to) {
                        setCalendarDropdownOpen(false);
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
                const d = new Date();
                const end = d.toISOString().slice(0, 10);
                d.setDate(d.getDate() - 30);
                const start = d.toISOString().slice(0, 10);
                setStartDate(start);
                setEndDate(end);
              }}
            >
              Últimos 30 dias
            </button>
            {/* Ordenação (igual Produto) */}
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
                className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
                value={sellerTypeFilter}
                onChange={(e) => setSellerTypeFilter(e.target.value as 'all' | 'b2b' | 'b2c')}
              >
                <option value="all">Todos</option>
                <option value="b2b">B2B</option>
                <option value="b2c">B2C</option>
              </select>
            </div>
            {/* Filtro por vendedores (igual Produto) */}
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
                    {selectedSellerNames.length > 0 && (
                      <button
                        type="button"
                        className="glass-field text-xs px-2 py-1 rounded transition-colors"
                        onClick={() => setSelectedSellerNames([])}
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                  <ul className="space-y-1">
                    {sellerNamesAll.map((name) => {
                      const checked = selectedSellerNames.includes(name);
                      return (
                        <li key={name}>
                          <label className="flex items-center gap-2 py-1 px-2 whitespace-nowrap rounded-md hover:bg-white/40">
                            <input
                              type="checkbox"
                              className="accent-teal-500"
                              checked={checked}
                              onChange={(e) => {
                                const isChecked = e.target.checked;
                                setSelectedSellerNames((prev) => {
                                  if (isChecked) return prev.includes(name) ? prev : [...prev, name];
                                  return prev.filter((n) => n !== name);
                                });
                              }}
                            />
                            <span className="text-sm">{name}</span>
                          </label>
                        </li>
                      );
                    })}
                    {sellerNamesAll.length === 0 && (
                      <li className="text-xs text-muted-foreground">Sem vendedores no período</li>
                    )}
                  </ul>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      className="glass-field text-xs px-2 py-1 rounded transition-colors"
                      onClick={() => setSelectedSellerNames(sellerNamesAll)}
                    >
                      Selecionar todos
                    </button>
                    <button
                      type="button"
                      className="glass-field text-xs px-2 py-1 rounded transition-colors"
                      onClick={() => setSellerDropdownOpen(false)}
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              )}
            </div>
            {/* Filtro por situação (igual Produto) */}
            <div className="relative" ref={statusDropdownRef}>
              <button
                type="button"
                className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
                onClick={() => setStatusDropdownOpen((v) => !v)}
              >
                {selectedStatusNames.length > 0 ? `Situação (${selectedStatusNames.length})` : 'Situação'}
              </button>
              {statusDropdownOpen && (
                <div className="glass-popover absolute z-30 top-full left-0 mt-2 p-2 w-64 max-h-64 overflow-y-auto">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-muted-foreground">Filtrar por situação</span>
                    {selectedStatusNames.length > 0 && (
                      <button
                        type="button"
                        className="glass-field text-xs px-2 py-1 rounded transition-colors"
                        onClick={() => setSelectedStatusNames([])}
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                  <ul className="space-y-1">
                    {statusNamesAll.map((name) => {
                      const checked = selectedStatusNames.includes(name);
                      return (
                        <li key={name}>
                          <label className="flex items-center gap-2 py-1 px-2 whitespace-nowrap rounded-md hover:bg-white/40">
                            <input
                              type="checkbox"
                              className="accent-teal-500"
                              checked={checked}
                              onChange={(e) => {
                                const isChecked = e.target.checked;
                                setSelectedStatusNames((prev) => {
                                  if (isChecked) return prev.includes(name) ? prev : [...prev, name];
                                  return prev.filter((n) => n !== name);
                                });
                              }}
                            />
                            <span className="text-sm">{name}</span>
                          </label>
                        </li>
                      );
                    })}
                    {statusNamesAll.length === 0 && (
                      <li className="text-xs text-muted-foreground">Sem situações no período</li>
                    )}
                  </ul>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      className="glass-field text-xs px-2 py-1 rounded transition-colors"
                      onClick={() => setSelectedStatusNames(statusNamesAll)}
                    >
                      Selecionar todos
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
              )}
            </div>
          </div>

      {/* Cards de resumo no topo: faturamento, pedidos, itens vendidos */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
            <div className="text-2xl font-bold">{(selectedSellerNames.length || selectedStatusNames.length || sellerTypeFilter !== 'all') ? pedidosFiltrados.length : (ordersCount ?? pedidos.length)}</div>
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

      {/* Gráfico principal abaixo dos cards */}
      <section className="mt-4">
        <Card>
          <CardHeader>
            <CardTitle>Vendas diárias</CardTitle>
          </CardHeader>
          <CardContent>
            <AreaChartInteractive data={vendaDiaria} />
          </CardContent>
        </Card>
      </section>

      {/* Ranking por itens e comparação por linhas lado a lado */}
      <section className="mt-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ChartPieDonutText data={rankItens} title="Ranking de itens (quantidade)" metricLabel="Itens" />
          <ChartBarLinhas
            data={quantidadePorLinha}
            title="Quantidade por linha"
            description="Base no período, vendedor, tipo e situação selecionados"
            metricLabel="Itens"
            valueType="number"
          />
        </div>
      </section>

      {/* Tabela de vendas por vendedor */}
      <section>
        <Card>
          <CardHeader>
            <CardTitle>Vendas por vendedor</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center gap-4 mb-2">
              {/* Filtro por vendedores */}
              <div className="flex items-center gap-2">
                <label className="text-sm">Filtrar por vendedores</label>
                <div className="relative" ref={sellerDropdownRef}>
                  <button
                    type="button"
                    className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
                    onClick={() => setSellerDropdownOpen((v) => !v)}
                  >
                    {selectedSellerNames.length > 0
                      ? `Selecionados: ${selectedSellerNames.length}`
                      : 'Selecionar vendedores'}
                  </button>
                  {sellerDropdownOpen && (
                    <div className="glass-popover absolute z-10 mt-2 p-2 max-h-64 overflow-auto">
                      {sellerNamesAll.map((name) => {
                        const checked = selectedSellerNames.includes(name);
                        return (
                          <label key={name} className="flex items-center gap-2 py-1 px-2 whitespace-nowrap rounded-md hover:bg-white/40">
                            <input
                              type="checkbox"
                              className="accent-teal-500"
                              checked={checked}
                              onChange={(e) => {
                                const isChecked = e.target.checked;
                                setSelectedSellerNames((prev) => {
                                  if (isChecked) {
                                    return prev.includes(name) ? prev : [...prev, name];
                                  }
                                  return prev.filter((n) => n !== name);
                                });
                              }}
                            />
                            <span className="text-sm">{name}</span>
                          </label>
                        );
                      })}
                      {sellerNamesAll.length === 0 && (
                        <div className="text-xs text-muted-foreground">Sem vendedores no período</div>
                      )}
                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          className="glass-field text-xs px-2 py-1 rounded transition-colors"
                          onClick={() => setSelectedSellerNames(sellerNamesAll)}
                        >
                          Selecionar todos
                        </button>
                        {selectedSellerNames.length > 0 && (
                          <button
                            type="button"
                            className="glass-field text-xs px-2 py-1 rounded transition-colors"
                            onClick={() => setSelectedSellerNames([])}
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Filtro por situação */}
              <div className="flex items-center gap-2">
                <label className="text-sm">Filtrar por situação</label>
                <div className="relative" ref={statusDropdownRef}>
                  <button
                    type="button"
                    className="glass-field text-xs px-3 py-2 rounded-lg transition-colors"
                    onClick={() => setStatusDropdownOpen((v) => !v)}
                  >
                    {selectedStatusNames.length > 0
                      ? `Selecionadas: ${selectedStatusNames.length}`
                      : 'Selecionar situações'}
                  </button>
                  {statusDropdownOpen && (
                    <div className="glass-popover absolute z-10 mt-2 p-2 max-h-64 overflow-auto">
                      {statusNamesAll.map((name) => {
                        const checked = selectedStatusNames.includes(name);
                        return (
                          <label key={name} className="flex items-center gap-2 py-1 px-2 whitespace-nowrap rounded-md hover:bg-white/40">
                            <input
                              type="checkbox"
                              className="accent-teal-500"
                              checked={checked}
                              onChange={(e) => {
                                const isChecked = e.target.checked;
                                setSelectedStatusNames((prev) => {
                                  if (isChecked) {
                                    return prev.includes(name) ? prev : [...prev, name];
                                  }
                                  return prev.filter((n) => n !== name);
                                });
                              }}
                            />
                            <span className="text-sm">{name}</span>
                          </label>
                        );
                      })}
                      {statusNamesAll.length === 0 && (
                        <div className="text-xs text-muted-foreground">Sem situações no período</div>
                      )}
                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          className="glass-field text-xs px-2 py-1 rounded transition-colors"
                          onClick={() => setSelectedStatusNames(statusNamesAll)}
                        >
                          Selecionar todos
                        </button>
                        {selectedStatusNames.length > 0 && (
                          <button
                            type="button"
                            className="glass-field text-xs px-2 py-1 rounded transition-colors"
                            onClick={() => setSelectedStatusNames([])}
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            {/* Rodapé sutil da tabela com paginação */}
            <div className="overflow-x-auto mt-2">
              {/* Mantém altura mínima equivalente ao número selecionado em "Mostrar" (5 por padrão) para evitar colapso do container e permitir scroll dos filtros */}
              <div
                className="w-full"
                style={{ minHeight: sellerPageSize === 'all' ? undefined : `${(Number(sellerPageSize) || 5) * 44 + 40}px` }}
              >
              <table className="w-full caption-bottom text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="h-10 px-2 text-left">Vendedor</th>
                    <th className="h-10 px-2 text-right">Pedidos</th>
                    <th className="h-10 px-2 text-right">Itens</th>
                    <th className="h-10 px-2 text-right">Valor vendido</th>
                  </tr>
                </thead>
                <tbody>
                  {vendedoresResumoPage.map((row) => (
                    <tr key={row.sellerId} className="border-b">
                      <td className="p-2 align-middle">{row.sellerName}</td>
                      <td className="p-2 align-middle text-right">{row.pedidos}</td>
                      <td className="p-2 align-middle text-right">{row.itens.toLocaleString('pt-BR')}</td>
                      <td className="p-2 align-middle text-right">{row.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                    </tr>
                  ))}
                  {vendedoresResumo.length === 0 && (
                    <tr>
                      <td className="p-2" colSpan={4}>Sem dados no período</td>
                    </tr>
                  )}
                </tbody>
              </table>
              </div>
              {/* Barra de controle sutil no rodapé, como no exemplo */}
              <div className="mt-2">
                <div className="flex items-center justify-between rounded-xl border border-white/30 bg-[hsl(var(--card)/0.50)] backdrop-blur-xl ring-1 ring-white/20 shadow-sm px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs">Mostrar</span>
                    <select
                      className="text-xs px-2 py-1 rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner focus:outline-none hover:bg-[hsl(var(--card)/0.60)] transition-colors"
                      value={sellerPageSize === 'all' ? 'all' : String(sellerPageSize)}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSellerPageSize(v === 'all' ? 'all' : Number(v));
                      }}
                    >
                      <option value="5">5</option>
                      <option value="10">10</option>
                      <option value="20">20</option>
                      <option value="all">Todos</option>
                    </select>
                  </div>
                  {sellerPageSize !== 'all' && (
                    <div className="flex items-center gap-1">
                      {(() => {
                        const totalPages = Math.max(1, Math.ceil(vendedoresResumo.length / sellerPageSize));
                        const canPrev = sellerPageIndex > 0;
                        const canNext = sellerPageIndex + 1 < totalPages;
                        return (
                          <>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canPrev}
                              aria-label="Primeira página"
                              onClick={() => setSellerPageIndex(0)}
                            >
                              «
                            </button>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canPrev}
                              aria-label="Página anterior"
                              onClick={() => setSellerPageIndex((p) => Math.max(0, p - 1))}
                            >
                              ‹
                            </button>
                            <span className="text-xs text-muted-foreground mx-2">
                              Página {sellerPageIndex + 1} de {totalPages}
                            </span>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canNext}
                              aria-label="Próxima página"
                              onClick={() => setSellerPageIndex((p) => (p + 1 < totalPages ? p + 1 : p))}
                            >
                              ›
                            </button>
                            <button
                              type="button"
                              className="h-7 w-7 grid place-items-center rounded-md border border-white/30 bg-[hsl(var(--card)/0.55)] shadow-inner hover:bg-[hsl(var(--card)/0.60)] transition-colors disabled:opacity-50"
                              disabled={!canNext}
                              aria-label="Última página"
                              onClick={() => setSellerPageIndex(totalPages - 1)}
                            >
                              »
                            </button>
                          </>
                        );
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
      </main>
    </div>
  );
}
