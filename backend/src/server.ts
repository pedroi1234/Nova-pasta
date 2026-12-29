import dotenv from 'dotenv'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createConnectToken, getAccounts, getTransactions } from './services/pluggy.js'
import { prisma } from './services/database.js'

dotenv.config({
  path: process.env.CONTAFLOW_ENV_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../.env'),
})

const app = express()
const port = Number(process.env.PORT ?? 3001)
const frontendOrigin = process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173'

function readDate(value: unknown): string | undefined | null {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null
}

app.use(helmet())
app.use(cors({ origin: frontendOrigin }))
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', mode: process.env.PLUGGY_CLIENT_ID ? 'pluggy' : 'demo' })
})

app.get('/api/health/database', async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    response.json({ status: 'ok', provider: 'mysql' })
  } catch {
    response.status(503).json({ status: 'unavailable', provider: 'mysql' })
  }
})

async function getDefaultOrganization() {
  const existing = await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' } })
  if (existing) return existing
  return prisma.organization.create({ data: { name: 'Minha organização' } })
}

app.get('/api/companies', async (_request, response) => {
  try {
    const organization = await getDefaultOrganization()
    const companies = await prisma.company.findMany({
      where: { organizationId: organization.id },
      include: { bankConnections: { include: { accounts: true } } },
      orderBy: { createdAt: 'asc' },
    })
    response.json(companies)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha ao consultar empresas.'
    response.status(500).json({ error: message })
  }
})

app.post('/api/companies', async (request, response) => {
  const name = typeof request.body?.name === 'string' ? request.body.name.trim() : ''
  const cnpj = typeof request.body?.cnpj === 'string' ? request.body.cnpj.trim() : ''
  if (!name || !cnpj) return response.status(400).json({ error: 'Nome e CNPJ são obrigatórios.' })
  try {
    const organization = await getDefaultOrganization()
    const company = await prisma.company.create({
      data: { name, cnpj, organizationId: organization.id },
    })
    response.status(201).json(company)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha ao cadastrar empresa.'
    response.status(400).json({ error: message })
  }
})

app.get('/api/transactions', async (request, response) => {
  const companyId = typeof request.query.companyId === 'string' ? request.query.companyId : undefined
  try {
    const transactions = await prisma.transaction.findMany({
      where: companyId
        ? { account: { connection: { companyId } } }
        : undefined,
      include: { account: { include: { connection: { include: { company: true } } } } },
      orderBy: { date: 'desc' },
    })
    response.json(transactions)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha ao consultar movimentações.'
    response.status(500).json({ error: message })
  }
})

app.post('/api/pluggy/connect-token', async (_request, response) => {
  try {
    const connectToken = await createConnectToken()
    response.json({ connectToken })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível iniciar a conexão.'
    response.status(503).json({ error: message })
  }
})

app.get('/api/pluggy/items/:itemId/accounts', async (request, response) => {
  const itemId = request.params.itemId
  if (!itemId.trim()) return response.status(400).json({ error: 'Identificador de conexão inválido.' })
  try {
    response.json(await getAccounts(itemId))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha ao consultar contas.'
    response.status(502).json({ error: message })
  }
})

app.get('/api/pluggy/accounts/:accountId/transactions', async (request, response) => {
  const accountId = request.params.accountId
  const from = readDate(request.query.from)
  const to = readDate(request.query.to)
  if (!accountId.trim() || from === null || to === null) {
    return response.status(400).json({ error: 'Parâmetros de consulta inválidos.' })
  }
  try {
    response.json(await getTransactions(accountId, from, to))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Falha ao consultar transações.'
    response.status(502).json({ error: message })
  }
})

const frontendDist = process.env.CONTAFLOW_FRONTEND_DIST
if (frontendDist) {
  app.use(express.static(frontendDist))
  app.get('*', (_request, response) => {
    response.sendFile(resolve(frontendDist, 'index.html'))
  })
}

app.listen(port, () => console.log(`ContaFlow API disponível em http://localhost:${port}`))