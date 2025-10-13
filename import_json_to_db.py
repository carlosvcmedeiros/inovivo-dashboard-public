import json
import os
from datetime import datetime
from supabase import create_client, Client
from dotenv import load_dotenv

# Carregar variáveis de ambiente
load_dotenv('.env.local')

# Configuração do Supabase
url = os.getenv("SUPABASE_URL")
key = os.getenv("SUPABASE_ANON_KEY")
supabase: Client = create_client(url, key)

def convert_date(date_str):
    """Converte data do formato DD/MM/YYYY para YYYY-MM-DD"""
    if not date_str or date_str == "":
        return None
    try:
        return datetime.strptime(date_str, "%d/%m/%Y").strftime("%Y-%m-%d")
    except:
        return None

def insert_vendedores(pedidos_data):
    """Extrai e insere vendedores únicos"""
    vendedores = {}
    
    for pedido in pedidos_data.values():
        if pedido.get('id_vendedor') and pedido.get('nome_vendedor') and pedido['id_vendedor'] != '0':
            vendedores[pedido['id_vendedor']] = {
                'id_vendedor': pedido['id_vendedor'],
                'nome_vendedor': pedido['nome_vendedor'],
                'ativo': True
            }
    
    vendedores_list = list(vendedores.values())
    
    if vendedores_list:
        for vendedor in vendedores_list:
            try:
                result = supabase.table('vendedores').insert(vendedor).execute()
            except Exception as e:
                if 'duplicate key value' in str(e):
                    continue  # Ignora duplicatas
                else:
                    print(f"Erro ao inserir vendedor {vendedor['id_vendedor']}: {e}")
        print(f"Processados {len(vendedores_list)} vendedores únicos")

def insert_clientes(pedidos_data):
    """Extrai e insere clientes únicos"""
    clientes = {}
    
    for pedido in pedidos_data.values():
        cliente = pedido.get('cliente', {})
        if cliente.get('cpf_cnpj'):
            clientes[cliente['cpf_cnpj']] = {
                'cpf_cnpj': cliente['cpf_cnpj'],
                'nome': cliente.get('nome', ''),
                'nome_fantasia': cliente.get('nome_fantasia'),
                'tipo_pessoa': cliente.get('tipo_pessoa'),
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
    
    clientes_list = list(clientes.values())
    if clientes_list:
        # Inserir em lotes de 50 para evitar timeout
        batch_size = 50
        total_inseridos = 0
        for i in range(0, len(clientes_list), batch_size):
            batch = clientes_list[i:i+batch_size]
            try:
                result = supabase.table('clientes').insert(batch).execute()
                total_inseridos += len(batch)
                print(f"Lote {i//batch_size + 1}: {len(batch)} clientes inseridos")
            except Exception as e:
                if 'duplicate key value' in str(e):
                    # Tentar inserir um por um para identificar duplicatas
                    for cliente in batch:
                        try:
                            supabase.table('clientes').insert(cliente).execute()
                            total_inseridos += 1
                        except Exception as e2:
                            if 'duplicate key value' not in str(e2):
                                print(f"Erro ao inserir cliente {cliente['cpf_cnpj']}: {e2}")
                else:
                    print(f"Erro no lote {i//batch_size + 1}: {e}")
        print(f"Total processados: {total_inseridos} clientes únicos")

def insert_produtos(pedidos_data):
    """Extrai e insere produtos únicos"""
    produtos = {}
    
    for pedido in pedidos_data.values():
        itens = pedido.get('itens', [])
        for item_wrapper in itens:
            item = item_wrapper.get('item', {})
            if item.get('codigo'):
                produtos[item['codigo']] = {
                    'codigo': item['codigo'],
                    'id_produto': item.get('id_produto'),
                    'descricao': item.get('descricao', ''),
                    'unidade': item.get('unidade')
                }
    
    produtos_list = list(produtos.values())
    if produtos_list:
        # Inserir em lotes de 50 para evitar timeout
        batch_size = 50
        total_inseridos = 0
        for i in range(0, len(produtos_list), batch_size):
            batch = produtos_list[i:i+batch_size]
            try:
                result = supabase.table('produtos').insert(batch).execute()
                total_inseridos += len(batch)
                print(f"Lote {i//batch_size + 1}: {len(batch)} produtos inseridos")
            except Exception as e:
                if 'duplicate key value' in str(e):
                    # Tentar inserir um por um para identificar duplicatas
                    for produto in batch:
                        try:
                            supabase.table('produtos').insert(produto).execute()
                            total_inseridos += 1
                        except Exception as e2:
                            if 'duplicate key value' not in str(e2):
                                print(f"Erro ao inserir produto {produto['codigo']}: {e2}")
                else:
                    print(f"Erro no lote {i//batch_size + 1}: {e}")
        print(f"Total processados: {total_inseridos} produtos únicos")

def safe_decimal(value):
    """Converte valor para decimal seguro, limitando a precisão para evitar overflow"""
    if value is None:
        return 0
    try:
        # Converte para float primeiro
        float_val = float(value)
        # Para campos com precision 15, scale 10: máximo é 99999.9999999999
        # Mas vamos ser mais conservadores: máximo 9999.99
        if abs(float_val) >= 10000:
            return 9999.99 if float_val > 0 else -9999.99
        # Arredonda para 2 casas decimais para evitar problemas
        return round(float_val, 2)
    except (ValueError, TypeError):
        return 0

def insert_pedidos(pedidos_data):
    """Insere pedidos"""
    pedidos_list = []
    
    for pedido_id, pedido in pedidos_data.items():
        cliente = pedido.get('cliente', {})
        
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
            'id_vendedor': pedido.get('id_vendedor') if pedido.get('id_vendedor') != '0' else None,
            'nome_vendedor': pedido.get('nome_vendedor'),
            'cpf_cnpj_cliente': cliente.get('cpf_cnpj'),
            'situacao': pedido.get('situacao', ''),
            'total_produtos': safe_decimal(pedido.get('total_produtos')),
            'total_pedido': safe_decimal(pedido.get('total_pedido')),
            'valor_frete': safe_decimal(pedido.get('valor_frete')),
            'valor_desconto': safe_decimal(pedido.get('valor_desconto')),
            'outras_despesas': safe_decimal(pedido.get('outras_despesas')),
            'forma_pagamento': pedido.get('forma_pagamento'),
            'nome_transportador': pedido.get('nome_transportador'),
            'codigo_rastreamento': pedido.get('codigo_rastreamento'),
            'deposito': pedido.get('deposito'),
            'obs': pedido.get('obs'),
            'obs_interna': pedido.get('obs_interna')
        }
        
        pedidos_list.append(pedido_data)
    
    if pedidos_list:
        # Inserir em lotes de 50 para evitar timeout
        batch_size = 50
        total_inseridos = 0
        for i in range(0, len(pedidos_list), batch_size):
            batch = pedidos_list[i:i+batch_size]
            try:
                result = supabase.table('pedidos').insert(batch).execute()
                total_inseridos += len(batch)
                print(f"Lote {i//batch_size + 1}: {len(batch)} pedidos inseridos")
            except Exception as e:
                if 'duplicate key value' in str(e):
                    # Tentar inserir um por um para identificar duplicatas
                    for pedido in batch:
                        try:
                            supabase.table('pedidos').insert(pedido).execute()
                            total_inseridos += 1
                        except Exception as e2:
                            if 'duplicate key value' not in str(e2):
                                print(f"Erro ao inserir pedido {pedido['id']}: {e2}")
                elif 'is not present in table "clientes"' in str(e):
                    print(f"Erro no lote {i//batch_size + 1}: Cliente não encontrado - {e}")
                elif 'numeric field overflow' in str(e):
                    print(f"Erro no lote {i//batch_size + 1}: Overflow numérico - {e}")
                else:
                    print(f"Erro no lote {i//batch_size + 1}: {e}")
        print(f"Total processados: {total_inseridos} pedidos")

def insert_pedido_itens(pedidos_data):
    """Insere itens dos pedidos"""
    itens_list = []
    
    for pedido_id, pedido in pedidos_data.items():
        itens = pedido.get('itens', [])
        for item_wrapper in itens:
            item = item_wrapper.get('item', {})
            if item.get('codigo'):
                quantidade = int(float(item.get('quantidade', 0)))
                valor_unitario = float(item.get('valor_unitario', 0))
                valor_total = quantidade * valor_unitario
                
                item_data = {
                    'pedido_id': pedido_id,
                    'codigo_produto': item['codigo'],
                    'quantidade': int(float(item.get('quantidade', 1))) if item.get('quantidade') else 1,
                    'valor_unitario': safe_decimal(item.get('valor_unitario')),
                    'valor_total': safe_decimal(float(item.get('valor_unitario', 0)) * float(item.get('quantidade', 1))) if item.get('valor_unitario') and item.get('quantidade') else 0
                }
                
                itens_list.append(item_data)
    
    if itens_list:
        # Inserir em lotes de 100 para evitar timeout
        batch_size = 100
        total_inseridos = 0
        for i in range(0, len(itens_list), batch_size):
            batch = itens_list[i:i+batch_size]
            try:
                result = supabase.table('pedido_itens').insert(batch).execute()
                total_inseridos += len(batch)
                print(f"Lote {i//batch_size + 1}: {len(batch)} itens inseridos")
            except Exception as e:
                if 'duplicate key value' in str(e):
                    # Tentar inserir um por um para identificar duplicatas
                    for item in batch:
                        try:
                            supabase.table('pedido_itens').insert(item).execute()
                            total_inseridos += 1
                        except Exception as e2:
                            if 'duplicate key value' not in str(e2):
                                if 'is not present in table "clientes"' in str(e2):
                                    print(f"Cliente não encontrado para pedido {item['pedido_id']}")
                                elif 'is not present in table "produtos"' in str(e2):
                                    print(f"Produto {item['codigo_produto']} não encontrado para pedido {item['pedido_id']}")
                                elif 'is not present in table "pedidos"' in str(e2):
                                    print(f"Pedido {item['pedido_id']} não encontrado")
                                elif 'numeric field overflow' in str(e2):
                                    print(f"Overflow numérico no item do pedido {item['pedido_id']}: {e2}")
                                else:
                                    print(f"Erro ao inserir item do pedido {item['pedido_id']}: {e2}")
                else:
                    print(f"Erro no lote {i//batch_size + 1}: {e}")
        print(f"Total processados: {total_inseridos} itens de pedidos")

def reprocessar_lotes_falha(tipo_dados, lotes_falha, pedidos_data):
    """Reprocessa apenas os lotes específicos que falharam
    
    Args:
        tipo_dados: Tipo de dados a reprocessar ('clientes', 'produtos', 'pedidos', 'pedido_itens')
        lotes_falha: Lista de números de lotes que falharam (ex: [3, 5, 7])
        pedidos_data: Dados dos pedidos carregados do JSON
    
    Returns:
        dict: Relatório de erros encontrados durante o reprocessamento
    """
    print(f"\nReprocessando lotes de {tipo_dados} que falharam: {lotes_falha}")
    
    # Inicializar relatório de erros
    relatorio = {
        'tipo': tipo_dados,
        'lotes_processados': lotes_falha,
        'total_itens': 0,
        'sucessos': 0,
        'falhas': 0,
        'erros': []
    }
    
    # Preparar dados conforme o tipo
    if tipo_dados == 'clientes':
        # Extrair clientes
        clientes = {}
        for pedido in pedidos_data.values():
            cliente = pedido.get('cliente', {})
            if cliente.get('cpf_cnpj'):
                clientes[cliente['cpf_cnpj']] = {
                    'cpf_cnpj': cliente['cpf_cnpj'],
                    'nome': cliente.get('nome', ''),
                    'nome_fantasia': cliente.get('nome_fantasia'),
                    'tipo_pessoa': cliente.get('tipo_pessoa'),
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
        
        clientes_list = list(clientes.values())
        batch_size = 50
        
        # Reprocessar apenas os lotes específicos
        for lote_num in lotes_falha:
            inicio = (lote_num - 1) * batch_size
            fim = min(inicio + batch_size, len(clientes_list))
            
            if inicio >= len(clientes_list):
                print(f"Lote {lote_num} não existe (total de {len(clientes_list)} clientes)")
                continue
                
            batch = clientes_list[inicio:fim]
            print(f"Reprocessando lote {lote_num} com {len(batch)} clientes...")
            relatorio['total_itens'] += len(batch)
            
            # Inserir um por um para identificar problemas específicos
            for cliente in batch:
                try:
                    supabase.table('clientes').insert(cliente).execute()
                    print(f"  ✓ Cliente {cliente['cpf_cnpj']} inserido com sucesso")
                    relatorio['sucessos'] += 1
                except Exception as e:
                    if 'duplicate key value' in str(e):
                        print(f"  ✗ Cliente {cliente['cpf_cnpj']} já existe")
                    else:
                        print(f"  ✗ Erro ao inserir cliente {cliente['cpf_cnpj']}: {e}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'id': cliente['cpf_cnpj'],
                            'lote': lote_num,
                            'erro': str(e)
                        })
    
    elif tipo_dados == 'produtos':
        # Extrair produtos
        produtos = {}
        for pedido in pedidos_data.values():
            itens = pedido.get('itens', [])
            for item_wrapper in itens:
                item = item_wrapper.get('item', {})
                if item.get('codigo'):
                    produtos[item['codigo']] = {
                        'codigo': item['codigo'],
                        'id_produto': item.get('id_produto'),
                        'descricao': item.get('descricao', ''),
                        'unidade': item.get('unidade')
                    }
        
        produtos_list = list(produtos.values())
        batch_size = 50
        
        # Reprocessar apenas os lotes específicos
        for lote_num in lotes_falha:
            inicio = (lote_num - 1) * batch_size
            fim = min(inicio + batch_size, len(produtos_list))
            
            if inicio >= len(produtos_list):
                print(f"Lote {lote_num} não existe (total de {len(produtos_list)} produtos)")
                continue
                
            batch = produtos_list[inicio:fim]
            print(f"Reprocessando lote {lote_num} com {len(batch)} produtos...")
            relatorio['total_itens'] += len(batch)
            
            # Inserir um por um para identificar problemas específicos
            for produto in batch:
                try:
                    supabase.table('produtos').insert(produto).execute()
                    print(f"  ✓ Produto {produto['codigo']} inserido com sucesso")
                    relatorio['sucessos'] += 1
                except Exception as e:
                    if 'duplicate key value' in str(e):
                        print(f"  ✗ Produto {produto['codigo']} já existe")
                    else:
                        print(f"  ✗ Erro ao inserir produto {produto['codigo']}: {e}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'id': produto['codigo'],
                            'lote': lote_num,
                            'erro': str(e)
                        })
    
    elif tipo_dados == 'pedidos':
        # Extrair pedidos
        pedidos_list = []
        for pedido_id, pedido in pedidos_data.items():
            cliente = pedido.get('cliente', {})
            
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
                'id_vendedor': pedido.get('id_vendedor') if pedido.get('id_vendedor') != '0' else None,
                'nome_vendedor': pedido.get('nome_vendedor'),
                'cpf_cnpj_cliente': cliente.get('cpf_cnpj'),
                'situacao': pedido.get('situacao', ''),
                'total_produtos': safe_decimal(pedido.get('total_produtos')),
                'total_pedido': safe_decimal(pedido.get('total_pedido')),
                'valor_frete': safe_decimal(pedido.get('valor_frete')),
                'valor_desconto': safe_decimal(pedido.get('valor_desconto')),
                'outras_despesas': safe_decimal(pedido.get('outras_despesas')),
                'forma_pagamento': pedido.get('forma_pagamento'),
                'nome_transportador': pedido.get('nome_transportador'),
                'codigo_rastreamento': pedido.get('codigo_rastreamento'),
                'deposito': pedido.get('deposito'),
                'obs': pedido.get('obs'),
                'obs_interna': pedido.get('obs_interna')
            }
            pedidos_list.append(pedido_data)
        
        batch_size = 50
        
        # Reprocessar apenas os lotes específicos
        for lote_num in lotes_falha:
            inicio = (lote_num - 1) * batch_size
            fim = min(inicio + batch_size, len(pedidos_list))
            
            if inicio >= len(pedidos_list):
                print(f"Lote {lote_num} não existe (total de {len(pedidos_list)} pedidos)")
                continue
                
            batch = pedidos_list[inicio:fim]
            print(f"Reprocessando lote {lote_num} com {len(batch)} pedidos...")
            relatorio['total_itens'] += len(batch)
            
            # Inserir um por um para identificar problemas específicos
            for pedido in batch:
                try:
                    supabase.table('pedidos').insert(pedido).execute()
                    print(f"  ✓ Pedido {pedido['id']} inserido com sucesso")
                    relatorio['sucessos'] += 1
                except Exception as e:
                    if 'duplicate key value' in str(e):
                        print(f"  ✗ Pedido {pedido['id']} já existe")
                    elif 'is not present in table "clientes"' in str(e):
                        print(f"  ✗ Cliente {pedido['cpf_cnpj_cliente']} não encontrado para pedido {pedido['id']}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'id': pedido['id'],
                            'lote': lote_num,
                            'erro': f"Cliente {pedido['cpf_cnpj_cliente']} não encontrado"
                        })
                    elif 'numeric field overflow' in str(e):
                        print(f"  ✗ Overflow numérico no pedido {pedido['id']}: {e}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'id': pedido['id'],
                            'lote': lote_num,
                            'erro': "Overflow numérico"
                        })
                    else:
                        print(f"  ✗ Erro ao inserir pedido {pedido['id']}: {e}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'id': pedido['id'],
                            'lote': lote_num,
                            'erro': str(e)
                        })
    
    elif tipo_dados == 'pedido_itens':
        # Extrair itens de pedidos
        itens_list = []
        for pedido_id, pedido in pedidos_data.items():
            itens = pedido.get('itens', [])
            for item_wrapper in itens:
                item = item_wrapper.get('item', {})
                if item.get('codigo'):
                    quantidade = int(float(item.get('quantidade', 0)))
                    valor_unitario = float(item.get('valor_unitario', 0))
                    valor_total = quantidade * valor_unitario
                    
                    item_data = {
                        'pedido_id': pedido_id,
                        'codigo_produto': item['codigo'],
                        'quantidade': int(float(item.get('quantidade', 1))) if item.get('quantidade') else 1,
                        'valor_unitario': safe_decimal(item.get('valor_unitario')),
                        'valor_total': safe_decimal(float(item.get('valor_unitario', 0)) * float(item.get('quantidade', 1))) if item.get('valor_unitario') and item.get('quantidade') else 0
                    }
                    itens_list.append(item_data)
        
        batch_size = 100
        
        # Reprocessar apenas os lotes específicos
        for lote_num in lotes_falha:
            inicio = (lote_num - 1) * batch_size
            fim = min(inicio + batch_size, len(itens_list))
            
            if inicio >= len(itens_list):
                print(f"Lote {lote_num} não existe (total de {len(itens_list)} itens)")
                continue
                
            batch = itens_list[inicio:fim]
            print(f"Reprocessando lote {lote_num} com {len(batch)} itens...")
            relatorio['total_itens'] += len(batch)
            
            # Inserir um por um para identificar problemas específicos
            for item in batch:
                try:
                    supabase.table('pedido_itens').insert(item).execute()
                    print(f"  ✓ Item do pedido {item['pedido_id']} (produto {item['codigo_produto']}) inserido com sucesso")
                    relatorio['sucessos'] += 1
                except Exception as e:
                    if 'duplicate key value' in str(e):
                        print(f"  ✗ Item do pedido {item['pedido_id']} (produto {item['codigo_produto']}) já existe")
                    elif 'is not present in table "produtos"' in str(e):
                        print(f"  ✗ Produto {item['codigo_produto']} não encontrado para pedido {item['pedido_id']}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'pedido_id': item['pedido_id'],
                            'produto_id': item['codigo_produto'],
                            'lote': lote_num,
                            'erro': f"Produto {item['codigo_produto']} não encontrado"
                        })
                    elif 'is not present in table "pedidos"' in str(e):
                        print(f"  ✗ Pedido {item['pedido_id']} não encontrado")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'pedido_id': item['pedido_id'],
                            'produto_id': item['codigo_produto'],
                            'lote': lote_num,
                            'erro': f"Pedido {item['pedido_id']} não encontrado"
                        })
                    elif 'numeric field overflow' in str(e):
                        print(f"  ✗ Overflow numérico no item do pedido {item['pedido_id']}: {e}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'pedido_id': item['pedido_id'],
                            'produto_id': item['codigo_produto'],
                            'lote': lote_num,
                            'erro': "Overflow numérico"
                        })
                    else:
                        print(f"  ✗ Erro ao inserir item do pedido {item['pedido_id']}: {e}")
                        relatorio['falhas'] += 1
                        relatorio['erros'].append({
                            'pedido_id': item['pedido_id'],
                            'produto_id': item['codigo_produto'],
                            'lote': lote_num,
                            'erro': str(e)
                        })
    
    else:
        print(f"Tipo de dados '{tipo_dados}' não reconhecido")
        
    # Resumo final
    print(f"\nResumo do reprocessamento de {tipo_dados}:")
    print(f"Total de itens processados: {relatorio['total_itens']}")
    print(f"Sucessos: {relatorio['sucessos']}")
    print(f"Falhas: {relatorio['falhas']}")
    
    return relatorio

def main():
    # Carregar dados do JSON
    json_path = '/Users/carlosmedeiros/Documents/Documents - MacBook Pro de Carlos/Inovivo/src_dashboard/pedidos_detalhes_final.json'
    with open(json_path, 'r', encoding='utf-8') as f:
        pedidos_data = json.load(f)
    
    print(f"Carregados {len(pedidos_data)} pedidos do arquivo JSON")
    
    # Verificar se é para reprocessar lotes específicos
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == 'reprocessar':
        if len(sys.argv) < 4:
            print("Uso: python import_json_to_db.py reprocessar <tipo_dados> <lotes>")
            print("Exemplo: python import_json_to_db.py reprocessar pedido_itens 92,93,94,95")
            return
        
        tipo_dados = sys.argv[2]
        lotes_str = sys.argv[3]
        lotes = [int(lote) for lote in lotes_str.split(',')]
        
        reprocessar_lotes_falha(tipo_dados, lotes, pedidos_data)
        return
    
    # Inserir dados na ordem correta (respeitando foreign keys)
    print("\n1. Inserindo vendedores...")
    insert_vendedores(pedidos_data)
    
    print("\n2. Inserindo clientes...")
    insert_clientes(pedidos_data)
    
    print("\n3. Inserindo produtos...")
    insert_produtos(pedidos_data)
    
    print("\n4. Inserindo pedidos...")
    insert_pedidos(pedidos_data)
    
    print("\n5. Inserindo itens dos pedidos...")
    insert_pedido_itens(pedidos_data)
    
    print("\nImportação concluída com sucesso!")

if __name__ == "__main__":
    main()