function versionParts(version) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version)
  if (!match) return undefined
  const parts = match.slice(1).map(Number)
  return parts.every(Number.isSafeInteger) ? parts : undefined
}

function compareVersions(left, right) {
  const leftParts = versionParts(left)
  const rightParts = versionParts(right)
  if (!leftParts || !rightParts) throw new Error('Versão inválida.')

  for (let index = 0; index < leftParts.length; index += 1) {
    if (leftParts[index] !== rightParts[index]) {
      return leftParts[index] > rightParts[index] ? 1 : -1
    }
  }
  return 0
}

function parseChecksum(contents, expectedFileName) {
  const match = /^([a-f0-9]{64})\s+\*?(.+)$/i.exec(contents.trim())
  if (!match || match[2].trim() !== expectedFileName) {
    throw new Error('O checksum publicado não corresponde ao pacote.')
  }
  return match[1].toLowerCase()
}

function getReleaseAssetUrl(asset, tag, expectedName) {
  if (!asset || asset.name !== expectedName || typeof asset.browser_download_url !== 'string') {
    throw new Error(`A release não contém o arquivo ${expectedName}.`)
  }
  const url = new URL(asset.browser_download_url)
  const expectedPath = `/pedroi1234/Nova-pasta/releases/download/${tag}/${expectedName}`
  if (
    url.origin !== 'https://github.com' ||
    url.pathname !== expectedPath ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('O endereço do pacote de atualização não é confiável.')
  }
  return url.href
}

module.exports = { compareVersions, getReleaseAssetUrl, parseChecksum }
