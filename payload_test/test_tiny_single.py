import os
import json
import sys
from pathlib import Path

# Garantir que o diretório raiz do projeto esteja no sys.path
ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api_order import BASE_URL, ENDPOINT_OBTER, get_order_data_by_id


def run(pid: str, base: str = "SP"):
    token = os.getenv("TOKEN_TINY_SP" if base.upper() == "SP" else "TOKEN_TINY_MG", "")
    if not token:
        raise SystemExit(f"Token para base {base} não configurado no ambiente.")
    resp = get_order_data_by_id(BASE_URL, ENDPOINT_OBTER, pid, token)
    print(json.dumps(resp, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    pid = os.getenv("TEST_ORDER_ID", "849107616")
    base = os.getenv("BASE", "SP")
    run(pid, base)