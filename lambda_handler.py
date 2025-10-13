import os
import asyncio
from typing import Any, Dict, List

from api_client import obter_lista_ids
from index_proccess import processar_pedidos_por_indice
from ingest_ijson_async import process_file_async


def _env_bool(name: str, default: bool = True) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return str(val).lower() in ("1", "true", "yes", "y")


def _token_for_base(base: str) -> str:
    base_u = (base or "MG").upper()
    if base_u == "SP":
        return os.getenv("TOKEN_TINY_SP", "")
    return os.getenv("TOKEN_TINY_MG", "")


def _env_for_base(base: str, name: str, default: str) -> str:
    # Permite overrides por base, ex.: DATA_INICIAL_SP, MAX_PAGINAS_MG
    base_u = (base or "MG").upper()
    val = os.getenv(f"{name}_{base_u}")
    if val is not None:
        return val
    return os.getenv(name, default)


async def run_pipeline_for_base(base: str) -> Dict[str, Any]:
    token = _token_for_base(base)
    if not token:
        raise ValueError(f"TOKEN_TINY_{base.upper()} não definido nas variáveis de ambiente")

    data_inicial = _env_for_base(base, "DATA_INICIAL", "01/09/2025")
    data_final = _env_for_base(base, "DATA_FINAL", "30/09/2025")
    max_paginas = int(_env_for_base(base, "MAX_PAGINAS", "3"))

    filtros = {"dataInicial": data_inicial, "dataFinal": data_final}

    # 1) Obter IDs paginados
    ids = obter_lista_ids(token=token, filtros=filtros, max_paginas=max_paginas)

    # 2) Processar pedidos por índice e salvar checkpoint em /tmp, separado por base
    checkpoint_path = f"/tmp/pedidos_detalhes_final_{base.upper()}.json"
    processar_pedidos_por_indice(
        ids,
        token=token,
        checkpoint_cada=50,
        caminho_checkpoint=checkpoint_path,
    )

    # 3) Ingestão assíncrona no Supabase
    batch_size = int(_env_for_base(base, "BATCH_SIZE", "2000"))
    skip_items_exists = _env_bool(_env_for_base(base, "SKIP_ITEMS_EXISTS", "true"))
    dry_run = _env_bool(_env_for_base(base, "DRY_RUN", "false"))
    await process_file_async(
        checkpoint_path,
        batch_size,
        skip_existing_items=skip_items_exists,
        dry_run=dry_run,
        out_dir=f"/tmp/payload_out_{base.upper()}",
        limit=None,
    )

    return {"base": base.upper(), "ids_processados": len(ids), "checkpoint": checkpoint_path}


async def run_pipeline(event: Dict[str, Any]) -> Dict[str, Any]:
    # Event pode informar bases: ["MG","SP"], senão usa env BASES ou BASE
    bases: List[str] = event.get("bases") or []
    if not bases:
        bases_env = os.getenv("BASES")
        if bases_env:
            bases = [b.strip() for b in bases_env.split(",") if b.strip()]
    if not bases:
        bases = [os.getenv("BASE", "MG")]

    results = []
    for b in bases:
        res = await run_pipeline_for_base(b)
        results.append(res)
    return {"results": results}


def handler(event, context):
    """Handler síncrono para AWS Lambda (orquestra pipeline por base)."""
    return asyncio.get_event_loop().run_until_complete(run_pipeline(event or {}))


# Para execução local de teste
if __name__ == "__main__":
    asyncio.run(run_pipeline({"bases": ["MG", "SP"]}))