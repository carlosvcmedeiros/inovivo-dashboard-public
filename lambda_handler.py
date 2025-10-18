import os
import asyncio
from typing import Any, Dict, List
import boto3
from botocore.exceptions import ClientError

from api_client import obter_lista_ids
from index_proccess import processar_pedidos_por_indice
from ingest_ijson_async import process_file_async


def _env_bool(name: str, default: bool = True) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return str(val).lower() in ("1", "true", "yes", "y")

def _bool_from_str(val: str, default: bool = False) -> bool:
    """Interpreta uma string como booleano sem consultar env.
    Útil quando já temos o valor vindo de _env_for_base.
    """
    if val is None:
        return default
    return str(val).lower() in ("1", "true", "yes", "y", "on")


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


def _s3_bucket_and_prefix() -> tuple[str | None, str]:
    bucket = os.getenv("CHECKPOINT_BUCKET")
    prefix = os.getenv("CHECKPOINT_PREFIX", "checkpoints")
    return bucket, prefix


def _s3_key_for_checkpoint(base: str, data_inicial: str, data_final: str) -> str:
    # Normaliza datas para nome de arquivo (dd-mm-aaaa)
    def norm(d: str) -> str:
        return d.replace("/", "-")
    return f"{base.upper()}/{norm(data_inicial)}_{norm(data_final)}.json"


def _download_checkpoint_if_exists(bucket: str, key: str, local_path: str) -> bool:
    s3 = boto3.client("s3")
    try:
        s3.head_object(Bucket=bucket, Key=key)
    except ClientError:
        return False
    try:
        s3.download_file(bucket, key, local_path)
        print(f"📥 Checkpoint S3 baixado: s3://{bucket}/{key} -> {local_path}")
        return True
    except Exception as e:
        print(f"⚠️ Falha ao baixar checkpoint S3: {e}")
        return False


def _upload_checkpoint_to_s3(bucket: str, key: str, local_path: str) -> None:
    s3 = boto3.client("s3")
    try:
        s3.upload_file(local_path, bucket, key)
        print(f"📤 Checkpoint enviado para s3://{bucket}/{key}")
    except Exception as e:
        print(f"⚠️ Falha ao enviar checkpoint ao S3: {e}")


async def run_pipeline_for_base(base: str, overrides: Dict[str, Any] | None = None) -> Dict[str, Any]:
    token = _token_for_base(base)
    if not token:
        raise ValueError(f"TOKEN_TINY_{base.upper()} não definido nas variáveis de ambiente")

    # Permite overrides vindos do evento
    data_inicial = _env_for_base(base, "DATA_INICIAL", "01/09/2025")
    data_final = _env_for_base(base, "DATA_FINAL", "30/09/2025")
    max_paginas = int(_env_for_base(base, "MAX_PAGINAS", "3"))
    if overrides:
        di = overrides.get("dataInicial")
        df = overrides.get("dataFinal")
        mp = overrides.get("maxPaginas")
        if isinstance(di, str) and di.strip():
            data_inicial = di.strip()
        if isinstance(df, str) and df.strip():
            data_final = df.strip()
        try:
            if mp is not None:
                max_paginas = int(mp)
        except Exception:
            pass

    filtros = {"dataInicial": data_inicial, "dataFinal": data_final}

    # 1) Obter IDs paginados
    ids = obter_lista_ids(token=token, filtros=filtros, max_paginas=max_paginas)

    # Se nenhum ID foi obtido (possivelmente por rate limit), não segue para ingestão
    if not ids:
        return {"base": base.upper(), "ids_processados": 0, "checkpoint": None, "motivo": "sem_ids_rate_limit_ou_filtros"}

    # 2) Processar pedidos por índice e salvar checkpoint em /tmp, separado por base
    checkpoint_path = f"/tmp/pedidos_detalhes_final_{base.upper()}.json"
    # Se configurado, tenta baixar checkpoint anterior de S3 para retomar
    bucket, prefix = _s3_bucket_and_prefix()
    s3_key = None
    if bucket:
        s3_key = f"{prefix}/{_s3_key_for_checkpoint(base, data_inicial, data_final)}"
        _download_checkpoint_if_exists(bucket, s3_key, checkpoint_path)
    processar_pedidos_por_indice(
        ids,
        token=token,
        checkpoint_cada=50,
        caminho_checkpoint=checkpoint_path,
    )

    # Envia checkpoint atualizado para S3 (se configurado)
    if bucket and s3_key:
        _upload_checkpoint_to_s3(bucket, s3_key, checkpoint_path)

    # 3) Ingestão assíncrona no Supabase
    batch_size = int(_env_for_base(base, "BATCH_SIZE", "2000"))
    # Corrige interpretação de booleanos: usa o valor direto em vez de buscar env por nome
    skip_items_exists = _bool_from_str(_env_for_base(base, "SKIP_ITEMS_EXISTS", "true"))
    dry_run = _bool_from_str(_env_for_base(base, "DRY_RUN", "false"))
    if overrides:
        bs = overrides.get("batchSize")
        sie = overrides.get("skipItemsExists")
        dr = overrides.get("dryRun")
        try:
            if bs is not None:
                batch_size = int(bs)
        except Exception:
            pass
        if isinstance(sie, (str, bool)):
            skip_items_exists = _bool_from_str(str(sie))
        if isinstance(dr, (str, bool)):
            dry_run = _bool_from_str(str(dr))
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
    # Overrides opcionais
    overrides = {
        "dataInicial": event.get("dataInicial"),
        "dataFinal": event.get("dataFinal"),
        "maxPaginas": event.get("maxPaginas"),
        "batchSize": event.get("batchSize"),
        "skipItemsExists": event.get("skipItemsExists"),
        "dryRun": event.get("dryRun"),
    }
    for b in bases:
        res = await run_pipeline_for_base(b, overrides)
        results.append(res)
    return {"results": results}


def handler(event, context):
    """Handler síncrono para AWS Lambda (orquestra pipeline por base)."""
    return asyncio.get_event_loop().run_until_complete(run_pipeline(event or {}))


# Para execução local de teste
if __name__ == "__main__":
    asyncio.run(run_pipeline({"bases": ["MG", "SP"]}))