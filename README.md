# ContaFlow

Plataforma SaaS em desenvolvimento para escritórios contábeis e empresas acompanharem contas bancárias, movimentações e conciliação financeira em um único lugar.

## O que já funciona

- Painel financeiro responsivo com indicadores, gráfico de fluxo de caixa e contas conectadas demonstrativas.
- Navegação entre visão geral, carteira de empresas, conciliação, relatórios e configurações.
- Cadastro local de empresas na demonstração, filtro e busca de movimentações, revisão de conciliação e exportação CSV.
- API Express com endpoints de saúde, token Connect, contas e transações Pluggy.
- Modelo Prisma para escritórios, usuários, permissões, empresas, conexões, contas e transações.

Os dados da interface são demonstrativos e ficam em memória no navegador. Login, persistência real, webhooks, permissões aplicadas nas rotas e sincronização completa são etapas seguintes antes de uso comercial.

## Requisitos

- Node.js 20 ou superior e npm.
- Projeto Supabase (PostgreSQL) para executar migrações e persistir dados (a demonstração visual não depende dele).

## Executar localmente

```bash
npm install
npm run dev
```

Abra `http://localhost:5173`. A API fica disponível em `http://localhost:3001/api/health` e opera em modo demo sem credenciais.

## Configurar Supabase

1. Crie um projeto no Supabase e abra **Project Settings → Database → Connection string**.
2. Na raiz do projeto, copie `.env.example` para `.env`. Use a URI do **Transaction Pooler** (porta `6543`) em `DATABASE_URL`; preserve `pgbouncer=true&connection_limit=1`.
3. Use a URI direta do banco (porta `5432`) em `DIRECT_URL`. Em redes sem IPv6, use a opção **Session Pooler** do Supabase para `DIRECT_URL` se a conexão direta não estiver acessível.
4. Substitua `[PROJECT-REF]`, `[HOST-DO-POOLER]` e `[SENHA]` pelos valores do seu projeto. Se a senha tiver caracteres especiais, use a versão percent-encoded fornecida pelo Supabase.
5. Gere o client e crie as tabelas no projeto:

```bash
npm run db:generate --workspace @contaflow/backend
npm run db:migrate --workspace @contaflow/backend -- --name init
```

6. Inicie o app e verifique `http://localhost:3001/api/health/database`; com a conexão correta, a resposta será `{"status":"ok","provider":"postgresql"}`.

Mantenha `.env` somente no backend/ambiente local e nunca coloque a senha do banco ou uma chave `service_role` no frontend ou no Git. A configuração conecta o PostgreSQL e prepara o schema; as telas ainda usam dados de demonstração e o CRUD persistente será uma etapa de desenvolvimento separada.

`VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` são valores públicos destinados ao navegador. A chave publishable não substitui `DATABASE_URL`/`DIRECT_URL`; o Prisma precisa das URLs PostgreSQL e da senha do banco no backend. Não use uma chave `service_role` com prefixo `VITE_`.

Verificações de compilação:

```bash
npm run typecheck
npm run build
```

## Pluggy Sandbox

1. Copie `.env.example` para `.env` na raiz e mantenha as credenciais somente nesse arquivo local, que não é versionado.
2. Preencha `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` com credenciais do ambiente Sandbox. Aponte `PLUGGY_API_URL` para a URL Sandbox informada pela documentação/conta Pluggy.
3. Reinicie a API. `POST /api/pluggy/connect-token` cria um token Connect; contas e transações podem ser consultadas pelos endpoints documentados no servidor.
4. Configure autorização, persistência segura do vínculo `itemId`, callbacks do Connect e webhooks antes de ativar conexões para clientes reais.

O endpoint Pluggy exige credenciais privadas e nunca as envia ao browser. O fluxo visual de conexão continua em demonstração até a interface Connect e o tratamento de consentimento serem ligados ao backend.

## Segurança e produção

Este repositório é um ponto de partida, não um sistema pronto para dados financeiros reais. Antes de produção, implementar autenticação e autorização por organização em todas as rotas, hashing de senhas, gestão/expiração de sessões, criptografia e retenção de dados, validação de webhooks, trilha de auditoria, rate limiting, política de consentimento e revisão LGPD. Validar também os contratos atuais da API e o ambiente Sandbox Pluggy contratado.

O modelo já separa empresas por organização e define papéis (`OWNER`, `ACCOUNTANT`, `CLIENT`), mas as políticas ainda precisam ser aplicadas no serviço/API. O ContaFlow apoia gestão financeira e conciliação; não substitui escrituração fiscal, apuração tributária ou validação de um profissional contábil.