export function httpBase(value) {
  const url = new URL(String(value || '').trim())
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('只支持 http 或 https')
  }
  return url.origin
}

/** 主机可填 IP/域名，或 http(s):// 完整地址；端口可单独填，也可写在主机里。 */
export function downloaderOrigin({ host, port } = {}) {
  const raw = String(host || '').trim().replace(/\/+$/, '')
  const portText = String(port || '').trim()
  if (!raw) throw new Error('先填写主机')

  if (/^https?:\/\//i.test(raw)) {
    const url = new URL(raw)
    if (!url.port && portText) url.port = portText
    return url.origin
  }

  // host:port 或 [ipv6]:port，不再叠端口字段
  if (/^\[[^\]]+\]:\d+$/.test(raw) || /^[A-Za-z0-9.-]+:\d+$/.test(raw)) {
    return httpBase(`http://${raw}`)
  }

  return httpBase(`http://${raw}:${portText || 8080}`)
}
