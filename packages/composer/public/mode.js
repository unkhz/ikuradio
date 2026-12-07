// The two modes of the Composer (plan "Evolution of Song", "Learn and Edit"): Learn explains on the concept
// map and its pages; Edit is a single unified Song Workbench at /edit/. The mode is kept in the URL / path
// so links and reloads preserve it. Nothing here names a concept.

const modes = [
  { id: 'learn', says: 'Learn' },
  { id: 'edit', says: 'Edit' },
]
const modeKey = 'composer:mode'
const isUnifiedEdit = location.pathname === '/edit' || location.pathname === '/edit/'

/** The mode this page is in: /edit/ is always Edit; otherwise the URL's ?mode=, else Learn. */
const mode = (() => {
  if (isUnifiedEdit) {
    try {
      localStorage.setItem(modeKey, 'edit')
    } catch {}
    return 'edit'
  }
  const asked = new URLSearchParams(location.search).get('mode')
  if (asked === 'edit' && location.pathname === '/') {
    try {
      localStorage.setItem(modeKey, 'edit')
    } catch {}
    location.replace('/edit/')
    return 'edit'
  }
  if (modes.some(({ id }) => id === asked)) {
    try {
      localStorage.setItem(modeKey, asked)
    } catch {}
    return asked
  }
  return 'learn'
})()

/** A path, in a mode: Learn stays on concept pages; Edit opens the unified workbench at /edit/. */
const inMode = (path, as = mode) => {
  if (as === 'edit' && path === '/') return '/edit/'
  return `${path}${path.includes('?') ? '&' : '?'}mode=${as}`
}

/** The toggle, in the header: Learn returns to the map/page; Edit opens the unified Song Workbench (/edit/). */
function drawToggle(container) {
  container.className = 'mode-toggle'
  container.setAttribute('role', 'group')
  container.setAttribute('aria-label', 'Mode')
  container.replaceChildren(
    ...modes.map(({ id, says }) => {
      let href
      if (id === 'edit') {
        href = '/edit/'
      } else if (isUnifiedEdit) {
        href = '/?mode=learn'
      } else {
        const url = new URL(location.href)
        url.searchParams.set('mode', 'learn')
        href = url.pathname + url.search
      }
      const link = Object.assign(document.createElement('a'), { href, textContent: says })
      if (id === mode) link.setAttribute('aria-current', 'true')
      link.dataset.mode = id
      return link
    }),
  )
}
