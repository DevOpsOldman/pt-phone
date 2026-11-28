export function isNexus(site) {
  return site?.kind === 'nexus'
}

export function decodeHtml(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function nexusLoggedIn(html) {
  return html.includes('logout.php') && (html.includes('欢迎回来') || html.includes('User_Name'))
}

export function nexusName(html) {
  return decodeHtml(/class=['"]User_Name['"]>\s*<b>([^<]+)<\/b>/.exec(html)?.[1] || '')
}

export function nexusImageHash(html) {
  return /name="imagehash" value="([^"]+)"/.exec(html)?.[1] || ''
}

export function nexusFailure(html) {
  if (/验证码错误|验证码无效|验证码不正确|图片代码无效/.test(html)) return '验证码不对'
  if (/用户名或密码|密码错误/.test(html)) return '用户名或密码不对'
  return '登录失败'
}

export function nexusSearchUrl(origin, keyword) {
  const url = new URL('/torrents.php', origin)
  url.searchParams.set('incldead', '0')
  url.searchParams.set('search_area', '0')
  url.searchParams.set('search_mode', '0')
  url.searchParams.set('search', String(keyword || '').trim())
  return url
}

export function parseNexusTorrents(html) {
  const rows = html.split(/<tr/i).filter((row) => /download\.php\?id=\d+/.test(row))
  const seen = new Set()
  const items = []
  const powers = { B: 0, KB: 1, MB: 2, GB: 3, TB: 4 }
  for (const row of rows) {
    const id = /details\.php\?id=(\d+)/.exec(row)?.[1]
    const name = decodeHtml(/<a title="([^"]+)"[^>]*href="details\.php\?id=\d+/.exec(row)?.[1] || '')
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    const sizeMatch = /([\d.]+)<br\s*\/?>\s*(TB|GB|MB|KB|B)\b/i.exec(row)
    const size = sizeMatch ? Math.round(Number(sizeMatch[1]) * 1024 ** powers[sizeMatch[2].toUpperCase()]) : 0
    const seeders = Number(/#seeders">(\d+)/.exec(row)?.[1] || 0)
    let discount = ''
    if (/class="pro_free/.test(row)) discount = 'FREE'
    else if (/class="pro_50/.test(row)) discount = 'PERCENT_50'
    else if (/class="pro_30/.test(row)) discount = 'PERCENT_70'
    const subtitle = decodeHtml(/<br\s*\/?>([\s\S]*?)<\/td>/i.exec(row)?.[1] || '')
    items.push({
      id,
      name,
      smallDescr: subtitle.slice(0, 400),
      size,
      status: { seeders },
      discount,
    })
    if (items.length >= 100) break
  }
  return items
}
