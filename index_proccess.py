# processador_por_indice.py
import time
import json
import requests
from typing import Any, Dict, List, Union, Optional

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
    Processa pedidos um por vez usando o índice da lista.
    - Salva checkpoint periódico para retomar depois.
    - Tenta retries leves por ID.
    """
    resultados: Dict[Union[int, str], Dict[str, Any]] = {}

    # Tentar carregar checkpoint existente
    try:
        with open(caminho_checkpoint, "r", encoding="utf-8") as f:
            resultados = json.load(f)
        print(f"🔁 Checkpoint carregado: {len(resultados)} pedidos já salvos.")
    except FileNotFoundError:
        pass

    total = len(ids)
    with requests.Session() as session:
        for i in range(start_index, total):
            pid = ids[i]
            attempt = 0
            print(f"➡️ [{i+1}/{total}] Processando ID={pid} (índice {i})")

            # Pular se já consta no checkpoint carregado
            if str(pid) in resultados:
                print(f"⏭️ ID={pid} já está no checkpoint. Pulando.")
                continue

            while attempt < max_retries:
                try:
                    bruto = get_order_data_by_id(BASE_URL, ENDPOINT_OBTER, pid, token, timeout=20, session=session)
                    pedido = extrair_pedido_de_resposta(bruto) if bruto else None
                    if pedido:
                        resultados[str(pid)] = pedido  # chave como string para JSON
                        numero = pedido.get("numero", "N/A")
                        situacao = pedido.get("situacao", "N/A")
                        print(f"✅ OK ID={pid} Número={numero} Situação={situacao}")
                        break
                    else:
                        attempt += 1
                        time.sleep(min(1.0 * attempt, 2.0))
                except requests.HTTPError as e:
                    code = getattr(e.response, "status_code", None)
                    print(f"HTTPError ID={pid}: {e} (status {code})")
                    attempt += 1
                    if code in (429, 500, 502, 503, 504):
                        time.sleep(min(1.0 * (2 ** (attempt - 1)), 8.0))
                    else:
                        # 4xx provavelmente não resolve com retry
                        break
                except requests.RequestException as e:
                    print(f"RequestException ID={pid}: {e}")
                    attempt += 1
                    time.sleep(min(1.0 * (2 ** (attempt - 1)), 8.0))

            # Checkpoint periódico
            if (i + 1) % checkpoint_cada == 0 or i == total - 1:
                try:
                    with open(caminho_checkpoint, "w", encoding="utf-8") as f:
                        json.dump(resultados, f, ensure_ascii=False, indent=2)
                    print(f"💾 Checkpoint salvo ({len(resultados)} pedidos) em {caminho_checkpoint}")
                except Exception as e:
                    print(f"⚠️ Falha ao salvar checkpoint: {e}")

            time.sleep(sleep_between)

    print(f"🏁 Finalizado. Total salvos: {len(resultados)}. Arquivo: {caminho_checkpoint}")
    return resultados