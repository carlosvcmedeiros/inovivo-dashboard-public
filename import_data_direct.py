#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Script para importar dados diretamente para o Supabase usando a biblioteca Python
"""

import json
import sys
from datetime import datetime
from typing import Dict, List, Any, Set
from supabase_config import get_supabase_client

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

def extract_vendedores(pedidos_data: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Extrai vendedores únicos dos pedidos
    """
    vendedores_set = set()
    vendedores_list = []
    
    for pedido_id, pedido in pedidos_data.items():
        id_vendedor = pedido.get('id_vendedor')
        nome_vendedor = pedido.get('nome_vendedor')
        
        if id_vendedor and id_vendedor not in vendedores_set:
            vendedores_set.add(id_vendedor)
            vendedores_list.append({
                'id_vendedor': str(id_vendedor),
                'nome_vendedor': nome_vendedor or f'Vendedor {id_vendedor}',
                'ativo': True
            })
    
    return vendedores_list

def extract_clientes(pedidos_data: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Extrai clientes únicos dos pedidos
    """
    clientes_set = set()
    clientes_list = []
    
    for pedido_id, pedido in pedidos_data.items():
        cliente = pedido.get('cliente', {})
        cpf_cnpj = cliente.get('cpf_cnpj')
        
        if cpf_cnpj and cpf_cnpj not in clientes_set:
            clientes_set.add(cpf_cnpj)
            
            cliente_data = {
                'cpf_cnpj': cpf_cnpj,
                'nome': cliente.get('nome') or 'Cliente não informado',
                'nome_fantasia': cliente.get('nome_fantasia'),
                'tipo_pessoa': cliente.get('tipo_pessoa', 'F'),
                'ie': cliente.get('ie'),
                'endereco': cliente.get('endereco'),
                'numero': cliente.get('numero'),
                'complemento': cliente.get('complemento'),
                'bairro': cliente.get('bairro'),
                'cidade': cliente.get('cidade'),
                'uf': cliente.get('uf'),
                'cep': cliente.get('cep'),
                'fone': cliente.get('fone'),
                'email': cliente.get('email')
            }
            
            # Filtrar valores None
            cliente_filtered = {k: v for k, v in cliente_data.items() if v is not None}
            clientes_list.append(cliente_filtered)
    
    return clientes_list

def extract_produtos(pedidos_data: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Extrai produtos únicos dos itens dos pedidos
    """
    produtos_set = set()
    produtos_list = []
    
    for pedido_id, pedido in pedidos_data.items():
        itens = pedido.get('itens', [])
        
        for item_data in itens:
            item = item_data.get('item', {})
            codigo = item.get('codigo')
            
            if codigo and codigo not in produtos_set:
                produtos_set.add(codigo)
                
                produto_data = {
                    'codigo': codigo,
                    'id_produto': item.get('id_produto') or codigo,
                    'descricao': item.get('descricao') or f'Produto {codigo}',
                    'unidade': item.get('unidade') or 'UN'
                }
                
                # Filtrar valores None
                produto_filtered = {k: v for k, v in produto_data.items() if v is not None}
                produtos_list.append(produto_filtered)
    
    return produtos_list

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
        'numero_pedido_ecommerce': pedido.get('numero_ecommerce'),
        'data_pedido': convert_date(pedido.get('data_pedido')),
        'data_prevista': convert_date(pedido.get('data_prevista')),
        'data_faturamento': convert_date(pedido.get('data_faturamento')),
        'data_envio': convert_date(pedido.get('data_envio')),
        'data_entrega': convert_date(pedido.get('data_entrega')),
        'id_vendedor': str(pedido.get('id_vendedor')) if pedido.get('id_vendedor') else None,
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
    
    # Filtrar valores None
    return {k: v for k, v in pedido_data.items() if v is not None}

def prepare_item_data(pedido_id: str, item_data: Dict[str, Any], item_index: int) -> Dict[str, Any]:
    """
    Prepara os dados do item para inserção no banco usando as colunas corretas
    """
    item = item_data.get('item', {})
    
    item_prepared = {
        'pedido_id': pedido_id,
        'codigo_produto': item.get('codigo'),
        'quantidade': int(float(item.get('quantidade', 0))),
        'valor_unitario': float(item.get('valor_unitario', 0)),
        'valor_total': float(item.get('quantidade', 0)) * float(item.get('valor_unitario', 0))
    }
    
    # Filtrar valores None
    return {k: v for k, v in item_prepared.items() if v is not None}

def main():
    print("🚀 Iniciando importação dos dados para o Supabase...")
    
    # Obter cliente Supabase
    try:
        supabase = get_supabase_client()
        print("✅ Conectado ao Supabase")
    except Exception as e:
        print(f"❌ Erro ao conectar com Supabase: {str(e)}")
        return
    
    # Carregar dados do JSON
    json_file = '/Users/carlosmedeiros/Documents/Documents - MacBook Pro de Carlos/Inovivo/src_dashboard/pedidos_detalhes_final.json'
    
    try:
        with open(json_file, 'r', encoding='utf-8') as f:
            pedidos_data = json.load(f)
        
        print(f"📊 Carregados {len(pedidos_data)} pedidos do arquivo JSON")
        
        # Primeiro, inserir vendedores únicos
        print("\n👥 Inserindo vendedores...")
        vendedores = extract_vendedores(pedidos_data)
        vendedores_inseridos = 0
        
        for vendedor in vendedores:
            try:
                result = supabase.table('vendedores').upsert(vendedor).execute()
                vendedores_inseridos += 1
                print(f"✅ Vendedor {vendedor['id_vendedor']} - {vendedor['nome_vendedor']} inserido")
            except Exception as e:
                print(f"⚠️ Erro ao inserir vendedor {vendedor['id_vendedor']}: {str(e)}")
        
        print(f"✅ {vendedores_inseridos} vendedores inseridos")
        
        # Segundo, inserir clientes únicos
        print("\n👤 Inserindo clientes...")
        clientes = extract_clientes(pedidos_data)
        clientes_inseridos = 0
        
        for cliente in clientes:
            try:
                result = supabase.table('clientes').upsert(cliente).execute()
                clientes_inseridos += 1
                print(f"✅ Cliente {cliente['cpf_cnpj']} - {cliente['nome']} inserido")
            except Exception as e:
                print(f"⚠️ Erro ao inserir cliente {cliente['cpf_cnpj']}: {str(e)}")
        
        print(f"✅ {clientes_inseridos} clientes inseridos")
        
        # Terceiro, inserir produtos únicos
        print("\n📦 Inserindo produtos...")
        produtos = extract_produtos(pedidos_data)
        produtos_inseridos = 0
        
        for produto in produtos:
            try:
                result = supabase.table('produtos').upsert(produto).execute()
                produtos_inseridos += 1
                print(f"✅ Produto {produto['codigo']} - {produto['descricao']} inserido")
            except Exception as e:
                print(f"⚠️ Erro ao inserir produto {produto['codigo']}: {str(e)}")
        
        print(f"✅ {produtos_inseridos} produtos inseridos")
        
        # Contadores para pedidos e itens
        pedidos_inseridos = 0
        itens_inseridos = 0
        erros = 0
        
        # Processar cada pedido
        print("\n🛒 Inserindo pedidos...")
        for pedido_id, pedido in pedidos_data.items():
            try:
                # Inserir pedido
                pedido_data = prepare_pedido_data(pedido_id, pedido)
                
                result = supabase.table('pedidos').upsert(pedido_data).execute()
                pedidos_inseridos += 1
                
                print(f"✅ Pedido {pedido_id} inserido")
                
                # Inserir itens do pedido
                itens = pedido.get('itens', [])
                for idx, item_data in enumerate(itens):
                    try:
                        item_prepared = prepare_item_data(pedido_id, item_data, idx)
                        
                        result = supabase.table('pedido_itens').insert(item_prepared).execute()
                        itens_inseridos += 1
                        
                    except Exception as e:
                        print(f"⚠️ Erro ao inserir item {idx} do pedido {pedido_id}: {str(e)}")
                        erros += 1
                        continue
                
            except Exception as e:
                print(f"❌ Erro ao inserir pedido {pedido_id}: {str(e)}")
                erros += 1
                continue
        
        print(f"\n📊 Resumo da importação:")
        print(f"✅ Vendedores inseridos: {vendedores_inseridos}")
        print(f"✅ Clientes inseridos: {clientes_inseridos}")
        print(f"✅ Produtos inseridos: {produtos_inseridos}")
        print(f"✅ Pedidos inseridos: {pedidos_inseridos}")
        print(f"✅ Itens inseridos: {itens_inseridos}")
        print(f"❌ Erros: {erros}")
        
    except Exception as e:
        print(f"❌ Erro ao processar dados: {str(e)}")

if __name__ == "__main__":
    main()