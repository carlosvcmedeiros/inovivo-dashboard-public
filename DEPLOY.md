# Deploy AWS Lambda (MG e SP) — Inovivo src_dashboard

Este guia descreve como configurar e publicar as funções Lambda que orquestram:
- Coleta de IDs na Tiny (por base MG e SP)
- Processamento de pedidos por índice e checkpoint
- Ingestão assíncrona no Supabase com upsert e prevenção de duplicidade

## Pré-requisitos
- Conta AWS ativa, região `sa-east-1` (São Paulo)
- Node.js >= 18 e npm
- Python 3.11 (compatível com runtime definido)
- Credenciais AWS configuradas localmente (`aws configure`) com permissões para Lambda, IAM, CloudWatch e EventBridge

## Instalação de ferramentas
```bash
npm i -D serverless serverless-python-requirements
# opcional (global)
npm i -g serverless
```

## Credenciais AWS
Configure seu perfil AWS local:
```bash
aws configure
# AWS Access Key ID: <sua_key_id>
# AWS Secret Access Key: <sua_secret>
# Default region name: sa-east-1
# Default output format: json
```

## Segredos e Variáveis
As funções usam as variáveis abaixo:
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`
- `TOKEN_TINY_MG`, `TOKEN_TINY_SP`
- `BASE`/`BASES` e filtros: `DATA_INICIAL_*`, `DATA_FINAL_*`, `MAX_PAGINAS_*`

Opções para fornecer valores:
1) Variáveis de ambiente locais (mais simples para testes):
   ```bash
   export SUPABASE_URL=...
   export SUPABASE_ANON_KEY=...
   export TOKEN_TINY_MG=...
   export TOKEN_TINY_SP=...
   export DATA_INICIAL_MG=01/09/2025
   export DATA_FINAL_MG=30/09/2025
   export MAX_PAGINAS_MG=3
   ```

2) Parameter Store (recomendado para produção):
   ```bash
   aws ssm put-parameter --name /inovivo/SUPABASE_URL --value "<url>" --type SecureString --overwrite
   aws ssm put-parameter --name /inovivo/SUPABASE_ANON_KEY --value "<key>" --type SecureString --overwrite
   aws ssm put-parameter --name /inovivo/TOKEN_TINY_MG --value "<token>" --type SecureString --overwrite
   aws ssm put-parameter --name /inovivo/TOKEN_TINY_SP --value "<token>" --type SecureString --overwrite
   ```
   Em seguida, adapte `serverless.yml` para ler de SSM (ex.: `${ssm:/inovivo/SUPABASE_URL~true}`)

## Deploy com Serverless
O projeto já possui `serverless.yml` com duas funções e agendamento:
- `orchestrateMg` — BASE=MG — `rate(40 minutes)`
- `orchestrateSp` — BASE=SP — `rate(40 minutes)`

Publicar:
```bash
npx serverless deploy
# ou
sls deploy
```

## Verificação pós-deploy
- Console AWS Lambda: confirme as funções `orchestrateMg` e `orchestrateSp`
- EventBridge: verifique as regras de agendamento a cada 40 minutos
- CloudWatch Logs: confira logs de execução e métricas de duração
- Teste manual: execute `orchestrateMg` com evento `{ "bases": ["MG"] }`

## Ajustes de performance
- `timeout`: definido em 900s (15 min). Aumente memória (1024–1536MB) se necessário
- `BATCH_SIZE`: padrão `2000`; ajuste conforme volume e tempo
- `MAX_PAGINAS_*`: limite seguro para evitar exceder timeout
- Se o volume crescer, mova checkpoints para S3 ao invés de `/tmp`

## Estrutura de arquivos relevantes
- `lambda_handler.py`: orquestrador multi-base (MG/SP)
- `api_client.py`: paginação e coleta de IDs
- `index_proccess.py`: processamento por índice, checkpoint
- `ingest_ijson_async.py`: ingestão assíncrona Supabase (upsert + filtro de itens)
- `serverless.yml`: configuração, ambiente e agendamentos
- `requirements.txt`: dependências Python

## Segurança
- Nunca commitar tokens/keys. Use SSM/Secrets Manager.
- IAM: funções precisam de permissões para CloudWatch Logs; se usar SSM, conceda `ssm:GetParameter`.

## Troubleshooting
- Erro de credenciais: valide `aws configure` e perfil ativo
- Timeout: reduza `MAX_PAGINAS_*` ou `BATCH_SIZE`, aumente memória
- Erro Supabase: confirme `SUPABASE_URL` e `SUPABASE_ANON_KEY` corretos
- Erros Tiny: verifique tokens e filtros de data; reexecutar com menos páginas

## Frontend (SPA estática)
Para evitar interferir nos deploys das Lambdas, o frontend fica em `frontend/` e é explicitamente excluído do pacote do Serverless (`!frontend/**`).

### Como usar localmente
1. Edite `frontend/config.js` e informe `url` e `anonKey` do seu projeto Supabase.
2. Suba um servidor estático local (ex.: `python3 -m http.server 5173` dentro de `frontend/`).
3. Acesse `http://localhost:5173/` e clique em "Carregar pedidos".

### Como publicar (opções)
- `S3 Static Website` + `CloudFront`: faça upload dos arquivos de `frontend/` para um bucket S3, habilite website hosting e distribua via CloudFront.
- `Netlify/Vercel`: crie um projeto apontando para a pasta `frontend/` e faça o deploy.

### Segurança
- Ative RLS no Supabase e crie políticas de leitura apropriadas para as tabelas consumidas pelo front (`pedidos`, `clientes`, etc.).
- Nunca commite chaves reais; use variáveis de ambiente ou injeção em tempo de build conforme seu provedor de hospedagem.