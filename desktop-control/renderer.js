const manager = window.contaFlowManager
const statuses = {
  running: 'Ligado',
  starting: 'Iniciando...',
  unavailable: 'Indisponível',
  stopped: 'Desligado',
}

function render(state) {
  for (const name of ['database', 'api', 'frontend']) {
    const status = state[name] ?? 'stopped'
    const label = name === 'database'
      ? 'database-status'
      : `${name}-status`
    const dot = document.getElementById(`${name}-dot`)
    document.getElementById(label).textContent = statuses[status] ?? status
    dot.classList.toggle('on', status === 'running')
    dot.classList.toggle('busy', status === 'starting')
  }
  document.getElementById('message').textContent = state.message || 'Pronto para iniciar.'
  document.getElementById('start').disabled = Boolean(state.running) ||
    state.database === 'starting' || state.api === 'starting'
  document.getElementById('stop').disabled = !state.managedStack && !state.managedDatabase
  document.getElementById('open-site').disabled = !state.running
}

document.getElementById('start').addEventListener('click', async () => {
  render(await manager.start())
})
document.getElementById('stop').addEventListener('click', async () => {
  render(await manager.stop())
})
document.getElementById('open-site').addEventListener('click', () => manager.openSite())
document.getElementById('open-config').addEventListener('click', async () => {
  try {
    await manager.openConfig()
  } catch (error) {
    document.getElementById('message').textContent = error.message
  }
})

manager.getStatus().then(render)
manager.onStatus(render)
