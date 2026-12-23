/* Shared keyboard-accessible suggestions and header search disclosure. */
(() => {
// Keep the controller on the element so a second script evaluation reuses it.
const searchHref = q => '/ask?' + new URLSearchParams({ view: 'search', q });
const typeLabels = { person: 'Parliamentarian', party: 'Party', donor: 'Receipt source', receipt: 'Political receipt', contract: 'Contract', grant: 'Grant', supplier: 'Supplier', agency: 'Agency', bill: 'Bill', bill_text: 'Bill text', interest: 'Declared interest', expense: 'Expenses', access: 'Access record', campaigner: 'Campaigner', pay: 'Pay', speech: 'Speech', division: 'Division', press_release: 'Media release', committee: 'Committee', written_answer: 'Written answer', report: 'Report', 'audit report': 'Audit report', electorate: 'Electorate', topic: 'Topic', instrument: 'Legislative instrument', sitting: 'Sitting week', estimates: 'Estimates', video: 'Video', register: 'Register record', page: 'Page' };
const initialSuggestions = q => [{ label: `Search the record for “${q}”`, type: 'Search', href: searchHref(q) }];
const fold = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// A person whose surname (any name after the first) starts with the query outranks places and suppliers sharing the letters.
const surnameMatch = (row, q) => row.kind === 'person' && q.length > 1 && fold(row.title).split(/[\s-]+/).slice(1).some(word => word.replace(/^[^a-z]+/, '').startsWith(q));
// Contract titles arrive as "<CN id> — <supplier>"; the reader is looking for the supplier.
const suggestionLabel = row => {
  const title = row.title || row.speaker || 'Record';
  const contract = row.kind === 'contract' && /^(\S*\d\S*)\s+[—–-]\s+(.+)$/.exec(title);
  return contract ? `${contract[2]} ·\u00a0${contract[1]}` : title;
};
async function siteSuggestions(q, signal) {
  const out = initialSuggestions(q);
  try {
    const response = await fetch('/api/suggest?' + new URLSearchParams({ q }), { signal });
    if (!response.ok) return out;
    const data = await response.json();
    const seen = new Set(out.map(row => row.href)), query = fold(q).trim();
    const rows = [...(data.results || [])].map((row, index) => ({ row, index, first: surnameMatch(row, query) }))
      .sort((a, b) => (b.first - a.first) || (a.index - b.index)).map(entry => entry.row);
    for (const row of rows) {
      const href = row.href || (row.slug ? '/doc/' + encodeURIComponent(row.slug) : '');
      if (!href || seen.has(href) || !(href.startsWith('/') && !href.startsWith('//') || /^https?:\/\//i.test(href))) continue;
      seen.add(href);
      out.push({ label: suggestionLabel(row), type: typeLabels[row.kind] || row.kind || 'Record', href });
      if (out.length === 10) break;
    }
  } catch { /* The full-search link remains usable during a network failure. */ }
  return out;
}
const disclosureKey = Symbol.for('opax.quick-search.disclosure');
function attachQuickSearch(input, panel, { idPrefix, beforeGo, source, enterFallback = "search", clearOnGo = true, navigate, searchHref } = {}) {
  if (!input || !panel) return;
  let items = [];
  let active = -1;
  let seq = 0;
  let debounce = null;
  let pending = null;
  // Dismissal can cancel the debounce or fetch while leaving the query in place.
  // Only a completed lookup for the current input and scope is reusable.
  let needsSuggestions = false;
  const prefix = idPrefix || "ms";
  const setActive = index => {
    const previous = panel.children[active];
    previous?.classList.remove("ms-active");
    previous?.setAttribute("aria-selected", "false");
    active = index;
    if (index < 0) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    const row = panel.children[index];
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
    row.classList.add("ms-active");
    row.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", row.id);
    // DOM focus stays in the input, so the browser won't scroll the option for us.
    row.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  const close = () => {
    seq++;
    clearTimeout(debounce);
    pending?.abort();
    panel.hidden = true;
    input.setAttribute("aria-expanded", "false");
    setActive(-1);
  };
  const go = (href) => {
    close();
    if (clearOnGo) { input.value = ""; needsSuggestions = false; items = []; panel.replaceChildren(); }
    input.blur();
    beforeGo?.();
    navigate(href);
  };
  const render = () => {
    setActive(-1);
    panel.replaceChildren(...items.map((it, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.tabIndex = -1;
      b.className = "ms-row";
      b.setAttribute("role", "option");
      b.id = `${prefix}-opt-${i}`;
      b.setAttribute("aria-selected", "false");
      const t = document.createElement("span");
      t.textContent = it.label;
      const k = document.createElement("span");
      k.className = "ms-type";
      k.textContent = it.type;
      b.append(t, k);
      // Keep focus in the field. Wait for activation so a swipe can scroll the list.
      b.addEventListener("mousedown", e => e.preventDefault());
      b.addEventListener("click", () => go(it.href));
      return b;
    }));
    panel.hidden = !items.length;
    input.setAttribute("aria-expanded", String(items.length > 0));
    panel.scrollTop = 0;
  };
  const suggest = async () => {
    const q = input.value.trim();
    const my = ++seq;
    if (q.length < 2) { needsSuggestions = false; items = []; render(); return; }
    pending?.abort();
    pending = new AbortController();
    if (source === siteSuggestions) { items = initialSuggestions(q); render(); }
    let out;
    try { out = await source(q, pending.signal); } catch { out = []; }
    if (my !== seq) return;
    needsSuggestions = false;
    items = (out || []).slice(0, 10);
    render();
  };
  // A directory filter can change while the field is blurred. Drop the
  // keyboard choices too, then rebuild from the new scope on return.
  const invalidate = () => {
    close();
    items = [];
    panel.replaceChildren();
    needsSuggestions = true;
    if (document.activeElement === input) suggest();
  };
  input.addEventListener("input", () => {
    clearTimeout(debounce);
    seq++;
    pending?.abort();
    needsSuggestions = true;
    items = []; render();
    debounce = setTimeout(suggest, 120);
  });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "ArrowDown" && items.length) {
      e.preventDefault(); setActive((active + 1) % items.length);
    } else if (e.key === "ArrowUp" && items.length) {
      e.preventDefault(); setActive(active <= 0 ? items.length - 1 : active - 1);
    } else if (e.key === "Enter") {
      if (active < 0 && enterFallback === null) { close(); return; }
      e.preventDefault();
      if (active >= 0 && items[active]) go(items[active].href);
      else if (enterFallback === "search" && input.value.trim()) go(searchHref(input.value.trim()));
      else close();
    } else if (e.key === "Escape" && !panel.hidden) {
      e.preventDefault(); e.stopPropagation(); close();
    } else if (e.key === "Tab" || e.key === "Escape") {
      close();
    }
  });
  const onFocus = () => {
    if (needsSuggestions) {
      clearTimeout(debounce);
      suggest();
    } else if (items.length) {
      panel.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }
  };
  input.addEventListener("focus", onFocus);
  const outside = (e) => {
    if ((!panel.hidden || document.activeElement === input) && !panel.contains(e.target) && e.target !== input) close();
  };
  document.addEventListener("pointerdown", outside);
  const destroy = () => {
    input.removeEventListener("focus", onFocus);
    document.removeEventListener("pointerdown", outside);
    close();
  };
  return { close, go, invalidate, destroy };
}

function disclosure(toggle, panel, input) {
  if (!toggle || !panel || !input) return;
  if (toggle[disclosureKey]) return toggle[disclosureKey];
  const close = (restoreFocus = false) => {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus();
  };
  toggle.addEventListener('click', () => {
    if (!panel.hidden) return close(true);
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    input.focus();
  });
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target) && !toggle.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(true); }
  }, true); // Close even when the suggestion list consumes Escape at the input.
  document.addEventListener('focusin', event => {
    if (!panel.contains(event.target) && !toggle.contains(event.target)) close();
  });
  return toggle[disclosureKey] = { close };
}
const api = globalThis.OpaxQuickSearch = { attach: attachQuickSearch, disclosure, suggestions: siteSuggestions };
if (typeof document !== 'undefined') {
  // Server-rendered research pages retain this script but omit app.js. The
  // shared script owns the disclosure; page scripts only use its controller.
  const initHeader = () => {
    api.header = disclosure(document.getElementById('header-search-open'), document.getElementById('header-search-panel'), document.getElementById('mast-q'));
  };
  initHeader();
  if (!api.header && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHeader, { once: true });
}
})();
