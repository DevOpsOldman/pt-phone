import { reactive, watch } from 'vue'

const KEY = 'pt-phone-state'

function emptyState() {
  return {
    sites: [],
    downloaders: [],
    solutions: [],
    history: [],
    activeSolutionId: 'default',
    search: null,
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    return { ...emptyState(), ...(saved || {}) }
  } catch {
    return emptyState()
  }
}

export const state = reactive(load())
export const ui = reactive({ toast: '' })

let toastTimer
export function toast(message) {
  ui.toast = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    ui.toast = ''
  }, 2600)
}

function sameIds(left, right) {
  return left.length === right.length && left.every((id, index) => id === right[index])
}

export function ensureDefaultSolution() {
  let item = state.solutions.find((solution) => solution.id === 'default')
  if (!item) {
    item = { id: 'default', name: '默认方案', siteIds: [], isDefault: true, locked: true }
    state.solutions.unshift(item)
  }
  item.locked = true
  item.name = '默认方案'
  const ids = state.sites.filter((site) => site.allowSearch).map((site) => site.id)
  if (!sameIds(item.siteIds || [], ids)) item.siteIds = ids
  if (!state.solutions.some((solution) => solution.isDefault)) item.isDefault = true
  if (!state.solutions.some((solution) => solution.id === state.activeSolutionId)) {
    state.activeSolutionId = item.id
  }
}

ensureDefaultSolution()

watch(
  state,
  () => {
    ensureDefaultSolution()
    localStorage.setItem(KEY, JSON.stringify(state))
  },
  { deep: true },
)

export function formatSize(value) {
  const size = Number(value)
  if (!Number.isFinite(size) || size <= 0) return '未知大小'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let index = 0
  let current = size
  while (current >= 1024 && index < units.length - 1) {
    current /= 1024
    index += 1
  }
  const digits = current >= 10 || index === 0 ? 0 : 1
  return `${current.toFixed(digits)} ${units[index]}`
}

export function formatSpeed(value) {
  return `${formatSize(value)}/s`
}

export function promoLabel(item) {
  const value = String(item?.discount || item?.status?.discount || '').toUpperCase()
  if (value.includes('FREE')) return '免费'
  if (value.includes('PERCENT_50')) return '50%'
  if (value.includes('PERCENT_70')) return '30%'
  return ''
}

export function activeSolution() {
  return state.solutions.find((solution) => solution.id === state.activeSolutionId) || state.solutions[0]
}

export function solutionSites(solution = activeSolution()) {
  const ids = new Set(solution?.siteIds || [])
  return state.sites.filter((site) => ids.has(site.id) && site.allowSearch)
}

export function saveSite(draft) {
  const site = {
    id: draft.id && draft.id !== 'new' ? draft.id : crypto.randomUUID(),
    name: String(draft.name || '').trim() || '未命名站点',
    apiBase: String(draft.apiBase || '').trim(),
    apiKey: String(draft.apiKey || '').trim(),
    origin: String(draft.origin || '').trim(),
    kind: draft.kind === 'nexus' ? 'nexus' : 'mteam',
    account: String(draft.account || '').trim(),
    password: String(draft.password || ''),
    allowSearch: Boolean(draft.allowSearch),
    allowDownload: Boolean(draft.allowDownload),
    loggedIn: Boolean(draft.loggedIn),
    username: draft.username || '',
  }
  const index = state.sites.findIndex((item) => item.id === site.id)
  if (index >= 0) state.sites.splice(index, 1, site)
  else state.sites.push(site)
  return site
}

export function removeSite(id) {
  state.sites = state.sites.filter((site) => site.id !== id)
  for (const solution of state.solutions) {
    if (solution.locked) continue
    solution.siteIds = solution.siteIds.filter((siteId) => siteId !== id)
  }
  for (const downloader of state.downloaders) {
    downloader.excludedSiteIds = (downloader.excludedSiteIds || []).filter((siteId) => siteId !== id)
  }
}

export function saveDownloader(draft) {
  const downloader = {
    id: draft.id && draft.id !== 'new' ? draft.id : crypto.randomUUID(),
    name: String(draft.name || '').trim() || '未命名下载器',
    type: draft.type === 'transmission' ? 'transmission' : 'qbittorrent',
    host: String(draft.host || '').trim(),
    port: String(draft.port || '').trim() || '8080',
    username: String(draft.username || '').trim(),
    password: String(draft.password || ''),
    savePath: String(draft.savePath || '').trim(),
    tag: String(draft.tag || '').trim(),
    enabled: Boolean(draft.enabled),
    isDefault: Boolean(draft.isDefault),
    excludedSiteIds: [...(draft.excludedSiteIds || [])],
  }
  if (downloader.isDefault) {
    for (const item of state.downloaders) item.isDefault = false
  }
  const index = state.downloaders.findIndex((item) => item.id === downloader.id)
  if (index >= 0) state.downloaders.splice(index, 1, downloader)
  else state.downloaders.push(downloader)
  if (!state.downloaders.some((item) => item.isDefault) && state.downloaders[0]) {
    state.downloaders[0].isDefault = true
  }
  return downloader
}

export function removeDownloader(id) {
  state.downloaders = state.downloaders.filter((item) => item.id !== id)
  if (state.downloaders.length && !state.downloaders.some((item) => item.isDefault)) {
    state.downloaders[0].isDefault = true
  }
}

export function copySolution(id) {
  const source = state.solutions.find((solution) => solution.id === id)
  if (!source) return ''
  const copy = {
    id: crypto.randomUUID(),
    name: `${source.name} 副本`,
    siteIds: [...source.siteIds],
    isDefault: false,
    locked: false,
  }
  state.solutions.push(copy)
  return copy.id
}

export function saveSolution(draft) {
  const current = state.solutions.find((solution) => solution.id === draft.id)
  if (!current || current.locked) return current
  current.name = String(draft.name || '').trim() || '未命名方案'
  current.siteIds = state.sites
    .filter((site) => site.allowSearch && draft.siteIds.includes(site.id))
    .map((site) => site.id)
  if (draft.isDefault) {
    for (const solution of state.solutions) solution.isDefault = solution.id === current.id
    state.activeSolutionId = current.id
  }
  return current
}

export function removeSolution(id) {
  const current = state.solutions.find((solution) => solution.id === id)
  if (!current || current.locked) return
  state.solutions = state.solutions.filter((solution) => solution.id !== id)
  if (current.isDefault) {
    const fallback = state.solutions.find((solution) => solution.id === 'default')
    if (fallback) fallback.isDefault = true
  }
  if (!state.solutions.some((solution) => solution.id === state.activeSolutionId)) {
    state.activeSolutionId = 'default'
  }
}

export function candidateDownloaders(siteIds) {
  const wanted = new Set(siteIds)
  return state.downloaders.filter((downloader) => {
    if (!downloader.enabled) return false
    const excluded = new Set(downloader.excludedSiteIds || [])
    return [...wanted].every((siteId) => !excluded.has(siteId))
  })
}

export function addHistory(entry) {
  state.history.unshift({
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    ...entry,
  })
  state.history = state.history.slice(0, 80)
}
