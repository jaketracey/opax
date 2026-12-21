// The national graph is separate from the edition's dated, published figures.
const panel = document.querySelector('.edition-map');
if (panel) mountEditionMap(panel);

function mountEditionMap(panel) {
  const scene = panel.querySelector('.edition-scene');
  const group = panel.querySelector('.edition-focus');
  const buttons = [...group.querySelectorAll('[data-filter]')];
  const fullMap = panel.querySelector('.edition-map-head a');
  const lifetime = new AbortController();
  let handle, started = false, visible = false;
  const pause = () => handle?.setPaused(!visible || document.hidden);

  function filters(button) {
    const value = button.dataset.filter;
    return !value || value.startsWith('party:') ? {type: 'receipts', party: value} : {type: value};
  }
  for (const button of buttons) button.addEventListener('click', () => {
    const selection = filters(button);
    handle.setFilters(selection);
    for (const chip of buttons) chip.setAttribute('aria-pressed', String(chip === button));
  });

  async function start() {
    if (started || lifetime.signal.aborted) return;
    started = true;
    scene.replaceChildren(Object.assign(document.createElement('p'), {role: 'status', textContent: 'Loading the money map…'}));
    try {
      const [{mountMoneyMap}, graph] = await Promise.all([
        import('/money-map.js?v=735f062a61'),
        fetch('/graph/money.json', {signal: lifetime.signal}).then(response => {
          if (!response.ok) throw new Error('Map unavailable');
          return response.json();
        }),
      ]);
      if (lifetime.signal.aborted) return;
      scene.replaceChildren();
      const map = await mountMoneyMap(scene, graph, {
        chrome: 'mini', overview: true, pageScroll: true, receiptMeasure: 'donation_only',
        filters: filters(group.querySelector('[aria-pressed="true"]')), signal: lifetime.signal,
        onViewChange(_view, selection, _years, measure) {
          const params = new URLSearchParams({type: selection.type});
          if (measure === 'donation_only') params.set('receipt', 'donations');
          if (selection.party) params.set('party', selection.party);
          fullMap.href = '/money?' + params;
        },
      });
      if (lifetime.signal.aborted) return map.destroy();
      handle = map;
      const ids = new Set(graph.nodes.map(n => n.id));
      for (const button of buttons) {
        const {party} = filters(button);
        button.hidden = !!party && !ids.has(party);
      }
      group.hidden = buttons.filter(button => !button.hidden).length < 2;
      pause();
    } catch {
      if (lifetime.signal.aborted) return;
      const retry = Object.assign(document.createElement('button'), {type: 'button', className: 'ui-button', textContent: 'Try again'});
      retry.addEventListener('click', () => { started = false; start(); }, {once:true});
      const message = Object.assign(document.createElement('p'), {role: 'status', textContent: 'The map could not load. '});
      message.append(retry);
      scene.replaceChildren(message);
    }
  }
  const observer = new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    if (visible) start();
    pause();
  });
  observer.observe(scene);
  document.addEventListener('visibilitychange', pause, {signal: lifetime.signal});
  window.addEventListener('pageshow', pause, {signal: lifetime.signal});
  window.addEventListener('pagehide', event => {
    if (event.persisted) return handle?.setPaused(true);
    lifetime.abort();
    observer.disconnect();
    handle?.destroy();
  }, {signal: lifetime.signal});
}
