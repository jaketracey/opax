import { cleanEvent, safePath, landingCampaign, automationReason, whenMeasurable } from './privacy.mjs';
import { askPageType } from '../public/growth-modules.js';
/* --- OPAX events -------------------------------------------------------------
   The site is a single page app on real paths, so Tag Manager sees one page
   view unless we tell it otherwise. Every producer passes through the same
   allowlist before delivery to Tag Manager and PostHog.

   Every value is a category or a count. Nothing here carries a reader's
   question text, a search phrase or any free text they typed: the events say
   what kind of thing happened, not what was asked. */
(function () {
  // Two notes for the Ask page, kept in this tab only (sessionStorage) and
  // never sent anywhere. app.js reads them to tell a reader who came to a
  // question from another page of the site from a browser that opened an
  // /ask?q= address cold: that the tab has been pressed, typed in, touched or
  // wheeled, and that the home page's question box or a sample question was
  // used. Neither holds anything the reader typed.
  const note = (key, value) => { try { sessionStorage.setItem(key, value); } catch { /* storage is optional */ } };
  try {
    for (const type of ['pointerdown', 'keydown', 'touchstart', 'wheel']) addEventListener(type, () => note('opax:touched', '1'), { capture: true, passive: true, once: true });
  } catch { /* optional */ }
  // The box counts when its form is submitted, a sample question when its
  // link is clicked: a click that merely lands on the form is neither.
  const asksFromHome = (e) => {
    try {
      if (location.pathname !== '/') return false;
      const target = e.target;
      const form = e.type === 'submit' && target?.tagName === 'FORM' ? target : null;
      if (!form && (e.type !== 'click' || target?.tagName === 'FORM')) return false;
      const url = new URL(form ? form.getAttribute('action') || '' : target?.closest?.('a[href]')?.getAttribute('href') || '', location.href);
      if (url.origin !== location.origin || url.pathname !== '/ask') return false;
      return form ? !form.elements?.view : url.searchParams.has('q');
    } catch { return false; }
  };
  // A question opened in a new tab (a modified or middle click) leaves no note in this one.
  const fromHome = (e) => { if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) && asksFromHome(e)) { note('opax:touched', '1'); note('opax:ask-from', 'home'); } };
  try { addEventListener('submit', fromHome, true); addEventListener('click', fromHome, true); } catch { /* optional */ }
  // Do Not Track, or a clearly automated browser: nothing is measured or forwarded.
  const optedOut = () => navigator.doNotTrack === '1' || window.doNotTrack === '1' || !!automationReason(navigator, window, document);
  // One privacy boundary for every producer, including async application outcomes.
  // Buffer early events so the GTM-delivered GA adapter can replay the first view.
  if (!optedOut()) window.opaxLandingCampaign = Object.freeze(landingCampaign(location.href));
  window.opaxAnalyticsPending = [];
  // PostHog (analytics.js) runs after the app's own scripts, so it replays from
  // its own log: GA's adapter empties opaxAnalyticsPending when it arrives.
  window.opaxAnalyticsLog = [];
  // Until the visit is known to be measurable (a page hidden at load with no
  // viewport yet), events wait here and are replayed once it comes on screen.
  let held = [];
  addEventListener('opax:analytics', ({ detail }) => {
    if (!held) return measure(detail);
    held.push(detail);
    if (held.length > 100) held.shift();
  });
  whenMeasurable(navigator, window, document, () => {
    const early = held;
    held = null;
    for (const detail of early) measure(detail);
  });
  function measure(detail) {
    if (optedOut()) return;
    const properties = cleanEvent(detail?.event, detail?.event === "opax_ask_started"
      ? {...detail.properties, page_type: detail.properties?.page_type || askPageType(location.href)}
      : detail?.properties);
    if (!properties) return;
    if (!detail.event.startsWith('table_')) {
      properties.page_path ??= safePath(location.href);
      properties.page_section = sectionOf(properties.page_path);
    }
    const measured = { event: detail.event, properties };
    (window.dataLayer = window.dataLayer || []).push({ event: detail.event, opax: { ...properties, _clear: true } });
    for (const buffer of [window.opaxAnalyticsPending, window.opaxAnalyticsLog]) if (buffer) {
      buffer.push(measured);
      if (buffer.length > 100) buffer.shift();
    }
    dispatchEvent(new CustomEvent('opax:measured', { detail: measured }));
  }
  const push = (event, params) => {
    try { dispatchEvent(new CustomEvent("opax:analytics", { detail: { event, properties: params } })); } catch { /* optional analytics */ }
  };

  // Route views. Routes are real paths (the form the sitemap and the canonical
  // links use); a route-shaped hash is still honoured for links from before
  // that change, which app.js normalises away a moment later.
  const here = () => {
    const h = (location.href.split("#")[1] || "");
    return h.startsWith("/") ? h : location.pathname + location.search;
  };
  const sectionOf = (p) => {
    const seg = p.split("?")[0].split("/").filter(Boolean);
    if (!seg.length) return "home";
    if (seg[0] === "subject") return `subject:${seg[1] || "index"}`;
    if (seg[0] === "reports") return seg[1] ? "report" : "reports";
    return seg[0];
  };
  // Classify at entry while the route is still available. Send the family
  // only. A change of filters alone still doesn't produce another view.
  const family = (path) => {
    if (path === '/') return 'home';
    if (path === '/ask') return new URL(here(), location.href).searchParams.get('view') === 'search' ? 'search' : 'ask';
    if (path.startsWith('/subject/electorate/vic-vic-')) return 'vic_seat';
    if (/^\/money\/grants\/[^/]+\/recipient\//.test(path)) return 'grant_recipient';
    const [, first, second] = path.split('/');
    if (first === 'subject') return new Map([
      ['person', 'member'], ['donor', 'donor'], ['electorate', 'electorate'], ['supplier', 'supplier'],
    ]).get(second) || 'other';
    if (first === 'money' && second === 'state-contracts') return 'state_contract';
    return new Map([
      ['vic-election-2026', 'election_2026'], ['search', 'search'], ['doc', 'document'],
      ['report', 'report'], ['explainers', 'explainer'], ['editions', 'edition'],
    ]).get(first) || 'other';
  };
  let last = null;
  const view = () => {
    const p = here().split("?")[0];
    if (p === last) return;
    last = p;
    push("opax_view", { page_path: p, page_section: sectionOf(p), page_family: family(p) });
  };
  // In-app navigation is a pushState, which fires no event of its own: app.js
  // announces each render on "opax:route". popstate covers back and forward,
  // hashchange the older links still arriving as "#/…".
  addEventListener("opax:route", view);
  addEventListener("popstate", view);
  addEventListener("hashchange", view);
  addEventListener("DOMContentLoaded", view);
  view();

  // Asks and searches: the kind of question, never its text.
  addEventListener("submit", (e) => {
    const f = e.target;
    if (!f || !f.id) return;
    if (f.id === "ask-form") {
      const q = document.getElementById("ask-input");
      push("opax_ask", { question_length: (q?.value || "").trim().length, from_section: sectionOf(here()) });
    } else if (f.id === "search-form") {
      const q = document.getElementById("search-input");
      const kind = document.getElementById("search-kind");
      const mode = document.getElementById("search-mode");
      push("opax_search", {
        query_length: (q?.value || "").trim().length,
        search_kind: kind?.value || "speech",
        search_mode: mode?.value || "hybrid",
      });
    }
  }, true);

  // Primary/keyboard and middle-button openings have disjoint event paths.
  const moduleOpening = (e) => {
    if (e.type === "auxclick" ? e.button !== 1 : e.button > 0) return;
    const t = e.target instanceof Element ? e.target : null;
    const module = t?.closest("a[href]")?.closest("[data-module]");
    if (module) push("opax_module_click", {module: module.dataset.module, page_type: module.dataset.pageType, position: Number(module.dataset.modulePosition)});
  };
  // Record link intent, not a confirmed read. Preserve the outbound event for
  // external-link reporting. Only a reviewed source destination also counts
  // towards evidence use. A jump to the footnote itself is a separate step.
  const official = new Set([
    'www.aph.gov.au', 'parlinfo.aph.gov.au', 'www.aec.gov.au', 'transparency.aec.gov.au',
    'www.vec.vic.gov.au', 'www.tenders.gov.au', 'www.tenders.tas.gov.au',
    'www.data.qld.gov.au', 'previewapi.transparency.gov.au', 'www.grants.gov.au', 'www.legislation.gov.au', 'www.transparency.gov.au',
    'www.parliament.vic.gov.au', 'www.parliament.nsw.gov.au', 'www.parliament.qld.gov.au',
    'www.parliament.wa.gov.au', 'www.parliament.sa.gov.au', 'www.parliament.tas.gov.au',
    'www.parliament.act.gov.au', 'parliament.nt.gov.au',
  ]);
  const sourceOpening = (e) => {
    if (e.type === 'auxclick' ? e.button !== 1 : e.button > 0) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (e.type === 'click' && t.closest('button.ask-citation')) return push('opax_citation_jump', { placement: 'inline' });
    const a = t.closest('a[href]');
    if (!a || a.closest('footer, nav, [data-press-asset]') || a.hasAttribute('download')) return;
    let url;
    try { url = new URL(a.getAttribute('href'), location.href); } catch { return; }
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
    let kind;
    if (['opax.com.au', 'www.opax.com.au'].includes(url.hostname)) {
      const path = url.hash.startsWith('#/') ? url.hash.slice(1).split('?')[0] : url.pathname;
      if (path === here().split('?')[0]) return;
      if (/^\/doc\/[^/]+\/?$/.test(path)) kind = 'document';
      if (/^\/report\/[^/]+\/?$/.test(path)) kind = 'report';
    } else if (official.has(url.hostname)
      || (url.hostname === 'www.screenwest.com.au' && url.pathname.startsWith('/wp-content/uploads/') && url.pathname.endsWith('.pdf'))
      || (url.hostname === 'cdn.sanity.io' && url.pathname.startsWith('/files/cabqvweh/lw-corp-production/') && url.pathname.endsWith('.pdf'))) {
      kind = 'official';
    }
    if (kind) push('opax_source_open', { from_section: sectionOf(safePath(location.href)), placement: sourcePlacement(a), source_kind: kind });
  };
  addEventListener('click', sourceOpening, true);
  addEventListener('auxclick', sourceOpening, true);
  addEventListener("auxclick", moduleOpening, true);
  // The things a reader clicks that say what the site is for.
  addEventListener("click", (e) => {
    moduleOpening(e);
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (t.closest("#search-chips .chip")) return push("opax_chip", { chip_kind: "search" });
    // Ask's sample questions are links (.ask-sample). One that asks in place
    // reports itself through app.js trackOutcome; only a modified click, which
    // opens the question in a new tab and skips that, is counted here.
    const sample = t.closest(".ask-sample");
    if (sample) return (e.metaKey || e.ctrlKey || e.shiftKey) ? push("opax_chip", { chip_kind: "ask" }) : undefined;
    const game = t.closest("[id^='explore-'][id$='-btn']");
    if (game) return push("opax_game_open", { game: game.id.replace(/^explore-|-btn$/g, "") });
    const a = t.closest("a");
    if (!a) return;
    const href = a.getAttribute("href") || "";
    // Press kit images (/press): that one was taken, not which.
    if (a.closest("[data-press-asset]")) return push("opax_press", { action: "asset_download" });
    if (a.classList.contains("ui-button") && /download|\.json|\.csv/i.test(href + a.textContent)) {
      return push("opax_download", { format: /\.csv(?:[?#]|$)/i.test(href) ? "csv" : /\.json(?:[?#]|$)/i.test(href) ? "json" : "other" });
    }
    let url;
    try { url = new URL(href, location.href); } catch { return; }
    if (/^https?:$/.test(url.protocol) && !['opax.com.au', 'www.opax.com.au', location.hostname].includes(url.hostname)) {
      return push("opax_outbound", { host: url.hostname, partner: a.dataset.analyticsPartner, placement: a.closest('footer') ? 'footer' : 'content' });
    }
    if (url.pathname.startsWith('/community')) return push('opax_community_open', { placement: a.closest('footer') ? 'footer' : 'navigation' });
    if (a.closest('[data-money-navigation]')) return push('opax_money_view', { view: url.pathname === '/money' ? 'connections' : url.pathname === '/money/contracts' ? 'contracts' : url.pathname.endsWith('/grants') ? 'grants' : 'receipts' });
  }, true);
  // Where a source link sat: in an answer's text, in its sources list, or in
  // the voice panel's sources. Elsewhere (search results, lists) is "other".
  const sourcePlacement = (a) =>
    a.closest(".opax-voice-sources") ? "talk_sources"
      : a.closest(".chat-sources, #ask-sources, #ask-result li[data-resource]") ? "sources_pane"
      : a.closest(".answer, .opax-voice-transcript") ? "inline"
      : "other";
  // A copy from the press kit's boilerplate (/press). Only where the selection
  // starts is looked at, never its text; the event says that it happened.
  const elementOf = (n) => (n?.nodeType === 1 ? n : n?.parentElement) || null;
  addEventListener("copy", (e) => {
    let start = null;
    try { start = elementOf(document.getSelection?.()?.anchorNode); } catch { /* no selection API */ }
    if ((start || elementOf(e.target))?.closest?.("[data-press-copy]")) push("opax_press", { action: "boilerplate_copy" });
  }, true);
})();
