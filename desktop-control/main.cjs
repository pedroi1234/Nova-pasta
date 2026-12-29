const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const { spawn, execFile } = require('node:child_process')
const { createHash } = require('node:crypto')
const { createWriteStream } = require('node:fs')
const { promisify } = require('node:util')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { Readable, Transform } = require('node:stream')
const { pipeline } = require('node:stream/promises')
const { compareVersions, getReleaseAssetUrl, parseChecksum } = require('./update-utils.cjs')

const execFileAsync = promisify(execFile)
const apiUrl = 'http://127.0.0.1:3001'
const webUrl = app.isPackaged ? apiUrl : 'http://127.0.0.1:5173'
const serviceCandidates = ['mariadb.service', 'mysqld.service', 'mysql.service']
const releaseApiUrl = 'https://api.github.com/repos/pedroi1234/Nova-pasta/releases/latest'
const maxUpdateSize = 1_000_000_000
const updateCheckInterval = 24 * 60 * 60 * 1000
let managerWindow
let siteWindow
let apiProcess
let webProcess
let databaseUnit
let startedDatabase = false
let shuttingDown = false
let updateCheckPromise
let currentStatus = {
  running: false,
  database: 'stopped',
  api: 'stopped',
  frontend: 'stopped',
  managedDatabase: false,
  managedStack: false,
  message: '',
  update: {
    state: 'idle',
    currentVersion: app.getVersion(),
    latestVersion: null,
    message: app.isPackaged
      ? 'As versões do GitHub serão verificadas automaticamente.'
      : 'Código local ativo; alterações são recarregadas durante o desenvolvimento.',
  },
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

function emitUpdate(patch) {
  const update = { ...currentStatus.update, ...patch }
  emitStatus({ update })
  return update
}

function assertGitHubDownloadUrl(value) {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    (url.hostname !== 'github.com' && !url.hostname.endsWith('.githubusercontent.com'))
  ) {
    throw new Error('O download da atualização redirecionou para um endereço não confiável.')
  }
}

async function fetchReleaseAssetText(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': `ContaFlow/${app.getVersion()}` },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`Falha ao baixar o checksum (HTTP ${response.status}).`)
  assertGitHubDownloadUrl(response.url)
  const contents = await response.text()
  if (contents.length > 1024) throw new Error('O checksum publicado tem tamanho inválido.')
  return contents
}

async function downloadReleasePackage(url, destination, expectedSize) {
  const response = await fetch(url, {
    headers: { 'User-Agent': `ContaFlow/${app.getVersion()}` },
    signal: AbortSignal.timeout(10 * 60 * 1000),
  })
  if (!response.ok || !response.body) {
    throw new Error(`Falha ao baixar o pacote de atualização (HTTP ${response.status}).`)
  }
  assertGitHubDownloadUrl(response.url)

  const hash = createHash('sha256')
  let downloadedSize = 0
  const hashStream = new Transform({
    transform(chunk, encoding, callback) {
      downloadedSize += chunk.length
      if (downloadedSize > maxUpdateSize) {
        callback(new Error('O pacote de atualização excede o tamanho permitido.'))
        return
      }
      hash.update(chunk)
      callback(null, chunk)
    },
  })
  await pipeline(
    Readable.fromWeb(response.body),
    hashStream,
    createWriteStream(destination, { flags: 'wx', mode: 0o600 }),
  )
  if (downloadedSize !== expectedSize) {
    throw new Error('O tamanho baixado não corresponde ao tamanho publicado.')
  }
  return hash.digest('hex')
}

async function installRelease(releaseInfo) {
  if (process.platform !== 'linux' || !app.isPackaged) {
    throw new Error('A instalação de releases só está disponível no pacote desktop Linux.')
  }

  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'contaflow-update-'))
  const packagePath = path.join(temporaryDirectory, releaseInfo.packageName)
  try {
    emitUpdate({
      state: 'downloading',
      message: `Baixando o ContaFlow ${releaseInfo.version}...`,
    })
    const checksumContents = await fetchReleaseAssetText(releaseInfo.checksumUrl)
    const expectedDigest = parseChecksum(checksumContents, releaseInfo.packageName)
    const actualDigest = await downloadReleasePackage(
      releaseInfo.packageUrl,
      packagePath,
      releaseInfo.packageSize,
    )
    if (actualDigest !== expectedDigest) {
      throw new Error('A verificação SHA-256 do pacote falhou; a atualização foi cancelada.')
    }

    emitUpdate({
      state: 'installing',
      message: `Solicitando autorização para instalar o ContaFlow ${releaseInfo.version}...`,
    })
    await runFile('pkexec', ['pacman', '-U', '--noconfirm', packagePath], {
      timeout: 5 * 60 * 1000,
      maxBuffer: 10 * 1024 * 1024,
    })
    emitUpdate({
      state: 'restarting',
      latestVersion: releaseInfo.version,
      message: `ContaFlow ${releaseInfo.version} instalado. Reiniciando o aplicativo...`,
    })
    app.relaunch()
    app.quit()
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true })
  }
}

async function performUpdateCheck({ prompt }) {
  emitUpdate({ state: 'checking', message: 'Verificando versões publicadas no GitHub...' })
  try {
    const response = await fetch(releaseApiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `ContaFlow/${app.getVersion()}`,
      },
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 404) {
      return emitUpdate({ state: 'none', latestVersion: null, message: 'Ainda não há releases publicadas.' })
    }
    if (!response.ok) throw new Error(`GitHub respondeu HTTP ${response.status}.`)

    const release = await response.json()
    const tag = release.tag_name
    if (release.draft || release.prerelease || typeof tag !== 'string' || !/^v\d+\.\d+\.\d+$/.test(tag)) {
      throw new Error('A release mais recente não usa uma versão estável válida.')
    }
    const version = tag.slice(1)
    const comparison = compareVersions(version, app.getVersion())
    if (comparison <= 0) {
      return emitUpdate({
        state: 'current',
        latestVersion: version,
        message: `Você está usando a versão mais recente publicada (${version}).`,
      })
    }

    const packageName = `contaflow-${version}.pacman`
    const checksumName = `${packageName}.sha256`
    const assets = Array.isArray(release.assets) ? release.assets : []
    const packageAsset = assets.find((asset) => asset.name === packageName)
    const checksumAsset = assets.find((asset) => asset.name === checksumName)
    const releaseInfo = {
      version,
      packageName,
      packageUrl: getReleaseAssetUrl(packageAsset, tag, packageName),
      checksumUrl: getReleaseAssetUrl(checksumAsset, tag, checksumName),
      packageSize: packageAsset.size,
    }
    if (!Number.isSafeInteger(releaseInfo.packageSize) ||
      releaseInfo.packageSize < 1 ||
      releaseInfo.packageSize > maxUpdateSize) {
      throw new Error('O tamanho do pacote publicado é inválido.')
    }
    if (!Number.isSafeInteger(checksumAsset.size) || checksumAsset.size < 1 || checksumAsset.size > 1024) {
      throw new Error('O tamanho do checksum publicado é inválido.')
    }

    emitUpdate({
      state: 'available',
      latestVersion: version,
      message: app.isPackaged
        ? `A versão ${version} está disponível.`
        : `A versão ${version} foi publicada; esta cópia usa o código local.`,
    })
    if (!app.isPackaged || !prompt) return currentStatus.update

    const options = {
      type: 'info',
      title: 'Atualização do ContaFlow',
      message: `A versão ${version} do ContaFlow está disponível.`,
      detail: 'O pacote será verificado por SHA-256. A instalação solicitará autorização do sistema e reiniciará o aplicativo.',
      buttons: ['Atualizar e reiniciar', 'Depois'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    }
    const result = managerWindow && !managerWindow.isDestroyed()
      ? await dialog.showMessageBox(managerWindow, options)
      : await dialog.showMessageBox(options)
    if (result.response !== 0) return currentStatus.update

    await installRelease(releaseInfo)
    return currentStatus.update
  } catch (error) {
    return emitUpdate({
      state: 'error',
      message: error instanceof Error ? error.message : 'Não foi possível verificar atualizações.',
    })
  }
}

function checkForUpdates({ prompt = true } = {}) {
  if (updateCheckPromise) return updateCheckPromise
  updateCheckPromise = performUpdateCheck({ prompt }).finally(() => {
    updateCheckPromise = undefined
  })
  return updateCheckPromise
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
        ...currentStatus,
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
    if (app.isPackaged) {
      env.CONTAFLOW_FRONTEND_DIST = path.join(frontendDirectory, 'dist')
      apiProcess = spawnNodeScript(
        path.join(backendDirectory, 'dist', 'server.js'),
        [],
        backendDirectory,
        env,
      )
    } else {
      const tsx = path.join(modules, 'tsx', 'dist', 'cli.mjs')
      const vite = path.join(modules, 'vite', 'bin', 'vite.js')
      apiProcess = spawnNodeScript(tsx, ['watch', 'src/server.ts'], backendDirectory, env)
      webProcess = spawnNodeScript(
        vite,
        ['--host', '127.0.0.1', '--port', '5173', '--strictPort'],
        frontendDirectory,
        env,
      )
    }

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
    height: 580,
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
ipcMain.handle('manager:check-updates', () => checkForUpdates())

app.whenReady().then(async () => {
  createManagerWindow()
  setTimeout(() => { void checkForUpdates({ prompt: false }) }, 3_000).unref()
  setInterval(() => { void checkForUpdates({ prompt: false }) }, updateCheckInterval).unref()
  if (process.env.CONTAFLOW_START_ON_LAUNCH === '1') {
    await startStack()
    if (currentStatus.running) await openSite()
  }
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
