const test = require('node:test')
const assert = require('node:assert/strict')
const {
  compareVersions,
  getReleaseAssetUrl,
  parseChecksum,
} = require('../desktop-control/update-utils.cjs')

test('compara versões numéricas sem confundir a ordem dos componentes', () => {
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1)
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0)
  assert.equal(compareVersions('1.2.2', '1.2.3'), -1)
})

test('rejeita versões que não sejam semver estável', () => {
  assert.throws(() => compareVersions('v1.2.3', '1.2.3'), /Versão inválida/)
  assert.throws(() => compareVersions('1.2.3-beta.1', '1.2.3'), /Versão inválida/)
  assert.throws(() => compareVersions('999999999999999999999.0.0', '1.0.0'), /Versão inválida/)
})

test('aceita checksum apenas para o nome exato do pacote', () => {
  const digest = 'a'.repeat(64)
  assert.equal(parseChecksum(`${digest}  contaflow-1.2.3.pacman`, 'contaflow-1.2.3.pacman'), digest)
  assert.throws(
    () => parseChecksum(`${digest}  outro-pacote.pacman`, 'contaflow-1.2.3.pacman'),
    /não corresponde/,
  )
})

test('aceita somente o pacote da release esperada no repositório oficial', () => {
  const name = 'contaflow-1.2.3.pacman'
  const url = `https://github.com/pedroi1234/Nova-pasta/releases/download/v1.2.3/${name}`
  assert.equal(getReleaseAssetUrl({ name, browser_download_url: url }, 'v1.2.3', name), url)
  assert.throws(
    () => getReleaseAssetUrl({
      name,
      browser_download_url: `https://example.com/${name}`,
    }, 'v1.2.3', name),
    /não é confiável/,
  )
  assert.throws(
    () => getReleaseAssetUrl({
      name,
      browser_download_url: `https://github.com.evil.example/pedroi1234/Nova-pasta/releases/download/v1.2.3/${name}`,
    }, 'v1.2.3', name),
    /não é confiável/,
  )
})
