const { app, BrowserWindow, ipcMain, shell } = require('electron')
const { spawn, execFile } = require('node:child_process')
const { promisify } = require('node:util')
const fs = require('node:fs/promises')
const path = require('node:path')

const execFileAsync = promisify(execFile)
const apiUrl = 'http://127.0.0.1:3001'
const webUrl = 'http://127.0.0.1:5173'
const serviceCandidates = ['mariadb.service', 'mysqld.service', 'mysql.service']
let managerWindow
let siteWindow
let apiProcess
let webProcess
let databaseUnit
let startedDatabase = false
let shuttingDown = false
let currentStatus = {
  running: false,
  database: 'stopped',
  api: 'stopped',
  frontend: 'stopped',
  managedDatabase: false,
  managedStack: false,
  message: '',
}

function projectDirectory() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'contaflow')
    : path.resolve(__dirname, '..')
}

function configPath() {
  return app.isPackaged
    ? path.join(app.getPath('userData'), '.env')
    : path.resolve(__dirname, '../.env')
}

function emitStatus(patch) {
  currentStatus = { ...currentStatus, ...patch }
  if (managerWindow && !managerWindow.isDestroyed()) {
    managerWindow.webContents.send('manager:status', currentStatus)
  }
}

async function runFile(file, args, options = {}) {
  try {
    return await execFileAsync(file, args, { timeout: 15_000, ...options })
  } catch (error) {
    const detail = error.stderr?.trim() || error.message
    throw new Error(detail)
  }
}

async function findDatabaseUnit() {
  for (const unit of serviceCandidates) {
    try {
      const { stdout } = await runFile('systemctl', ['show', '--property=LoadState', '--value', unit])
      if (stdout.trim() === 'loaded') return unit
    } catch {
      continue
    }
  }
  throw new Error('Não encontrei um serviço MySQL/MariaDB. Instale e inicialize o banco no CachyOS primeiro.')
}

async function isServiceActive(unit) {
  try {
    await runFile('systemctl', ['is-active', '--quiet', unit])
    return true
  } catch {
    return false
  }
}

async function controlDatabase(action, unit) {
  try {
    await runFile('systemctl', [action, unit])
  } catch {
    await runFile('pkexec', ['systemctl', action, unit])
  }
}

function spawnNodeScript(script, args, cwd, env) {
  const child = spawn(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1' },
    detached: process.platform !== 'win32',
    stdio: 'ignore',
  })
  child.on('error', (error) => {
    emitStatus({ message: `Falha ao iniciar serviço: ${error.message}` })
  })
  return child
}

function stopChild(child) {
  if (!child || child.killed) return
  try {
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM')
    else child.kill('SIGTERM')
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}

async function waitFor(url, { expectedStatus = 200, timeout = 30_000 } = {}) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_500) })
      if (response.status === expectedStatus) return response
    } catch {
      // The service may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`O serviço não respondeu a tempo: ${url}`)
}

async function startStack() {
  if (currentStatus.running) return currentStatus
  emitStatus({ message: 'Verificando o banco de dados...', database: 'starting' })

  try {
    const apiAlreadyRunning = await fetch(`${apiUrl}/api/health`, {
      signal: AbortSignal.timeout(1_000),
    }).then(() => true).catch(() => false)
    const frontendAlreadyRunning = await fetch(webUrl, {
      signal: AbortSignal.timeout(1_000),
    }).then(() => true).catch(() => false)
    if (apiAlreadyRunning && frontendAlreadyRunning) {
      const databaseResponse = await fetch(`${apiUrl}/api/health/database`, {
        signal: AbortSignal.timeout(5_000),
      }).catch(() => undefined)
      currentStatus = {
        running: true,
        database: databaseResponse?.ok ? 'running' : 'unavailable',
        api: 'running',
        frontend: 'running',
        managedDatabase: false,
        managedStack: false,
        message: 'A API e o site já estão ativos fora do controlador; desligue a execução atual pelo terminal para gerenciá-los aqui.',
      }
      emitStatus(currentStatus)
      await openSite()
      return currentStatus
    }
    if (apiAlreadyRunning || frontendAlreadyRunning) {
      throw new Error('Já existe um serviço usando a porta da API ou do site. Desligue o processo atual e tente novamente.')
    }

    const unit = await findDatabaseUnit()
    databaseUnit = unit
    const wasActive = await isServiceActive(unit)
    if (!wasActive) {
      await controlDatabase('start', unit)
      startedDatabase = true
      emitStatus({ managedDatabase: true })
    }
    emitStatus({ database: 'running', message: 'Iniciando API e site...' })

    const root = projectDirectory()
    const modules = path.join(root, 'node_modules')
    const backendDirectory = path.join(root, 'backend')
    const frontendDirectory = path.join(root, 'frontend')
    const envPath = configPath()
    const env = {
      PORT: '3001',
      FRONTEND_ORIGIN: webUrl,
      CONTAFLOW_ENV_PATH: envPath,
    }
    const tsx = path.join(modules, 'tsx', 'dist', 'cli.mjs')
    const vite = path.join(modules, 'vite', 'bin', 'vite.js')
    apiProcess = spawnNodeScript(tsx, ['watch', 'src/server.ts'], backendDirectory, env)
    webProcess = spawnNodeScript(vite, ['--host', '127.0.0.1', '--port', '5173', '--strictPort'], frontendDirectory, env)

    await waitFor(`${apiUrl}/api/health`)
    emitStatus({ api: 'running', frontend: 'starting', message: 'Verificando a conexão com o MySQL...' })
    await waitFor(webUrl)
    const databaseResponse = await fetch(`${apiUrl}/api/health/database`, {
      signal: AbortSignal.timeout(5_000),
    })
    if (!databaseResponse.ok) {
      throw new Error('O MySQL iniciou, mas a API não conseguiu acessar o banco. Confira DATABASE_URL em Configuração.')
    }

    currentStatus.running = true
    currentStatus.managedStack = true
    emitStatus({ api: 'running', frontend: 'running', database: 'running', message: 'ContaFlow está ligado.' })
    await openSite()
  } catch (error) {
    await stopStack()
    emitStatus({
      running: false,
      api: 'stopped',
      frontend: 'stopped',
      database: databaseUnit && await isServiceActive(databaseUnit) ? 'running' : 'stopped',
      message: error instanceof Error ? error.message : 'Não foi possível iniciar o ContaFlow.',
    })
  }
  return currentStatus
}

async function stopStack() {
  if (currentStatus.running && !currentStatus.managedStack) {
    emitStatus({ message: 'A API e o site estão ativos fora do controlador e não podem ser desligados por ele.' })
    return currentStatus
  }

  stopChild(webProcess)
  stopChild(apiProcess)
  webProcess = undefined
  apiProcess = undefined
  currentStatus.running = false
  currentStatus.managedStack = false

  let databaseStopError
  if (startedDatabase && databaseUnit) {
    try {
      await controlDatabase('stop', databaseUnit)
    } catch (error) {
      databaseStopError = error
    }
    if (!databaseStopError) {
      startedDatabase = false
      emitStatus({ managedDatabase: false })
    }
  }

  const database = databaseUnit && await isServiceActive(databaseUnit) ? 'running' : 'stopped'
  if (siteWindow && !siteWindow.isDestroyed()) {
    siteWindow.close()
    siteWindow = undefined
  }
  const message = databaseStopError
    ? `Site e API desligados, mas não consegui parar ${databaseUnit}: ${databaseStopError.message}`
    : database === 'running'
      ? 'Site e API desligados. O banco já estava ativo e foi mantido ligado.'
      : 'ContaFlow desligado.'
  emitStatus({ running: false, managedStack: false, api: 'stopped', frontend: 'stopped', database, message })
  return currentStatus
}

async function openSite() {
  if (!currentStatus.running) return false
  if (siteWindow && !siteWindow.isDestroyed()) {
    siteWindow.focus()
    return true
  }
  siteWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  siteWindow.on('closed', () => { siteWindow = undefined })
  await siteWindow.loadURL(webUrl)
  return true
}

async function openConfig() {
  const file = configPath()
  await fs.mkdir(path.dirname(file), { recursive: true })
  try {
    await fs.access(file)
  } catch {
    const contents = [
      'PORT=3001',
      `FRONTEND_ORIGIN=${webUrl}`,
      'DATABASE_URL="mysql://USUARIO:SENHA@127.0.0.1:3306/contaflow"',
      'SHADOW_DATABASE_URL="mysql://USUARIO:SENHA@127.0.0.1:3306/contaflow_shadow"',
      '',
    ].join('\n')
    await fs.writeFile(file, contents, { mode: 0o600 })
  }
  const error = await shell.openPath(file)
  if (error) throw new Error(`Não consegui abrir a configuração: ${error}`)
}

function createManagerWindow() {
  managerWindow = new BrowserWindow({
    width: 580,
    height: 520,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  managerWindow.loadFile(path.join(__dirname, 'index.html'))
}

ipcMain.handle('manager:get-status', () => currentStatus)
ipcMain.handle('manager:start', () => startStack())
ipcMain.handle('manager:stop', () => stopStack())
ipcMain.handle('manager:open-site', () => openSite())
ipcMain.handle('manager:open-config', () => openConfig())

app.whenReady().then(async () => {
  createManagerWindow()
  if (process.env.CONTAFLOW_START_ON_LAUNCH === '1') await startStack()
})

app.on('window-all-closed', async () => {
  if (shuttingDown) return
  shuttingDown = true
  await stopStack()
  app.quit()
})

app.on('before-quit', () => {
  stopChild(webProcess)
  stopChild(apiProcess)
})
