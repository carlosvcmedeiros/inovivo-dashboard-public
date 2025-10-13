import requests
import os
from dotenv import load_dotenv

# Carrega as variáveis de ambiente
load_dotenv('.env.local')

lista_ids_salvos = []

def get_sales_data(base_url, endpoint, params, token):
    params["token"] = token
    params["formato"] = "json"
    # Garante pagina padrão sem sobrescrever valor já definido
    params.setdefault("pagina", "1")

    try:
        response = requests.get(f"{base_url}{endpoint}", params=params, timeout=10)
        response.raise_for_status()

        # Tenta converter para JSON
        try:
            json_data = response.json()
            # Verifica se a API está bloqueada
            if json_data.get('retorno', {}).get('status') == 'Erro':
                erros = json_data.get('retorno', {}).get('erros', [])
                if erros:
                    erro_msg = erros[0].get('erro', 'Erro desconhecido')
                    print(f"⚠️ Erro da API: {erro_msg}")
            return json_data
        except ValueError:
            print("⚠️ Resposta não é JSON. Conteúdo bruto:")
            print(response.text)
            return None

    except requests.exceptions.RequestException as e:
        print(f"Erro ao consultar API: {e}")
        return None

def extrair_ids_pedidos(dados_json):
    """
    Percorre a lista de pedidos e extrai os IDs baseado na estrutura real da API
    
    Args:
        dados_json: Resposta JSON da API no formato:
        {
            "retorno": {
                "status": "OK",
                "pedidos": [
                    {
                        "pedido": {
                            "id": "758962763",
                            "numero": "21493",
                            ...
                        }
                    }
                ]
            }
        }
    
    Returns:
        list: Lista com os IDs dos pedidos
    """
    ids_pedidos = []
    
    if not dados_json:
        print("❌ Dados JSON não fornecidos ou inválidos")
        return ids_pedidos
    
    # Verifica se a resposta tem a estrutura esperada
    if 'retorno' not in dados_json:
        print("❌ Estrutura JSON inválida: chave 'retorno' não encontrada")
        return ids_pedidos
    
    retorno = dados_json['retorno']
    
    # Verifica o status da resposta
    if retorno.get('status') != 'OK':
        print(f"❌ Status da API não é OK: {retorno.get('status')}")
        return ids_pedidos
    
    # Verifica se existem pedidos
    if 'pedidos' not in retorno:
        print("⚠️ Nenhum pedido encontrado na resposta")
        return ids_pedidos
    
    pedidos = retorno['pedidos']
    print(f"📦 Processando {len(pedidos)} pedido(s)...")
    
    # Percorre cada item na lista de pedidos
    for i, item_pedido in enumerate(pedidos, 1):
        if 'pedido' in item_pedido:
            pedido = item_pedido['pedido']
            
            if 'id' in pedido:
                id_pedido = pedido['id']
                ids_pedidos.append(id_pedido)
                
                # Informações adicionais para debug
                numero = pedido.get('numero', 'N/A')
                nome = pedido.get('nome', 'N/A')
                valor = pedido.get('valor', 'N/A')
                situacao = pedido.get('situacao', 'N/A')
                
                print(f"✅ Pedido {i}: ID={id_pedido}, Número={numero}, Cliente={nome}, Valor=R${valor}, Status={situacao}")
            else:
                print(f"⚠️ Pedido {i}: ID não encontrado")
        else:
            print(f"⚠️ Item {i}: Estrutura 'pedido' não encontrada")
    
    print(f"\n📊 Total de IDs extraídos: {len(ids_pedidos)}")
    return ids_pedidos

def processar_pedidos_por_id(dados_json, ids_desejados=None):
    """
    Função adicional para processar pedidos específicos por ID
    
    Args:
        dados_json: Resposta JSON da API
        ids_desejados: Lista de IDs específicos para filtrar (opcional)
    
    Returns:
        list: Lista de pedidos filtrados
    """
    if not dados_json or 'retorno' not in dados_json:
        return []
    
    pedidos_filtrados = []
    pedidos = dados_json['retorno'].get('pedidos', [])
    
    for item_pedido in pedidos:
        if 'pedido' in item_pedido:
            pedido = item_pedido['pedido']
            id_pedido = pedido.get('id')
            
            # Se não há filtro de IDs ou o ID está na lista desejada
            if not ids_desejados or id_pedido in ids_desejados:
                pedidos_filtrados.append(pedido)
    
    return pedidos_filtrados

def obter_lista_ids(base_url=None, endpoint=None, token=None, filtros=None, max_paginas=None):
    """
    Função para obter lista de IDs de pedidos da API
    
    Args:
        base_url (str, optional): URL base da API. Padrão: "https://api.tiny.com.br"
        endpoint (str, optional): Endpoint da API. Padrão: "/api2/pedidos.pesquisa.php"
        token (str, optional): Token de autenticação. Padrão: token configurado
        filtros (dict, optional): Filtros de busca. Padrão: agosto/2025
    
    Returns:
        list: Lista de IDs dos pedidos encontrados
    """
    global lista_ids_salvos  # Declara que vamos modificar a variável global
    
    # Valores padrão se não fornecidos
    if not base_url:
        base_url = "https://api.tiny.com.br"
    if not endpoint:
        endpoint = "/api2/pedidos.pesquisa.php"
    if not token:
        token = os.getenv("TOKEN_TINY_SP")
    if not filtros:
        filtros = {
            "dataInicial": "01/09/2025",
            "dataFinal": "30/09/2025"
        }
    
    print("🔄 Buscando dados da API com paginação...")
    pagina = 1
    ids_acumulados = []
    ids_por_pagina = 0
    
    while True:
        filtros_pagina = dict(filtros) if filtros else {}
        filtros_pagina["pagina"] = str(pagina)
        print(f"➡️ Consultando página {pagina}...")
        dados = get_sales_data(base_url, endpoint, filtros_pagina, token)
        if not dados:
            print("❌ Resposta vazia/erro da API. Encerrando paginação.")
            break

        ids_encontrados = extrair_ids_pedidos(dados)
        ids_por_pagina = len(ids_encontrados)
        print(f"📋 Página {pagina}: {ids_por_pagina} IDs")
        if ids_por_pagina == 0:
            print("🛑 Nenhum pedido na página. Encerrando.")
            break

        ids_acumulados.extend(ids_encontrados)

        # Se limite de páginas foi informado, respeita
        if max_paginas is not None and pagina >= max_paginas:
            print(f"🧭 Limite de páginas ({max_paginas}) atingido.")
            break

        # Tiny retorna no máximo 100 por página; quando vier menos, é a última
        if ids_por_pagina < 100:
            print("🏁 Última página detectada (menos de 100 registros).")
            break

        pagina += 1
    
    # Atualiza a variável global
    lista_ids_salvos = ids_acumulados
    print(f"💾 Lista global atualizada com {len(lista_ids_salvos)} IDs (até página {pagina}).")
    
    return ids_acumulados

if __name__ == "__main__":
    # Chama a função que popula a variável global
    ids_encontrados = obter_lista_ids()
    
    if ids_encontrados:
        print("\n🔍 Exemplo: Processando pedidos específicos...")
        # Pega apenas os primeiros 100 IDs como exemplo
        ids_exemplo = ids_encontrados[:100]
        
        # Busca os dados novamente para o exemplo
        BASE_URL = "https://api.tiny.com.br"
        ENDPOINT = "/api2/pedidos.pesquisa.php"
        TOKEN = os.getenv("TOKEN_TINY_SP")
        filtros = {
            "dataInicial": "01/10/2025",
            "dataFinal": "11/10/2025"
        }
        dados = get_sales_data(BASE_URL, ENDPOINT, filtros, TOKEN)
        
        if dados:
            pedidos_especificos = processar_pedidos_por_id(dados, ids_exemplo)
            print(f"📦 Pedidos filtrados por ID {ids_exemplo}:")
            for pedido in pedidos_especificos:
                print(f"   - ID: {pedido['id']}, Número: {pedido['numero']}, Cliente: {pedido['nome']}")
    
    print(f"\n💾 Lista de IDs salva na variável 'lista_ids_salvos': {len(lista_ids_salvos)} itens")