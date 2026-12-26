const container = document.getElementById('map')
try {
  // Embed testbed: /map.html?focus=party:Labor&chrome=mini exercises the
  // options subject pages use.
  const params = new URLSearchParams(location.search)
  // ?jur=qld|vic|tas loads a state commission export (same shape as the
  // federal file; the two are never summed - see docs/DATA-MONEY.md).
  const STATE_FILES = {
    qld: ['/graph/money.qld.json', 'Electoral Commission of Queensland gifts register'],
    vic: ['/graph/money.vic.json', 'Victorian Electoral Commission disclosures'],
    tas: ['/graph/money.tas.json', 'Tasmanian Electoral Commission disclosures'],
  }
  const jur = params.get('jur')
  const state = Object.hasOwn(STATE_FILES, jur) ? STATE_FILES[jur] : null
  // The renderer updates location.search as the filters change. Node selection
  // comes through onSelect separately, including a cleared selection.
  let focus = params.get('focus')
  const syncReturnLink = () => {
    const current = new URLSearchParams(location.search)
    const back = new URLSearchParams()
    if (state) back.set('jur', jur)
    for (const key of ['from', 'to', 'cpi', 'receipt', 'type', 'party', 'industry', 'min', 'q']) {
      if (current.get(key)) back.set(key, current.get(key))
    }
    if (focus) back.set('focus', focus)
    document.getElementById('map-return').href = back.size ? '/money?' + back : '/money'
  }
  // Leave a working exit even if the renderer or data fails to load.
  syncReturnLink()
  if (state) {
    document.getElementById('map-list').href = '/money/receipts?jur=' + jur
    document.querySelector('header p').textContent =
      'Who funds state politics: the top disclosed donors and the parties they gave to, from the ' +
      state[1] + '. Colour and territory are the donor\'s industry; size is disclosed dollars. ' +
      'Gifts under the disclosure threshold are not reported; state and federal returns are not summed.'
  }
  // Keep the full description and source years within reach without taking
  // half the map's height on a phone. Move one copy as the viewport changes.
  if (typeof matchMedia === 'function') {
    const compact = matchMedia('(max-width: 780px), (max-height: 530px)')
    const intro = document.querySelector('header p')
    const placeIntro = () => {
      if (compact.matches) document.querySelector('.map-facts .ui-sheet').prepend(intro)
      else document.querySelector('.map-links').before(intro)
    }
    placeIntro()
    compact.addEventListener('change', placeIntro)
  }
  // The graph and the renderer are independent downloads. Start both together.
  const [{ mountMoneyMap }, data] = await Promise.all([
    import('/money-map.js?v=735f062a61'),
    fetch(state ? state[0] : '/graph/money.json', {cache: 'no-cache'}).then(response => {
      if (!response.ok) throw new Error('Map data unavailable')
      return response.json()
    }),
  ])
  document.getElementById('status')?.remove()
  await mountMoneyMap(container, data, {
    focus: focus || undefined,
    chrome: params.get('chrome') === 'mini' ? 'mini' : undefined,
    onViewChange: syncReturnLink,
    onSelect: (node) => {
      focus = node?.id
      syncReturnLink()
    },
  })
} catch (error) {
  container.replaceChildren()
  const status = document.createElement('div')
  status.id = 'status'
  status.setAttribute('role', 'alert')
  status.textContent = 'The money map could not load. Please reload the page to try again.'
  container.append(status)
  console.error('[money-map] Failed to load', error)
}
