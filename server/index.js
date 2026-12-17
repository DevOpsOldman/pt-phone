import express from 'express'
import { isNexus, nexusFailure, nexusImageHash, nexusLoggedIn, nexusName, nexusSearchUrl, parseNexusTorrents } from '../src/nexus.js'
import { downloaderOrigin, httpBase } from '../src/url.js'

const app = express()
app.use(express.json({ limit: '1mb' }))

function siteHeaders(apiKey, origin) {
  return {
    'x-api-key': apiKey || '',
    origin: origin || '',
  }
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

function explain(error) {
  const code = error?.cause?.code || ''
  const message = error?.message || '请求失败'
  if (message === 'fetch failed' || ['ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code)) {
    return '连不上，请检查地址和端口'
  }
  if (error?.name === 'TimeoutError' || code === 'UND_ERR_CONNECT_TIMEOUT') return '连接超时'
  return message
}

function isTransmission(body) {
  return body?.type === 'transmission'
}

async function transmissionRpc(origin, username, password, payload, sessionId) {
  const headers = {
    'content-type': 'application/json',
    authorization: `Basic ${Buffer.from(`${username || ''}:${password || ''}`).toString('base64')}`,
  }
  if (sessionId) headers['x-transmission-session-id'] = sessionId
  const response = await fetch(new URL('/transmission/rpc', origin), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  })
  if (response.status === 409 && !sessionId) {
    const nextId = response.headers.get('x-transmission-session-id')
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

const cookieJars = new Map()

function rememberCookies(origin, response) {
  const current = new Map()
  for (const part of (cookieJars.get(origin) || '').split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0) current.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim())
  }
  const lines = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
  const single = response.headers.get('set-cookie')
  if (!lines.length && single) lines.push(single)
  for (const line of lines) {
    const pair = line.split(';')[0]
    const eq = pair.indexOf('=')
    if (eq > 0) current.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
  }
  cookieJars.set(origin, [...current].map(([key, value]) => `${key}=${value}`).join('; '))
}

async function nexusFetch(origin, url, options = {}) {
  const headers = { ...(options.headers || {}) }
  const cookie = cookieJars.get(origin)
  if (cookie) headers.cookie = cookie
  const response = await fetch(url, {
    ...options,
    headers,
    redirect: 'manual',
    signal: options.signal || AbortSignal.timeout(20000),
  })
  rememberCookies(origin, response)
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get('location')
    if (!location) return response
    return nexusFetch(origin, new URL(location, url), { method: 'GET' })
  }
  return response
}

async function nexusCaptcha(origin) {
  const page = await nexusFetch(origin, new URL('/login.php', origin))
  const html = await page.text()
  if (nexusLoggedIn(html)) return { ok: true, username: nexusName(html), message: '已登录' }
  const imagehash = nexusImageHash(html)
  if (!imagehash) throw new Error('站点没有返回验证码')
  const image = await nexusFetch(origin, new URL(`/image.php?action=regimage&imagehash=${imagehash}`, origin))
  if (!image.ok) throw new Error('验证码图片打不开')
  const bytes = Buffer.from(await image.arrayBuffer())
  const type = image.headers.get('content-type') || 'image/png'
  return {
    ok: false,
    needCaptcha: true,
    imagehash,
    image: `data:${type};base64,${bytes.toString('base64')}`,
    message: '请填写验证码',
  }
}

async function testNexus(body) {
  const origin = httpBase(body.origin || body.apiBase)
  if (!body.captcha || !body.imagehash) return nexusCaptcha(origin)
  const response = await nexusFetch(origin, new URL('/takelogin.php', origin), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      username: body.account || '',
      password: body.password || '',
      imagestring: body.captcha,
      imagehash: body.imagehash,
    }),
  })
  const html = await response.text()
  if (nexusLoggedIn(html)) {
    return { ok: true, username: nexusName(html) || body.account || '', message: '已登录' }
  }
  const again = await nexusCaptcha(origin)
  return { ...again, message: nexusFailure(html) }
}

app.post('/api/site/profile', async (req, res) => {
  try {
    if (isNexus(req.body)) {
      res.json(await testNexus(req.body || {}))
      return
    }
    const { apiBase, apiKey, origin } = req.body || {}
    const response = await fetch(new URL('/api/member/profile', httpBase(apiBase)), {
      method: 'POST',
      headers: { ...siteHeaders(apiKey, origin), 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(20000),
    })
    const body = await readJson(response)
    const ok = response.ok && succeeded(body)
    res.json({
      ok,
      username: ok ? body?.data?.username || '' : '',
      message: ok ? '已登录' : body?.message || '登录失败',
    })
  } catch (error) {
    res.status(400).json({ ok: false, message: explain(error) })
  }
})

app.post('/api/site/search', async (req, res) => {
  try {
    if (isNexus(req.body)) {
      const origin = httpBase(req.body.origin || req.body.apiBase)
      const response = await nexusFetch(origin, nexusSearchUrl(origin, req.body.keyword), {
        signal: AbortSignal.timeout(30000),
      })
      const html = await response.text()
      if (!nexusLoggedIn(html) && nexusImageHash(html)) {
        res.status(400).json({ ok: false, message: '请先登录这个站点' })
        return
      }
      res.json({ ok: true, items: parseNexusTorrents(html) })
      return
    }
    const { apiBase, apiKey, origin, keyword } = req.body || {}
    const response = await fetch(new URL('/api/torrent/search', httpBase(apiBase)), {
      method: 'POST',
      headers: { ...siteHeaders(apiKey, origin), 'content-type': 'application/json' },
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
      res.status(400).json({ ok: false, message: body?.message || '搜索失败' })
      return
    }
    const rows = body?.data?.data || body?.data || []
    res.json({ ok: true, items: Array.isArray(rows) ? rows : [] })
  } catch (error) {
    res.status(400).json({ ok: false, message: explain(error) })
  }
})

app.post('/api/site/download-link', async (req, res) => {
  try {
    if (isNexus(req.body)) {
      const origin = httpBase(req.body.origin || req.body.apiBase)
      res.json({ ok: true, link: new URL(`/download.php?id=${encodeURIComponent(req.body.id || '')}`, origin).toString() })
      return
    }
    const { apiBase, apiKey, origin, id } = req.body || {}
    const form = new FormData()
    form.set('id', String(id || ''))
    const response = await fetch(new URL('/api/torrent/genDlToken', httpBase(apiBase)), {
      method: 'POST',
      headers: siteHeaders(apiKey, origin),
      body: form,
      signal: AbortSignal.timeout(20000),
    })
    const body = await readJson(response)
    const link = typeof body?.data === 'string' ? body.data : body?.data?.url || ''
    if (!response.ok || !link) {
      res.status(400).json({ ok: false, message: body?.message || '没有拿到下载链接' })
      return
    }
    res.json({ ok: true, link })
  } catch (error) {
    res.status(400).json({ ok: false, message: explain(error) })
  }
})

async function torrentBytes(link) {
  const text = String(link || '')
  if (!/^https?:\/\//i.test(text)) return null
  const headers = { 'user-agent': 'Mozilla/5.0' }
  const origin = httpBase(text)
  if (cookieJars.get(origin)) headers.cookie = cookieJars.get(origin)
  const response = await fetch(text, {
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
    headers,
  })
  if (!response.ok) throw new Error('下载链接打不开')
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length || bytes[0] !== 0x64) throw new Error('下载链接返回的不是种子文件')
  return bytes
}

function qbFailure(response, text) {
  if (text === 'Fails.') return '下载器拒绝了用户名或密码'
  if (response.status === 403 && /FN Connect|暂无权限访问/i.test(text)) {
    return '网关拒绝访问这个下载器（可能需要额外登录或授权）'
  }
  if (response.status === 403) return '下载器拒绝了请求（403）'
  return '连不上下载器'
}

function qbRequestHeaders(origin, extra = {}) {
  return {
    origin,
    referer: `${origin}/`,
    ...extra,
  }
}

function extractSidCookie(joined) {
  const match = /((?:QBT_)?SID(?:_[^=;\s]*)?)=([^;,\s]+)/i.exec(joined || '')
  if (!match) return ''
  return `${match[1]}=${match[2]}`
}

function loginAccepted(status, text, sidCookie) {
  if (status < 200 || status >= 300 || text === 'Fails.') return false
  if (text === 'Ok.' || sidCookie) return true
  return text === ''
}

async function qbLogin(origin, username, password) {
  const response = await fetch(new URL('/api/v2/auth/login', origin), {
    method: 'POST',
    headers: qbRequestHeaders(origin, { 'content-type': 'application/x-www-form-urlencoded' }),
    body: new URLSearchParams({ username: username || '', password: password || '' }),
    signal: AbortSignal.timeout(15000),
  })
  const text = (await response.text()).trim()
  const cookies = response.headers.getSetCookie?.() || []
  const joined = cookies.join(';') || response.headers.get('set-cookie') || ''
  const sidCookie = extractSidCookie(joined)
  if (!loginAccepted(response.status, text, sidCookie)) {
    throw new Error(qbFailure(response, text))
  }
  return sidCookie
}

app.post('/api/qb/test', async (req, res) => {
  try {
    const origin = downloaderOrigin(req.body || {})
    if (isTransmission(req.body)) {
      const body = await transmissionRpc(origin, req.body?.username, req.body?.password, { method: 'session-get' })
      const version = body.arguments?.['rpc-version'] || body.arguments?.version || ''
      res.json({ ok: true, version: version ? `RPC ${version}` : '', message: '已连接' })
      return
    }
    const sid = await qbLogin(origin, req.body?.username, req.body?.password)
    const version = await fetch(new URL('/api/v2/app/version', origin), {
      headers: qbRequestHeaders(origin, sid ? { cookie: sid } : {}),
      signal: AbortSignal.timeout(15000),
    })
    const text = (await version.text()).trim()
    res.json({ ok: version.ok, version: text, message: version.ok ? '已连接' : '连接失败' })
  } catch (error) {
    res.status(400).json({ ok: false, message: explain(error) })
  }
})

app.post('/api/qb/add', async (req, res) => {
  try {
    const { username, password, link, savePath, tag, paused } = req.body || {}
    const origin = downloaderOrigin(req.body || {})
    const bytes = await torrentBytes(link)
    if (isTransmission(req.body)) {
      const arguments_ = { paused: Boolean(paused) }
      if (bytes) arguments_.metainfo = bytes.toString('base64')
      else arguments_.filename = String(link || '')
      if (savePath) arguments_['download-dir'] = savePath
      if (tag) arguments_.labels = [tag]
      try {
        await transmissionRpc(origin, username, password, { method: 'torrent-add', arguments: arguments_ })
      } catch (error) {
        if (!tag || !/label|invalid/i.test(error.message || '')) throw error
        delete arguments_.labels
        await transmissionRpc(origin, username, password, { method: 'torrent-add', arguments: arguments_ })
      }
      res.json({ ok: true })
      return
    }
    const sid = await qbLogin(origin, username, password)
    const form = new FormData()
    if (bytes) form.set('torrents', new Blob([bytes]), 'movie.torrent')
    else form.set('urls', String(link || ''))
    if (savePath) form.set('savepath', savePath)
    if (tag) form.set('tags', tag)
    form.set('paused', paused ? 'true' : 'false')
    const response = await fetch(new URL('/api/v2/torrents/add', origin), {
      method: 'POST',
      headers: qbRequestHeaders(origin, sid ? { cookie: sid } : {}),
      body: form,
      signal: AbortSignal.timeout(20000),
    })
    const text = (await response.text()).trim()
    if (!response.ok || text === 'Fails.') {
      res.status(400).json({ ok: false, message: text || '发送失败' })
      return
    }
    res.json({ ok: true })
  } catch (error) {
    res.status(400).json({ ok: false, message: explain(error) })
  }
})

app.post('/api/qb/torrents', async (req, res) => {
  try {
    const origin = downloaderOrigin(req.body || {})
    if (isTransmission(req.body)) {
      const body = await transmissionRpc(origin, req.body?.username, req.body?.password, {
        method: 'torrent-get',
        arguments: { fields: ['hashString', 'name', 'percentDone', 'rateDownload', 'downloadDir'] },
      })
      const rows = body.arguments?.torrents || []
      res.json({
        ok: true,
        items: rows.slice(0, 50).map((item) => ({
          hash: item.hashString,
          name: item.name,
          progress: item.percentDone,
          speed: item.rateDownload,
          savePath: item.downloadDir,
        })),
      })
      return
    }
    const sid = await qbLogin(origin, req.body?.username, req.body?.password)
    const response = await fetch(new URL('/api/v2/torrents/info', origin), {
      headers: qbRequestHeaders(origin, sid ? { cookie: sid } : {}),
      signal: AbortSignal.timeout(20000),
    })
    const items = await readJson(response)
    if (!response.ok || !Array.isArray(items)) {
      res.status(400).json({ ok: false, message: '读不到下载任务' })
      return
    }
    res.json({
      ok: true,
      items: items.slice(0, 50).map((item) => ({
        hash: item.hash,
        name: item.name,
        progress: item.progress,
        speed: item.dlspeed,
        savePath: item.save_path,
        state: item.state,
      })),
    })
  } catch (error) {
    res.status(400).json({ ok: false, message: explain(error) })
  }
})

app.listen(8787, '127.0.0.1')
