import os
import re
import json
import asyncio
from decimal import Decimal
from datetime import datetime
from typing import Dict, Any, List, Tuple, Optional, Set

import ijson
import httpx
from dotenv import load_dotenv

# Carrega env (SUPABASE_URL, SUPABASE_ANON_KEY)
load_dotenv('.env.local')
SUPABASE_URL = os.getenv('SUPABASE_URL')
SUPABASE_KEY = os.getenv('SUPABASE_ANON_KEY')

HEADERS = {
    "apikey": SUPABASE_KEY or "",
    "Authorization": f"Bearer {SUPABASE_KEY or ''}",
    "Content-Type": "application/json",
    "Prefer": "resolution=merge-duplicates",  # habilita upsert
}


def parse_date_br(s: Optional[str]) -> Optional[str]:
    if not s or not s.strip():
        return None
    try:
        return datetime.strptime(s.strip(), "%d/%m/%Y").date().isoformat()
    except Exception:
        return None


def only_digits(s: Optional[str]) -> str:
    return re.sub(r"\D+", "", s or "")


def derive_canal(rec: Dict[str, Any]) -> Optional[str]:
    # Observação: o schema atual não possui coluna de canal em 'pedidos'.
    # Mantemos a derivação para uso futuro ou logs, mas não enviamos ao banco.
    if rec.get("intermediador", {}).get("nome"):
        return rec["intermediador"]["nome"]
    if rec.get("ecommerce", {}).get("nomeEcommerce"):
        return rec["ecommerce"]["nomeEcommerce"]
    for m in rec.get("marcadores") or []:
        desc = (m.get("marcador") or {}).get("descricao")
        if desc:
            return desc
    return None


def to_money(value: Any) -> str:
    try:
        d = Decimal(str(value if value is not None else "0")).quantize(Decimal("0.01"))
        # Mantém o valor real sem limitar artificialmente
        return str(d)
    except Exception:
        return "0.00"


def normalize_order(rec: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]], List[Dict[str, Any]], Optional[Dict[str, Any]]]:
    pedido_id = rec.get("id")
    cliente = rec.get("cliente") or {}
    cpf_cnpj_norm = only_digits(cliente.get("cpf_cnpj"))
    canal_nome = derive_canal(rec)  # não usado no payload atual

    # Pedido (schema silver)
    pedido = {
        "id": pedido_id,
        "numero": rec.get("numero"),
        "numero_ecommerce": rec.get("numero_ecommerce"),
        "numero_pedido_ecommerce": rec.get("numero_pedido_ecommerce"),
        "data_pedido": parse_date_br(rec.get("data_pedido")),
        "data_prevista": parse_date_br(rec.get("data_prevista")),
        "data_faturamento": parse_date_br(rec.get("data_faturamento")),
        "data_envio": parse_date_br(rec.get("data_envio")),
        "data_entrega": parse_date_br(rec.get("data_entrega")),
        "cpf_cnpj_cliente": cpf_cnpj_norm or None,
        "id_vendedor": (rec.get("id_vendedor") or None) if (rec.get("id_vendedor") not in ("", "0")) else None,
        "nome_vendedor": rec.get("nome_vendedor") or None,
        "valor_frete": to_money(rec.get("valor_frete")),
        "valor_desconto": to_money(rec.get("valor_desconto")),
        "outras_despesas": to_money(rec.get("outras_despesas")),
        "total_produtos": to_money(rec.get("total_produtos")),
        "total_pedido": to_money(rec.get("total_pedido")),
        "situacao": rec.get("situacao"),
        "deposito": rec.get("deposito"),
        "forma_pagamento": (rec.get("forma_pagamento") or None),
        "nome_transportador": (rec.get("nome_transportador") or None),
        "codigo_rastreamento": (rec.get("codigo_rastreamento") or None),
        "obs": (rec.get("observacao") or rec.get("obs") or None),
        "obs_interna": (rec.get("obs_interna") or None),
    }

    # Cliente (dimensão auxiliar)
    cliente_norm: Optional[Dict[str, Any]] = None
    if cpf_cnpj_norm:
        cliente_norm = {
            "cpf_cnpj": cpf_cnpj_norm,
            "nome": cliente.get("nome"),
            "nome_fantasia": cliente.get("nome_fantasia"),
            "tipo_pessoa": cliente.get("tipo_pessoa"),
            "ie": cliente.get("ie"),
            "endereco": cliente.get("endereco"),
            "numero": cliente.get("numero"),
            "complemento": cliente.get("complemento"),
            "bairro": cliente.get("bairro"),
            "cidade": cliente.get("cidade"),
            "uf": cliente.get("uf"),
            "cep": only_digits(cliente.get("cep")),
            "fone": cliente.get("fone"),
            "email": cliente.get("email"),
        }

    # Itens
    itens: List[Dict[str, Any]] = []
    for idx, wrap in enumerate(rec.get("itens") or []):
        item = wrap.get("item") or {}
        # O schema atual usa quantidade integer
        qtd_raw = item.get("quantidade", 0) or 0
        try:
            qtd_int = int(Decimal(str(qtd_raw)))
        except Exception:
            qtd_int = int(qtd_raw) if isinstance(qtd_raw, int) else 0
        unit = Decimal(str(item.get("valor_unitario", "0") or "0")).quantize(Decimal("0.01"))
        itens.append({
            "pedido_id": pedido_id,
            "codigo_produto": item.get("codigo"),
            "quantidade": qtd_int,
            "valor_unitario": str(unit),
            "valor_total": str((Decimal(qtd_int) * unit).quantize(Decimal("0.01"))),
        })

    vendedor_norm: Optional[Dict[str, Any]] = None
    id_vend = pedido.get("id_vendedor")
    if id_vend:
        vendedor_norm = {
            "id_vendedor": id_vend,
            "nome_vendedor": pedido.get("nome_vendedor"),
            "ativo": True,
        }

    return pedido, cliente_norm, itens, vendedor_norm


async def upsert_batch(client: httpx.AsyncClient, table: str, rows: List[Dict[str, Any]], on_conflict: Optional[str]) -> int:
    if not rows:
        return 0
    if not SUPABASE_URL:
        raise RuntimeError("SUPABASE_URL não definido")
    # Deduplica por chave de conflito para evitar erro 'cannot affect row a second time'
    rows_to_send: List[Dict[str, Any]] = rows
    if on_conflict:
        seen_keys: Set[Any] = set()
        deduped: List[Dict[str, Any]] = []
        for r in rows:
            key = r.get(on_conflict)
            if key is None:
                deduped.append(r)
            elif key not in seen_keys:
                seen_keys.add(key)
                deduped.append(r)
            # se duplicado no mesmo lote, ignoramos para evitar conflito
        rows_to_send = deduped
        url = f"{SUPABASE_URL}/rest/v1/{table}?on_conflict={on_conflict}"
    else:
        url = f"{SUPABASE_URL}/rest/v1/{table}"
    resp = await client.post(url, headers=HEADERS, content=json.dumps(rows_to_send))
    if resp.status_code >= 300:
        raise RuntimeError(f"Falha upsert {table}: {resp.status_code} {resp.text}")
    return len(rows_to_send)


async def has_items_for_order(client: httpx.AsyncClient, pedido_id: str) -> bool:
    url = f"{SUPABASE_URL}/rest/v1/pedido_itens?pedido_id=eq.{pedido_id}&select=id&limit=1"
    resp = await client.get(url, headers=HEADERS)
    if resp.status_code >= 300:
        # Em caso de erro, assume que não há para não bloquear inserção em testes
        return False
    try:
        data = resp.json()
    except Exception:
        data = []
    return bool(data)


async def fetch_existing_product_codes(client: httpx.AsyncClient, codes: Set[str]) -> Set[str]:
    if not codes:
        return set()
    existing: Set[str] = set()
    codes_list = [c for c in codes if c]
    chunk_size = 200
    url = f"{SUPABASE_URL}/rest/v1/produtos"
    for i in range(0, len(codes_list), chunk_size):
        chunk = codes_list[i:i + chunk_size]
        vals = ",".join(f'"{c}"' for c in chunk)
        params = {"select": "codigo", "codigo": f"in.({vals})", "limit": str(len(chunk))}
        resp = await client.get(url, headers=HEADERS, params=params)
        if resp.status_code >= 300:
            continue
        try:
            data = resp.json()
        except Exception:
            data = []
        for row in data:
            code = row.get("codigo")
            if code:
                existing.add(code)
    return existing


async def fetch_existing_orders_map(client: httpx.AsyncClient, ids: Set[str]) -> Dict[str, Dict[str, Any]]:
    """Retorna um mapa id -> registro existente com campos relevantes para reconciliação.
    Busca em chunks para evitar URLs muito longas.
    """
    result: Dict[str, Dict[str, Any]] = {}
    if not ids:
        return result
    base_url = f"{SUPABASE_URL}/rest/v1/pedidos"
    ids_list = [i for i in ids if i]
    chunk_size = 200
    for i in range(0, len(ids_list), chunk_size):
        chunk = ids_list[i:i + chunk_size]
        vals = ",".join(f'"{oid}"' for oid in chunk)
        params = {
            "select": "id,situacao,total_pedido,data_faturamento,updated_at",
            "id": f"in.({vals})",
            "limit": str(len(chunk)),
        }
        resp = await client.get(base_url, headers=HEADERS, params=params)
        if resp.status_code >= 300:
            continue
        try:
            data = resp.json()
        except Exception:
            data = []
        for row in data:
            oid = str(row.get("id") or "").strip()
            if oid:
                result[oid] = row
    return result


def ensure_dir(path: str) -> None:
    os.makedirs(path, exist_ok=True)


def write_ndjson_record(fp, record: Dict[str, Any]) -> None:
    fp.write(json.dumps(record, ensure_ascii=False) + "\n")


class PayloadWriter:
    def __init__(self, out_dir: str):
        ensure_dir(out_dir)
        self.pedidos_fp = open(os.path.join(out_dir, "pedidos.ndjson"), "a", encoding="utf-8")
        self.clientes_fp = open(os.path.join(out_dir, "clientes.ndjson"), "a", encoding="utf-8")
        self.itens_fp = open(os.path.join(out_dir, "pedido_itens.ndjson"), "a", encoding="utf-8")
        self.vendedores_fp = open(os.path.join(out_dir, "vendedores.ndjson"), "a", encoding="utf-8")

    def write(self, pedido: Dict[str, Any], cliente: Optional[Dict[str, Any]], itens: List[Dict[str, Any]], vendedor: Optional[Dict[str, Any]]):
        write_ndjson_record(self.pedidos_fp, pedido)
        if cliente:
            write_ndjson_record(self.clientes_fp, cliente)
        for it in itens:
            write_ndjson_record(self.itens_fp, it)
        if vendedor:
            write_ndjson_record(self.vendedores_fp, vendedor)

    def close(self):
        try:
            self.pedidos_fp.close()
            self.clientes_fp.close()
            self.itens_fp.close()
            self.vendedores_fp.close()
        except Exception:
            pass


async def process_file_async(input_path: str, batch_size: int = 2000, skip_existing_items: bool = True, dry_run: bool = False, out_dir: str = "payload_out", limit: Optional[int] = None, force_update_pedidos: bool = False) -> None:
    if not SUPABASE_URL or not SUPABASE_KEY:
        print("⚠️ Aviso: SUPABASE_URL/SUPABASE_ANON_KEY não definidos. Modo dry-run permitido.")
        if not dry_run:
            raise RuntimeError("Defina SUPABASE_URL e SUPABASE_ANON_KEY em .env.local")

    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0)) as client:
        pedidos_batch: List[Dict[str, Any]] = []
        clientes_batch: List[Optional[Dict[str, Any]]] = []
        itens_batch: List[Dict[str, Any]] = []
        vendedores_batch: List[Dict[str, Any]] = []
        unique_clientes: Set[str] = set()
        unique_vendedores: Set[str] = set()
        total_itens = 0
        writer: Optional[PayloadWriter] = PayloadWriter(out_dir) if dry_run else None
        sent_pedidos_total = 0
        sent_clientes_total = 0
        sent_vendedores_total = 0
        sent_itens_total = 0

        total = 0
        with open(input_path, "rb") as f:
            async def flush():
                nonlocal sent_pedidos_total, sent_clientes_total, sent_vendedores_total, sent_itens_total
                if dry_run:
                    # escreve NDJSON e limpa buffers
                    for i in range(len(pedidos_batch)):
                        try:
                            pedido = pedidos_batch[i]
                            cliente = clientes_batch[i] if i < len(clientes_batch) else None
                            vendedor = vendedores_batch[i] if i < len(vendedores_batch) else None
                            # itens não têm 1:1 com pedidos; escrever todos itens acumulados no lote
                        except Exception:
                            pedido = pedidos_batch[i]
                            cliente = None
                            vendedor = None
                        if writer:
                            # itens serão escritos abaixo
                            pass
                    # escreve itens do lote
                    if writer:
                        for p in pedidos_batch:
                            writer.write(p, None, [], None)  # escreve apenas pedidos
                        for c in clientes_batch:
                            if c:
                                writer.write({}, c, [], None)
                        for v in vendedores_batch:
                            writer.write({}, None, [], v)
                        # itens
                        for it in itens_batch:
                            writer.write({}, None, [it], None)
                else:
                    # respeita FKs: vendedores → clientes → pedidos → itens
                    v_sent = 0
                    c_sent = 0
                    p_sent = 0
                    i_sent = 0
                    if vendedores_batch:
                        v_sent = await upsert_batch(client, "vendedores", vendedores_batch, "id_vendedor")
                    # clientes: upsert apenas se possuir cpf_cnpj
                    clientes_to_send = [c for c in clientes_batch if c and c.get("cpf_cnpj")]
                    if clientes_to_send:
                        c_sent = await upsert_batch(client, "clientes", clientes_to_send, "cpf_cnpj")
                    # Reconciliação de pedidos existentes: atualiza somente quando houver mudança de situação/valor/data
                    pedidos_to_send = pedidos_batch
                    if force_update_pedidos:
                        # Força envio de todos os pedidos, sobrescrevendo situação mesmo quando igual
                        print("⚙️ Forçando update de pedidos (sem reconciliação)")
                    else:
                        try:
                            ids_in_batch: Set[str] = {str(p.get("id") or "").strip() for p in pedidos_batch if p.get("id")}
                            existing_map = await fetch_existing_orders_map(client, ids_in_batch)
                            changed_or_new: List[Dict[str, Any]] = []
                            status_changes = 0
                            total_changes = 0
                            faturamento_date_changes = 0
                            new_orders = 0
                            for p in pedidos_batch:
                                oid = str(p.get("id") or "").strip()
                                if not oid:
                                    changed_or_new.append(p)
                                    continue
                                existing = existing_map.get(oid)
                                if not existing:
                                    # novo pedido
                                    changed_or_new.append(p)
                                    new_orders += 1
                                    continue
                                # Compara campos críticos
                                def norm_money(v: Any) -> str:
                                    try:
                                        return to_money(v)
                                    except Exception:
                                        return str(v or "0.00")
                                changed = False
                                if str(existing.get("situacao") or "") != str(p.get("situacao") or ""):
                                    changed = True
                                    status_changes += 1
                                elif norm_money(existing.get("total_pedido")) != norm_money(p.get("total_pedido")):
                                    changed = True
                                    total_changes += 1
                                elif str(existing.get("data_faturamento") or "") != str(p.get("data_faturamento") or ""):
                                    changed = True
                                    faturamento_date_changes += 1
                                if changed:
                                    changed_or_new.append(p)
                            pedidos_to_send = changed_or_new
                            print(
                                f"🔄 Reconciliação: novos={new_orders} | status_alterado={status_changes} | total_alterado={total_changes} | data_faturamento_alterada={faturamento_date_changes}"
                            )
                        except Exception as _:
                            # Em caso de erro na reconciliação, envia lote completo para garantir consistência
                            pedidos_to_send = pedidos_batch
                    p_sent = await upsert_batch(client, "pedidos", pedidos_to_send, "id")

                    # itens: inserção apenas; opcionalmente evita duplicar se já houver itens para o pedido
                    if itens_batch:
                        itens_to_insert = itens_batch
                        if skip_existing_items:
                            unique_orders: Set[str] = {i["pedido_id"] for i in itens_batch if i.get("pedido_id")}
                            existing_orders: Set[str] = set()
                            for oid in unique_orders:
                                if await has_items_for_order(client, oid):
                                    existing_orders.add(oid)
                            if existing_orders:
                                itens_to_insert = [i for i in itens_batch if i.get("pedido_id") not in existing_orders]
                        # Filtra itens cujo produto não existe
                        if itens_to_insert:
                            codes_in_batch: Set[str] = {i.get("codigo_produto") for i in itens_to_insert if i.get("codigo_produto")}
                            existing_codes = await fetch_existing_product_codes(client, codes_in_batch)
                            itens_to_insert = [i for i in itens_to_insert if i.get("codigo_produto") in existing_codes]
                        if itens_to_insert:
                            i_sent = await upsert_batch(client, "pedido_itens", itens_to_insert, None)

                    # acumula totais e imprime progresso do lote
                    sent_vendedores_total += v_sent
                    sent_clientes_total += c_sent
                    sent_pedidos_total += p_sent
                    sent_itens_total += i_sent

                    perc = None
                    if limit and limit > 0:
                        try:
                            perc = int((total / limit) * 100)
                        except Exception:
                            perc = None
                    print(
                        (
                            f"📊 Lote enviado | pedidos={p_sent}, clientes={c_sent}, vendedores={v_sent}, itens={i_sent} "
                            f"| acumulado: pedidos={sent_pedidos_total}, clientes={sent_clientes_total}, vendedores={sent_vendedores_total}, itens={sent_itens_total}"
                            + (f" | progresso={perc}%" if perc is not None else "")
                        )
                    )

                clientes_batch.clear()
                pedidos_batch.clear()
                itens_batch.clear()
                vendedores_batch.clear()

            parser = ijson.kvitems(f, "")
            for key, rec in parser:
                pedido, cliente, itens, vendedor = normalize_order(rec)
                pedidos_batch.append(pedido)
                clientes_batch.append(cliente)
                itens_batch.extend(itens)
                if vendedor:
                    vendedores_batch.append(vendedor)
                if cliente and cliente.get("cpf_cnpj"):
                    unique_clientes.add(cliente["cpf_cnpj"])
                if vendedor and vendedor.get("id_vendedor"):
                    unique_vendedores.add(vendedor["id_vendedor"])
                total_itens += len(itens)

                total += 1
                if limit and total >= limit:
                    break
                if total % batch_size == 0:
                    try:
                        await flush()
                        await asyncio.sleep(0.1)
                    except Exception as e:
                        print(f"⚠️ Erro ao enviar lote {total}: {e}")
                        await asyncio.sleep(2.0)
                        await flush()

            await flush()
            if writer:
                writer.close()
            print(f"🏁 Concluído. Total processado: {total}")
            print(f"📦 Itens total: {total_itens} | Clientes únicos: {len(unique_clientes)} | Vendedores únicos: {len(unique_vendedores)}")


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--path", default="pedidos_detalhes_final.json")
    parser.add_argument("--batch", type=int, default=2000)
    parser.add_argument("--skip-items-exists", action="store_true", default=True)
    parser.add_argument("--dry-run", action="store_true", default=False)
    parser.add_argument("--out-dir", default="payload_out")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--force-update-pedidos", action="store_true", default=False)
    args = parser.parse_args()
    asyncio.run(process_file_async(args.path, args.batch, skip_existing_items=args.skip_items_exists, dry_run=args.dry_run, out_dir=args.out_dir, limit=args.limit, force_update_pedidos=args.force_update_pedidos))