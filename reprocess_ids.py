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


# Lista de IDs para reprocessar (pode editar direto aqui)
IDS_TO_REPROCESS: List[Union[int, str]] = [
  849078353,
  849090544,
  849107018,
  849068118,
  849078479,
  849086607,
  849068090,
  849087685,
  849087729,
  849090515,
  849094760,
  849104435,
  849068183,
  849073566,
  849076617,
  849087767,
  849093650,
  849103961,
  849090536,
  849090577,
  849090601,
  849090619,
  849091400,
  849091942,
  849092914,
  849093933,
  849094217,
  849095769,
  849096106,
  849096279,
  849097012,
  849097148,
  849098351,
  849098484,
  849107656,
  849106683,
  849106235,
  849106585,
  849106588,
  849106589,
  849106591,
  849106624,
  849106634,
  849106636,
  849106637,
  849106654,
  849106670,
  849106686,
  849106687,
  849106692,
  849106734,
  849106747,
  849106767,
  849106768,
  849106775,
  849106797,
  849106805,
  849106821,
  849106822,
  849106831,
  849106835,
  849106863,
  849106891,
  849106892,
  849106906,
  849106917,
  849106925,
  849106927,
  849106937,
  849106939,
  849106945,
  849106946,
  849106963,
  849106972,
  849106987,
  849106988,
  849106991,
  849107028,
  849107034,
  849107050,
  849107056,
  849107057,
  849107059,
  849107062,
  849107063,
  849107064,
  849107067,
  849107069,
  849107128,
  849107130,
  849107131,
  849107134,
  849107164,
  849107180,
  849107182,
  849107183,
  849107218,
  849107231,
  849107233,
  849107234,
  849107235,
  849107258,
  849107272,
  849107273,
  849107275,
  849107298,
  849107301,
  849107303,
  849107319,
  849107327,
  849107339,
  849107341,
  849107342,
  849107357,
  849107362,
  849107373,
  849107390,
  849107403,
  849107407,
  849107417,
  849107432,
  849107434,
  849107450,
  849107471,
  849107472,
  849107474,
  849107504,
  849107505,
  849107521,
  849107523,
  849107536,
  849107538,
  849107539,
  849107556,
  849107564,
  849107565,
  849107567,
  849107570,
  849107583,
  849107603,
  849107609,
  849107616,
  849107629,
  849107635,
  849107636,
  849107638,
  849107667,
  849107676,
  849107678,
  849107691,
  849107710,
  849107711,
  849107722,
]


def _token_for_base(base: str) -> str:
    base_u = (base or "MG").upper()
    if base_u == "SP":
        return os.getenv("TOKEN_TINY_SP", "")
    return os.getenv("TOKEN_TINY_MG", "")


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
        # sem data, não filtra
        return True
    di_d = _parse_date_br(di) if di else None
    df_d = _parse_date_br(df) if df else None
    if di_d and d0 < di_d:
        return False
    if df_d and d0 > df_d:
        return False
    return True


async def run_reprocess_for_base(
    base: str,
    ids: Optional[List[Union[int, str]]] = None,
    data_inicial: Optional[str] = None,
    data_final: Optional[str] = None,
    max_paginas: Optional[int] = None,
    batch_size: int = 2000,
    skip_items_exists: bool = True,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """Reprocessa pedidos por base usando IDs fornecidos e/ou período desejado.

    - Se `ids` for fornecido, usa somente eles.
    - Se `ids` for vazio e `data_inicial`/`data_final` estiverem definidos, coleta IDs via pesquisa.
    - Aplica filtro de período sobre `data_pedido` antes de enviar à ingestão.
    """
    token = _token_for_base(base)
    if not token:
        raise ValueError(f"TOKEN_TINY_{base.upper()} não definido nas variáveis de ambiente")

    # 1) Determinar IDs
    ids_final: List[Union[int, str]] = []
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
        return {"base": base.upper(), "ids_processados": 0, "checkpoint": None, "motivo": "sem_ids"}

    # 2) Processar por índice e obter mapa bruto
    checkpoint_path = f"/tmp/pedidos_detalhes_ids_{base.upper()}.json"
    resultados = processar_pedidos_por_indice(
        ids_final,
        token=token,
        sleep_between=0.7,
        max_retries=5,
        checkpoint_cada=50,
        caminho_checkpoint=checkpoint_path,
    )

    # 3) Aplicar filtro de período em data_pedido (se definido)
    if data_inicial or data_final:
        filtrados: Dict[str, Dict[str, Any]] = {}
        for oid, rec in resultados.items():
            if _within_range(rec, data_inicial, data_final):
                filtrados[oid] = rec
        resultados = filtrados
        # reescreve checkpoint filtrado
        with open(checkpoint_path, "w", encoding="utf-8") as f:
            json.dump(resultados, f, ensure_ascii=False, indent=2)

    # 4) Ingestão assíncrona
    await process_file_async(
        checkpoint_path,
        batch_size,
        skip_existing_items=skip_items_exists,
        dry_run=dry_run,
        out_dir=f"/tmp/payload_out_{base.upper()}",
        limit=None,
        force_update_pedidos=True,
    )

    return {
        "base": base.upper(),
        "ids_processados": len(ids_final),
        "ids_validos_para_periodo": len(resultados),
        "checkpoint": checkpoint_path,
    }


async def run_reprocess(event: Dict[str, Any]) -> Dict[str, Any]:
    bases: List[str] = event.get("bases") or []
    if not bases:
        bases_env = os.getenv("BASES")
        if bases_env:
            bases = [b.strip() for b in bases_env.split(",") if b.strip()]
    if not bases:
        bases = [os.getenv("BASE", "MG")]

    ids = event.get("ids")  # opcional: lista de IDs
    data_inicial = event.get("dataInicial")
    data_final = event.get("dataFinal")
    max_paginas = event.get("maxPaginas")
    batch_size = int(event.get("batchSize") or os.getenv("BATCH_SIZE", "2000"))
    skip_items_exists_raw = event.get("skipItemsExists") or os.getenv("SKIP_ITEMS_EXISTS", "true")
    dry_run_raw = event.get("dryRun") or os.getenv("DRY_RUN", "false")

    def _to_bool(v: Union[str, bool]) -> bool:
        return str(v).lower() in ("1", "true", "yes", "y", "on")

    skip_items_exists = _to_bool(skip_items_exists_raw)
    dry_run = _to_bool(dry_run_raw)

    results = []
    for base in bases:
        res = await run_reprocess_for_base(
            base,
            ids=ids,
            data_inicial=data_inicial,
            data_final=data_final,
            max_paginas=max_paginas,
            batch_size=batch_size,
            skip_items_exists=skip_items_exists,
            dry_run=dry_run,
        )
        results.append(res)
    return {"results": results}


def handler(event, context):
    """Handler compatível com AWS Lambda para reprocessar por IDs/período."""
    return asyncio.get_event_loop().run_until_complete(run_reprocess(event or {}))


if __name__ == "__main__":
    # Execução local simples usando a lista de IDs embutida.
    # Personalize `DATA_INICIAL_CODE`/`DATA_FINAL_CODE` se desejar filtrar por período.
    DATA_INICIAL_CODE: Optional[str] = None  # exemplo: "12/10/2025"
    DATA_FINAL_CODE: Optional[str] = None    # exemplo: "14/10/2025"
    event = {
        "bases": [os.getenv("BASE", "MG")],
        "ids": IDS_TO_REPROCESS,
        "dataInicial": DATA_INICIAL_CODE,
        "dataFinal": DATA_FINAL_CODE,
        "batchSize": int(os.getenv("BATCH_SIZE", "2000")),
        "skipItemsExists": os.getenv("SKIP_ITEMS_EXISTS", "true"),
        "dryRun": os.getenv("DRY_RUN", "false"),
    }
    print(asyncio.run(run_reprocess(event)))