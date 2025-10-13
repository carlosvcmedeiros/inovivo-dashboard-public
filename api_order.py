import time
import json
import requests
from typing import Any, Dict, List, Optional, Tuple, Union
from api_client import extrair_ids_pedidos, obter_lista_ids
import os
from dotenv import load_dotenv

# Carrega as variáveis de ambiente
load_dotenv('.env.local')


BASE_URL = "https://api.tiny.com.br"
ENDPOINT_OBTER = "/api2/pedido.obter.php"

def get_order_data_by_id(base_url: str,
                         endpoint: str,
                         pedido_id: Union[int, str],
                         token: str,
                         timeout: int = 20,
                         session: Optional[requests.Session] = None) -> Optional[Dict[str, Any]]:
 
    params = {"token": token, "id": str(pedido_id).strip(), "formato": "json"}
    s = session or requests
    resp = s.get(f"{base_url}{endpoint}", params=params, timeout=timeout)
    resp.raise_for_status()
    try:
        return resp.json()
    except ValueError:
        print(f"⚠️ Resposta não JSON para ID {pedido_id}. Status={resp.status_code}")
        print(resp.text[:500])
        return None


def extrair_pedido_de_resposta(dados_json: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    
    if not dados_json:
        return None
    retorno = dados_json.get("retorno") or {}
    status = retorno.get("status")
    if status != "OK":
        erro = retorno.get("erro")
        if erro:
            print(f"❌ API status={status}, erro='{erro}'")
        else:
            print(f"❌ API status={status} sem detalhe")
        return None
    pedido = retorno.get("pedido")
    if not pedido:
        print("⚠️ Campo 'pedido' ausente no retorno")
        return None
    return pedido


def processar_pedidos_por_indice(ids: List[Union[int, str]],
                                 token: str,
                                 start_index: int = 0,
                                 sleep_between: float = 0.3,
                                 max_retries: int = 3,
                                 checkpoint_cada: int = 50,
                                 caminho_checkpoint: str = "pedidos_checkpoint.json") -> Dict[Union[int, str], Dict[str, Any]]:
    """
    Processa um pedido por vez usando o índice da lista com sistema de checkpoint.
    
    Args:
        ids: Lista de IDs dos pedidos
        token: Token da API Tiny
        start_index: Permite retomar a partir de um índice específico
        sleep_between: Tempo de espera entre requisições (rate limiting)
        max_retries: Número máximo de tentativas por pedido
        checkpoint_cada: Salva progresso a cada N pedidos processados
        caminho_checkpoint: Caminho do arquivo de checkpoint
    
    Returns:
        dict: { id: pedido_dict }
    """
    resultados: Dict[Union[int, str], Dict[str, Any]] = {}

    # Tentar carregar checkpoint existente para retomar (opcional)
    try:
        with open(caminho_checkpoint, "r", encoding="utf-8") as f:
            resultados = json.load(f)
        print(f"🔁 Checkpoint carregado: {len(resultados)} pedidos já salvos.")
    except FileNotFoundError:
        print(f"📝 Iniciando novo processamento (arquivo {caminho_checkpoint} não encontrado)")
        pass
    except Exception as e:
        print(f"⚠️ Erro ao carregar checkpoint: {e}")

    total = len(ids)
    print(f"🔄 Iniciando processamento de {total} pedidos a partir do índice {start_index}")
    
    with requests.Session() as session:
        for i in range(start_index, total):
            pid = ids[i]
            attempt = 0
            print(f"➡️ [{i+1}/{total}] Processando ID={pid} (índice {i})")

            # Pular se já foi processado (útil quando carregamos checkpoint)
            if str(pid) in resultados:
                print(f"⏭️ ID={pid} já processado, pulando...")
                continue

            while attempt < max_retries:
                try:
                    bruto = get_order_data_by_id(BASE_URL, ENDPOINT_OBTER, pid, token, timeout=20, session=session)
                    pedido = extrair_pedido_de_resposta(bruto) if bruto else None
                    if pedido:
                        resultados[str(pid)] = pedido  # usar str como chave para JSON
                        numero = pedido.get("numero", "N/A")
                        cliente = pedido.get("nome", pedido.get("cliente", "N/A"))
                        situacao = pedido.get("situacao", "N/A")
                        valor = pedido.get("valor", "N/A")
                        print(f"✅ OK ID={pid} Número={numero}, Cliente={cliente}, Valor=R${valor}, Situação={situacao}")
                        break
                    else:
                        attempt += 1
                        print(f"⚠️ Tentativa {attempt} falhou para ID={pid}")
                        time.sleep(min(1.0 * attempt, 2.0))
                except requests.HTTPError as e:
                    code = getattr(e.response, "status_code", None)
                    print(f"HTTPError ID={pid}: {e} (status {code})")
                    attempt += 1
                    if code in (429, 500, 502, 503, 504):
                        backoff_time = min(1.0 * (2 ** (attempt - 1)), 8.0)
                        print(f"⏳ Aguardando {backoff_time:.1f}s antes da próxima tentativa...")
                        time.sleep(backoff_time)
                    else:
                        # 4xx que não deve resolver com retry
                        print(f"❌ Erro 4xx para ID={pid}, não tentando novamente")
                        break
                except requests.RequestException as e:
                    print(f"RequestException ID={pid}: {e}")
                    attempt += 1
                    backoff_time = min(1.0 * (2 ** (attempt - 1)), 8.0)
                    print(f"⏳ Aguardando {backoff_time:.1f}s antes da próxima tentativa...")
                    time.sleep(backoff_time)

            # Checkpoint periódico
            if (i + 1) % checkpoint_cada == 0:
                try:
                    with open(caminho_checkpoint, "w", encoding="utf-8") as f:
                        json.dump(resultados, f, ensure_ascii=False, indent=2)
                    print(f"💾 Checkpoint salvo ({len(resultados)} pedidos) em {caminho_checkpoint}")
                except Exception as e:
                    print(f"⚠️ Falha ao salvar checkpoint: {e}")

            # Rate limiting entre chamadas
            time.sleep(sleep_between)

    # Salvar checkpoint final
    try:
        with open(caminho_checkpoint, "w", encoding="utf-8") as f:
            json.dump(resultados, f, ensure_ascii=False, indent=2)
        print(f"🏁 Finalizado. Total salvos: {len(resultados)}. Checkpoint em {caminho_checkpoint}")
    except Exception as e:
        print(f"⚠️ Falha ao salvar checkpoint final: {e}")

    return resultados


def obter_pedidos_por_ids(base_url: str,
                          endpoint: str,
                          token: str,
                          ids: List[Union[int, str]],
                          timeout: int = 20,
                          sleep_between: float = 0.7,
                          max_retries: int = 5) -> Dict[Union[int, str], Dict[str, Any]]:
    """
    Função mantida para compatibilidade - agora usa o processamento por índice.
    """
    print("⚠️ Usando função legada. Recomenda-se usar processar_pedidos_por_indice() diretamente.")
    return processar_pedidos_por_indice(
        ids=ids,
        token=token,
        start_index=0,
        sleep_between=sleep_between,
        max_retries=max_retries
    )


def salvar_pedidos_em_arquivo(pedidos_por_id: Dict[Union[int, str], Dict[str, Any]],
                              caminho_arquivo: str) -> bool:
    """
    Salva os pedidos obtidos em um arquivo JSON (um dicionário id -> pedido),
    mesclando com conteúdo existente sem sobrescrever registros já presentes.

    Args:
        pedidos_por_id: dicionário mapeando id -> dict do pedido
        caminho_arquivo: onde salvar (ex.: 'pedidos_detalhes.json')

    Returns:
        bool: True se salvou, False caso contrário
    """
    try:
        existentes: Dict[str, Any] = {}
        try:
            with open(caminho_arquivo, "r", encoding="utf-8") as f:
                existentes = json.load(f)
        except FileNotFoundError:
            existentes = {}
        except Exception as e:
            print(f"⚠️ Erro ao ler arquivo existente '{caminho_arquivo}': {e}. Prosseguindo com criação/mesclagem.")

        mesclado: Dict[str, Any] = dict(existentes)
        novos = 0
        for k, v in pedidos_por_id.items():
            sk = str(k)
            if sk not in mesclado:
                mesclado[sk] = v
                novos += 1
        with open(caminho_arquivo, "w", encoding="utf-8") as f:
            json.dump(mesclado, f, ensure_ascii=False, indent=2)
        print(f"💾 Mesclagem concluída: {novos} novos registros adicionados. Total={len(mesclado)} em {caminho_arquivo}")
        return True
    except Exception as e:
        print(f"❌ Erro ao salvar arquivo: {e}")
        return False


def processar_paginas_em_lotes(base_url: str,
                               endpoint_pesquisa: str,
                               endpoint_obter: str,
                               token: str,
                               filtros: Dict[str, Any],
                               tamanho_lote: int = 5,
                               pagina_inicial: int = 1,
                               limite_paginas: Optional[int] = None,
                               caminho_checkpoint: str = "pedidos_checkpoint.json",
                               caminho_saida_final: str = "pedidos_detalhes_final.json",
                               sleep_entre_paginas: float = 0.3,
                               sleep_entre_lotes: float = 1.5,
                               pagina_checkpoint_path: Optional[str] = None,
                               forcar_inicio: bool = False) -> None:
    """
    Busca IDs em lotes de páginas e processa cada lote, salvando incrementalmente
    no arquivo final sem sobrescrever dados existentes.

    A lógica evita congestionar a API ao limitar requisições a até 'tamanho_lote'
    páginas por ciclo, com pausas configuráveis.
    """
    from api_client import get_sales_data, extrair_ids_pedidos

    # Funções auxiliares de checkpoint de páginas
    def carregar_pagina_checkpoint(path: str) -> Optional[int]:
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            return int(data.get("last_page", 0))
        except FileNotFoundError:
            return None
        except Exception as e:
            print(f"⚠️ Erro ao carregar checkpoint de páginas '{path}': {e}")
            return None

    def salvar_pagina_checkpoint(path: str, last_page: int, total_paginas: int) -> None:
        try:
            payload = {"last_page": int(last_page), "total_pages_processed": int(total_paginas)}
            with open(path, "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"⚠️ Falha ao salvar checkpoint de páginas '{path}': {e}")

    pagina_atual = max(1, int(pagina_inicial))
    if pagina_checkpoint_path and not forcar_inicio:
        last = carregar_pagina_checkpoint(pagina_checkpoint_path)
        if last and last >= 1:
            pagina_atual = last + 1
            print(f"🔁 Retomando a partir da página {pagina_atual} (última processada: {last}).")
    paginas_processadas = 0
    total_ids = 0
    print(f"🔢 Processando em lotes de {tamanho_lote} página(s) a partir da página {pagina_atual}.")

    while True:
        ids_lote: List[Union[int, str]] = []
        paginas_no_lote = 0

        for _ in range(tamanho_lote):
            if limite_paginas is not None and paginas_processadas >= limite_paginas:
                break

            filtros_pagina = dict(filtros)
            filtros_pagina["pagina"] = str(pagina_atual)

            try:
                dados = get_sales_data(base_url, endpoint_pesquisa, filtros_pagina, token)
            except Exception as e:
                print(f"⚠️ Erro ao obter página {pagina_atual}: {e}. Tentando próxima página.")
                dados = None

            ids_page = extrair_ids_pedidos(dados) if dados else []
            if not ids_page:
                print(f"⛔ Fim dos dados na página {pagina_atual}. Encerrando.")
                break

            ids_lote.extend(ids_page)
            total_ids += len(ids_page)
            paginas_no_lote += 1
            paginas_processadas += 1
            print(f"📄 Página {pagina_atual} coletou {len(ids_page)} IDs (acum. lote: {len(ids_lote)})")

            # Salva checkpoint da página processada
            if pagina_checkpoint_path:
                salvar_pagina_checkpoint(pagina_checkpoint_path, pagina_atual, paginas_processadas)

            pagina_atual += 1
            time.sleep(sleep_entre_paginas)

            if limite_paginas is not None and paginas_processadas >= limite_paginas:
                break

        if not ids_lote:
            print("🏁 Nenhum ID no lote. Processo concluído.")
            break

        print(f"🚚 Processando lote com {len(ids_lote)} IDs ( {paginas_no_lote} página(s) ).")
        resultados_lote = processar_pedidos_por_indice(
            ids=ids_lote,
            token=token,
            start_index=0,
            sleep_between=0.7,
            max_retries=5,
            checkpoint_cada=25,
            caminho_checkpoint=caminho_checkpoint
        )

        if resultados_lote:
            salvar_pedidos_em_arquivo(resultados_lote, caminho_saida_final)
        else:
            print("⚠️ Nenhum pedido válido processado neste lote.")

        time.sleep(sleep_entre_lotes)

    print(f"✅ Concluído. Total de IDs coletados: {total_ids}. Paginas processadas: {paginas_processadas}.")


def coletar_ids_periodo(base_url: str,
                        endpoint_pesquisa: str,
                        token: str,
                        filtros: Dict[str, Any],
                        max_paginas: Optional[int] = None,
                        sleep_entre_paginas: float = 0.2) -> Tuple[set[str], int]:
    """
    Coleta todos os IDs de pedidos para um período usando paginação até esgotar os dados
    ou atingir max_paginas.

    Returns:
        (ids_set, paginas_coletadas)
    """
    from api_client import get_sales_data, extrair_ids_pedidos

    ids: set[str] = set()
    pagina_atual = 1
    paginas_coletadas = 0
    while True:
        if max_paginas is not None and paginas_coletadas >= max_paginas:
            break
        filtros_pagina = dict(filtros)
        filtros_pagina["pagina"] = str(pagina_atual)
        try:
            dados = get_sales_data(base_url, endpoint_pesquisa, filtros_pagina, token)
        except Exception as e:
            print(f"⚠️ Erro ao obter página {pagina_atual} na coleta de IDs: {e}. Encerrando.")
            break
        ids_page = extrair_ids_pedidos(dados) if dados else []
        if not ids_page:
            print(f"⛔ Fim dos dados na página {pagina_atual} durante coleta. Encerrando.")
            break
        for pid in ids_page:
            ids.add(str(pid))
        paginas_coletadas += 1
        pagina_atual += 1
        time.sleep(sleep_entre_paginas)
    print(f"📚 Coleta concluída: {len(ids)} IDs em {paginas_coletadas} página(s).")
    return ids, paginas_coletadas


def reprocessar_ids_faltantes(base_url: str,
                              endpoint_pesquisa: str,
                              endpoint_obter: str,
                              token: str,
                              filtros: Dict[str, Any],
                              caminho_saida_final: str,
                              caminho_checkpoint_falhas: str = "pedidos_falhas_checkpoint.json",
                              limite_paginas: Optional[int] = None) -> None:
    """
    Identifica IDs esperados no período que ainda não estão no arquivo final e reprocessa
    apenas os faltantes, mesclando-os no arquivo final.
    """
    # Carregar já processados
    existentes: Dict[str, Any] = {}
    try:
        with open(caminho_saida_final, "r", encoding="utf-8") as f:
            existentes = json.load(f)
        print(f"🔎 Arquivo final atual tem {len(existentes)} registros.")
    except FileNotFoundError:
        print(f"ℹ️ Arquivo final '{caminho_saida_final}' não existe. Considerando 0 registros.")
        existentes = {}
    except Exception as e:
        print(f"⚠️ Erro ao ler arquivo final: {e}. Prosseguindo com mesclagem.")
        existentes = {}

    existentes_ids = set(existentes.keys())
    esperados_ids, paginas = coletar_ids_periodo(
        base_url=base_url,
        endpoint_pesquisa=endpoint_pesquisa,
        token=token,
        filtros=filtros,
        max_paginas=limite_paginas,
        sleep_entre_paginas=0.2
    )
    faltantes = sorted(list(esperados_ids - existentes_ids))
    print(f"🧮 IDs esperados: {len(esperados_ids)} | já no arquivo: {len(existentes_ids)} | faltantes: {len(faltantes)}")

    if not faltantes:
        print("✅ Nenhum ID faltante para reprocessar.")
        return

    # Processar apenas faltantes
    resultados = processar_pedidos_por_indice(
        ids=faltantes,
        token=token,
        start_index=0,
        sleep_between=0.7,
        max_retries=5,
        checkpoint_cada=25,
        caminho_checkpoint=caminho_checkpoint_falhas
    )
    if resultados:
        salvar_pedidos_em_arquivo(resultados, caminho_saida_final)
        print(f"🏁 Reprocessamento de falhas concluído. Novos adicionados: {len(resultados)}")
    else:
        print("⚠️ Nenhum pedido válido obtido no reprocessamento de falhas.")


if __name__ == "__main__":
    TOKEN = os.getenv("TOKEN_TINY_SP")
    ENDPOINT_PESQUISA = "/api2/pedidos.pesquisa.php"

    filtros = {"dataInicial": "01/09/2025", "dataFinal": "30/09/2025"}

    caminho_checkpoint = "pedidos_checkpoint_setembro_2025.json"
    caminho_saida_final = "/Users/carlosmedeiros/Documents/Documents - MacBook Pro de Carlos/Inovivo/src_dashboard/pedidos_setembro_2025.json"

    print("🚀 Iniciando processamento em lotes de páginas (até 5 por ciclo) para Setembro/2025...")
    processar_paginas_em_lotes(
        base_url=BASE_URL,
        endpoint_pesquisa=ENDPOINT_PESQUISA,
        endpoint_obter=ENDPOINT_OBTER,
        token=TOKEN,
        filtros=filtros,
        tamanho_lote=5,
        pagina_inicial=1,
        limite_paginas=None,
        caminho_checkpoint=caminho_checkpoint,
        caminho_saida_final=caminho_saida_final,
        sleep_entre_paginas=0.3,
        sleep_entre_lotes=1.5
    )

    print("\n📊 RESUMO FINAL:")
    print(f"   • Arquivo checkpoint: {caminho_checkpoint}")
    print(f"   • Arquivo final: {caminho_saida_final}")