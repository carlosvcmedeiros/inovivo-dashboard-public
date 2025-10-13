# driver_processar.py
from dotenv import load_dotenv
from api_client import extrair_ids_pedidos, obter_lista_ids
from index_proccess import processar_pedidos_por_indice
import os

# Carrega as variáveis de ambiente
load_dotenv('.env.local')

BASE_URL = "https://api.tiny.com.br"
ENDPOINT_PESQUISA = "/api2/pedidos.pesquisa.php"
TOKEN = os.getenv("TOKEN_TINY_SP")

filtros = {"dataInicial": "01/10/2025", "dataFinal": "11/10/2025"}

ids = obter_lista_ids(BASE_URL, ENDPOINT_PESQUISA, TOKEN, filtros)

resultados = processar_pedidos_por_indice(
    ids=ids,
    token=TOKEN,
    start_index=0,            # troque para retomar de um índice específico
    sleep_between=0.4,        # respeita rate limit
    max_retries=3,
    checkpoint_cada=25,       # salva a cada 25 pedidos
    caminho_checkpoint="pedidos_detalhes.json"
)