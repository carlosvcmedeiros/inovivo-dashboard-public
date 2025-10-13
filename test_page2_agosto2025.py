import os
import requests
from dotenv import load_dotenv

# Carrega as variáveis de ambiente
load_dotenv('.env.local')

# Pega o token
token = os.getenv('TOKEN_TINY_MG')

print('=== Teste: Página 2 COM filtros de agosto/2025 ===')
# Faz a requisição para página 2 COM filtros de data de agosto/2025
params = {
    'token': token,
    'formato': 'json',
    'pagina': '2',
    'dataInicial': '01/08/2025',
    'dataFinal': '31/08/2025'
}
response = requests.get('https://api.tiny.com.br/api2/pedidos.pesquisa.php', params=params)
data = response.json()
retorno = data.get('retorno', {})
if retorno.get('status') == 'OK':
    pedidos = retorno.get('pedidos', [])
    print(f'Número de pedidos na página 2 COM filtros agosto/2025: {len(pedidos)}')
    print(f'Número de páginas total:', retorno.get('numero_paginas', 'N/A'))
    if len(pedidos) > 0:
        if isinstance(pedidos, list):
            print(f'Primeiros 3 IDs: {[p["pedido"]["id"] for p in pedidos[:3]]}')
        else:
            print(f'Primeiros 3 IDs: {list(pedidos.keys())[:3]}')
else:
    print('Erro:', retorno.get('erros', []))