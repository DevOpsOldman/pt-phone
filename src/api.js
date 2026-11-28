import { Capacitor } from '@capacitor/core'
import * as direct from './direct'

async function post(url, payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = await response.json().catch(() => ({ ok: false, message: '服务没有返回结果' }))
  if (!response.ok && !body.message) body.message = '请求失败'
  return body
}

function native() {
  return Capacitor.isNativePlatform()
}

function downloaderBody(downloader) {
  return {
    type: downloader.type,
    host: downloader.host,
    port: downloader.port,
    username: downloader.username,
    password: downloader.password,
  }
}

function siteBody(site, extra = {}) {
  return {
    kind: site.kind || 'mteam',
    apiBase: site.apiBase,
    apiKey: site.apiKey,
    origin: site.origin,
    account: site.account,
    password: site.password,
    captcha: site.captcha,
    imagehash: site.imagehash,
    ...extra,
  }
}

export function testSite(site) {
  if (native()) return direct.testSite(site)
  return post('/api/site/profile', siteBody(site))
}

export function searchSite(site, keyword) {
  if (native()) return direct.searchSite(site, keyword)
  return post('/api/site/search', siteBody(site, { keyword }))
}

export function downloadLink(site, id) {
  if (native()) return direct.downloadLink(site, id)
  return post('/api/site/download-link', siteBody(site, { id }))
}

export function testDownloader(downloader) {
  if (native()) return direct.testDownloader(downloader)
  return post('/api/qb/test', downloaderBody(downloader))
}

export function addTorrent(downloader, link, options) {
  if (native()) return direct.addTorrent(downloader, link, options)
  return post('/api/qb/add', {
    ...downloaderBody(downloader),
    link,
    savePath: options.savePath,
    category: options.category,
    tag: options.tag,
    paused: options.paused,
  })
}

export function listTorrents(downloader) {
  if (native()) return direct.listTorrents(downloader)
  return post('/api/qb/torrents', downloaderBody(downloader))
}

export function listDownloaderTags(downloader) {
  if (native()) return direct.listDownloaderTags(downloader)
  return post('/api/qb/tags', downloaderBody(downloader))
}

export function listDownloaderCategories(downloader) {
  if (native()) return direct.listDownloaderCategories(downloader)
  return post('/api/qb/categories', downloaderBody(downloader))
}
