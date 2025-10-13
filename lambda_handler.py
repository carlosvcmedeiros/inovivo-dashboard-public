import os
import asyncio
from typing import Any, Dict

from api_client import obter_lista_ids
from index_proccess import processar_pedidos_por_indice
from ingest_ijson_async import process_file_async


def _env_bool(name: str, default: bool = True) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return str(val).lower() in ("1", "true", "yes", "y")


def _resolve_token() -> str:
    base = os.getenv("BASE", "MG").upper()
    if base == "SP":
        return os.getenv("TOKEN_TINY_SP", "")
    return os.getenv("TOKEN_TINY_MG", "")


async def run_pipeline(event: Dict[str, Any]) -> Dict[str, Any]:
    token = _resolve_token()
    if not token:
        raise ValueError("TOKEN_TINY_MG/SP não definido nas variáveis de ambiente")

    data_inicial = os.getenv("DATA_INICIAL", "01/09/2025")
    data_final = os.getenv("DATA_FINAL", "30/09/2025")
    max_paginas = int(os.getenv("MAX_PAGINAS", "3"))

    filtros = {"dataInicial": data_inicial, "dataFinal": data_final}

    # 1) Obter IDs paginados
    ids = obter_lista_ids(token=token, filtros=filtros, max_paginas=max_paginas)

    # 2) Processar pedidos por índice e salvar checkpoint em /tmp
    checkpoint_path = "/tmp/pedidos_detalhes_final.json"
    processar_pedidos_por_indice(
        ids,
        token=token,
        checkpoint_cada=50,
        caminho_checkpoint=checkpoint_path,
    )

    # 3) Ingestão assíncrona no Supabase
    batch_size = int(os.getenv("BATCH_SIZE", "2000"))
    skip_items_exists = _env_bool("SKIP_ITEMS_EXISTS", True)
    dry_run = _env_bool("DRY_RUN", False)
    await process_file_async(
        checkpoint_path,
        batch_size,
        skip_existing_items=skip_items_exists,
        dry_run=dry_run,
        out_dir="/tmp/payload_out",
        limit=None,
    )

    return {"ids_processados": len(ids), "checkpoint": checkpoint_path}


def handler(event, context):
    """Handler síncrono para AWS Lambda (orquestra pipeline)."""
    return asyncio.get_event_loop().run_until_complete(run_pipeline(event or {}))


# Para execução local de teste
if __name__ == "__main__":
    asyncio.run(run_pipeline({}))