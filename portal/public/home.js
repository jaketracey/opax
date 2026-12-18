import { shortDate } from './format.js';
import { grantComparisons, speechPairs, hydrateCollections, hydrateLatest, hydrateToday, industryGroups, mapSourceHTML, refreshInfo } from '/home-data.js?v=83d20fd2de';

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
// The quote and its source change together. With scripts disabled the
// comparison link, the latest speech and both research destinations still work.
const quoteYears = $('quote-years');
const firstQuote = $('quote-early');
firstQuote.setAttribute('inert', '');
firstQuote.hidden = false;
quoteYears.hidden = false;
quoteYears.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  for (const option of quoteYears.querySelectorAll('button')) {
    option.setAttribute('aria-pressed', String(option === button));
    $(option.getAttribute('aria-controls')).toggleAttribute('inert', option !== button);
  }
});

const askToggle = $('hp-ask-open');
const askPanel = $('hp-ask');
const toggleAsk = open => {
  askPanel.hidden = !open;
  askToggle.setAttribute('aria-expanded', String(open));
  (open ? $('hp-question') : askToggle).focus();
};
askToggle.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button) return;
  event.preventDefault();
  toggleAsk(askPanel.hidden);
});
askPanel.addEventListener('keydown', event => {
  if (event.key === 'Escape') toggleAsk(false);
});

// Keep the printed comparison if the catalogue is unavailable. The native
// select works with VoiceOver and avoids covering the source links on phones.
async function loadSpeakers() {
  const response = await fetch('/social/speeches.json');
  if (!response.ok) return;
  const pairs = speechPairs(await response.json());
  const initial = pairs.findIndex(pair => '/doc/'+pair.recent.slug === $('quote-late').getAttribute('href'));
  if (initial < 0 || pairs.length < 2) return;
  const pick = $('quote-pick');
  pick.replaceChildren(...pairs.map((pair,i) => new Option(pair.speaker+' · '+pair.topic, String(i))));
  pick.selectedIndex = initial;
  pick.addEventListener('change', () => {
    const pair = pairs[pick.selectedIndex];
    if (!pair) return;
    for (const [index,speech] of [pair.earlier,pair.recent].entries()) {
      const year = quoteYears.children[index];
      const card = $(year.getAttribute('aria-controls'));
      year.textContent = speech.date.slice(0,4);
      card.href = '/doc/'+speech.slug;
      card.querySelector('blockquote').textContent = '“'+speech.excerpt.quote+'”';
      card.querySelector('img').src = '/photos/'+pair.personId+'.webp';
      card.querySelector('strong').textContent = pair.chamber === 'senate' ? 'Senator '+pair.speaker : pair.speaker+' MP';
      const date = shortDate(speech.date);
      card.querySelector('small').textContent = date + (speech.excerpt.proof ? ' · Proof Hansard' : ' · Hansard');
    }
    quoteYears.lastElementChild.click();
  });
  pick.hidden = false;
  pick.previousElementSibling.removeAttribute('hidden');
}
loadSpeakers().catch(() => { /* Both dated links are already in the HTML. */ });

const searchHint = matchMedia('(max-width: 720px)');
const updateHint = () => {
  $('hp-record-query').placeholder = searchHint.matches ? 'Search records' : 'Search a name, a vote or a project';
};
updateHint();
searchHint.addEventListener('change', updateHint);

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


// The static selection remains readable without JS or if the archive is offline.
nearScreen('.brief-grants', async () => {
  try {
    const response = await fetch('/social/grants-largest.json');
    if (!response.ok) return;
    const months = grantComparisons(await response.json());
    if (!months.length) return;
    const select = $('grant-choose');
    select.replaceChildren(...months.map(({month, key}) => new Option(month, key)));
    const update = () => {
      const month = months[select.selectedIndex];
      if (!month) return;
      $('grant-list').innerHTML = month.html;
      $('grant-all').href = month.href;
    };
    update();
    select.addEventListener('change', update);
    select.hidden = false;
    $('grant-period').hidden = true;
  } catch { /* Keep the dated fallback and its individual award links. */ }
});

// Preserve /chat for new tabs and no-script visits. Only a direct tap starts a call.
let homeVoice;
const talk = $("hp-voice");
talk?.addEventListener("click", async (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  if (talk.ariaBusy === "true") return;
  if (homeVoice) { homeVoice.toggle({ startCall: true }); return; }
  talk.ariaBusy = "true";
  try {
    const { createVoiceAssistant } = await import("/voice.js");
    if (!talk.isConnected || document.hidden) return;
    homeVoice = createVoiceAssistant({ trigger: talk });
    homeVoice?.open({ startCall: true });
  } catch {
    location.assign(talk.href);
  } finally {
    talk.ariaBusy = "false";
  }
});
