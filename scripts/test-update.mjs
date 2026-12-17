import assert from 'node:assert/strict'
import { APP_VERSION, GITHUB_RELEASES_LATEST } from '../src/version.js'

function normalizeVersion(value) {
  return String(value || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[+\-]/ )[0]
}

function compareVersion(left, right) {
  const a = normalizeVersion(left).split('.').map((part) => Number.parseInt(part, 10) || 0)
  const b = normalizeVersion(right).split('.').map((part) => Number.parseInt(part, 10) || 0)
  const size = Math.max(a.length, b.length)
  for (let index = 0; index < size; index += 1) {
    const diff = (a[index] || 0) - (b[index] || 0)
    if (diff > 0) return 1
    if (diff < 0) return -1
  }
  return 0
}

function pickApkAsset(assets = []) {
  const rows = Array.isArray(assets) ? assets : []
  const exact = rows.find((item) => /\.apk$/i.test(item?.name || '') && /pt-?phone|app-release|app-debug/i.test(item.name))
  if (exact?.browser_download_url) return exact
  return rows.find((item) => /\.apk$/i.test(item?.name || '') && item?.browser_download_url) || null
}

assert.equal(normalizeVersion('v1.2.3'), '1.2.3')
assert.equal(normalizeVersion('1.0.1-beta'), '1.0.1')
assert.equal(compareVersion('1.0.1', '1.0.0'), 1)
assert.equal(compareVersion('1.0.0', '1.0.1'), -1)
assert.equal(compareVersion('1.0.1', 'v1.0.1'), 0)
assert.equal(compareVersion('1.10.0', '1.9.9'), 1)
assert.equal(
  pickApkAsset([
    { name: 'notes.txt', browser_download_url: 'https://example/notes.txt' },
    { name: 'pt-phone-1.0.1.apk', browser_download_url: 'https://example/pt-phone.apk' },
  ]).browser_download_url,
  'https://example/pt-phone.apk',
)

const response = await fetch(GITHUB_RELEASES_LATEST, {
  headers: {
    accept: 'application/vnd.github+json',
    'user-agent': 'pt-phone-update-check',
  },
})
const body = await response.json().catch(() => ({}))
let status = 'error'
let latest = null
let message = body.message || `HTTP ${response.status}`
if (response.status === 404) {
  status = 'empty'
  message = 'GitHub 上还没有发布版本'
} else if (response.ok) {
  latest = normalizeVersion(body.tag_name || body.name || '')
  status = compareVersion(latest, APP_VERSION) > 0 ? 'update' : 'latest'
  message = status === 'update' ? `发现新版本 ${latest}` : `已是最新版本 ${normalizeVersion(APP_VERSION)}`
}

console.log(JSON.stringify({
  appVersion: APP_VERSION,
  httpStatus: response.status,
  status,
  latest,
  message,
}, null, 2))

assert.ok(['update', 'latest', 'empty', 'error'].includes(status))
assert.equal(normalizeVersion(APP_VERSION), '1.0.1')
