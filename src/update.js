import { App } from '@capacitor/app'
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'
import { APP_VERSION, GITHUB_RELEASES_LATEST, GITHUB_RELEASES_PAGE } from './version'

const ApkUpdate = registerPlugin('ApkUpdate')

export function normalizeVersion(value) {
  return String(value || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[+\-]/ )[0]
}

export function compareVersion(left, right) {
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

export function pickApkAsset(assets = []) {
  const rows = Array.isArray(assets) ? assets : []
  const exact = rows.find((item) => /\.apk$/i.test(item?.name || '') && /pt-?phone|app-release|app-debug/i.test(item.name))
  if (exact?.browser_download_url) return exact
  return rows.find((item) => /\.apk$/i.test(item?.name || '') && item?.browser_download_url) || null
}

async function readJson(url) {
  if (Capacitor.isNativePlatform()) {
    const result = await CapacitorHttp.request({
      url,
      method: 'GET',
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'pt-phone-update-check',
      },
      connectTimeout: 15000,
      readTimeout: 15000,
    })
    const raw = typeof result.data === 'string' ? result.data : JSON.stringify(result.data ?? {})
    let body = {}
    try {
      body = raw ? JSON.parse(raw) : {}
    } catch {
      body = typeof result.data === 'object' && result.data ? result.data : { message: raw.slice(0, 180) }
    }
    return { status: result.status, body }
  }

  const response = await fetch(url, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'pt-phone-update-check',
    },
    signal: AbortSignal.timeout(15000),
  })
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body }
}

export async function currentAppVersion() {
  if (Capacitor.isNativePlatform()) {
    try {
      const info = await App.getInfo()
      if (info?.version) return normalizeVersion(info.version)
    } catch {
      // 回退到打包写入的常量
    }
  }
  return normalizeVersion(APP_VERSION)
}

export function openExternal(url) {
  const target = String(url || '').trim()
  if (!target) return
  if (Capacitor.isNativePlatform()) {
    window.open(target, '_system')
    return
  }
  window.open(target, '_blank', 'noopener,noreferrer')
}

/**
 * 下载 GitHub Release APK 并调起系统安装界面。
 * @returns {{ ok: boolean, status: string, message: string }}
 */
export async function downloadAndInstallApk(url) {
  const target = String(url || '').trim()
  if (!target) {
    return { ok: false, status: 'error', message: '没有可用的更新链接' }
  }

  if (!Capacitor.isNativePlatform()) {
    openExternal(target)
    return { ok: true, status: 'opened', message: '已在浏览器打开下载页' }
  }

  try {
    const result = await ApkUpdate.downloadAndInstall({ url: target })
    if (result?.status === 'need_permission') {
      return {
        ok: false,
        status: 'need_permission',
        message: result.message || '请允许安装未知应用后重试',
      }
    }
    if (result?.ok === false) {
      return {
        ok: false,
        status: result.status || 'error',
        message: result.message || '更新失败',
      }
    }
    return {
      ok: true,
      status: result?.status || 'installing',
      message: result?.message || '已打开安装界面',
    }
  } catch (error) {
    return {
      ok: false,
      status: 'error',
      message: error?.message || '下载或安装失败',
    }
  }
}

/**
 * 检查 GitHub Releases 是否有更新。
 * @returns {{ ok: boolean, status: 'update'|'latest'|'empty'|'error', current: string, latest?: string, message: string, releaseUrl?: string, apkUrl?: string }}
 */
export async function checkForUpdate() {
  const current = await currentAppVersion()
  try {
    const { status, body } = await readJson(GITHUB_RELEASES_LATEST)
    if (status === 404) {
      return {
        ok: true,
        status: 'empty',
        current,
        message: 'GitHub 上还没有发布版本',
        releaseUrl: GITHUB_RELEASES_PAGE,
      }
    }
    if (status < 200 || status >= 300) {
      return {
        ok: false,
        status: 'error',
        current,
        message: body?.message || `检查失败（${status}）`,
        releaseUrl: GITHUB_RELEASES_PAGE,
      }
    }

    const latest = normalizeVersion(body.tag_name || body.name || '')
    if (!latest) {
      return {
        ok: false,
        status: 'error',
        current,
        message: '发布信息里没有版本号',
        releaseUrl: body.html_url || GITHUB_RELEASES_PAGE,
      }
    }

    const apk = pickApkAsset(body.assets)
    const releaseUrl = body.html_url || GITHUB_RELEASES_PAGE
    if (compareVersion(latest, current) > 0) {
      return {
        ok: true,
        status: 'update',
        current,
        latest,
        message: `发现新版本 ${latest}`,
        releaseUrl,
        apkUrl: apk?.browser_download_url || '',
      }
    }
    return {
      ok: true,
      status: 'latest',
      current,
      latest,
      message: `已是最新版本 ${current}`,
      releaseUrl,
      apkUrl: apk?.browser_download_url || '',
    }
  } catch (error) {
    const message = error?.message || '检查失败'
    return {
      ok: false,
      status: 'error',
      current,
      message: /Failed to fetch|Network|Timeout|ENOTFOUND|ECONNREFUSED/i.test(message)
        ? '连不上 GitHub，请稍后重试'
        : message,
      releaseUrl: GITHUB_RELEASES_PAGE,
    }
  }
}
