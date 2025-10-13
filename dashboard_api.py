from typing import Optional, Dict, Any, List
from datetime import datetime

from fastapi import FastAPI, Query
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from supabase_config import get_supabase_client


app = FastAPI(title="Inovivo Dashboard API", version="0.1.0")

# CORS (facilita consumo futuro por um frontend)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def parse_date(date_str: Optional[str]) -> Optional[str]:
    """Recebe 'YYYY-MM-DD' e valida/normaliza; retorna None se vazio/invalid."""
    if not date_str:
        return None
    try:
        # Normaliza para 'YYYY-MM-DD'
        dt = datetime.strptime(date_str.strip(), "%Y-%m-%d")
        return dt.strftime("%Y-%m-%d")
    except Exception:
        return None


@app.get("/health")
def health() -> Dict[str, Any]:
    return {"status": "ok"}


@app.get("/stats")
def stats(
    start_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
    end_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
) -> JSONResponse:
    """Totais para cards do dashboard, com filtro de período opcional."""
    supabase = get_supabase_client()

    start = parse_date(start_date)
    end = parse_date(end_date)

    try:
        query = supabase.table("pedidos").select("*")
        if start:
            query = query.gte("data_pedido", start)
        if end:
            query = query.lte("data_pedido", end)

        pedidos_resp = query.execute()
        pedidos: List[Dict[str, Any]] = pedidos_resp.data or []

        total_pedidos = len(pedidos)
        total_vendas = sum(float(p.get("valor_total") or 0) for p in pedidos)

        # clientes únicos por CPF/CNPJ (fallback para código)
        clientes_keys = set()
        for p in pedidos:
            key = p.get("cliente_cpf_cnpj") or p.get("cliente_codigo")
            if key:
                clientes_keys.add(key)
        total_clientes = len(clientes_keys)

        # produtos: tentar contar na tabela 'produtos' se existir
        try:
            produtos_resp = supabase.table("produtos").select("id", count="exact").execute()
            total_produtos = produtos_resp.count if hasattr(produtos_resp, "count") else (
                len(produtos_resp.data or [])
            )
        except Exception:
            total_produtos = 0

        return JSONResponse(
            {
                "totalVendas": total_vendas,
                "totalPedidos": total_pedidos,
                "totalClientes": total_clientes,
                "totalProdutos": total_produtos,
                "periodo": {"start": start, "end": end},
            }
        )
    except Exception as e:
        return JSONResponse(
            {"error": "Falha ao obter estatísticas", "detail": str(e)}, status_code=500
        )


@app.get("/sales_overview")
def sales_overview(
    start_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
    end_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
) -> JSONResponse:
    """Total de vendas por mês no período informado."""
    supabase = get_supabase_client()

    start = parse_date(start_date)
    end = parse_date(end_date)

    try:
        query = supabase.table("pedidos").select("data_pedido, valor_total")
        if start:
            query = query.gte("data_pedido", start)
        if end:
            query = query.lte("data_pedido", end)

        resp = query.execute()
        rows: List[Dict[str, Any]] = resp.data or []

        # agrega por mês
        totals: Dict[str, float] = {}
        for r in rows:
            dt_raw = r.get("data_pedido")
            try:
                dt = datetime.strptime(dt_raw, "%Y-%m-%d") if isinstance(dt_raw, str) else dt_raw
                key = dt.strftime("%Y-%m")
            except Exception:
                # tenta outra normalização
                try:
                    dt = datetime.fromisoformat(str(dt_raw))
                    key = dt.strftime("%Y-%m")
                except Exception:
                    key = "desconhecido"

            totals[key] = totals.get(key, 0.0) + float(r.get("valor_total") or 0)

        # ordena por mês
        series = [
            {"month": k, "total": v} for k, v in sorted(totals.items(), key=lambda kv: kv[0])
        ]

        return JSONResponse({"periodo": {"start": start, "end": end}, "series": series})
    except Exception as e:
        return JSONResponse(
            {"error": "Falha ao obter visão de vendas", "detail": str(e)}, status_code=500
        )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("dashboard_api:app", host="0.0.0.0", port=8000, reload=True)