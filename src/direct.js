import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { isNexus, nexusFailure, nexusImageHash, nexusLoggedIn, nexusName, nexusSearchUrl, parseNexusTorrents } from './nexus.js'
import { downloaderOrigin, httpBase } from './url.js'

function nativeHttp() {
  return Capacitor.isNativePlatform()
}

function explain(error) {
  const message = error?.message || '请求失败'
  if (
    message === 'Failed to fetch'
    || message === 'fetch failed'
    || message.includes('Network')
    || /SocketTimeout|ConnectException|UnknownHost|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(message)
  ) {
    return '连不上，请检查地址和端口'
  }
  if (error?.name === 'TimeoutError' || /Timeout/i.test(message)) return '连接超时'
  return message
}

function qbFailure(status, text) {
  if (text === 'Fails.') return '下载器拒绝了用户名或密码'
  if (status === 403 && /FN Connect|暂无权限访问/i.test(text)) {
    return '网关拒绝访问这个下载器（可能需要额外登录或授权）'
  }
  if (status === 403) return '下载器拒绝了请求（403）'
  return '连不上下载器'
}

function qbRequestHeaders(origin, extra = {}) {
  return {
    origin,
    referer: `${origin}/`,
    ...extra,
  }
}

function headerMapValue(headers, name) {
  if (!headers) return ''
  const wanted = name.toLowerCase()
  if (typeof headers.forEach === 'function') {
    const found = []
    headers.forEach((value, key) => {
      if (String(key).toLowerCase() === wanted) found.push(value)
    })
    return found.join(';')
  }
  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() === wanted) return Array.isArray(value) ? value.join(';') : String(value || '')
  }
  return ''
}

/** qB ≤4 用 SID=；qB 5.x 用 QBT_SID_<port>=，登录成功也可能是 204 空正文。 */
function extractSidCookie(headers) {
  const raw = headerMapValue(headers, 'set-cookie')
  const match = /((?:QBT_)?SID(?:_[^=;\s]*)?)=([^;,\s]+)/i.exec(raw)
  if (!match) return ''
  return `${match[1]}=${match[2]}`
}

function loginAccepted(status, text, sidCookie) {
  if (status < 200 || status >= 300 || text === 'Fails.') return false
  if (text === 'Ok.' || sidCookie) return true
  // CapacitorHttp 常不把 Set-Cookie 回给 JS；204/空正文仍算登录成功
  return text === ''
}

function bodyText(data) {
  if (data == null) return ''
  if (typeof data === 'string') return data
  if (typeof data === 'object') return JSON.stringify(data)
  return String(data)
}

async function qbRequest(origin, path, { method = 'GET', headers = {}, body, timeout = 15000 } = {}) {
  const url = new URL(path, origin).toString()
  const nextHeaders = qbRequestHeaders(origin, headers)
  if (nativeHttp()) {
    const result = await CapacitorHttp.request({
      url,
      method,
      headers: nextHeaders,
      data: body,
      connectTimeout: timeout,
      readTimeout: timeout,
    })
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      text: () => Promise.resolve(bodyText(result.data).trim()),
      json: async () => {
        const text = bodyText(result.data).trim()
        if (!text) return {}
        try {
          return JSON.parse(text)
        } catch {
          return result.data
        }
      },
      headers: result.headers || {},
    }
  }
  const response = await fetch(url, {
    method,
    headers: nextHeaders,
    body,
    signal: AbortSignal.timeout(timeout),
  })
  return response
}

async function readJson(response) {
  const text = await response.text()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    return { message: text.slice(0, 180) }
  }
}

function succeeded(body) {
  return body?.message === 'SUCCESS' || body?.code === 0 || body?.code === '0'
}

function siteHeaders(apiKey, origin) {
  return {
    'x-api-key': apiKey || '',
    origin: origin || '',
  }
}

function basicAuth(username, password) {
  const bytes = new TextEncoder().encode(`${username || ''}:${password || ''}`)
  let binary = ''
  bytes.forEach((item) => {
    binary += String.fromCharCode(item)
  })
  return `Basic ${btoa(binary)}`
}

function headerValue(response, name) {
  const wanted = name.toLowerCase()
  const found = []
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === wanted) found.push(value)
  })
  return found.join(';')
}

async function transmissionRpc(origin, username, password, payload, sessionId) {
  const headers = {
    'content-type': 'application/json',
    authorization: basicAuth(username, password),
  }
  if (sessionId) headers['x-transmission-session-id'] = sessionId
  const response = await fetch(new URL('/transmission/rpc', origin), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  })
  if (response.status === 409 && !sessionId) {
    const nextId = headerValue(response, 'x-transmission-session-id')
    if (!nextId) throw new Error('下载器没有返回会话')
    return transmissionRpc(origin, username, password, payload, nextId)
  }
  if (response.status === 401) throw new Error('下载器拒绝了用户名或密码')
  const body = await readJson(response)
  if (!response.ok || body.result !== 'success') {
    throw new Error(body.result || '下载器拒绝了请求')
  }
  return body
}

async function qbLogin(origin, username, password) {
  const body = new URLSearchParams({ username: username || '', password: password || '' }).toString()
  const response = await qbRequest(origin, '/api/v2/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  const text = (await response.text()).trim()
  const sidCookie = extractSidCookie(response.headers)
  if (!loginAccepted(response.status, text, sidCookie)) {
    throw new Error(qbFailure(response.status, text))
  }
  return sidCookie
}

function qbHeaders(origin, sidCookie) {
  return sidCookie ? { cookie: sidCookie } : {}
}

async function torrentBytes(link) {
  const text = String(link || '')
  if (!/^https?:\/\//i.test(text)) return null
  const response = await fetch(text, {
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error('下载链接打不开')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!bytes.length || bytes[0] !== 0x64) throw new Error('下载链接返回的不是种子文件')
  return bytes
}

function bytesToDataUrl(bytes, type) {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return `data:${type || 'image/png'};base64,${btoa(binary)}`
}

async function nexusCaptcha(origin) {
  const page = await fetch(new URL('/login.php', origin), { signal: AbortSignal.timeout(20000) })
  const html = await page.text()
  if (nexusLoggedIn(html)) {
    return { ok: true, username: nexusName(html), message: '已登录' }
  }
  const imagehash = nexusImageHash(html)
  if (!imagehash) throw new Error('站点没有返回验证码')
  const image = await fetch(new URL(`/image.php?action=regimage&imagehash=${imagehash}`, origin), {
    signal: AbortSignal.timeout(20000),
  })
  if (!image.ok) throw new Error('验证码图片打不开')
  const bytes = new Uint8Array(await image.arrayBuffer())
  return {
    ok: false,
    needCaptcha: true,
    imagehash,
    image: bytesToDataUrl(bytes, image.headers.get('content-type') || 'image/png'),
    message: '请填写验证码',
  }
}

async function testNexus(site) {
  const origin = httpBase(site.origin || site.apiBase)
  if (!site.captcha || !site.imagehash) return nexusCaptcha(origin)
  const response = await fetch(new URL('/takelogin.php', origin), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      username: site.account || '',
      password: site.password || '',
      imagestring: site.captcha,
      imagehash: site.imagehash,
    }),
    signal: AbortSignal.timeout(20000),
  })
  const html = await response.text()
  if (nexusLoggedIn(html)) {
    return { ok: true, username: nexusName(html) || site.account || '', message: '已登录' }
  }
  const again = await nexusCaptcha(origin)
  return { ...again, message: nexusFailure(html) }
}

async function searchNexus(site, keyword) {
  const origin = httpBase(site.origin || site.apiBase)
  const response = await fetch(nexusSearchUrl(origin, keyword), { signal: AbortSignal.timeout(30000) })
  const html = await response.text()
  if (!nexusLoggedIn(html) && nexusImageHash(html)) {
    return { ok: false, message: '请先登录这个站点' }
  }
  return { ok: true, items: parseNexusTorrents(html) }
}

export async function testSite(site) {
  try {
    if (isNexus(site)) return await testNexus(site)
    const response = await fetch(new URL('/api/member/profile', httpBase(site.apiBase)), {
      method: 'POST',
      headers: { ...siteHeaders(site.apiKey, site.origin), 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(20000),
    })
    const body = await readJson(response)
    const ok = response.ok && succeeded(body)
    return {
      ok,
      username: ok ? body?.data?.username || '' : '',
      message: ok ? '已登录' : body?.message || '登录失败',
    }
  } catch (error) {
    return { ok: false, message: explain(error) }
  }
}

export async function searchSite(site, keyword) {
  try {
    if (isNexus(site)) return await searchNexus(site, keyword)
    const response = await fetch(new URL('/api/torrent/search', httpBase(site.apiBase)), {
      method: 'POST',
      headers: { ...siteHeaders(site.apiKey, site.origin), 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: 'normal',
        keyword: String(keyword || '').trim(),
        pageNumber: 1,
        pageSize: 100,
      }),
      signal: AbortSignal.timeout(20000),
    })
    const body = await readJson(response)
    if (!response.ok || !succeeded(body)) {
      return { ok: false, message: body?.message || '搜索失败' }
    }
    const rows = body?.data?.data || body?.data || []
    return { ok: true, items: Array.isArray(rows) ? rows : [] }
  } catch (error) {
    return { ok: false, message: explain(error) }
  }
}

export async function downloadLink(site, id) {
  try {
    if (isNexus(site)) {
      const origin = httpBase(site.origin || site.apiBase)
      return { ok: true, link: new URL(`/download.php?id=${encodeURIComponent(id || '')}`, origin).toString() }
    }
    const form = new FormData()
    form.set('id', String(id || ''))
    const response = await fetch(new URL('/api/torrent/genDlToken', httpBase(site.apiBase)), {
      method: 'POST',
      headers: siteHeaders(site.apiKey, site.origin),
      body: form,
      signal: AbortSignal.timeout(20000),
    })
    const body = await readJson(response)
    const link = typeof body?.data === 'string' ? body.data : body?.data?.url || ''
    if (!response.ok || !link) return { ok: false, message: body?.message || '没有拿到下载链接' }
    return { ok: true, link }
  } catch (error) {
    return { ok: false, message: explain(error) }
  }
}

export async function testDownloader(downloader) {
  let origin = ''
  try {
    origin = downloaderOrigin(downloader)
    if (downloader.type === 'transmission') {
      const body = await transmissionRpc(origin, downloader.username, downloader.password, { method: 'session-get' })
      const version = body.arguments?.['rpc-version'] || body.arguments?.version || ''
      return { ok: true, version: version ? `RPC ${version}` : '', message: `已连接 ${origin}` }
    }
    const sid = await qbLogin(origin, downloader.username, downloader.password)
    try {
      const version = await qbRequest(origin, '/api/v2/app/version', {
        headers: qbHeaders(origin, sid),
      })
      const text = (await version.text()).trim()
      if (version.ok && text) return { ok: true, version: text, message: `已连接 ${origin}` }
    } catch {
      // 登录成功即视为连通；部分 Android 读版本时会丢会话头
    }
    return { ok: true, version: '', message: `已连接 ${origin}` }
  } catch (error) {
    const tip = origin ? `${explain(error)}（${origin}）` : explain(error)
    return { ok: false, message: tip }
  }
}

function qbAddFailure(text) {
  const body = String(text || '').trim()
  if (!body || body === 'Fails.') return '下载器拒绝添加（可能已存在或链接无效）'
  return body
}

function qbAddFields(options) {
  return {
    savePath: String(options?.savePath || '').trim(),
    category: String(options?.category || '').trim(),
    tag: String(options?.tag || '').trim(),
    paused: Boolean(options?.paused),
  }
}

async function addQbByUrl(origin, sid, link, options) {
  const fields = qbAddFields(options)
  const form = new URLSearchParams()
  form.set('urls', String(link || ''))
  if (fields.savePath) form.set('savepath', fields.savePath)
  if (fields.category) form.set('category', fields.category)
  if (fields.tag) form.set('tags', fields.tag)
  form.set('paused', fields.paused ? 'true' : 'false')
  const response = await qbRequest(origin, '/api/v2/torrents/add', {
    method: 'POST',
    headers: {
      ...qbHeaders(origin, sid),
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    timeout: 20000,
  })
  const text = (await response.text()).trim()
  if (!response.ok || text === 'Fails.') return { ok: false, message: qbAddFailure(text) }
  return { ok: true }
}

async function addQbByFile(origin, sid, bytes, options) {
  const fields = qbAddFields(options)
  if (nativeHttp()) {
    let binary = ''
    bytes.forEach((item) => {
      binary += String.fromCharCode(item)
    })
    const response = await CapacitorHttp.request({
      url: new URL('/api/v2/torrents/add', origin).toString(),
      method: 'POST',
      headers: qbRequestHeaders(origin, {
        ...qbHeaders(origin, sid),
        'content-type': 'multipart/form-data',
      }),
      data: [
        { key: 'torrents', type: 'base64File', fileName: 'movie.torrent', contentType: 'application/x-bittorrent', value: btoa(binary) },
        ...(fields.savePath ? [{ key: 'savepath', type: 'string', value: fields.savePath }] : []),
        ...(fields.category ? [{ key: 'category', type: 'string', value: fields.category }] : []),
        ...(fields.tag ? [{ key: 'tags', type: 'string', value: fields.tag }] : []),
        { key: 'paused', type: 'string', value: fields.paused ? 'true' : 'false' },
      ],
      dataType: 'formData',
      connectTimeout: 20000,
      readTimeout: 20000,
    })
    const text = bodyText(response.data).trim()
    if (response.status < 200 || response.status >= 300 || text === 'Fails.') {
      return { ok: false, message: qbAddFailure(text) }
    }
    return { ok: true }
  }
  const form = new FormData()
  form.set('torrents', new Blob([bytes], { type: 'application/x-bittorrent' }), 'movie.torrent')
  if (fields.savePath) form.set('savepath', fields.savePath)
  if (fields.category) form.set('category', fields.category)
  if (fields.tag) form.set('tags', fields.tag)
  form.set('paused', fields.paused ? 'true' : 'false')
  const response = await fetch(new URL('/api/v2/torrents/add', origin), {
    method: 'POST',
    headers: qbRequestHeaders(origin, qbHeaders(origin, sid)),
    body: form,
    signal: AbortSignal.timeout(20000),
  })
  const text = (await response.text()).trim()
  if (!response.ok || text === 'Fails.') return { ok: false, message: qbAddFailure(text) }
  return { ok: true }
}

export async function addTorrent(downloader, link, options) {
  try {
    const origin = downloaderOrigin(downloader)
    const href = String(link || '').trim()
    let bytes = null
    try {
      bytes = await torrentBytes(href)
    } catch {
      bytes = null
    }
    if (downloader.type === 'transmission') {
      const arguments_ = { paused: Boolean(options.paused) }
      if (bytes) {
        let binary = ''
        bytes.forEach((item) => {
          binary += String.fromCharCode(item)
        })
        arguments_.metainfo = btoa(binary)
      } else {
        if (!href) return { ok: false, message: '没有可用的下载链接' }
        arguments_.filename = href
      }
      if (options.savePath) arguments_['download-dir'] = options.savePath
      if (options.tag) arguments_.labels = [options.tag]
      try {
        await transmissionRpc(origin, downloader.username, downloader.password, { method: 'torrent-add', arguments: arguments_ })
      } catch (error) {
        if (!options.tag || !/label|invalid/i.test(error.message || '')) throw error
        delete arguments_.labels
        await transmissionRpc(origin, downloader.username, downloader.password, { method: 'torrent-add', arguments: arguments_ })
      }
      return { ok: true }
    }
    const sid = await qbLogin(origin, downloader.username, downloader.password)
    // 优先让 qB 自己拉链接（NAS 网络通常比手机更稳）；种子字节仅作后备
    if (href) {
      const byUrl = await addQbByUrl(origin, sid, href, options)
      if (byUrl.ok) return byUrl
      if (!bytes) return byUrl
      const byFile = await addQbByFile(origin, sid, bytes, options)
      if (byFile.ok) return byFile
      return { ok: false, message: byFile.message || byUrl.message || '发送失败' }
    }
    if (bytes) return await addQbByFile(origin, sid, bytes, options)
    return { ok: false, message: '没有可用的下载链接' }
  } catch (error) {
    return { ok: false, message: explain(error) }
  }
}

export async function listTorrents(downloader) {
  try {
    const origin = downloaderOrigin(downloader)
    if (downloader.type === 'transmission') {
      const body = await transmissionRpc(origin, downloader.username, downloader.password, {
        method: 'torrent-get',
        arguments: { fields: ['hashString', 'name', 'percentDone', 'rateDownload', 'downloadDir'] },
      })
      const rows = body.arguments?.torrents || []
      return {
        ok: true,
        items: rows.slice(0, 50).map((item) => ({
          hash: item.hashString,
          name: item.name,
          progress: item.percentDone,
          speed: item.rateDownload,
          savePath: item.downloadDir,
        })),
      }
    }
    const sid = await qbLogin(origin, downloader.username, downloader.password)
    const response = await qbRequest(origin, '/api/v2/torrents/info', {
      headers: qbHeaders(origin, sid),
      timeout: 20000,
    })
    const items = await response.json()
    if (!response.ok || !Array.isArray(items)) return { ok: false, message: '读不到下载任务' }
    return {
      ok: true,
      items: items.slice(0, 50).map((item) => ({
        hash: item.hash,
        name: item.name,
        progress: item.progress,
        speed: item.dlspeed,
        savePath: item.save_path,
        state: item.state,
      })),
    }
  } catch (error) {
    return { ok: false, message: explain(error) }
  }
}

export async function listDownloaderTags(downloader) {
  try {
    const origin = downloaderOrigin(downloader)
    if (downloader.type === 'transmission') {
      return { ok: true, tags: [] }
    }
    const sid = await qbLogin(origin, downloader.username, downloader.password)
    const response = await qbRequest(origin, '/api/v2/torrents/tags', {
      headers: qbHeaders(origin, sid),
      timeout: 15000,
    })
    const tags = await response.json()
    if (!response.ok || !Array.isArray(tags)) return { ok: false, message: '读不到标签', tags: [] }
    return {
      ok: true,
      tags: [...new Set(tags.map((item) => String(item || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh')),
    }
  } catch (error) {
    return { ok: false, message: explain(error), tags: [] }
  }
}

export async function listDownloaderCategories(downloader) {
  try {
    const origin = downloaderOrigin(downloader)
    if (downloader.type === 'transmission') {
      return { ok: true, categories: [] }
    }
    const sid = await qbLogin(origin, downloader.username, downloader.password)
    const response = await qbRequest(origin, '/api/v2/torrents/categories', {
      headers: qbHeaders(origin, sid),
      timeout: 15000,
    })
    const body = await response.json()
    if (!response.ok || !body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, message: '读不到分类', categories: [] }
    }
    const categories = Object.values(body)
      .map((item) => ({
        name: String(item?.name || '').trim(),
        savePath: String(item?.savePath || '').trim(),
      }))
      .filter((item) => item.name)
      .sort((a, b) => a.name.localeCompare(b.name, 'zh'))
    return { ok: true, categories }
  } catch (error) {
    return { ok: false, message: explain(error), categories: [] }
  }
}
