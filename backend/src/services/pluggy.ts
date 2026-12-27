const apiBaseUrl = process.env.PLUGGY_API_URL ?? 'https://api.pluggy.ai'

let cachedApiKey: { value: string; expiresAt: number } | undefined

async function getApiKey(): Promise<string> {
  const clientId = process.env.PLUGGY_CLIENT_ID
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new Error('Pluggy não configurada. Defina PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no backend.')
  if (cachedApiKey && cachedApiKey.expiresAt > Date.now() + 60_000) return cachedApiKey.value

  const response = await fetch(`${apiBaseUrl}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  })
  if (!response.ok) throw new Error(`Falha na autenticação Pluggy (${response.status}).`)
  const result = await response.json() as { apiKey: string; expiresIn?: number }
  cachedApiKey = { value: result.apiKey, expiresAt: Date.now() + (result.expiresIn ?? 1_800) * 1_000 }
  return result.apiKey
}

async function pluggyRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const apiKey = await getApiKey()
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-API-KEY': apiKey, ...init?.headers },
  })
  if (!response.ok) throw new Error(`A Pluggy retornou erro (${response.status}).`)
  return response.json() as Promise<T>
}

export async function createConnectToken(): Promise<string> {
  const result = await pluggyRequest<{ accessToken: string }>('/connect_token', { method: 'POST', body: JSON.stringify({}) })
  return result.accessToken
}

export function getAccounts(itemId: string): Promise<unknown> {
  return pluggyRequest(`/accounts?itemId=${encodeURIComponent(itemId)}`)
}

export function getTransactions(accountId: string, from?: string, to?: string): Promise<unknown> {
  const params = new URLSearchParams({ accountId })
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  return pluggyRequest(`/transactions?${params.toString()}`)
}