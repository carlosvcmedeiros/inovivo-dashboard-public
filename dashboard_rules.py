import json
import pandas as pd
from datetime import datetime

# Estrutura de exemplo baseada no JSON fornecido
sample_data = {
    "759104650": {
        "id": "759104650",
        "numero": "21540",
        "numero_ecommerce": "2508949523",
        "data_pedido": "13/08/2025",
        "data_prevista": "",
        "data_faturamento": "15/08/2025",
        "data_envio": "15/08/2025",
        "data_entrega": "18/08/2025",
        "id_lista_preco": "0",
        "descricao_lista_preco": "Padrão",
        "cliente": {
            "nome": "Hospital do Celular LTDA",
            "codigo": "",
            "nome_fantasia": "",
            "tipo_pessoa": "J",
            "cpf_cnpj": "02.810.957/0001-29",
            "ie": "672.228.129.111",
            "rg": "",
            "endereco": "Rua Benjamin Constant",
            "numero": "320",
            "complemento": "",
            "bairro": "Centro",
            "cidade": "Suzano",
            "uf": "SP",
            "fone": "(11) 95294-5196",
            "email": "Joel2lellis@gmail.com",
            "cep": "08.674-010"
        },
        "itens": [
            {
                "item": {
                    "id_produto": "749491768",
                    "codigo": "CAB242-14-2",
                    "descricao": "1HORA CABO DE DADOS V8 1M 2.1A PVC - UNIDADE - Branco",
                    "unidade": "Un",
                    "quantidade": "100",
                    "valor_unitario": "2.3800000000"
                }
            },
            {
                "item": {
                    "id_produto": "749491776",
                    "codigo": "CAB244-14-2",
                    "descricao": "1HORA CABO DE DADOS USB PARA C 1M 2.1A PVC - UNIDADE - Branco",
                    "unidade": "Un",
                    "quantidade": "100",
                    "valor_unitario": "2.5200000000"
                }
            }
        ],
        "parcelas": [],
        "marcadores": [],
        "condicao_pagamento": "",
        "forma_pagamento": "multiplas",
        "meio_pagamento": None,
        "nome_transportador": "AGF BARRA FUNDA",
        "frete_por_conta": "R",
        "valor_frete": "0.0000000000",
        "valor_desconto": 0,
        "outras_despesas": "0.00",
        "total_produtos": "490.0000000000",
        "total_pedido": "514.5000000000",
        "numero_ordem_compra": "2508949523",
        "deposito": "Matriz MG",
        "ecommerce": {
            "id": "0",
            "numeroPedidoEcommerce": "2508949523",
            "numeroPedidoCanalVenda": ""
        },
        "forma_envio": "C",
        "forma_frete": "SEDEX CONTRATO AG (03220)",
        "situacao": "Entregue",
        "obs": "CONFIRA SEU PEDIDO NO ATO DO RECEBIMENTO, RECLAMAÇÕES POSTERIORES NÃO SERÃO ATENDIDAS.\nAO SINAL DE VIOLAÇÃO NA EMBALAGEM, RECUSE A ENTREGA DO PEDIDO.\n",
        "obs_interna": "",
        "id_vendedor": "664674558",
        "nome_vendedor": "Vania Rodrigues",
        "codigo_rastreamento": "AC958729305BR",
        "url_rastreamento": "",
        "id_nota_fiscal": "759121276",
        "id_natureza_operacao": "744710350"
    }
}

# Lista de vendedores autorizados
vendedores_autorizados = [
    "Diego Giansante",
    "Reginaldo Fernandes", 
    "Vania Rodrigues",
    "KAULINO REPRESENTACOES LTDA",
    "B2BREP - Claudinei Roberto Fonseca",
    "B2BREP - M F Veras Representante Comercial LTDA",
    "B2BREP - Marcel Carrascal Biagi Miranda",
    "B2BREP - KAULINO REPRESENTACOES LTDA",
    "Gestor WJ",
    "ESKILO COMERCIO DE ELETRONICOS E CELULARES LTDA",
    "A G M GONCALVES LTDA",
    "Gustavo Gomes"
]

# Status válidos para faturamento
status_faturamento = ["Faturado", "Entregue", "Pronto para envio", "Preparando envio"]
