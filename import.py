import ijson
import psycopg2
from psycopg2.extras import execute_batch
from datetime import datetime

# 🔑 Conexão Supabase (edite conforme suas credenciais)
conn = psycopg2.connect(
    host="YOUR_SUPABASE_HOST",
    database="postgres",
    user="YOUR_SUPABASE_USER",
    password="YOUR_SUPABASE_PASSWORD",
    port=5432
)
cur = conn.cursor()

# ---- CONFIG ----
BATCH_SIZE = 5000
json_path = "/caminho/para/seu/pedidos_detalhes_final.json"

def parse_date(value):
    try:
        return datetime.strptime(value, "%d/%m/%Y").date() if value else None
    except:
        return None

# ---- Funções de insert em lote ----
def insert_clientes(batch):
    sql = """
        INSERT INTO clientes (cpf_cnpj, nome, nome_fantasia, tipo_pessoa, ie, endereco, numero,
            complemento, bairro, cidade, uf, cep, fone, email)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT (cpf_cnpj) DO NOTHING;
    """
    execute_batch(cur, sql, batch, page_size=BATCH_SIZE)

def insert_vendedores(batch):
    sql = """
        INSERT INTO vendedores (id_vendedor, nome_vendedor, ativo)
        VALUES (%s,%s,true)
        ON CONFLICT (id_vendedor) DO NOTHING;
    """
    execute_batch(cur, sql, batch, page_size=BATCH_SIZE)

def insert_pedidos(batch):
    sql = """
        INSERT INTO pedidos (
            id, numero, numero_ecommerce, data_pedido, data_prevista, data_faturamento,
            data_envio, data_entrega, id_vendedor, cpf_cnpj_cliente,
            situacao, total_produtos, total_pedido, valor_frete, valor_desconto,
            outras_despesas, forma_pagamento, nome_transportador, codigo_rastreamento,
            deposito, obs, obs_interna
        )
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT (id) DO NOTHING;
    """
    execute_batch(cur, sql, batch, page_size=BATCH_SIZE)

def insert_produtos(batch):
    sql = """
        INSERT INTO produtos (codigo, id_produto, descricao, unidade)
        VALUES (%s,%s,%s,%s)
        ON CONFLICT (codigo) DO NOTHING;
    """
    execute_batch(cur, sql, batch, page_size=BATCH_SIZE)

def insert_itens(batch):
    sql = """
        INSERT INTO pedido_itens (id, pedido_id, codigo_produto, quantidade, valor_unitario, valor_total)
        VALUES (%s,%s,%s,%s,%s,%s)
        ON CONFLICT (id) DO NOTHING;
    """
    execute_batch(cur, sql, batch, page_size=BATCH_SIZE)

# ---- Leitura streaming com ijson ----
clientes_batch, vendedores_batch, pedidos_batch, produtos_batch, itens_batch = [], [], [], [], []

with open(json_path, "r", encoding="utf-8") as f:
    parser = ijson.kvitems(f, '')  # lê cada chave e valor do objeto raiz

    for pedido_id, pedido in parser:
        cliente = pedido["cliente"]

        # Cliente
        clientes_batch.append((
            cliente.get("cpf_cnpj"), cliente.get("nome"), cliente.get("nome_fantasia"),
            cliente.get("tipo_pessoa"), cliente.get("ie"), cliente.get("endereco"),
            cliente.get("numero"), cliente.get("complemento"), cliente.get("bairro"),
            cliente.get("cidade"), cliente.get("uf"), cliente.get("cep"),
            cliente.get("fone"), cliente.get("email")
        ))

        # Vendedor
        if pedido.get("id_vendedor"):
            vendedores_batch.append((
                pedido["id_vendedor"], pedido.get("nome_vendedor", "Não informado")
            ))

        # Pedido
        pedidos_batch.append((
            pedido["id"], pedido["numero"], pedido.get("numero_ecommerce"),
            parse_date(pedido.get("data_pedido")),
            parse_date(pedido.get("data_prevista")),
            parse_date(pedido.get("data_faturamento")),
            parse_date(pedido.get("data_envio")),
            parse_date(pedido.get("data_entrega")),
            pedido.get("id_vendedor"), cliente.get("cpf_cnpj"),
            pedido.get("situacao"),
            pedido.get("total_produtos"), pedido.get("total_pedido"),
            pedido.get("valor_frete"), pedido.get("valor_desconto"),
            pedido.get("outras_despesas"), pedido.get("forma_pagamento"),
            pedido.get("nome_transportador"), pedido.get("codigo_rastreamento"),
            pedido.get("deposito"), pedido.get("obs"), pedido.get("obs_interna")
        ))

        # Itens
        for itemwrap in pedido.get("itens", []):
            item = itemwrap["item"]
            produtos_batch.append((
                item.get("codigo"), item.get("id_produto"),
                item.get("descricao"), item.get("unidade")
            ))
            itens_batch.append((
                f"{pedido['id']}-{item['codigo']}", pedido["id"], item.get("codigo"),
                float(item.get("quantidade", 0)),
                float(item.get("valor_unitario", 0)),
                float(item.get("quantidade", 0)) * float(item.get("valor_unitario", 0))
            ))

        # ----- Se encheu o batch, insere -----
        if len(clientes_batch) >= BATCH_SIZE:
            insert_clientes(clientes_batch); clientes_batch = []
        if len(vendedores_batch) >= BATCH_SIZE:
            insert_vendedores(vendedores_batch); vendedores_batch = []
        if len(pedidos_batch) >= BATCH_SIZE:
            insert_pedidos(pedidos_batch); pedidos_batch = []
        if len(produtos_batch) >= BATCH_SIZE:
            insert_produtos(produtos_batch); produtos_batch = []
        if len(itens_batch) >= BATCH_SIZE:
            insert_itens(itens_batch); itens_batch = []
        conn.commit()

# ---- Insere o que sobrar ----
if clientes_batch: insert_clientes(clientes_batch)
if vendedores_batch: insert_vendedores(vendedores_batch)
if pedidos_batch: insert_pedidos(pedidos_batch)
if produtos_batch: insert_produtos(produtos_batch)
if itens_batch: insert_itens(itens_batch)
conn.commit()

cur.close()
conn.close()

print("✅ Carga completa no Supabase via streaming!")