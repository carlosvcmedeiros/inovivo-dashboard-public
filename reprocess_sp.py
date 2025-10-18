import os
import json
import asyncio
from typing import Any, Dict, List, Optional, Union
from datetime import datetime
from dotenv import load_dotenv

from api_client import obter_lista_ids
from index_proccess import processar_pedidos_por_indice
from ingest_ijson_async import process_file_async

# Carrega variáveis de ambiente locais (tokens Tiny e Supabase)
load_dotenv('.env.local')


def _parse_date_br(s: Optional[str]) -> Optional[datetime.date]:
    if not s:
        return None
    try:
        return datetime.strptime(s.strip(), "%d/%m/%Y").date()
    except Exception:
        return None


def _within_range(rec: Dict[str, Any], di: Optional[str], df: Optional[str]) -> bool:
    if not di and not df:
        return True
    d0 = _parse_date_br(rec.get("data_pedido"))
    if not d0:
        return True
    di_d = _parse_date_br(di) if di else None
    df_d = _parse_date_br(df) if df else None
    if di_d and d0 < di_d:
        return False
    if df_d and d0 > df_d:
        return False
    return True


async def run_reprocess_sp(
    ids: Optional[List[Union[int, str]]] = None,
    data_inicial: Optional[str] = None,
    data_final: Optional[str] = None,
    max_paginas: Optional[int] = None,
    batch_size: int = 2000,
    skip_items_exists: bool = True,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """Reprocessa pedidos para a base SP usando período fornecido (e opcionalmente IDs)."""
    token = os.getenv("TOKEN_TINY_SP", "")
    if not token:
        raise ValueError("TOKEN_TINY_SP não definido nas variáveis de ambiente")

    # Determinar IDs (preferir período)
    if ids and len(ids) > 0:
        ids_final = [str(i).strip() for i in ids]
    else:
        filtros = {}
        if data_inicial:
            filtros["dataInicial"] = data_inicial
        if data_final:
            filtros["dataFinal"] = data_final
        ids_final = obter_lista_ids(token=token, filtros=filtros or None, max_paginas=max_paginas)

    if not ids_final:
        return {"base": "SP", "ids_processados": 0, "checkpoint": None, "motivo": "sem_ids"}

    # Processar por índice e obter mapa bruto
    checkpoint_path = "/tmp/pedidos_detalhes_ids_SP.json"
    resultados = processar_pedidos_por_indice(
        ids_final,
        token=token,
        sleep_between=0.7,
        max_retries=5,
        checkpoint_cada=50,
        caminho_checkpoint=checkpoint_path,
    )

    # Aplicar filtro de período em data_pedido (se definido)
    if data_inicial or data_final:
        filtrados: Dict[str, Dict[str, Any]] = {}
        for oid, rec in resultados.items():
            if _within_range(rec, data_inicial, data_final):
                filtrados[oid] = rec
        resultados = filtrados
        with open(checkpoint_path, "w", encoding="utf-8") as f:
            json.dump(resultados, f, ensure_ascii=False, indent=2)

    # Ingestão assíncrona (força update de pedidos)
    await process_file_async(
        checkpoint_path,
        batch_size,
        skip_existing_items=skip_items_exists,
        dry_run=dry_run,
        out_dir="/tmp/payload_out_SP",
        limit=None,
        force_update_pedidos=True,
    )

    return {
        "base": "SP",
        "ids_processados": len(ids_final),
        "ids_validos_para_periodo": len(resultados),
        "checkpoint": checkpoint_path,
    }


async def run_reprocess(event: Dict[str, Any]) -> Dict[str, Any]:
    ids = event.get("ids")
    data_inicial = event.get("dataInicial") or os.getenv("DATA_INICIAL")
    data_final = event.get("dataFinal") or os.getenv("DATA_FINAL")
    max_paginas = event.get("maxPaginas") or os.getenv("MAX_PAGINAS")
    batch_size = int(event.get("batchSize") or os.getenv("BATCH_SIZE", "2000"))
    skip_items_exists_raw = event.get("skipItemsExists") or os.getenv("SKIP_ITEMS_EXISTS", "true")
    dry_run_raw = event.get("dryRun") or os.getenv("DRY_RUN", "false")

    def _to_bool(v: Union[str, bool]) -> bool:
        return str(v).lower() in ("1", "true", "yes", "y", "on")

    skip_items_exists = _to_bool(skip_items_exists_raw)
    dry_run = _to_bool(dry_run_raw)

    res = await run_reprocess_sp(
        ids=ids,
        data_inicial=data_inicial,
        data_final=data_final,
        max_paginas=int(max_paginas) if max_paginas else None,
        batch_size=batch_size,
        skip_items_exists=skip_items_exists,
        dry_run=dry_run,
    )
    return {"results": [res]}


def handler(event, context):
    """Handler AWS Lambda para reprocessar SP por período/IDs."""
    return asyncio.get_event_loop().run_until_complete(run_reprocess(event or {}))