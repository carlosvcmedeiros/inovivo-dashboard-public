#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script para importar dados do arquivo pedidos_detalhes_final.json para o Supabase usando MCP
"""

import json
import sys
from datetime import datetime
from typing import Dict, List, Any

def convert_date(date_str: str) -> str:
    """
    Converte data do formato DD/MM/YYYY para YYYY-MM-DD
    """
    if not date_str or date_str.strip() == "":
        return None
    try:
        date_obj = datetime.strptime(date_str, "%d/%m/%Y")
        return date_obj.strftime("%Y-%m-%d")
    except ValueError:
        return None

def prepare_pedido_data(pedido_id: str, pedido: Dict[str, Any]) -> Dict[str, Any]:
    """
    Prepara os dados do pedido para inserção no banco usando as colunas corretas
    """
    cliente = pedido.get('cliente', {})
    
    # Preparar dados do pedido conforme estrutura real da tabela
    pedido_data = {
        'id': pedido_id,
        'numero': pedido.get('numero'),
        'numero_ecommerce': pedido.get('numero_ecommerce'),
        'numero_pedido_ecommerce': pedido.get('numero_ecommerce'),  # campo adicional
        'data_pedido': convert_date(pedido.get('data_pedido')),
        'data_prevista': convert_date(pedido.get('data_prevista')),
        'data_faturamento': convert_date(pedido.get('data_faturamento')),
        'data_envio': convert_date(pedido.get('data_envio')),
        'data_entrega': convert_date(pedido.get('data_entrega')),
        'id_vendedor': pedido.get('id_vendedor'),
        'nome_vendedor': pedido.get('nome_vendedor'),
        'cpf_cnpj_cliente': cliente.get('cpf_cnpj'),
        'situacao': pedido.get('situacao'),
        'total_produtos': float(pedido.get('total_produtos', 0)),
        'total_pedido': float(pedido.get('total_pedido', 0)),
        'valor_frete': float(pedido.get('valor_frete', 0)),
        'valor_desconto': float(pedido.get('valor_desconto', 0)),
        'outras_despesas': float(pedido.get('outras_despesas', 0)),
        'forma_pagamento': pedido.get('forma_pagamento'),
        'nome_transportador': pedido.get('nome_transportador'),
        'codigo_rastreamento': pedido.get('codigo_rastreamento'),
        'deposito': pedido.get('deposito'),
        'obs': pedido.get('obs'),
        'obs_interna': pedido.get('obs_interna')
    }
    
    return pedido_data

def prepare_item_data(pedido_id: str, item_data: Dict[str, Any], item_index: int) -> Dict[str, Any]:
    """
    Prepara os dados do item para inserção no banco usando as colunas corretas
    """
    item = item_data.get('item', {})
    
    return {
        'pedido_id': pedido_id,
        'codigo_produto': item.get('codigo'),
        'quantidade': int(float(item.get('quantidade', 0))),
        'valor_unitario': float(item.get('valor_unitario', 0)),
        'valor_total': float(item.get('quantidade', 0)) * float(item.get('valor_unitario', 0))
    }

def generate_insert_sql(table_name: str, data: Dict[str, Any]) -> str:
    """
    Gera SQL de INSERT para os dados
    """
    # Filtrar valores None
    filtered_data = {k: v for k, v in data.items() if v is not None}
    
    columns = list(filtered_data.keys())
    values = []
    
    for value in filtered_data.values():
        if value is None:
            values.append('NULL')
        elif isinstance(value, str):
            # Escapar aspas simples
            escaped_value = value.replace("'", "''")
            values.append(f"'{escaped_value}'")
        else:
            values.append(str(value))
    
    columns_str = ', '.join(columns)
    values_str = ', '.join(values)
    
    if table_name == 'pedidos':
        return f"INSERT INTO {table_name} ({columns_str}) VALUES ({values_str}) ON CONFLICT (id) DO UPDATE SET {', '.join([f'{col} = EXCLUDED.{col}' for col in columns if col != 'id'])};"
    else:
        return f"INSERT INTO {table_name} ({columns_str}) VALUES ({values_str});"

def main():
    print("🚀 Iniciando importação dos dados para o Supabase usando MCP...")
    
    # Carregar dados do JSON
    json_file = '/Users/carlosmedeiros/Documents/Documents - MacBook Pro de Carlos/Inovivo/src_dashboard/pedidos_detalhes_final.json'
    
    try:
        with open(json_file, 'r', encoding='utf-8') as f:
            pedidos_data = json.load(f)
        
        print(f"📊 Carregados {len(pedidos_data)} pedidos do arquivo JSON")
        
        # Processar cada pedido
        pedidos_sql = []
        itens_sql = []
        
        for pedido_id, pedido in pedidos_data.items():
            # Preparar dados do pedido
            pedido_data = prepare_pedido_data(pedido_id, pedido)
            pedidos_sql.append(generate_insert_sql('pedidos', pedido_data))
            
            # Preparar dados dos itens
            itens = pedido.get('itens', [])
            for idx, item_data in enumerate(itens):
                item_data_prepared = prepare_item_data(pedido_id, item_data, idx)
                itens_sql.append(generate_insert_sql('pedido_itens', item_data_prepared))
        
        print(f"📝 Gerados {len(pedidos_sql)} comandos SQL para pedidos")
        print(f"📝 Gerados {len(itens_sql)} comandos SQL para itens")
        
        # Salvar SQLs em arquivos para execução
        with open('insert_pedidos_correto.sql', 'w', encoding='utf-8') as f:
            f.write('\n'.join(pedidos_sql))
        
        with open('insert_itens_correto.sql', 'w', encoding='utf-8') as f:
            f.write('\n'.join(itens_sql))
        
        print("✅ Arquivos SQL gerados: insert_pedidos_correto.sql e insert_itens_correto.sql")
        print("\n🔧 Agora vou executar os comandos SQL usando o MCP...")
        
        return pedidos_sql, itens_sql
        
    except Exception as e:
        print(f"❌ Erro ao processar dados: {str(e)}")
        return None, None

if __name__ == "__main__":
    main()