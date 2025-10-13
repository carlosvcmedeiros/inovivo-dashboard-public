import os
import requests
from dotenv import load_dotenv

# Carrega as variáveis de ambiente
load_dotenv('.env.local')

# Pega o token
token = os.getenv('TOKEN_TINY_SP')

print('=== Teste 1: Página 2 SEM filtros ===')
# Faz a requisição para página 2 SEM filtros
response = requests.get(f'https://api.tiny.com.br/api2/pedidos.pesquisa.php?token={token}&formato=json&pagina=2')
data = response.json()
retorno = data.get('retorno', {})
if retorno.get('status') == 'OK':
    pedidos = retorno.get('pedidos', [])
    print(f'Número de pedidos na página 2 SEM filtros: {len(pedidos)}')
else:
    print('Erro:', retorno.get('erros', []))

print('\n=== Teste 2: Página 2 COM filtros de agosto/2025 ===')
# Faz a requisição para página 2 COM filtros de data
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
else:
    print('Erro:', retorno.get('erros', []))

print('\n=== Teste 3: Página 2 COM filtros de setembro/2022 ===')
# Faz a requisição para página 2 COM filtros de data de setembro/2022
params = {
    'token': token,
    'formato': 'json',
    'pagina': '2',
    'dataInicial': '01/09/2022',
    'dataFinal': '30/09/2022'
}
response = requests.get('https://api.tiny.com.br/api2/pedidos.pesquisa.php', params=params)
data = response.json()
retorno = data.get('retorno', {})
if retorno.get('status') == 'OK':
    pedidos = retorno.get('pedidos', [])
    print(f'Número de pedidos na página 2 COM filtros setembro/2022: {len(pedidos)}')
    if len(pedidos) > 0:
        print(f'Primeiro pedido: {pedidos[0] if isinstance(pedidos, list) else list(pedidos.keys())[0]}')
else:
    print('Erro:', retorno.get('erros', []))