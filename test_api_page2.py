import os
import requests
from dotenv import load_dotenv

# Carrega as variáveis de ambiente
load_dotenv('.env.local')

# Pega o token (testando ambos)
token_mg = os.getenv('TOKEN_TINY_MG')
token_sp = os.getenv('TOKEN_TINY_SP')

print('=== Testando TOKEN_TINY_MG ===')
token = token_mg

# Faz a requisição para página 2
response = requests.get(f'https://api.tiny.com.br/api2/pedidos.pesquisa.php?token={token}&formato=json&pagina=2')

print('Status HTTP:', response.status_code)
data = response.json()
retorno = data.get('retorno', {})

print('Status processamento:', retorno.get('status_processamento'))
print('Status:', retorno.get('status'))

if retorno.get('status') == 'OK':
    pedidos = retorno.get('pedidos', [])
    print('Número de pedidos na página 2:', len(pedidos))
    if len(pedidos) > 0:
        if isinstance(pedidos, dict):
            print('Primeiros 3 IDs:', list(pedidos.keys())[:3])
        elif isinstance(pedidos, list):
            print('Primeiros 3 pedidos:', pedidos[:3])
else:
    print('Erro:', retorno.get('erros', []))

print('\n=== Testando TOKEN_TINY_SP ===')
token = token_sp

# Faz a requisição para página 2 com TOKEN_SP
response = requests.get(f'https://api.tiny.com.br/api2/pedidos.pesquisa.php?token={token}&formato=json&pagina=2')

print('Status HTTP:', response.status_code)
data = response.json()
retorno = data.get('retorno', {})

print('Status processamento:', retorno.get('status_processamento'))
print('Status:', retorno.get('status'))

if retorno.get('status') == 'OK':
    pedidos = retorno.get('pedidos', [])
    print('Número de pedidos na página 2:', len(pedidos))
    if len(pedidos) > 0:
        if isinstance(pedidos, dict):
            print('Primeiros 3 IDs:', list(pedidos.keys())[:3])
        elif isinstance(pedidos, list):
            print('Primeiros 3 pedidos:', [p['pedido']['id'] for p in pedidos[:3]])
else:
    print('Erro:', retorno.get('erros', []))