const handlers = []

/** Register a temporary back action (e.g. close a dialog). Returns unregister. */
export function pushBackHandler(handler) {
  handlers.push(handler)
  return () => {
    const index = handlers.lastIndexOf(handler)
    if (index >= 0) handlers.splice(index, 1)
  }
}

/** Run the top handler if any. Returns true when consumed. */
export function consumeBackHandler() {
  const handler = handlers[handlers.length - 1]
  if (!handler) return false
  handler()
  return true
}

const MAIN_TABS = new Set(['/search', '/history', '/tasks', '/settings'])

export function isMainTab(path) {
  return MAIN_TABS.has(path)
}

/** Parent menu for nested pages; null means already at a root tab. */
export function parentPath(path) {
  if (path === '/results') return '/search'
  if (
    path === '/settings/sites'
    || path === '/settings/downloaders'
    || path === '/settings/solutions'
    || path === '/settings/help'
  ) {
    return '/settings'
  }
  if (path.startsWith('/settings/sites/')) return '/settings/sites'
  if (path.startsWith('/settings/downloaders/')) return '/settings/downloaders'
  if (path.startsWith('/settings/solutions/')) return '/settings/solutions'
  return null
}
