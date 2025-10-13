import json
import pandas as pd
from datetime import datetime
from supabase_config import get_supabase_client
from typing import Dict, List, Any

def create_tables():
    """
    Cria as tabelas necessárias no Supabase para armazenar os dados dos pedidos.
    """
    supabase = get_supabase_client()
    
    # SQL para criar a tabela de pedidos
    create_pedidos_table = """
    CREATE TABLE IF NOT EXISTS pedidos (
        id VARCHAR PRIMARY KEY,
        numero VARCHAR,
        numero_ecommerce VARCHAR,
        data_pedido DATE,
        data_prevista DATE,
        data_faturamento DATE,
        data_envio DATE,
        data_entrega DATE,
        id_lista_preco VARCHAR,
        descricao_lista_preco VARCHAR,
        cliente_nome VARCHAR,
        cliente_codigo VARCHAR,
        cliente_nome_fantasia VARCHAR,
        cliente_tipo_pessoa VARCHAR,
        cliente_cpf_cnpj VARCHAR,
        cliente_ie VARCHAR,
        cliente_rg VARCHAR,
        cliente_endereco VARCHAR,
        cliente_numero VARCHAR,
        cliente_complemento VARCHAR,
        cliente_bairro VARCHAR,
        cliente_cidade VARCHAR,
        cliente_uf VARCHAR,
        cliente_cep VARCHAR,
        cliente_pais VARCHAR,
        cliente_fone VARCHAR,
        cliente_celular VARCHAR,
        cliente_email VARCHAR,
        vendedor_id VARCHAR,
        vendedor_nome VARCHAR,
        transportadora_id VARCHAR,
        transportadora_nome VARCHAR,
        valor_desconto DECIMAL,
        valor_frete DECIMAL,
        valor_total DECIMAL,
        situacao VARCHAR,
        obs VARCHAR,
        obs_interna VARCHAR,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
    );
    """
    
    # SQL para criar a tabela de itens dos pedidos
    create_itens_table = """
    CREATE TABLE IF NOT EXISTS pedido_itens (
        id SERIAL PRIMARY KEY,
        pedido_id VARCHAR REFERENCES pedidos(id),
        item_id VARCHAR,
        codigo VARCHAR,
        descricao VARCHAR,
        unidade VARCHAR,
        quantidade DECIMAL,
        valor_unitario DECIMAL,
        valor_total DECIMAL,
        created_at TIMESTAMP DEFAULT NOW()
    );
    """
    
    try:
        # Executa as queries usando o cliente Supabase
        print("🔧 Criando tabelas no Supabase...")
        
        # Nota: O Supabase Python client não suporta execução direta de DDL
        # Você precisará executar essas queries no SQL Editor do Supabase Dashboard
        print("📝 Execute as seguintes queries no SQL Editor do Supabase:")
        print("\n1. Tabela de Pedidos:")
        print(create_pedidos_table)
        print("\n2. Tabela de Itens:")
        print(create_itens_table)
        
        return True
    except Exception as e:
        print(f"❌ Erro ao criar tabelas: {e}")
        return False

def convert_date(date_str: str) -> str:
    """
    Converte data do formato DD/MM/YYYY para YYYY-MM-DD.
    """
    if not date_str or date_str.strip() == "":
        return None
    try:
        date_obj = datetime.strptime(date_str, "%d/%m/%Y")
        return date_obj.strftime("%Y-%m-%d")
    except:
        return None

def insert_pedido(pedido_data: Dict[str, Any]) -> bool:
    """
    Insere um pedido no Supabase.
    """
    supabase = get_supabase_client()
    
    try:
        # Prepara os dados do pedido
        pedido = {
            'id': pedido_data['id'],
            'numero': pedido_data.get('numero'),
            'numero_ecommerce': pedido_data.get('numero_ecommerce'),
            'data_pedido': convert_date(pedido_data.get('data_pedido')),
            'data_prevista': convert_date(pedido_data.get('data_prevista')),
            'data_faturamento': convert_date(pedido_data.get('data_faturamento')),
            'data_envio': convert_date(pedido_data.get('data_envio')),
            'data_entrega': convert_date(pedido_data.get('data_entrega')),
            'id_lista_preco': pedido_data.get('id_lista_preco'),
            'descricao_lista_preco': pedido_data.get('descricao_lista_preco'),
            'cliente_nome': pedido_data.get('cliente', {}).get('nome'),
            'cliente_codigo': pedido_data.get('cliente', {}).get('codigo'),
            'cliente_nome_fantasia': pedido_data.get('cliente', {}).get('nome_fantasia'),
            'cliente_tipo_pessoa': pedido_data.get('cliente', {}).get('tipo_pessoa'),
            'cliente_cpf_cnpj': pedido_data.get('cliente', {}).get('cpf_cnpj'),
            'cliente_ie': pedido_data.get('cliente', {}).get('ie'),
            'cliente_rg': pedido_data.get('cliente', {}).get('rg'),
            'cliente_endereco': pedido_data.get('cliente', {}).get('endereco'),
            'cliente_numero': pedido_data.get('cliente', {}).get('numero'),
            'cliente_complemento': pedido_data.get('cliente', {}).get('complemento'),
            'cliente_bairro': pedido_data.get('cliente', {}).get('bairro'),
            'cliente_cidade': pedido_data.get('cliente', {}).get('cidade'),
            'cliente_uf': pedido_data.get('cliente', {}).get('uf'),
            'cliente_cep': pedido_data.get('cliente', {}).get('cep'),
            'cliente_pais': pedido_data.get('cliente', {}).get('pais'),
            'cliente_fone': pedido_data.get('cliente', {}).get('fone'),
            'cliente_celular': pedido_data.get('cliente', {}).get('celular'),
            'cliente_email': pedido_data.get('cliente', {}).get('email'),
            'vendedor_id': pedido_data.get('vendedor', {}).get('id'),
            'vendedor_nome': pedido_data.get('vendedor', {}).get('nome'),
            'transportadora_id': pedido_data.get('transportadora', {}).get('id'),
            'transportadora_nome': pedido_data.get('transportadora', {}).get('nome'),
            'valor_desconto': float(pedido_data.get('valor_desconto', 0)),
            'valor_frete': float(pedido_data.get('valor_frete', 0)),
            'valor_total': float(pedido_data.get('valor_total', 0)),
            'situacao': pedido_data.get('situacao'),
            'obs': pedido_data.get('obs'),
            'obs_interna': pedido_data.get('obs_interna')
        }
        
        # Remove campos None
        pedido = {k: v for k, v in pedido.items() if v is not None}
        
        # Insere o pedido
        result = supabase.table('pedidos').upsert(pedido).execute()
        
        # Insere os itens do pedido
        if 'itens' in pedido_data:
            for item in pedido_data['itens']:
                item_data = {
                    'pedido_id': pedido_data['id'],
                    'item_id': item.get('id'),
                    'codigo': item.get('codigo'),
                    'descricao': item.get('descricao'),
                    'unidade': item.get('unidade'),
                    'quantidade': float(item.get('quantidade', 0)),
                    'valor_unitario': float(item.get('valor_unitario', 0)),
                    'valor_total': float(item.get('valor_total', 0))
                }
                
                supabase.table('pedido_itens').upsert(item_data).execute()
        
        print(f"✅ Pedido {pedido_data['id']} inserido com sucesso!")
        return True
        
    except Exception as e:
        print(f"❌ Erro ao inserir pedido {pedido_data['id']}: {e}")
        return False

def import_pedidos_from_json(file_path: str) -> None:
    """
    Importa pedidos de um arquivo JSON para o Supabase.
    """
    try:
        with open(file_path, 'r', encoding='utf-8') as file:
            pedidos_data = json.load(file)
        
        print(f"📦 Importando {len(pedidos_data)} pedidos para o Supabase...")
        
        success_count = 0
        error_count = 0
        
        for pedido_id, pedido_data in pedidos_data.items():
            if insert_pedido(pedido_data):
                success_count += 1
            else:
                error_count += 1
        
        print(f"\n📊 Resultado da importação:")
        print(f"✅ Sucessos: {success_count}")
        print(f"❌ Erros: {error_count}")
        
    except Exception as e:
        print(f"❌ Erro ao importar pedidos: {e}")

if __name__ == "__main__":
    print("🚀 Configurando integração com Supabase...")
    
    # Cria as tabelas
    create_tables()
    
    # Pergunta se deseja importar os dados
    response = input("\n🤔 Deseja importar os pedidos do arquivo JSON? (s/n): ")
    if response.lower() in ['s', 'sim', 'y', 'yes']:
        file_path = input("📁 Digite o caminho do arquivo JSON (ou pressione Enter para usar 'pedidos_detalhes_final.json'): ")
        if not file_path:
            file_path = 'pedidos_detalhes_final.json'
        
        import_pedidos_from_json(file_path)