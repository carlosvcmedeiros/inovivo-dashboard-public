#!/usr/bin/env python3

import json
import os
from supabase import create_client, Client
from decimal import Decimal, ROUND_DOWN
from supabase_config import get_supabase_client
from datetime import datetime

# Configuração do Supabase
supabase = get_supabase_client()

def truncate_numeric(value, precision=15, scale=10):
    """Trunca um valor numérico para caber na precisão especificada"""
    if value is None or value == "":
        return 0
    
    # Converte para string se necessário
    if isinstance(value, (int, float)):
        value = str(value)
    
    # Remove espaços e converte para Decimal
    try:
        decimal_value = Decimal(str(value).strip())
    except:
        return 0
    
    # Calcula o número máximo de dígitos antes da vírgula
    max_integer_digits = precision - scale
    
    # Cria o fator de escala
    scale_factor = Decimal(10) ** scale
    
    # Trunca para a escala especificada
    truncated = decimal_value.quantize(Decimal(10) ** -scale, rounding=ROUND_DOWN)
    
    # Verifica se o valor truncado cabe na precisão
    if abs(truncated) >= Decimal(10) ** max_integer_digits:
        # Se for muito grande, retorna o valor máximo possível
        max_value = Decimal(10) ** max_integer_digits - Decimal(10) ** -scale
        return float(max_value if truncated >= 0 else -max_value)
    
    return float(truncated)

def convert_date_format(date_str):
    """Converte data do formato DD/MM/YYYY para YYYY-MM-DD"""
    if not date_str or date_str == "":
        return None
    
    try:
        # Parse da data no formato DD/MM/YYYY
        date_obj = datetime.strptime(date_str, "%d/%m/%Y")
        # Retorna no formato ISO (YYYY-MM-DD)
        return date_obj.strftime("%Y-%m-%d")
    except ValueError:
        return None

def load_data():
    """Carrega os dados do arquivo JSON"""
    with open('pedidos_detalhes_final.json', 'r', encoding='utf-8') as f:
        return json.load(f)

def fix_pedidos_overflow(pedidos_data):
    """Corrige os valores que causaram overflow nos pedidos"""
    problematic_ids = ["759182913", "759188663"]
    fixed_pedidos = []
    
    # pedidos_data é um dicionário onde as chaves são os IDs dos pedidos
    for pedido_id, pedido in pedidos_data.items():
        if pedido_id in problematic_ids:
            print(f"Corrigindo pedido {pedido_id}...")
            
            # Corrige valores do pedido
            pedido['total_produtos'] = truncate_numeric(pedido['total_produtos'])
            pedido['total_pedido'] = truncate_numeric(pedido['total_pedido'])
            pedido['valor_frete'] = truncate_numeric(pedido['valor_frete'])
            pedido['valor_desconto'] = truncate_numeric(pedido.get('valor_desconto', 0))
            pedido['outras_despesas'] = truncate_numeric(pedido.get('outras_despesas', 0))
            
            # Corrige formato das datas
            pedido['data_pedido'] = convert_date_format(pedido.get('data_pedido'))
            pedido['data_prevista'] = convert_date_format(pedido.get('data_prevista'))
            pedido['data_faturamento'] = convert_date_format(pedido.get('data_faturamento'))
            pedido['data_envio'] = convert_date_format(pedido.get('data_envio')) if pedido.get('data_envio') else None
            pedido['data_entrega'] = convert_date_format(pedido.get('data_entrega')) if pedido.get('data_entrega') else None
            
            # Define situação padrão se não existir
            if not pedido.get('situacao'):
                pedido['situacao'] = 'Faturado'
            
            # Corrige valores dos itens
            for item_wrapper in pedido.get('itens', []):
                item = item_wrapper['item']
                item['valor_unitario'] = truncate_numeric(item['valor_unitario'])
                # Quantidade deve ser inteiro
                try:
                    item['quantidade'] = int(float(str(item['quantidade']).strip()))
                except (ValueError, TypeError):
                    item['quantidade'] = 1
            
            fixed_pedidos.append(pedido)
    
    return fixed_pedidos

def insert_fixed_pedidos(fixed_pedidos):
    """Insere os pedidos corrigidos no Supabase"""
    success_count = 0
    error_count = 0
    
    for pedido in fixed_pedidos:
        try:
            # Prepara dados do pedido
            pedido_data = {
                'id': pedido['id'],
                'numero': pedido['numero'],
                'data_pedido': pedido['data_pedido'],
                'data_faturamento': pedido.get('data_faturamento', ''),
                'cpf_cnpj_cliente': pedido['cliente']['cpf_cnpj'],
                'id_vendedor': pedido['id_vendedor'],
                'nome_vendedor': pedido['nome_vendedor'],
                'situacao': pedido['situacao'],
                'total_produtos': float(pedido['total_produtos']),
                'total_pedido': float(pedido['total_pedido']),
                'valor_frete': float(pedido['valor_frete']),
                'valor_desconto': float(pedido['valor_desconto']),
                'outras_despesas': float(pedido['outras_despesas'])
            }
            
            # Insere/atualiza o pedido
            result = supabase.table('pedidos').upsert(pedido_data).execute()
            
            if result.data:
                print(f"Pedido {pedido['id']} inserido com sucesso")
                success_count += 1
                
                # Insere os itens do pedido
                for item_wrapper in pedido.get('itens', []):
                    item = item_wrapper['item']
                    item_data = {
                        'pedido_id': pedido['id'],
                        'codigo_produto': item['codigo'],
                        'quantidade': int(item['quantidade']),
                        'valor_unitario': float(item['valor_unitario']),
                        'valor_total': int(item['quantidade']) * float(item['valor_unitario'])
                    }
                    
                    item_result = supabase.table('pedido_itens').insert(item_data).execute()
                    if not item_result.data:
                        print(f"Erro ao inserir item do pedido {pedido['id']}: {item_result}")
            else:
                print(f"Erro ao inserir pedido {pedido['id']}: {result}")
                error_count += 1
                
        except Exception as e:
            print(f"Erro ao processar pedido {pedido['id']}: {str(e)}")
            error_count += 1
    
    return success_count, error_count

def main():
    print("Iniciando correção dos dados com overflow...")
    
    # Carrega os dados
    pedidos_data = load_data()
    print(f"Carregados {len(pedidos_data)} pedidos")
    
    # Corrige os pedidos problemáticos
    fixed_pedidos = fix_pedidos_overflow(pedidos_data)
    print(f"Corrigidos {len(fixed_pedidos)} pedidos")
    
    if fixed_pedidos:
        # Insere os pedidos corrigidos
        success, errors = insert_fixed_pedidos(fixed_pedidos)
        print(f"\nResultados:")
        print(f"Pedidos inseridos com sucesso: {success}")
        print(f"Erros: {errors}")
    else:
        print("Nenhum pedido foi corrigido")

if __name__ == "__main__":
    main()