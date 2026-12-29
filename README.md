# ContaFlow

Aplicação web em desenvolvimento para escritórios contábeis acompanharem empresas, contas bancárias e movimentações financeiras.

## Estado atual

- Frontend React 18 + TypeScript + Vite, com painel, carteira de empresas, conciliação, relatórios e configurações.
- Backend Node.js + Express, com endpoints para empresas, movimentações, saúde do serviço e integração Pluggy.
- MySQL como banco de dados, acessado pelo Prisma ORM. O schema inclui organizações, usuários, vínculos e permissões, empresas, conexões bancárias, contas e transações.
- Cadastro e consulta de empresas persistidos no MySQL.
- A interface de conexão bancária ainda é demonstrativa. A integração Pluggy do backend cria tokens Connect e consulta contas/transações, mas o fluxo completo de autorização, persistência de conexões e sincronização ainda precisa ser concluído.

Gráficos, indicadores e alguns estados da interface usam dados demonstrativos. O projeto ainda não está pronto para uso com dados financeiros reais.

## Requisitos

- Node.js 20 ou superior e npm.
- MySQL acessível pelo backend.

## Executar localmente

Instale as dependências na raiz do repositório:

```bash
npm install
```

Configure o arquivo `.env` na raiz. Exemplo para MySQL local:

```dotenv
PORT=3001
FRONTEND_ORIGIN=http://localhost:5173
DATABASE_URL="mysql://USUARIO:SENHA@127.0.0.1:3306/contaflow"
SHADOW_DATABASE_URL="mysql://USUARIO:SENHA@127.0.0.1:3306/contaflow_shadow"
PLUGGY_CLIENT_ID=
PLUGGY_CLIENT_SECRET=
PLUGGY_API_URL=https://api.pluggy.ai
```

Crie os bancos `contaflow` e `contaflow_shadow` no MySQL antes de executar as migrações. Se a senha contiver caracteres reservados em uma URL, use a versão percent-encoded. Mantenha credenciais reais fora do Git.

Gere o Prisma Client e aplique as migrações de desenvolvimento:

```bash
npm run db:generate --workspace @contaflow/backend
npm run db:migrate --workspace @contaflow/backend
```

Inicie a API e o frontend juntos:

```bash
npm run dev
```

Abra <http://localhost:5173>. O Vite encaminha `/api` para `http://localhost:3001`.

## Aplicativo desktop para CachyOS

Durante o desenvolvimento, o controlador inicia MySQL/MariaDB, a API e o Vite. No aplicativo empacotado, inicia o backend compilado e serve o frontend de produção pela API, sem depender do servidor Vite. O banco deve estar instalado e inicializado no sistema; o controlador pede autorização do sistema ao iniciar ou parar o serviço. Ele só para o banco se tiver sido quem o iniciou.

Para abrir o controlador durante o desenvolvimento:

```bash
npm run desktop
```

Para compilar e gerar o pacote Arch Linux (`.pacman`) para CachyOS:

```bash
npm run desktop:package
sudo pacman -U ./release/contaflow-0.1.0.pacman
```

O pacote fica em `release/`. Antes de ligar os serviços, use **Configurar banco de dados** para preencher `DATABASE_URL` no arquivo de configuração do aplicativo e crie os bancos indicados na seção Executar localmente. O teste Pluggy não está incluído nesta versão.

O controlador acompanha alterações locais do frontend e backend durante o desenvolvimento. No aplicativo empacotado, ele verifica releases estáveis do GitHub ao abrir e diariamente; uma atualização requer confirmação, verifica o SHA-256 do pacote e solicita autorização do sistema para instalar. É necessário acesso à internet.

Para publicar uma versão, atualize a versão raiz do projeto e envie uma tag igual a ela, por exemplo `v0.2.0`. O workflow `.github/workflows/release-desktop.yml` gera e publica o pacote `.pacman` e o checksum usados pelo atualizador.

## API local

- `GET /api/health` — estado da API e modo Pluggy/demo.
- `GET /api/health/database` — verifica a conexão Prisma com MySQL.
- `GET /api/companies` e `POST /api/companies` — consulta e cadastra empresas.
- `GET /api/transactions?companyId=<id>` — consulta movimentações.
- `POST /api/pluggy/connect-token` — cria um token Pluggy Connect.
- `GET /api/pluggy/items/:itemId/accounts` — consulta contas de um item Pluggy.
- `GET /api/pluggy/accounts/:accountId/transactions?from=YYYY-MM-DD&to=YYYY-MM-DD` — consulta transações.

Sem credenciais Pluggy, a API continua iniciando, mas as operações Pluggy retornam erro de configuração. Use credenciais e endpoint do ambiente Pluggy apropriado; não envie segredos ao frontend.

## Verificações

```bash
npm run typecheck
npm run build
```

## Segurança e limitações

Este repositório é um ponto de partida. Antes de armazenar dados financeiros reais, implemente e revise autenticação e autorização por organização, aplicação das permissões nas rotas, gestão segura de sessões, criptografia e retenção de dados, rate limiting, auditoria, tratamento de consentimento, validação de webhooks e conformidade com a LGPD.

O schema define os papéis `OWNER`, `ACCOUNTANT` e `CLIENT`, mas sua aplicação completa na API ainda é necessária. O ContaFlow não substitui escrituração fiscal, apuração tributária ou a validação de um profissional contábil.
