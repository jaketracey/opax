import { hydrateCollections, hydrateLatest, hydrateToday, industryGroups, mapSourceHTML, refreshInfo } from '/home-data.js?v=8fc94fdb17';

// The homepage and research workspace have separate document lifecycles.
const legacyRoute = location.href.split('#')[1] || '';
if (legacyRoute.startsWith('/')) {
  const target = new URL(legacyRoute, location.origin);
  if (target.origin === location.origin) location.replace(target.pathname + target.search + target.hash);
}

const $ = (id) => document.getElementById(id);

// The homepage uses the same disclosure and drawer behaviour as the app.
await import(document.getElementById('hp-navigation').src);
const navDrawer = OpaxNavigation.mountDrawer();
OpaxNavigation.mountDesktop();
// The standing reports are published only where the Worker marks them
// (REPORTS_ENABLED); it drops the Reports block itself, and so does this page.
const reportsPublished = OpaxNavigation.published?.('reports') === true;
if (!reportsPublished) for (const el of document.querySelectorAll('[data-reports-only]')) el.remove();
const headerBand = document.querySelector('.site-header');
const measureHeader = () => document.documentElement.style.setProperty('--header-h', `${headerBand.offsetHeight}px`);
if (headerBand) {
  measureHeader();
  if ('ResizeObserver' in window) new ResizeObserver(measureHeader).observe(headerBand);
}
// Both research panels stay mounted, preserving their drafts when modes change.
for (const button of document.querySelectorAll("[data-mode]")) {
  button.addEventListener("click", () => {
    const ask = button.dataset.mode === "ask";
    $("hp-ask").hidden = !ask;
    $("hp-search-panel").hidden = ask;
    for (const peer of document.querySelectorAll("[data-mode]")) {
      peer.setAttribute("aria-pressed", String(peer === button));
    }
  });
}

// The map owns the displayed filter state. Its callback also catches selections
// made inside the scene, so the chips and outgoing links cannot drift.
const root = $("hp-money-map");
const chipGroup = $("hp-industries");
const chips = () => [...chipGroup.querySelectorAll("[data-industry]")];
const MAP_DATA = "/graph/money.json";
let handle;
let visible = false;
let started = false;
let disposed = false;
let industry = "";
let focus = "";
let years;
const pause = () => handle?.setPaused?.(!visible || document.hidden);
// The six largest industries by donors in the map, and all of them.
function renderIndustries(groups) {
  if (!groups.length) return;
  const chip = (key, ...content) => {
    const button = Object.assign(document.createElement("button"), { type: "button", className: "ui-chip", disabled: true });
    button.dataset.industry = key;
    button.setAttribute("aria-pressed", "false");
    button.append(...content);
    return button;
  };
  const tally = (n) => {
    const span = Object.assign(document.createElement("span"), { className: "hp-chip-count", textContent: String(n) });
    span.append(Object.assign(document.createElement("span"), { className: "visually-hidden", textContent: " donors" }));
    return span;
  };
  chipGroup.replaceChildren(
    ...groups.slice(0, 6).map((g) => chip(g.key, `${g.label} `, tally(g.count))),
    chip("", `All ${groups.length} industries`),
  );
}
function syncMapControls(filters = {}, windowYears) {
  industry = filters.industry || "";
  if (windowYears) years = windowYears;
  for (const button of chips())
    button.setAttribute("aria-pressed", String(button.dataset.industry === industry));
  const selected = chips().find((button) => industry && button.dataset.industry === industry);
  const name = industry && industry[0].toUpperCase() + industry.slice(1);
  $("hp-map-status").textContent = !industry ? "All industries"
    : selected ? `${name} · ${selected.querySelector(".hp-chip-count").firstChild.textContent} donors in this map` : name;
  const params = new URLSearchParams();
  if (industry) params.set("industry", industry);
  if (focus) params.set("focus", focus);
  if (years) {
    params.set("from", years.from);
    params.set("to", years.to);
    if (years.cpi) params.set("cpi", "1");
  }
  $("hp-full-map").href = "/money" + (params.size ? `?${params}` : "");
  const records = new URLSearchParams(params);
  records.delete("focus");
  const recordsLink = $("hp-map-source").querySelector('a[href^="/money/receipts"]');
  if (recordsLink) recordsLink.href = "/money/receipts" + (records.size ? `?${records}` : "");
}
chipGroup.addEventListener("click", (event) => {
  const chip = event.target.closest("[data-industry]");
  if (!chip || chip.disabled || !handle) return;
  focus = "";
  handle.select(null);
  const next = chip.dataset.industry;
  if (next && next !== industry) return handle.setFilters({ industry: next });
  // "All", or the chosen chip again: back to the whole overview.
  handle.setFilters({ industry: "" });
  handle.clearScene();
  handle.fit();
  syncMapControls({});
});
async function mount() {
  if (started) return;
  started = true;
  try {
    const graph = await fetch(MAP_DATA).then((response) => {
      if (!response.ok) throw new Error("Map data unavailable");
      return response.json();
    });
    renderIndustries(industryGroups(graph));
    $("hp-map-source").innerHTML = mapSourceHTML(graph.meta, await refreshInfo());
    // The lede's span is the Worker's (seo-content.ts homeMapSpan): the receipt headline's years, not the file's coverage.
    const { mountMoneyMap } = await import(
      "/money-map.js?v=5423132a60"
    );
    if (disposed) return;
    root.replaceChildren();
    const mounted = await mountMoneyMap(root, graph, {
      chrome: "mini",
      overview: true,
      pageScroll: true,
      askUrl: (industry) =>
        "/ask?" +
        new URLSearchParams({
          q: `What has parliament said about ${industry}?`,
        }),
      onViewChange: (_view, filters, windowYears) =>
        syncMapControls(filters, windowYears),
      onSelect: (node) => {
        focus = node?.id || "";
        syncMapControls({ industry });
      },
    });
    if (disposed) {
      mounted.destroy();
      return;
    }
    handle = mounted;
    $("hp-map-filters").hidden = false;
    for (const button of chips()) button.disabled = false;
    syncMapControls({ industry });
    pause();
  } catch {
    if (disposed) return;
    // One plain sentence and a retry; the chips have nothing to filter.
    $("hp-map-filters").hidden = true;
    const message = Object.assign(document.createElement("p"), {
      textContent: "The map could not load.",
    });
    const retry = Object.assign(document.createElement("button"), {
      type: "button",
      className: "ui-button",
      textContent: "Try again",
    });
    retry.addEventListener("click", () => {
      started = false;
      root.replaceChildren(Object.assign(document.createElement("p"), { role: "status", textContent: "Loading the money map…" }));
      mount();
    });
    root.replaceChildren(message, retry);
    $("hp-map-status").textContent = "The map could not load.";
  }
}
const observer = new IntersectionObserver(
  (entries) => {
    visible = entries.at(-1).isIntersecting;
    if (visible) mount();
    pause();
  },
  { rootMargin: "150px" },
);
observer.observe(root);
document.addEventListener("visibilitychange", pause);
window.addEventListener("pagehide", (event) => {
  handle?.setPaused?.(true);
  if (event.persisted) return;
  disposed = true;
  observer.disconnect();
  handle?.destroy();
  document.removeEventListener("visibilitychange", pause);
});
window.addEventListener("pageshow", pause);

// The compact header keeps the same cross-collection quick search as the app.
const headerSearch = OpaxQuickSearch.header;
const searchHref = q => '/ask?' + new URLSearchParams({view:'search', q});
const headerSuggestions = OpaxQuickSearch.suggestions;
OpaxQuickSearch.attach($('mast-q'), $('mast-sugg'), {idPrefix:'ms', source:headerSuggestions, navigate:href => location.assign(href), searchHref, beforeGo:() => headerSearch.close()});

OpaxQuickSearch.attach($('drawer-q'), $('drawer-sugg'), {idPrefix:'ds', source:headerSuggestions, navigate:href => location.assign(href), searchHref, beforeGo:() => navDrawer.close()});

// Reports and the footer's coverage line now; new bills and declarations when
// their block nears the screen. The page ships with dated rows to fall back on.
hydrateCollections();
const nearScreen = (selector, hydrate) => {
  const block = document.querySelector(selector);
  if (!block) return;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    hydrate();
  }, { rootMargin: "600px" });
  observer.observe(block);
};
// Votes in parliament and the day's featured members, then the two older lists.
nearScreen(".hp-today", hydrateToday);
nearScreen(".hp-latest", hydrateLatest);
