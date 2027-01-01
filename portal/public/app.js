// Promise consumers keep their existing readiness gates, but an unused helper
// does not download or run until a route needs it. Concurrent consumers share it.
function lazyReady(load) {
  let promise;
  return { then(resolve, reject) { return (promise ??= load()).then(resolve, reject); } };
}

function yieldMainThread() {
  return globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise(resolve => setTimeout(resolve, 0));
}

let donorRows = (rows,_index,limit=Infinity) => [...(rows || [])].sort((a,b)=>b[1]-a[1]).slice(0,limit);
let donorViewIndex = new Map();
let donorDisclosure = record => ({name:typeof record==='string'?record:record?.label || '',href:null,reference:''});
let donorLabelHTML = record => esc(typeof record==='string'?record:record?.label || '');
let sourceDisplayName = value => String(value ?? "");
let fy = value => String(value ?? '').replace(/(\d{4})-(\d{2})(?![\d-])/g, '$1–$2'), moneyScope = () => '', sharedIndustryName = value => String(value ?? '').replace(/_/g, ' ');
let receiptGraph = graph => graph, receiptGraphScope = () => '', receiptScopeLabel = () => '', offMapDonorNote = () => '', receiptTypeLine = () => '', receiptFigures = x => x;
// Until donor-views.js loads: a donor with no figure at all is left out, as hasPartyReceipts leaves out
// a donor the parties' returns list nothing from (donor-disclosure.js).
let hasPartyReceipts = (x) => Boolean(x?.total || x?.count), DONOR_DECLARED_ONLY = '', notListedLine = () => DONOR_DECLARED_ONLY;
const donorHelpersReady = import('/donor-views.js?v=890db601f8').then(module => {
  ({displayName:sourceDisplayName,fy,moneyScope,industryName:sharedIndustryName,donorRows,donorDisclosure,donorLabelHTML,receiptGraph,receiptGraphScope,receiptScopeLabel,offMapDonorNote,receiptTypeLine,receiptFigures,hasPartyReceipts,DONOR_DECLARED_ONLY,notListedLine}=module);
  return module;
}, () => null); // Keep the plain labels above if the optional helper is offline.
// The disclosure helpers remain available everywhere; only consumers of the
// identity index pay for downloading, parsing and indexing its records.
const donorViewReady = lazyReady(async () => {
  const module = await donorHelpersReady;
  if (module) donorViewIndex = await module.loadDonorViewIndex();
  return donorViewIndex;
});
const donorViewKey = name => String(name).normalize('NFKC').replace(/[‘’ʼ`]/g,"'").replace(/\s+/g,' ').trim().toLowerCase();
const disclosedDonor = (name, jurisdiction) => donorViewIndex.get((jurisdiction ? jurisdiction + ':' : '') + donorViewKey(name)) || (jurisdiction ? null : {label:name});
// The one not-found block (not-found.js), for an in-app link that lands on an empty address.
let notFoundModule;
const notFoundReady = () => notFoundModule ??= import('/not-found.js');
async function showNotFound(container, kind, slug, { headingId, manageFocus = false, crumbs, isActive = () => true, extra = '' } = {}) {
  const mod = await notFoundReady();
  if (!isActive() || !container.isConnected) return null;
  const heading = mod.renderNotFound(container, { kind, slug, headingId });
  if (extra) container.insertAdjacentHTML('beforeend', extra);
  document.title = `${mod.NOT_FOUND_KINDS[kind].title} · OPAX`;
  if (crumbs) setCrumbs(crumbs);
  if (manageFocus) heading?.focus();
  return heading;
}
const donorNameHTML = (name, record) => donorLabelHTML(record || disclosedDonor(name));
/* OPAX portal — vanilla JS, no build step.
   The hash is the single source of truth for navigation; route() renders it. */

"use strict";
let voteTables;
const voteTablesReady = lazyReady(() => import("/vote-tables.js?v=26b9439985").then(module => { voteTables = module; }));
let divisionMarkdown;
const divisionMarkdownReady = import('/division-markdown.js?v=f4641ec145').then(module => { divisionMarkdown = module; });
// Who voted differently from most of their party: the rule and words the Worker page, the app and Ask share.
// Shared chair modules revalidate on each use; keep browser and Worker imports identical.
let divisionAgainst;
const divisionAgainstReady = lazyReady(() => import("/division-against-party.js").then(module => { divisionAgainst = module; }));
// The labels and source lines (labels.js); the first render waits for them.
let growthModules;
const growthModulesReady = lazyReady(() => import("/growth-modules.js?v=07b8d65046").then(module => { growthModules = module; }));
// "Next in the record" (next-steps.js): requested once, alongside whatever the page is already
// waiting on, never ahead of it. A failed load leaves the page whole, without the block.
let nextSteps = null;
const nextStepsReady = lazyReady(() => import("/next-steps.js").then(module => { nextSteps = module; }, () => {}));
let registerTables;
const registerTablesReady = lazyReady(() => import('/register-tables.js?v=fb56c83e7a').then(module => { registerTables = module; }));
let askPerson;
const askPersonReady = lazyReady(() => import('/ask-person.js?v=b433b1827f').then(module => { askPerson = module; }));
let uiLabels;
const uiLabelsReady = import('/labels.js?v=3d4c26573f').then(module => { uiLabels = module; });
// ⋯, the page-actions menu: its markup for the renderers, and its behaviour
// for every ⋯ on the page, the toolbars' static ones included.
let pageMenus;
const pageMenusReady = import('/page-actions-menu.js?v=8640c3d1ca').then(module => { pageMenus = module; module.initPageMenus(document, window); mountPendingPageMenus(); });
let attributionHelpers;
const attributionReady = Promise.allSettled([divisionMarkdownReady,
  import('./speech-attribution.js?v=7280d96f90').then(module => { attributionHelpers = module; })]);
const isWitness = row => attributionHelpers ? attributionHelpers.isWitness(row) : true;
const isUnattributed = row => attributionHelpers ? attributionHelpers.isUnattributed(row) : true;
const belongsToScope = (row, scope) => attributionHelpers ? attributionHelpers.belongsToScope(row, scope) : false;
const speakerHref = (row, href) => attributionHelpers ? attributionHelpers.speakerHref(row, href) : `${href}?attribution=unattributed`;
const isMultiSpeaker = row => row?.speaker_type === 'multi_speaker' || row?.labels?.speaker_type === 'multi_speaker';
const speakerLabel = row => attributionHelpers?.speakerLabel(row) || (isMultiSpeaker(row) ? 'Several speakers' : row?.speaker || 'Speaker not named');
const splitPerson = (people, name) => attributionHelpers?.splitPerson(people, name) || null;
const splitSpeakers = person => attributionHelpers?.splitSpeakers(person) || [];
const personScope = person => attributionHelpers?.personScope(person) || person?.speech_scope || null;
const datedAffiliationParty = (row, person) => attributionHelpers?.datedAffiliationParty(row, person) || null;
let heldBackHelpers;
const heldBackReady = lazyReady(() => import('/held-back-transcripts.js?v=1ac63b9250').then(module => { heldBackHelpers = module; }));

let saDisplayHelpers;
let transcriptNoteHelpers;
let machineNoticeHelpers;
let saFullTextFlag = 'false';
/** Starts the error notice's module loading without waiting on it, so the line is there for the first streamed words. */
function loadMachineNotice() { if (!machineNoticeHelpers) import('/machine-notice.js?v=5ecefd2bcd').then(module => { machineNoticeHelpers = module; }).catch(() => {}); }
const saDisplayReady = lazyReady(() => Promise.all([
  import('/sa-hansard.js?v=001257cb4a').then(module => { saDisplayHelpers = module; }),
  // The transcript line for a conversation saved before every answer citing a hearing transcript carried it.
  import('/transcript-note.js?v=c3fa52c9c1').then(module => { transcriptNoteHelpers = module; }).catch(() => {}),
  // The fixed error notice under a machine-written answer, for a live turn and for a saved one.
  import('/machine-notice.js?v=5ecefd2bcd').then(module => { machineNoticeHelpers = module; }).catch(() => {}),
  fetch('/api/display-policy').then(response => response.json()).then(policy => { saFullTextFlag = saDisplayHelpers?.saDisplayPayload !== cappedChatPayload && policy.SA_HANSARD_FULL_TEXT === 'true' ? 'true' : 'false'; }).catch(() => {}),
]));

const $ = (id) => document.getElementById(id);

function excerptNoticeHTML(record) {
  if (!record?.excerpt) return "";
  const source = safeUrl(record.source_url || record.url);
  return `<p class="fineprint sa-excerpt-notice">${esc(record.excerpt_label)}${source ? ` <a href="${esc(source)}" target="_blank" rel="noopener">Official record ↗︎</a>` : ""}</p>`;
}

// Categories and counts only: never pass questions, answers or error messages.
function trackOutcome(event, properties = {}) {
  try { dispatchEvent(new CustomEvent("opax:analytics", { detail: { event, properties } })); } catch { /* optional */ }
}
// Whether the reader has pressed, typed, touched or wheeled anywhere on the
// page yet. Scroll is left out: the page scrolls itself. An Ask that a link
// ran on a page nobody has touched is measured as such (analytics/privacy.mjs).
// events.js marks the tab (sessionStorage) on the first press, key, touch or
// wheel on any page of the site, and leaves a note when the home page's
// question box or a sample question is used: both are full page loads of
// /ask?q=. From those, read once as this page loads:
//   inSite      the reader came here from the site: the home page's note, or
//               a marked tab reached from a page of the site, reloaded or
//               returned to. The note does not depend on the referrer, which
//               is often stripped; without storage the referrer is all there is.
//   interacted  the page starts out touched, for the same reasons.
//   trigger     "home" for the note, otherwise "link".
const ASK_TOUCHED_KEY = "opax:touched";
const ASK_FROM_KEY = "opax:ask-from";
const askArrival = (() => {
  let kind = "", sameSite = false, touched = false, from = null, storage = true;
  try { kind = performance.getEntriesByType?.("navigation")?.[0]?.type || ""; } catch { /* optional */ }
  try { sameSite = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { /* no referrer */ }
  try {
    touched = sessionStorage.getItem(ASK_TOUCHED_KEY) === "1";
    from = sessionStorage.getItem(ASK_FROM_KEY);
    if (from !== null) sessionStorage.removeItem(ASK_FROM_KEY);
  } catch { storage = false; }
  const home = from === "home";
  const touchedTab = touched && (sameSite || kind === "reload" || kind === "back_forward");
  return { trigger: home ? "home" : "link", interacted: home || touchedTab, inSite: home || touchedTab || (!storage && sameSite) };
})();
/** How a question in the address came to be asked: the arrival's trigger for
 *  the first one this page runs, "link" for any after it. */
let askArrivalUsed = false;
function askArrivalTrigger() {
  if (askArrivalUsed) return "link";
  askArrivalUsed = true;
  return askArrival.trigger;
}
/**
 * Whether a question in the address waits for the reader to press Ask.
 * It waits on the first page of a visit that did not come from the site: an
 * /ask?q= address opened cold. Scripted browsers open thousands of those a
 * day, and each one ran a paid answer nobody read. Everything inside the site
 * (a link, a suggested question, back and forward) asks at once, as does the
 * home page. A question already waiting keeps waiting if the page is merely
 * drawn again.
 */
function askWaitsForTap({ first, navigated, arrivedInSite, waiting }) {
  if (navigated) return false;
  return first ? !arrivedInSite : waiting;
}
let pageInteracted = askArrival.interacted;
try {
  for (const type of ["pointerdown", "keydown", "touchstart", "wheel"]) {
    addEventListener(type, () => { pageInteracted = true; }, { capture: true, passive: true, once: true });
  }
} catch { /* optional */ }

// --- shared state -----------------------------------------------------------

let corpusManifest = null; // /corpus.json
let liveStats = null; // /api/stats
let suggestions = []; // /suggestions.json
let featuredSuggestions = [];
let reportsIndex = null;
// The standing reports are published only where the Worker marks them
// (<html data-nav-gates="… reports">, REPORTS_ENABLED in wrangler.jsonc).
// Otherwise the shell's reports-only copy goes, and no view, link or request
// names them: their addresses are the server's not-found page.
const reportsPublished = () => globalThis.OpaxNavigation?.published?.("reports") === true;
if (!reportsPublished()) for (const el of document.querySelectorAll("[data-reports-only]")) el.remove();
// `key` is the search identity (query + filters, no page, no sort): it says
// whether a run is a new result set or another page of the one on screen.
let lastSearch = {
  key: "", query: "", filters: {}, sort: "relevance", results: [],
  page: 1, perPage: 20, pageCount: 1, total: 0, truncated: false, years: {},
  briefs: {}, briefsLoading: false,
};
let searchReadMode = "passages";
try {
  if (sessionStorage.getItem("opax-search-read") === "briefs") searchReadMode = "briefs";
} catch { /* storage is a preference, never a prerequisite */ }
let lastAsk = { question: "", sources: [] };
let currentDocSlug = null;
let currentDoc = null;

const PANELS = ["money-records","connections","discover", "ask", "chat", "search", "money", "reports", "explore", "doc", "subject", "declared", "about", "methods", "stats", "expenses", "privacy", "support", "terms", "security", "bill"];
// /bills is the bill panel's index; it has no panel of its own, so isRoute has
// to be told the word is ours before the click handler will follow it.
const PANEL_ALIASES = { bills: "bill" };

// --- helpers ----------------------------------------------------------------

function esc(s) {
  // Attribute-safe escaping: & < > " ' — this output lands in attribute values too.
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Missing entity IDs are text, never a URL segment. */
function hasEntityId(value) {
  return typeof value === "string" && !!value.trim() && !/^(null|undefined)$/i.test(value.trim());
}
function entityHrefAttr(href) {
  if (!hasEntityId(href)) return "";
  try {
    const path = new URL(href, "https://opax.com.au").pathname;
    if (/^\/(doc|bill)\/?$/.test(path)) return "";
    if (path.split("/").some(part => /^(null|undefined)$/i.test(decodeURIComponent(part).trim()))) return "";
  } catch { return ""; }
  return `href="${esc(href)}"`;
}

/** Only http(s) URLs from the corpus may render as links. */
function safeUrl(u) {
  return typeof u === "string" && /^https?:\/\//i.test(u) ? u : null;
}

/** Local calendar date as YYYY-MM-DD (never UTC — citations carry access dates). */
function localISODate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// fmtDate and fmtMoney are copies of shortDate and shortMoney in /format.js: this
// is a classic script and cannot import it. test/format.test.mjs keeps them equal.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmtDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : `${value.getDate()} ${MONTHS[value.getMonth()]} ${value.getFullYear()}`;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return month ? `${Number(m[3])} ${month} ${m[1]}` : String(value ?? "");
}

// --- resource titles --------------------------------------------------------
// Corpus titles carry the speaker and the date inside the string itself
// ("J.A.W. Gardner — Childcare Sector — 2020-06-04"), and every list that shows
// a title shows a meta line with the same speaker and the same date underneath
// it. Read straight, the heading says both facts twice and buries the subject
// in the middle. These two take the ends off so the heading is the subject.
//
// Only the record's OWN speaker and date come off, never a leading segment that
// merely looks like a name: the corpus holds titles whose first segment IS the
// subject, and guessing there would eat it.

/** Trim, collapse whitespace, casefold: for comparing, never for rendering. */
const titleKey = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** How a date may be written at the end of a title: as ISO, or as we render it. */
function titleDateForms(value) {
  const iso = String(value ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso ? [titleKey(iso)] : [];
  return [iso, titleKey(fmtDate(iso))];
}

/**
 * The subject a title carries, or "" when it holds nothing but the speaker and
 * the date. Splitting keeps the separators, so a subject with an em dash of its
 * own ("Budget — the reply") comes back exactly as the record wrote it.
 */
function titleSubject(rec) {
  if (isMultiSpeaker(rec)) return rec.debate || rec.metadata?.topic || rec.metadata?.debate || 'Parliamentary debate';
  const parts = String(rec?.title ?? "").trim().split(/(\s+—\s+)/);
  if (rec?.speaker && titleKey(parts[0]) === titleKey(rec.speaker)) parts.splice(0, 2);
  else if (rec?.labels?.kind === "press_release" && rec?.metadata?.role &&
      titleKey(parts[0]) === titleKey(rec.metadata.role)) parts.splice(0, 2);
  const dates = titleDateForms(rec?.date ?? rec?.metadata?.date);
  if (parts.length && dates.includes(titleKey(parts[parts.length - 1]))) parts.splice(-2);
  return parts.join("").trim();
}

/**
 * A resource title as a reader should see it. A title that is only a speaker
 * and a date has no subject to fall back on, so it stands whole: the name is
 * all the reader has. Exports and citations never come through here; they
 * quote the record's own title verbatim.
 */
/**
 * The text up to and including its first sentence end (".", "!" or "?" before
 * white space), or all of it. Written without a lookbehind: Safari before 16.4
 * cannot parse one, and a regex it cannot parse stops this whole file loading.
 */
function firstSentence(text) {
  const value = String(text ?? "");
  return value.match(/^[\s\S]*?[.!?](?=\s)/)?.[0] ?? value;
}
function displayTitle(rec) {
  const title = titleSubject(rec) || String(rec?.title || rec?.slug || "");
  return (rec?.labels?.kind || rec?.kind) === "division"
    ? firstSentence(billQuestion(title)) : title;
}

function fmtMoney(value) {
  const n = Number(value) || 0;
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (a >= 999.95e6) return `${sign}$${(Math.round(a / 1e7) / 100).toFixed(2)}bn`;
  if (a >= 999.95e3) return `${sign}$${(Math.round(a / 1e5) / 10).toFixed(1)}m`;
  if (a >= 999.995) return `${sign}$${(Math.round(a / 100) / 10).toFixed(1)}k`;
  const cents = Math.round(a * 100) / 100;
  return `${sign}$${Number.isInteger(cents) ? cents : cents.toFixed(2)}`;
}
/** To the dollar, for a record's own figure in a table: "$6,260". */
function fmtDollars(value) {
  return `$${Math.round(Number(value) || 0).toLocaleString("en-AU")}`;
}

function partyClass(party) {
  const hit = uiLabels.PARTY_MAP[String(party || "").toLowerCase()];
  return hit ? hit[0] : null;
}

/** The dot alone, for rows that print the party nearby: it still says whose. */
function partyDotHTML(party) {
  const cls = partyClass(party);
  if (!cls) return "";
  // A former name is spoken as recorded (labels.js partyNames), never as the party's later name.
  const name = uiLabels.partyNames(party)[1] || String(party);
  return `<span class="party party-${cls} party-dot-only" role="img" aria-label="${esc(name)}" title="${esc(name)}"><i aria-hidden="true"></i></span>`;
}

const BALANCE_COALITION = new Set(["Liberal", "Nationals", "LNP", "Country Liberal Party"]);
const BALANCE_ELECTION_YEARS = new Set([1998, 2001, 2004, 2007, 2010, 2013, 2016, 2019, 2022, 2025]);

/** Print a donor's federal disclosure history as a two-sided ledger. */
function donorBalanceHTML(flows, scope = "") {
  const source = "https://transparency.aec.gov.au/";
  const byYear = new Map();
  const totals = { coalition: 0, labor: 0, other: 0 };
  const otherNames = new Set();

  for (const edge of flows) {
    const fallback = String(edge.target || "").replace(/^party:/, "");
    const party = moneyData.nodes.find((n) => n.id === edge.target)?.label || fallback;
    const group = BALANCE_COALITION.has(party) ? "coalition" : party === "Labor" ? "labor" : "other";
    // The same figures as "Where the money went" and the map card (receiptFigures).
    const figures = registerTables.receiptFigures(edge);
    totals[group] += figures.total;
    if (group === "other") otherNames.add(party);
    for (const [yearText, cell] of Object.entries(figures.byYear)) {
      const year = Number(yearText);
      const value = Math.max(0, Number(cell) || 0);
      if (!Number.isFinite(year) || value <= 0) continue;
      if (!byYear.has(year)) byYear.set(year, { year, coalition: 0, labor: 0, other: 0, otherNames: new Set() });
      const row = byYear.get(year);
      row[group] += value;
      if (group === "other") row.otherNames.add(party);
    }
  }
  const rows = [...byYear.values()].sort((a, b) => a.year - b.year);
  if (!rows.length) return "";

  const groups = ["coalition", "labor", "other"];
  const peak = Object.fromEntries(groups.map((group) => [group,
    rows.reduce((best, row) => row[group] > best[group] ? row : best, rows[0])]));
  const scaleRow = rows.reduce((best, row) => {
    const rowMax = Math.max(...groups.map((group) => row[group]));
    const bestMax = Math.max(...groups.map((group) => best[group]));
    return rowMax > bestMax ? row : best;
  }, rows[0]);
  const scaleGroup = groups.reduce((best, group) => scaleRow[group] > scaleRow[best] ? group : best, groups[0]);
  const scale = Math.max(scaleRow[scaleGroup], 1);
  const groupLabel = { coalition: "Coalition", labor: "Labor", other: "other parties" };
  // One pattern per figure: the number, then its label, and the label opens the AEC return (↗ after it).
  const srcFigure = (value, text, label) => `<b>${esc(value)}</b><span><a class="fig-src" href="${source}" rel="noopener" target="_blank" aria-label="${esc(label)}">${esc(text)}</a></span>`;
  const width = (value) => Math.min(72, (value / scale) * 72).toFixed(1);
  const peakLabel = (row, group) => row === peak[group] && row[group]
    ? `<a class="balance-label" href="${source}" rel="noopener" target="_blank" aria-label="${esc(`${row.year}, ${groupLabel[group]} ${fmtMoney(row[group])}, AEC source`)}">${esc(fmtMoney(row[group]))}</a>`
    : "";

  const rowHTML = rows.map((row) => {
    const election = BALANCE_ELECTION_YEARS.has(row.year);
    const others = [...row.otherNames].sort().join(", ");
    const detail = `${row.year}: Coalition ${fmtMoney(row.coalition)}, Labor ${fmtMoney(row.labor)}, other parties ${fmtMoney(row.other)}${others ? ` (${others})` : ""}${election ? " · federal election year" : ""}`;
    return `<div class="balance-row${election ? " balance-election" : ""}" title="${esc(detail)}">
      <span class="balance-year">${row.year}${election ? "<em>Election</em>" : ""}</span>
      <span class="balance-left">${peakLabel(row, "coalition")}<i class="balance-coalition" style="width:${width(row.coalition)}%" aria-hidden="true"></i></span>
      <span class="balance-right">
        <span><i class="balance-labor" style="width:${width(row.labor)}%" aria-hidden="true"></i>${peakLabel(row, "labor")}</span>
        ${row.other ? `<span><i class="balance-other" style="width:${width(row.other)}%" aria-hidden="true"></i>${peakLabel(row, "other")}</span>` : ""}
      </span>
    </div>`;
  }).join("");
  const table = `<div class="visually-hidden"><table><caption>Disclosed receipts from this source by year and party grouping</caption>
    <thead><tr><th scope="col">Year</th><th scope="col">Coalition parties</th><th scope="col">Labor</th><th scope="col">Other parties</th></tr></thead>
    <tbody>${rows.map((row) => `<tr><th scope="row"><a href="${source}" rel="noopener" target="_blank">${row.year}</a></th>${groups.map((group) => `<td><a href="${source}" rel="noopener" target="_blank">${esc(fmtMoney(row[group]))}</a></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const otherList = [...otherNames].sort();
  const otherText = otherList.length
    ? `; other parties here ${otherList.length === 1 ? "is" : "are"} ${otherList.map(esc).join(", ")}`
    : "";

  return `<section class="donor-balance" id="donor-balance" aria-labelledby="donor-balance-heading">
    <h2 class="subject-section-title" id="donor-balance-heading">The balance, year by year</h2>
    ${scope ? `<p class="entry-scope">${esc(scope)}</p>` : ""}
    <div class="tiles balance-tiles">
      <div class="tile">${srcFigure(fmtMoney(totals.coalition), "to Coalition parties", `Total to Coalition parties ${fmtMoney(totals.coalition)}, AEC source`)}</div>
      <div class="tile">${srcFigure(fmtMoney(totals.labor), "to Labor", `Total to Labor ${fmtMoney(totals.labor)}, AEC source`)}</div>
      <div class="tile">${srcFigure(fmtMoney(totals.other), "to other parties", `Total to other parties ${fmtMoney(totals.other)}, AEC source`)}</div>
    </div>
    <div class="balance-legend" aria-label="Party groupings">
      <span><i class="balance-swatch balance-coalition" aria-hidden="true"></i>Coalition parties ${partyDotHTML("Liberal")}${partyDotHTML("Nationals")}${partyDotHTML("LNP")}</span>
      <span><i class="balance-swatch balance-labor" aria-hidden="true"></i>Labor ${partyDotHTML("Labor")}</span>
      <span><i class="balance-swatch balance-other" aria-hidden="true"></i>other parties</span>
    </div>
    <div class="balance-rows">${rowHTML}</div>${table}
    ${sourceLineHTML({ source: "AEC annual returns", state: "totals are a floor",
      originals: [{ label: "AEC Transparency Register", href: source }],
      notes: [`Bars are scaled to the largest single-side year for this donor (${esc(groupLabel[scaleGroup])}, ${scaleRow.year}). Coalition parties are the Liberal Party, the Nationals, the LNP and the Country Liberal Party summed${otherText}. Election years are marked.`,
        "Disclosure returns as aggregated in the money map. Each year is a financial year, shown by the year it starts."],
      licence: AEC_LICENCE })}
  </section>`;
}

function samePartyLabel(a, b) {
  const la = uiLabels.PARTY_MAP[String(a).toLowerCase()]?.[1] || String(a);
  const lb = uiLabels.PARTY_MAP[String(b).toLowerCase()]?.[1] || String(b);
  return la === lb;
}
// --- labels, source lines and ⋯ (docs/design/DESIGN-REVIEW-2026-10.md §5.2) -----
// Five kinds of small label, all sentence case: Tag, StatusLabel, PartyLabel,
// Choice/Filter chip (markup in place, drawn by ui-controls.css) and
// MachineLabel; one SourceLine at the foot of a block; ⋯ for what a view keeps
// but does not draw. The labels and the line live in labels.js, one module for
// this page, the homepage and the electorate pages, with the party map they
// read; ⋯ is page-actions-menu.js. The boot at the foot of this file waits for
// both before the first render. These are the names the renderers here call.
function partyChipHTML(party, opts) { return uiLabels.partyLabelHTML(party, opts); }
function statusLabelHTML(word, tone) { return uiLabels.statusLabelHTML(word, tone); }
function tagHTML(label, href) { return uiLabels.tagHTML(label, href); }
function machineLabelHTML(opts) { return uiLabels.machineLabelHTML(opts); }
/** The error notice under stored machine-written text (labels.js MachineNotice): one grey line directly under a
 *  brief, a summary or a list of briefs. `notice` is the Worker's `machine_notice` where the response had one. */
function machineNoticeHTML(opts) { return uiLabels.machineNoticeHTML(opts); }
// The words /api/brief last sent with its briefs; the lists of briefs print them under the list.
let briefNotice = "";
/** Puts the notice beside a list of briefs that filled in after the list was drawn; once, never twice. A short
 *  list takes it directly under ("afterend"); a long one at its head ("beforebegin"), where it is seen. */
function ensureListNotice(list, where = "afterend", notice = briefNotice) {
  const beside = where === "beforebegin" ? list?.previousElementSibling : list?.nextElementSibling;
  if (!list || beside?.matches?.(".answer-notice")) return;
  list.insertAdjacentHTML(where, machineNoticeHTML({ notice }));
}
/** Answers a language model did not write: a calculation from the records, a list of passages, a note that the
 *  records do not cover the question, or a prompt to narrow it. Everything else Ask shows is model-written. */
const NOT_MODEL_WRITTEN = new Set(["calculated", "evidence_only", "evidence_gap", "needs_scope", "needs_period", "needs_question"]);
/** True when Ask's answer was written by a language model, so it carries the Machine-written label. The Worker says
 *  so (machine_written). A saved turn or cached answer from before it did goes by its status: a written overview
 *  paragraph (money_overview) counts even above a calculated answer, and so does a suggested question, which the
 *  rewrite model wrote. */
function modelWrittenAnswer(data, text) {
  if (!data || data.answered === false) return false;
  const shown = !!data.money_overview || !!String(text || "").trim();
  if (typeof data.machine_written === "boolean") return data.machine_written && shown;
  return !!data.money_overview || (shown && (!!data.suggested_question || !NOT_MODEL_WRITTEN.has(data.answer_status)));
}
/** The error notice under a machine-written answer and above its sources: the Worker's own words (machine_notice).
 *  A turn saved before the Worker sent them gets the same fixed words wherever it carries the label. */
function answerNoticeText(data, text) {
  if (typeof data?.machine_notice === "string") return data.machine_notice;
  if (!modelWrittenAnswer(data, text)) return "";
  const notice = machineNoticeHelpers?.machineNotice({ ...data, answer: text }, !!transcriptNoteHelpers?.transcriptNote?.(data.sources, true));
  return typeof notice === "string" ? notice : "";
}
/** Draws the notice in its line, or hides the line when there is none. Plain text a screen reader meets in order. */
function renderAnswerNotice(el, notice) {
  if (!el) return;
  el.textContent = typeof notice === "string" ? notice : "";
  el.hidden = !el.textContent;
}
function sourceLineHTML(opts) { return uiLabels.sourceLineHTML(opts); }
function fineprintSourceHTML(html, opts) { return uiLabels.fineprintSourceHTML(html, opts); }
/** A chamber code's reader name (labels.js); '' for a code it does not know, never the code. */
function chamberLabel(code) { return uiLabels.chamberLabel(code); }
// A ⋯ whose module failed to load draws nothing; the page still renders.
function moreMenuHTML(items, label, opts) {
  return pageMenus?.pageMenuHTML(items, label, opts) ?? `<span data-pending-page-menu="${esc(JSON.stringify([items,label,opts]))}"></span>`;
}
function mountPendingPageMenus() {
  for (const node of document.querySelectorAll('[data-pending-page-menu]')) {
    const [items,label,opts] = JSON.parse(node.dataset.pendingPageMenu);
    node.outerHTML = pageMenus.pageMenuHTML(items,label ?? undefined,opts ?? undefined);
  }
}

/* A party's name as a sentence says it: "the Labor Party", "the Greens", "One
   Nation". The money data's short labels ("Labor", "Liberal") take an article
   and a noun; a name that is already a proper noun phrase stands as it is. */
const PARTY_ASK_NAMES = {
  labor: "the Labor Party", alp: "the Labor Party", "australian labor party": "the Labor Party",
  liberal: "the Liberal Party", "liberal party": "the Liberal Party", "liberal party of australia": "the Liberal Party",
  lnp: "the Liberal National Party", "liberal national party": "the Liberal National Party",
  nationals: "the Nationals", national: "the Nationals", "national party": "the Nationals", "the nationals": "the Nationals",
  greens: "the Greens", "australian greens": "the Greens", "the greens": "the Greens",
  "one nation": "One Nation", "pauline hanson's one nation": "One Nation",
  "country liberal party": "the Country Liberal Party", clp: "the Country Liberal Party",
  "united australia party": "the United Australia Party", uap: "the United Australia Party",
  "katter's australian party": "Katter's Australian Party",
  "centre alliance": "Centre Alliance", "family first": "Family First",
  "jacqui lambie network": "the Jacqui Lambie Network", independent: "independents",
};
function partyAskName(label) {
  const name = String(label || "").trim();
  const hit = PARTY_ASK_NAMES[name.toLowerCase()];
  if (hit) return hit;
  // "X Party" and "X Alliance/Network/Democrats" take "the"; a bare name does not.
  return /\b(party|alliance|network|democrats|coalition)$/i.test(name) ? `the ${name}` : name;
}

const STATE_NAMES = { federal: "Federal", nsw: "NSW", vic: "VIC", sa: "SA", qld: "QLD", act: "ACT", tas: "TAS", wa: "WA", nt: "NT" };

/* Committee transcripts name witnesses as the transcript does, usually a
   surname behind an honorific ("Ms Lopez"), and the sync links no member to
   them. A speaker whose every indexed document is committee evidence and who
   is on no roster is one of those, and the entry must not dress them as a
   parliamentarian. */
const isCommitteeChamber = (chamber) => /committee/.test(String(chamber || "").toLowerCase());
function committeeHouse(chamber) {
  const c = String(chamber || "").toLowerCase();
  return c.startsWith("senate") ? "Senate" : c.startsWith("house") || c.startsWith("reps") ? "House" : c.startsWith("joint") ? "Joint" : "Parliamentary";
}
/** "Lopez — Environment and Communications Legislation Committee - ... — 2026-05-27" -> the committee.
    The topic is "<committee> - <inquiry or estimates portfolio>" for every committee house (Senate names end in
    "Committee", House and Joint ones read "Standing Committee on Economics"), so the committee is what precedes " - ". */
function committeeOf(r) {
  const t = String(r?.title || "");
  const after = t.includes(" — ") ? t.slice(t.indexOf(" — ") + 3) : t;
  const topic = after.split(" — ")[0];
  return topic.split(/ - /)[0].trim().slice(0, 90);
}
const PARLIAMENT_NAMES = {
  federal: "Federal", nsw: "NSW", vic: "Victoria", sa: "South Australia", qld: "Queensland", act: "ACT",
};
// The 21-topic enrichment taxonomy (scripts/arag_enrich.py TOPICS is
// canonical): slug → display name. Slugs are the ARAG label values.
const TOPICS = {
  "gambling": "Gambling",
  "financial-services": "Financial services",
  "mining-energy": "Mining & energy",
  "climate-environment": "Climate & environment",
  "property-construction": "Property & construction",
  "housing": "Housing",
  "health": "Health",
  "media-communications": "Media & communications",
  "hospitality-alcohol": "Hospitality & alcohol",
  "defence-security": "Defence & security",
  "agriculture": "Agriculture",
  "unions-workplace": "Unions & workplace",
  "immigration": "Immigration",
  "indigenous-affairs": "Indigenous affairs",
  "tax-budget": "Tax & budget",
  "education": "Education",
  "welfare-social": "Welfare & social services",
  "integrity-democracy": "Integrity & democracy",
  "infrastructure-transport": "Infrastructure & transport",
  "justice-law": "Justice & law",
  "foreign-affairs": "Foreign affairs",
};
// Both topic selects (ask and search popovers) are filled from the one list;
// the markup carries only the "any" default.
for (const sel of [$("a-topic"), $("f-topic")]) {
  if (!sel) continue;
  for (const [slug, name] of Object.entries(TOPICS)) {
    const opt = document.createElement("option");
    opt.value = slug;
    opt.textContent = name;
    sel.append(opt);
  }
}
// Reports and topic labels describe the same debates in two vocabularies;
// where they align, the pages cross-link (report slug ↔ enrichment topic slug).
const REPORT_TOPIC = {
  climate: "climate-environment", gambling: "gambling", housing: "housing",
  immigration: "immigration", indigenous: "indigenous-affairs", media: "media-communications",
};
const TOPIC_REPORT = Object.fromEntries(
  Object.entries(REPORT_TOPIC).map(([report, topic]) => [topic, report]));

function metaHTML(item, { linkSpeaker = false, linkParty = false, portrait = false, hideSpeaker = false } = {}) {
  if (item.speakerNotNamed) item = {...item, speaker: "Speaker not named", party: null};
  const bits = [];
  // The portrait slot sits outside the dot-separated run, so a speaker with
  // no photo leaves no stray separator. Filled by decorateMetaPortraits.
  const slot = portrait && item.speaker && !item.speakerNotNamed && !isUnattributed(item)
    ? `<span class="meta-portrait" data-speaker="${esc(item.speaker)}"></span>` : "";
  if (item.party && !isUnattributed(item)) {
    bits.push(linkParty
      ? `<a class="meta-party" ${entityHrefAttr(subjectHash("party", item.party))}>${partyChipHTML(item.party)}</a>`
      : partyChipHTML(item.party));
  }
  if (item.speaker && !hideSpeaker && !isMultiSpeaker(item)) {
    bits.push(linkSpeaker && !item.speakerNotNamed
      ? `<a class="meta-speaker" ${entityHrefAttr(speakerHref(item, subjectHash("person", item.speaker)))}>${esc(item.speaker)}</a>`
      : esc(item.speaker));
  }
  if ((item.kind === 'speech' || isMultiSpeaker(item)) && !hideSpeaker && (isMultiSpeaker(item) || !item.speaker || isWitness(item) || item.speaker_type === 'chair')) {
    bits.splice(item.speaker && !isMultiSpeaker(item) ? bits.length - 1 : bits.length, item.speaker && !isMultiSpeaker(item) ? 1 : 0, speechIdentityHTML(item));
  }
  if (item.state) bits.push(esc(STATE_NAMES[item.state] || item.state));
  if (item.date) bits.push(esc(fmtDate(item.date)));
  return slot + bits.join(" · ");
}

function groupAvatarHTML() {
  return '<svg class="speech-group-avatar" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="20" cy="13" r="4"/><path d="M12 30v-3a8 8 0 0 1 16 0v3M9 10a3.5 3.5 0 0 0 0 7M5 29v-3a7 7 0 0 1 5-6M31 10a3.5 3.5 0 0 1 0 7M35 29v-3a7 7 0 0 0-5-6"/></g></svg>';
}

function participantLinksHTML(row) {
  if (!isMultiSpeaker(row)) return '';
  const participants = attributionHelpers?.resolvedParticipants(row.participants || row.metadata?.speaker_participants) || [];
  if (!participants.length) return '';
  return `<span class="speech-participants" aria-label="Participants in the debate">${participants.map(p => {
    const portrait = photoUrlFor(p.name);
    return `<a class="speech-participant" ${entityHrefAttr(subjectHash('person', p.name))}><span class="meta-portrait" data-speaker="${esc(p.name)}">${portrait ? `<img src="${esc(portrait)}" alt="" width="24" height="24" loading="lazy">` : ''}</span>${esc(p.name)}${p.role ? ` <span class="speech-participant-role">(${esc(p.role)})</span>` : ''}</a>`;
  }).join('<span class="speech-participant-sep" aria-hidden="true">,</span> ')}</span>`;
}

function speechIdentityHTML(row) {
  const label = speakerLabel(row);
  if (isMultiSpeaker(row)) return `<span class="speech-identity">${groupAvatarHTML()}<span>Several speakers</span></span>${participantLinksHTML(row)}`;
  const name = row.speaker && !row.speakerNotNamed ? `<a ${entityHrefAttr(speakerHref(row, subjectHash('person', row.speaker)))}>${esc(label)}</a>` : esc(label);
  return name + (isWitness(row) ? ' <span class="topic-arc-witness">witness</span>' : '');
}

/** Swap .meta-portrait slots for the speaker's headshot once the map is in. */
function decorateMetaPortraits(root) {
  loadPhotoMap().then(() => {
    for (const slot of root.querySelectorAll(".meta-portrait[data-speaker]")) {
      const url = photoUrlFor(slot.dataset.speaker);
      if (url) slot.innerHTML = `<img src="${esc(url)}" alt="" width="24" height="24" loading="lazy">`;
      else slot.remove();
    }
  });
}

/** Escaped snippet with the search terms marked. Quoted phrases win; else words of 3+ chars. */
function highlightHTML(text, query) {
  const phrases = [...String(query || "").matchAll(/"([^"]{2,})"/g)].map((m) => m[1].trim());
  const terms = (phrases.length ? phrases : String(query || "").split(/[^\p{L}\p{N}']+/u).filter((w) => w.length >= 3))
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!terms.length) return esc(text);
  const re = new RegExp(`(${terms.join("|")})`, "giu");
  return String(text).split(re).map((part, i) => (i % 2 ? `<mark class="hit">${esc(part)}</mark>` : esc(part))).join("");
}

async function api(path, options) {
  const init = /^\/(?!api\/).*\.json(?:\?|$)/.test(path) ? {cache:"no-cache",...options} : options;
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  if (path.split("?")[0] === "/api/stats" && res.headers?.get("x-opax-cache") === "STALE") return { ...data, stale: true };
  return data;
}

// The SPA and server-rendered hearing pages use the same Ask pass and human check.
let askClient;
const askClientReady = import('/ask-fetch.js').then(module => { askClient = module; });
function askHeaders(headers = {}) {
  return askClient ? askClient.askHeaders(headers) : headers;
}
async function askFetch(...args) {
  if (!askClient) await askClientReady;
  return askClient.askFetch(...args);
}
/** The day's question limit (a 429 from the Ask guard) is the Worker's last word: never asked twice.
 *  `reason` says which refusal it was: the check (still asked for after a token), the guard's limits, or the server. */
function askLimitError(res, data) {
  const reason = res.headers.get("x-opax-ask-check") ? "check" : res.status === 429 || res.status === 503 ? "guard" : "server";
  return Object.assign(new Error(data.error || `Request failed (${res.status})`), { shown: res.status === 429, reason });
}
/** An error's message as one sentence with one full stop, whether or not it came with its own. */
function askErrorSentence(err) {
  return `${String(err?.message || err).trim().replace(/[.\s]+$/, "")}.`;
}
/** Why an Ask failed, as one fixed word for analytics: never the message. */
function askFailureReason(err) {
  if (err?.name === "AbortError") return "abort";
  if (["check", "guard", "server", "stream"].includes(err?.reason)) return err.reason;
  return err instanceof TypeError ? "network" : "other";
}

/** How long a page waits for an aggregate count (topics, parties, stats, tide)
 *  before it renders without it. The counts are read off the live index and a
 *  cold copy can take a minute upstream; the page should not. */
const AGGREGATE_WAIT_MS = 12000;

/** api() with a bounded wait. A timeout rejects with `timedOut: true`, so the
 *  page can say the counts are updating rather than that they failed. */
function aggregateApi(path, { signal, wait = AGGREGATE_WAIT_MS } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, wait);
  const forward = () => controller.abort();
  if (signal?.aborted) forward();
  else signal?.addEventListener("abort", forward, { once: true });
  return api(path, { signal: controller.signal })
    .catch((err) => { throw timedOut ? Object.assign(new Error("Counts are updating"), { timedOut: true }) : err; })
    .finally(() => { clearTimeout(timer); signal?.removeEventListener("abort", forward); });
}

// Mirrors SHORT_TURN_WORDS in src/index.ts: speech turns under this many
// words show their own text, never a machine brief.
const SHORT_TURN_WORDS = 80;
/** A row wants a brief unless it is a speech turn known to be short (fail open). */
function briefWanted(row) {
  const words = row?.word_count;
  return !(row?.kind === "speech" && typeof words === "number" && words > 0 && words < SHORT_TURN_WORDS);
}

/** Read optional machine briefs without ever asking for whole resources. */
async function fetchBriefMap(resources) {
  const validRid = /^[0-9a-f]{32}$/;
  const rids = [...new Set((resources || []).filter(briefWanted).map((r) => r.resource).filter((rid) => validRid.test(rid)))];
  const briefs = {};
  // /api/brief deliberately caps a call at 24. Keep the groups serial so a
  // long topic spine never fans out into dozens of simultaneous KB reads.
  for (let i = 0; i < rids.length; i += 24) {
    const query = new URLSearchParams({ rids: rids.slice(i, i + 24).join(",") });
    try {
      const data = await api(`/api/brief?${query}`);
      if (typeof data.machine_notice === "string" && data.machine_notice) briefNotice = data.machine_notice;
      Object.assign(briefs, data.briefs || {});
    } catch { /* missing briefs leave their passages in place */ }
  }
  return briefs;
}

/* --- streamed asks -----------------------------------------------------------
   POST /api/ask?stream=1 answers as Server-Sent Events (docs/STREAMING.md):
     event: status  {phase, words}                the model is still reading
     event: delta   {text}                        answer text to append
     event: retry   {reason}                      attempt one is withdrawn
     event: done    {answer, citations, sources}  the synchronous payload
     event: error   {error}
   askRecord() reads that stream and resolves with the done payload, so the
   code that runs after an answer is the same whichever path produced it. */

/**
 * Read one streamed ask. Resolves with the `done` payload. A thrown error
 * carries `shown: true` once answer text has reached the handlers, so the
 * caller knows a synchronous fallback would be replacing visible words.
 */
async function readAskStream(body, signal, on) {
  const res = await askFetch("/api/ask?stream=1", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body,
    signal,
  }, on);
  if (!(res.headers.get("content-type") || "").includes("text/event-stream")) {
    // Not a stream (an error, or something between us answered whole): the
    // body is the synchronous payload.
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw askLimitError(res, data);
    return data;
  }
  // The stream is open: the Worker has read the question, checked its cache
  // and put the retrieval in hand. A waiting state moves on to "searching".
  on.open?.();
  let shown = false;
  let final = null;
  const fail = (message) => Object.assign(new Error(message), { shown, reason: "stream" });
  const dispatch = (block) => {
    let event = "message";
    const data = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (!data.length) return;
    let payload;
    try { payload = JSON.parse(data.join("\n")); } catch { return; }
    if (event === "delta") {
      if (typeof payload.text === "string" && payload.text) {
        shown = true;
        on.delta?.(payload.text);
      }
    } else if (event === "retry") {
      shown = false;
      on.retry?.(payload);
    } else if (event === "status") {
      on.status?.(payload);
    } else if (event === "done") {
      final = payload;
    } else if (event === "error") {
      const err = fail(payload.error || "The answer stream failed.");
      // A final error is the Worker's last word on this question: shown or
      // not, the synchronous call would only pay for the same failure again.
      if (payload.final) err.shown = true;
      throw err;
    }
  };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let at;
      while ((at = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        if (block.trim()) dispatch(block);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) dispatch(buffer);
  } catch (err) {
    if (err.name !== "AbortError" && err.shown === undefined) err.shown = shown;
    throw err;
  }
  if (!final) throw fail("The answer stream ended early.");
  return final;
}

/**
 * Ask the record. Streams when it can (the handlers fire as text lands) and
 * resolves with the final {answer, citations, sources}. If the stream fails
 * before any text has been shown, the synchronous call answers instead, with
 * its one silent retry on a blank answer (a reasoning burn). The streamed
 * path retries inside the Worker, so its payload is taken as it comes.
 *
 * `trigger` is how the question came to be asked, for analytics only: submit
 * (the box), link (an /ask?q= address or in-page link), direct (a cold /ask?q=
 * address the reader then pressed Ask on), home (the home page's
 * box or sample questions), chip (a suggested start), builder, followup, page (a prompt on a record page), retry or filter.
 * Every Ask event carries it with `interacted`, whether the reader had touched
 * the page when the question started; the outcome events add `engaged`,
 * whether they had by the time it ended.
 */
async function askRecord(body, signal, on = {}, trigger = "submit") {
  const started = performance.now();
  const from_section = location.pathname.split("/")[1] || "home";
  const interacted = pageInteracted;
  const since = () => Math.round(performance.now() - started);
  // A direct chat visit has no reason to load the record-page helpers.
  const pageType = growthModules?.askPageType(location.href) || (from_section === "chat" ? "chat" : "ask");
  trackOutcome("opax_ask_started", { from_section, page_type: pageType, trigger, interacted });
  const handlers = {
    ...on,
    checkShown: (check) => trackOutcome("opax_ask_check_shown", { from_section, trigger, interacted, ...check }),
    checkPassed: (check) => trackOutcome("opax_ask_check_passed", { from_section, trigger, interacted, ...check }),
  };
  try {
    const data = await askRecordRequest(body, signal, handlers);
    trackOutcome("opax_ask_completed", { from_section, trigger, interacted, engaged: pageInteracted, duration_ms: since(), source_count: data.sources?.length || 0, has_answer: !!data.answer?.trim(), is_overview_intent: data.is_overview_intent === true });
    return data;
  } catch (err) {
    trackOutcome("opax_ask_failed", {
      from_section, trigger, interacted, engaged: pageInteracted, duration_ms: since(), cancelled: err.name === "AbortError", reason: askFailureReason(err),
      ...(typeof err.challenged === "boolean" ? { challenged: err.challenged } : {}),
    });
    throw err;
  }
}

async function askRecordRequest(body, signal, on = {}) {
  try {
    return await readAskStream(body, signal, on);
  } catch (err) {
    // A failed check is not run again here: askFetch has already given a refused token its fresh check.
    if (err.name === "AbortError" || err.shown || err.reason === "check") throw err;
  }
  const once = async () => {
    const res = await askFetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body, signal }, on);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw askLimitError(res, data);
    return data;
  };
  let data = await once();
  if (!(data.answer || "").trim()) data = await once();
  return data;
}

/**
 * The tail of a half-arrived answer can mislead the parser: an unclosed **
 * shows as literal asterisks, and a lone marker on the last line ("#", "*",
 * "|") is a heading, bullet or table row still on its way. Show the bold
 * text plain until its partner arrives and hold the marker-only line back.
 */
function streamSafeText(text) {
  let t = text;
  if ((t.match(/\*\*/g) || []).length % 2) {
    const at = t.lastIndexOf("**");
    t = t.slice(0, at) + t.slice(at + 2);
  }
  return t.replace(/\n[ \t]*[#*\-+>|]{1,3}[ \t]*$/, "");
}

/**
 * Progressive rendering for a streamed answer. Fragments accumulate and the
 * whole text re-parses through renderAnswer at most every 120ms, so headings,
 * lists and tables take shape as they land. Blocks that were not there at
 * the previous paint fade in (.stream-in; the stylesheet drops the motion
 * under prefers-reduced-motion). `alive` says whether this render still owns
 * the container: a superseded question must never paint late.
 */
function streamRenderer(container, alive) {
  let text = "";
  let timer = 0;
  let painted = 0; // when the last paint happened
  let blocks = 0;  // top-level blocks at the last paint
  const paint = () => {
    timer = 0;
    if (alive && !alive()) return;
    renderAnswer(container, streamSafeText(text));
    const kids = container.children;
    for (let i = blocks; i < kids.length; i++) kids[i].classList.add("stream-in");
    blocks = kids.length;
    painted = Date.now();
  };
  const stop = () => { if (timer) { clearTimeout(timer); timer = 0; } };
  return {
    push(fragment) {
      text += fragment;
      if (!timer) timer = setTimeout(paint, Math.max(0, 120 - (Date.now() - painted)));
    },
    reset() { stop(); text = ""; blocks = 0; container.replaceChildren(); },
    stop,
  };
}

/**
 * Replay a finished answer through the streaming painter, so an answer served
 * from cache arrives the way a freshly written one does. It is the same
 * machinery, fed on a timer: the text goes in as a fixed number of slices cut
 * on whitespace, and the painter already coalesces to one parse every 120ms,
 * so a long answer costs no more paints than a short one. Readers who ask for
 * less motion get the finished text at once.
 */
function replayAnswer(container, text, alive) {
  const body = String(text || "");
  if (!body || !matchMedia("(prefers-reduced-motion: no-preference)").matches) {
    renderAnswer(container, body);
    return;
  }
  const SLICES = 16, TOTAL_MS = 850;
  const cuts = [];
  for (let i = 1; i <= SLICES; i++) {
    const at = Math.round((body.length * i) / SLICES);
    const ws = i === SLICES ? body.length : body.indexOf(" ", at);
    const cut = ws === -1 ? body.length : ws;
    if (cut > (cuts[cuts.length - 1] ?? 0)) cuts.push(cut);
  }
  const live = streamRenderer(container, alive);
  let n = 0, from = 0;
  const step = () => {
    if (alive && !alive()) { live.stop(); return; }
    const to = cuts[n++];
    live.push(body.slice(from, to));
    from = to;
    if (n < cuts.length) { setTimeout(step, TOTAL_MS / cuts.length); return; }
    // The painter trims trailing half-written markdown as it goes. If that
    // trimming would change the finished text, repaint it exactly once done.
    if (streamSafeText(body) !== body) {
      setTimeout(() => { if (!alive || alive()) renderAnswer(container, body); }, 160);
    }
  };
  step();
}

function setStatus(el, message, isError = false) {
  el.textContent = message || "";
  el.classList.toggle("error", isError);
  el.classList.remove("visually-hidden");
}

function download(filename, mime, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Copy a link and say so: the label (a button's text span, so its icon stays,
 *  or a text-only button) reads "Copied" and nothing more, then reverts. The
 *  button holds its resting width and height meanwhile, so the shorter word
 *  moves nothing, and a polite live region announces "Copied". A second press
 *  while it shows restarts the moment instead of taking "Copied" for the label. */
async function copyText(text, label) {
  countCopiedLink(text);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    window.prompt("Copy this link:", text);
    return;
  }
  if (label) showCopied(label);
}

/** A copied link is counted with the sort of record it points to, never the
 *  link. Only an OPAX link counts: an https://opax.com.au address or a
 *  root-relative OPAX path. Any other text copied is not a shared link. */
function countCopiedLink(text) {
  if (!isOpaxLink(text)) return;
  trackOutcome("opax_share", { kind: "copy_link", record_type: shareRecordType(text) });
}

function isOpaxLink(text) {
  if (typeof text !== "string" || /\s/.test(text)) return false;
  if (/^\/(?![/\\])/.test(text)) return true;
  try {
    const url = new URL(text);
    return url.protocol === "https:" && url.host === "opax.com.au";
  } catch { return false; }
}

/** The coarse sort of record a copied OPAX link points to: person, party, bill,
 *  electorate, doc, money or other. Never which one. */
function shareRecordType(text) {
  let path;
  try { path = new URL(text, "https://opax.com.au").pathname; } catch { return "other"; }
  const [first, second] = path.split("/").filter(Boolean);
  if (first === "subject") {
    if (second === "person" || second === "party" || second === "electorate") return second;
    if (["donor", "supplier", "recipient", "agency"].includes(second)) return "money";
    return "other";
  }
  if (first === "bill") return "bill";
  if (first === "doc") return "doc";
  if (first === "money") return "money";
  return "other";
}

const COPIED = "Copied";
const COPIED_MS = 1600;
function showCopied(label) {
  const button = label.closest("button, a") || label;
  if (!copiedState.has(label)) {
    const box = button.getBoundingClientRect();
    copiedState.set(label, {
      text: label.textContent,
      style: button.getAttribute("style"),
    });
    // Its resting border box, pinned in every layout it sits in: a flex row
    // that sizes by basis and min-content (the document foot at 390) would
    // otherwise shrink it to the shorter word.
    if (box.width && box.height) {
      const w = `${box.width}px`, h = `${box.height}px`;
      for (const [p, v] of [["box-sizing", "border-box"], ["width", w], ["min-width", w], ["max-width", w], ["flex", `0 0 ${w}`],
        ["height", h], ["min-height", h], ["max-height", h]]) button.style.setProperty(p, v);
    }
  }
  const state = copiedState.get(label);
  label.textContent = COPIED;
  clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    label.textContent = state.text;
    if (state.style === null) button.removeAttribute("style"); else button.setAttribute("style", state.style);
    copiedState.delete(label);
    if (copyStatus().textContent === COPIED) copyStatus().textContent = "";
  }, COPIED_MS);
  // Emptied first, so a second copy is announced again.
  const status = copyStatus();
  status.textContent = "";
  setTimeout(() => { status.textContent = COPIED; }, 50);
}
const copiedState = new WeakMap();
function copyStatus() {
  let status = document.getElementById("copy-status");
  if (!status) {
    status = Object.assign(document.createElement("p"), { id: "copy-status", className: "visually-hidden" });
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    document.body.appendChild(status);
  }
  return status;
}

function corpusVersion() {
  return corpusManifest?.version || "unversioned";
}

// --- citation / export formats ---------------------------------------------

function splitName(full) {
  const parts = String(full || "").trim().split(/\s+/);
  if (parts.length < 2) return { family: full || "", given: "" };
  return { family: parts[parts.length - 1], given: parts.slice(0, -1).join(" ") };
}

// Canonical origin for citation permalinks and copied links. Deliberate for
// BibTeX/RIS (footnotes must survive a staging deploy), single-sourced here.
const SITE_ORIGIN = "https://opax.com.au";

// Shared and cited links take the PATH form (https://opax.com.au/doc/speech-1):
// the Worker serves those paths with per-page titles and previews, and the app
// routes on them (docs/SEO.md). pathFor() accepts either form, so a caller
// passing the older "#/..." shape still gets a clean permalink.
function siteUrl(target) {
  return `${SITE_ORIGIN}${pathFor(target)}`;
}

// The route builders — askHash, moneyHash, subjectHash, directoryHash,
// searchHash — return the ROOT-RELATIVE PATH of a route ("/ask?q=…"), which is
// what an href, a pushState and a permalink all want. They kept their names
// through the move off the hash router: renaming them would have churned a
// hundred call sites for nothing.
function askHash(q, kind) {
  const scope = kind && kind !== "all" ? `&kind=${encodeURIComponent(kind)}` : "";
  return `/ask?q=${encodeURIComponent(q)}${scope}`;
}

function askKind() {
  return $("ask-wide")?.checked ? "all" : "speech";
}

function askFilters() {
  const val = (id) => $(id)?.value?.trim() || "";
  let from = val("a-from"), to = val("a-to");
  if (Number(from) > Number(to)) [from, to] = [to, from]; // sliders may cross
  // The full range means "no year filter".
  if (from === "1993" && to === "2026") { from = ""; to = ""; }
  return {
    speaker: val("a-speaker"), party: val("a-party"), state: val("a-state"),
    topic: val("a-topic"),
    from, to,
  };
}

function updateAskYearsLabel() {
  const lab = $("a-years-label");
  if (!lab) return;
  let a = Number($("a-from").value), b = Number($("a-to").value);
  if (a > b) [a, b] = [b, a];
  lab.textContent = `${a}–${b}`;
}

{
  const btn = $("ask-options-btn");
  const pop = $("ask-options-pop");
  btn?.addEventListener("click", () => {
    pop.hidden = !pop.hidden;
    btn.setAttribute("aria-expanded", String(!pop.hidden));
  });
  document.addEventListener("pointerdown", (e) => {
    if (!pop || pop.hidden) return;
    if (!pop.contains(e.target) && !btn.contains(e.target)) {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pop && !pop.hidden) {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      btn.focus();
    }
  });
  $("a-from")?.addEventListener("input", updateAskYearsLabel);
  $("a-to")?.addEventListener("input", updateAskYearsLabel);
  // Chips and popover in step both ways: a control changing re-draws the chips
  // and, once a question is on the page, asks it again under the new filters.
  // Range inputs fire `change` on release, so dragging a year is one ask.
  for (const id of ["a-speaker", "a-party", "a-state", "a-topic", "a-from", "a-to", "ask-wide"]) {
    $(id)?.addEventListener("change", askFiltersChanged);
  }
}

function askFilterSummary(f) {
  const bits = [];
  if (f.speaker) bits.push(f.speaker);
  if (f.party) bits.push(f.party);
  if (f.state) bits.push(STATE_NAMES[f.state] || f.state);
  if (f.topic) bits.push(TOPICS[f.topic] || f.topic);
  if (f.from || f.to) bits.push(`${f.from || "…"}–${f.to || "…"}`);
  return bits.join(" · ");
}

function searchResultHref(row) {
  if (row.kind === "donor" && !row.href) return safeUrl(row.url) || "/money/receipts";
  if (row.href?.startsWith("/") && !row.href.startsWith("//")) return row.href;
  return safeUrl(row.href) || `/doc/${encodeURIComponent(row.slug)}`;
}
function searchResultUrl(row) {
  const target = searchResultHref(row);
  return target.startsWith("/") ? siteUrl(target) : target;
}

function opaxUrl(slug) {
  return siteUrl(`/doc/${slug}`);
}

function bibtexFor(s, key = s.slug) {
  const { family, given } = splitName(s.speaker);
  const year = (s.date || "").slice(0, 4);
  const month = Number((s.date || "").slice(5, 7)) || "";
  const official = s.sourceUrl ?? s.url;
  const note = s.citationNote ?? (official ? "Official record: " + official : "");
  const fields = [
    s.speaker ? `  author = {${family}, ${given}}` : null,
    `  title = {${(s.title || s.slug || key).replace(/[{}]/g, "")}}`,
    year ? `  year = {${year}}` : null,
    month ? `  month = {${month}}` : null,
    `  howpublished = {${s.citationType || "Public record"}, via OPAX corpus v${corpusVersion()}}`,
    `  url = {${searchResultUrl(s)}}`,
    `  urldate = {${localISODate()}}`,
    note ? "  note = {" + note + "}" : null,
  ].filter(Boolean);
  return `@misc{opax-${key},\n${fields.join(",\n")}\n}`;
}

function risFor(s) {
  const { family, given } = splitName(s.speaker);
  const lines = ["TY  - " + (s.risType || "GOVDOC")];
  if (s.citationType) lines.push("M3  - " + s.citationType);
  if (s.speaker) lines.push(`AU  - ${family}, ${given}`);
  lines.push(`TI  - ${s.title || s.slug || s.resource || "OPAX record"}`);
  if (s.date) lines.push(`PY  - ${s.date.slice(0, 4)}`, `DA  - ${s.date.slice(0, 10).replace(/-/g, "/")}`);
  lines.push(`UR  - ${searchResultUrl(s)}`);
  const official = s.sourceUrl ?? s.url;
  const note = s.citationNote ?? (official ? "official record: " + official : "");
  lines.push(`N1  - Via OPAX corpus v${corpusVersion()}${note ? "; " + note : ""}`);
  lines.push("ER  - ");
  return lines.join("\n");
}

function csvCell(v) {
  let s = String(v ?? "");
  // Neutralise spreadsheet formula injection from corpus-derived text.
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportHeader(context) {
  const now = new Date().toISOString();
  return [
    `# OPAX export: ${now}`,
    `# corpus version: ${corpusVersion()}`,
    ...context,
    `# Searches are reproducible given query, filters and corpus version.`,
    `# Generated answers are not reproducible; cite documents, not answer text.`,
  ].join("\n");
}

function sourcesCSV(rows, context) {
  // machine_written: true where the row's snippet is a bill's summary sentences, which a model wrote (the row's
  // `machine` flag); false where it is text from the record.
  const head = "slug,kind,title,speaker,party,state,date,score,snippet,opax_url,source_url,excerpt_label,machine_written";
  const body = rows.map((r) =>
    [r.slug, r.kind || (r.slug || "").split("-")[0], r.title, r.speaker, r.party, r.state, r.date,
      r.score ?? "", (r.snippet || "").slice(0, 300), searchResultUrl(r), r.sourceUrl ?? r.url ?? "", r.excerpt_label || "", r.machine === true ? "true" : "false"].map(csvCell).join(",")
  );
  return `${exportHeader(context)}\n${head}\n${body.join("\n")}\n`;
}

// The page a citation opens can be OPAX's explanation of a record. Only a
// separate publisher link should be described as the official source.
function publisherUrl(row) {
  // Ask can set sourceUrl explicitly (including an intentional empty string).
  // Search carries source_url separately from its link to the OPAX record.
  const href = safeUrl(row.sourceUrl ?? row.source_url ?? row.citation?.url ?? row.url);
  if (!href) return "";
  try {
    const url = new URL(href);
    if (url.username || url.password || /(^|\.)opax\.com\.au\.?$/i.test(url.hostname)) return "";
    return href;
  } catch { return ""; }
}

function exportReference(row) {
  const sourceUrl = publisherUrl(row);
  const qualification = row.machine === true ? row.excerpt_label || "Machine-written summary" : "";
  const citationNote = [qualification, row.citationNote ?? (sourceUrl ? `Source: ${sourceUrl}` : "")].filter(Boolean).join(". ");
  return { ...row, sourceUrl, citationNote };
}

/** Write the rows out in one of the three formats the export menus offer. */
function exportSources(format, rows, context, baseName) {
  if (!rows.length) return;
  const choice = format === "bib" ? "bibtex" : String(format || "").trim().toLowerCase();
  if (!["csv", "bibtex", "ris"].includes(choice)) return;
  rows = rows.map(exportReference);
  trackOutcome("opax_export", { format: choice, row_count: rows.length });
  if (choice === "csv") {
    download(`${baseName}.csv`, "text/csv;charset=utf-8", sourcesCSV(rows, context));
  } else if (choice === "bibtex") {
    // Some research facts have no slug, and different extracts can share one.
    // Keep their keys distinct without changing the record URLs.
    const keys = new Set();
    const entries = rows.map((row, i) => {
      const base = String(row.slug || row.resource || "").replace(/[^a-z0-9_.:-]+/gi, "-") || `source-${i + 1}`;
      let key = base;
      for (let n = 2; keys.has(key); n++) key = `${base}-${n}`;
      keys.add(key);
      return bibtexFor(row, key);
    });
    const txt = `% ${exportHeader(context).replace(/\n/g, "\n% ")}\n\n` +
      entries.join("\n\n") + "\n";
    download(`${baseName}.bib`, "application/x-bibtex;charset=utf-8", txt);
  } else if (choice === "ris") {
    const txt = rows.map(risFor).join("\n") + "\n";
    download(`${baseName}.ris`, "application/x-research-info-systems;charset=utf-8", txt);
  }
}

/**
 * A small format menu (CSV / BibTeX / RIS) on a trigger button: the search
 * page's sort-menu idiom with plain menu items instead of radios. Opens on
 * click or the arrow keys, walks with the arrows, closes on Escape, Tab or a
 * click outside, and hands the chosen `data-format` to `onChoose`.
 */
function mountExportMenu(root, onChoose) {
  if (!root) return null;
  const trigger = root.querySelector('[aria-haspopup]');
  const menu = root.querySelector('[role="menu"]');
  const options = [...menu.querySelectorAll('[role="menuitem"]')];
  function close(restoreFocus = false) {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  }
  function open(last = false) {
    menu.hidden = false;
    const box = trigger.getBoundingClientRect();
    const below = document.documentElement.clientHeight - box.bottom;
    const above = box.top;
    const upward = below < 260 && above > below;
    menu.classList.toggle('opens-up', upward);
    const alignLeft = box.right < menu.getBoundingClientRect().width + 16;
    menu.style.left = alignLeft ? '0' : '';
    menu.style.right = alignLeft ? 'auto' : '';
    trigger.setAttribute('aria-expanded', 'true');
    (last ? options.at(-1) : options[0]).focus();
  }
  trigger.addEventListener('click', () => menu.hidden ? open() : close());
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); open(event.key === 'ArrowUp'); }
  });
  for (const option of options) option.addEventListener('click', () => {
    close();
    trigger.focus();
    onChoose(option.dataset.format);
  });
  menu.addEventListener('keydown', event => {
    const index = options.indexOf(document.activeElement);
    let next;
    if (event.key === 'ArrowDown') next = (index + 1) % options.length;
    if (event.key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = options.length - 1;
    if (next !== undefined) { event.preventDefault(); options[next].focus(); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    if (event.key === 'Tab') close(true);
  });
  const outside = event => { if (!root.contains(event.target)) close(); };
  document.addEventListener('pointerdown', outside);
  root.addEventListener('focusout', event => { if (!root.contains(event.relatedTarget)) close(); });
  return { close, destroy() { close(); document.removeEventListener('pointerdown', outside); } };
}

// --- panels & routing -------------------------------------------------------

/* A reader who lands on a box they came to type in should already hold the
   caret. Guarded three ways: never when the box already holds a query (paging
   back to results must not steal focus), never without a fine pointer (on a
   phone the keyboard would cover the page they came to read), and never with a
   scroll, so the caret does not drag the view. */
function focusEntry(id) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const el = $(id);
  if (!el || el.value.trim()) return;
  el.focus({ preventScroll: true });
}

/** The keys a reader typed on the Ask hero before the box was drawn
 *  (spa-entry.js keeps them), put into the box; an Enter among them asks once
 *  route() has finished drawing the page. False when nothing was typed. */
function takeEarlyAsk() {
  const early = window.OpaxEarlyAsk?.();
  const field = $("ask-input");
  const text = early?.text.trimStart() || "";
  if (!text.trim() || field.value.trim()) return false;
  setQueryValue("ask-input", text);
  field.focus({ preventScroll: true });
  field.setSelectionRange(text.length, text.length);
  if (early.enter) setTimeout(() => $("ask-form").requestSubmit(), 0);
  return true;
}

function showPanel(name) {
  if (name !== 'bill') { destroyBillText(); billView = null; }
  if (name !== "money-records") { moneyRecordsGeneration++; moneyRecordsHandle?.destroy(); moneyRecordsHandle = null; }
  for (const nav of document.querySelectorAll('[data-money-navigation]')) nav.innerHTML = OpaxNavigation.moneyNav(location.pathname, new URLSearchParams(location.search).get('jur'));

  if (name !== "discover") { destroyDiscoveryMap(); destroyContractsTable(); }
  if (name !== "money") {
    moneyJourneys?.destroy(); moneyJourneys = null;
    moneyMapSetup?.abort(); moneyMapSetup = null;
    moneyMapLoading = null; moneyMapGeneration += 1;
    moneyMapHandle?.setPaused(true);
  } else moneyMapHandle?.setPaused(false);
  for (const p of PANELS) $(`panel-${p}`).hidden = p !== name;
  if (name === "search") foldHero(false);
  document.documentElement.dataset.panel = name; // lets the stylesheet know the page (the chat drops the footer)
  // The conversation is a panel like any other, but it is also the docked
  // assistant: the loop above just hid it, so the dock puts it back.
  syncAssistant(name);
  // On a phone the Money tabs scroll sideways: bring the open one into view.
  OpaxNavigation.revealCurrentTab($(`panel-${name}`)?.querySelector(".money-area-nav"));
  document.querySelector("main").classList.toggle("compact", name !== "ask");
  const statsLink = document.querySelector(".masthead-link");
  if (statsLink) {
    if (name === "stats") statsLink.setAttribute("aria-current", "true");
    else statsLink.removeAttribute("aria-current");
  }
}

const TITLES = {
  ask: "Ask & search the record · OPAX",
  chat: "Keep asking · OPAX",
  search: "Search Australian public records · OPAX",
  discover: "Government contracts · OPAX",
  money: "Political receipts & public money map · OPAX",
  connections: "Programs & places · OPAX",
  reports: "Reports · OPAX",
  doc: "From the record · OPAX",
  subject: "OPAX encyclopedia",
  declared: "Declared interests · OPAX",
  explore: "Interactive tools · OPAX",
  about: "About OPAX",
  methods: "Methods & how to cite · OPAX",
  stats: "Sources & coverage · OPAX",
  expenses: "Expense definitions · OPAX",
  privacy: "Privacy · OPAX",
  support: "Support · OPAX",
  terms: "Terms of use · OPAX",
  security: "Security · OPAX",
  bill: "Bill · OPAX",
  bills: "Federal bills: votes, speeches & summaries · OPAX",
};

// --- discovery: choose an agency, see where the recorded money goes ----------
const DISCOVERY_CATEGORIES = {
  procurement_concentration: "Government contracts",
  recipient_concentration: "Party funding",
  donor_contract_overlap: "Companies in both",
};
const DISCOVERY_DEFAULT = "procurement_concentration";
let contractsTableHandle = null;
let contractsTableGeneration = 0;
let contractsTableController = null;
function destroyContractsTable() {
  contractsTableGeneration++;
  contractsTableController?.abort(); contractsTableController = null;
  contractsTableHandle?.destroy(); contractsTableHandle = null;
}
let discoveryData = null;
let discoveryRequest = null;
let discoveryRenderId = 0;
let discoverySelected = null;
let discoveryVisible = 8;
let discoveryMapHandle = null;
let discoveryMapObserver = null;
let discoveryMapGeneration = 0;

function discoveryMoney(value) {
  const n = Number(value);
  return Number.isFinite(n) ? fmtMoney(n) : "Unavailable";
}
function discoveryPercent(value) {
  return `${Number(value).toLocaleString("en-AU", { maximumFractionDigits: 1 })}%`;
}
function discoveryValue(signal, label) {
  return Number(signal.metrics?.find((metric) => metric.label === label)?.value || 0);
}
function discoveryCategory() {
  return $("discover-categories").value || DISCOVERY_DEFAULT;
}
function discoveryName(signal) {
  return signal.chart?.group_label || signal.entity;
}
function discoveryShare(signal) {
  return Number(signal.chart?.participants?.[0]?.share || 0);
}
function discoveryTotal(signal) {
  return Number(signal.chart?.group_total || discoveryValue(signal, "Recorded contract value"));
}
function discoveryBarWidth(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}
function destroyDiscoveryMap() {
  discoveryMapGeneration++;
  discoveryMapObserver?.disconnect();
  discoveryMapObserver = null;
  discoveryMapHandle?.destroy();
  discoveryMapHandle = null;
}
function discoveryUrl() {
  const params = new URLSearchParams(location.search);
  for (const key of ["category", "q", "sort", "item"]) params.delete(key);
  const category = discoveryCategory();
  if (category !== DISCOVERY_DEFAULT) params.set("category", category);
  const q = $("discover-query").value.trim();
  if (q) params.set("q", q);
  if ($("discover-sort").value === "share") params.set("sort", "share");
  if (discoverySelected) params.set("item", discoverySelected);
  return `/money/contracts${params.size ? `?${params}` : ""}`;
}
function discoveryEvidenceHTML(signal) {
  return `<details class="discovery-evidence"><summary>See the records</summary>
    <p>Examples behind this comparison. Links open the source register.</p>
    <ul>${(signal.evidence || []).map((evidence) => {
      const url = safeUrl(evidence.url);
      return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(evidence.label)}<span class="visually-hidden"> (opens in a new tab)</span></a>` : esc(evidence.label)}</li>`;
    }).join("")}</ul><p>${esc(signal.summary)}</p>
    <ul>${(signal.caveats || []).map((text) => `<li>${esc(text)}</li>`).join("")}</ul>
  </details>`;
}
function discoveryChartHTML(chart) {
  const rows = [...chart.participants];
  if (chart.other_total > 0) rows.push({ name: `Other ${chart.other_count.toLocaleString("en-AU")} ${chart.participant_label === "supplier" ? "suppliers" : "contributors"}`, value: chart.other_total, share: chart.other_share, other: true });
  return `<div class="discovery-chart" role="group" aria-label="Share of recorded value">
    ${rows.map((row, index) => `<div class="discovery-chart-row${index === 0 ? " is-leader" : ""}${row.other ? " is-other" : ""}">
      <div class="discovery-chart-label"><span>${chart.participant_label === "supplier" && !row.other ? `<a href="/subject/supplier?q=${encodeURIComponent(row.name)}">${esc(row.name)}</a>` : esc(row.name)}</span><span><strong>${esc(discoveryMoney(row.value))}</strong> <span class="discovery-chart-share">${esc(discoveryPercent(row.share))}</span></span></div>
      <div class="discovery-track" aria-hidden="true"><span style="width:${discoveryBarWidth(row.share)}%"></span></div>
    </div>`).join("")}</div>`;
}
// These charts use a separate snapshot and selection rules (parli/analysis/discovery.py).
// The register above has its own dates, filters and row count.
function discoveryScope(coverage, category) {
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString("en-AU") + " " : "";
  const contracts = count(coverage.contracts) + "contracts";
  const receipts = count(coverage.donations) + "federal party receipts";
  const independent = "Filters in the table above do not apply here.";
  if (category === "donor_contract_overlap") {
    return `We matched names across a separate sample of ${contracts} and ${receipts}. A shared name alone does not establish influence. ${independent}`;
  }
  const parties = category === "recipient_concentration";
  return `This separate sample covers ${parties ? receipts : contracts}. Each ${parties ? "party" : "agency"} shown has at least two ${parties ? "receipts" : "contracts"} above $0, with one ${parties ? "contributor" : "supplier"} accounting for at least 25% of the value. ${independent}`;
}
function discoveryDetailHTML(signal) {
  const chart = signal.chart;
  const contracts = signal.category === DISCOVERY_DEFAULT;
  let main;
  if (chart) {
    const lead = chart.participants[0];
    const years = chart.period?.from && chart.period?.to
      ? chart.period.kind === "financial_year" ? `FY ${chart.period.from} to ${chart.period.to}` : `Contract start years ${String(chart.period.from).slice(0, 4)}–${String(chart.period.to).slice(0, 4)}` : "All available years";
    const missingDates = Number(chart.period?.undated_records || 0) + Number(chart.period?.invalid_date_records || 0);
    main = `<h2 id="discover-detail-title" tabindex="-1">${esc(chart.group_label)}</h2>
      <p class="discovery-takeaway"><strong>${esc(discoveryPercent(lead.share))}</strong> ${contracts ? "of contract value in this sample went to" : "of receipts in this sample came from"} <b>${esc(lead.name)}</b>.</p>
      <div class="discovery-chart-heading"><h3>${contracts ? "Who got the contracts?" : "Where did the funding come from?"}</h3><span>${esc(discoveryMoney(chart.group_total))} in sample</span></div>
      ${discoveryChartHTML(chart)}
      <p class="discovery-chart-note">${chart.record_count.toLocaleString("en-AU")} ${contracts ? "contracts" : "receipts"} · ${esc(years)}. ${contracts ? "Recorded contract values, not the agency’s whole budget." : "Party receipts include more than gifts."}${missingDates ? ` ${missingDates.toLocaleString("en-AU")} records have no valid date.` : ""}</p>`;
  } else {
    main = `<h2 id="discover-detail-title" tabindex="-1">${esc(signal.entity)}</h2>
      <p class="discovery-takeaway">This name appears in both samples.</p>
      <div class="discovery-flows" role="group" aria-label="Separate recorded money flows">
        <div><span>Party receipts</span><strong>${esc(discoveryMoney(discoveryValue(signal, "Recorded party receipts")))}</strong><small>${discoveryValue(signal, "Party receipt records").toLocaleString("en-AU")} records</small></div>
        <span class="discovery-flow-join" aria-hidden="true">&amp;</span>
        <div><span>Government contracts</span><strong>${esc(discoveryMoney(discoveryValue(signal, "Recorded contract value")))}</strong><small>${discoveryValue(signal, "Contract records").toLocaleString("en-AU")} records</small></div>
      </div><p class="discovery-chart-note">Different money flows and reporting periods. A shared name doesn’t show that one led to the other.</p>`;
  }
  return `<article class="discovery-detail-card">${main}
    <div class="discovery-actions">${signal.category !== "recipient_concentration" ? `<a href="/subject/supplier?q=${encodeURIComponent(signal.entity)}">Explore supplier profile</a>` : ""}<a href="/ask?view=search&kind=speech&q=${encodeURIComponent(signal.entity)}">Find mentions in parliament</a>${!contracts ? '<button type="button" id="discover-map-toggle" aria-expanded="false" aria-controls="discover-map-area">Explore connections on the money map</button>' : ""}</div>
    ${!contracts ? '<div id="discover-map-area" hidden><p class="discovery-chart-note">Political funding connections from the money map. Its coverage differs from this comparison.</p><div id="discover-map-root" class="discovery-map"></div><a href="/money">Open the full money map</a></div>' : ""}
    ${discoveryEvidenceHTML(signal)}</article>`;
}
async function mountDiscoveryMap(signal) {
  const area = $("discover-map-area");
  const button = $("discover-map-toggle");
  if (!area.hidden) { area.hidden = true; button.setAttribute("aria-expanded", "false"); destroyDiscoveryMap(); return; }
  area.hidden = false;
  button.setAttribute("aria-expanded", "true");
  const root = $("discover-map-root");
  destroyDiscoveryMap();
  const generation = discoveryMapGeneration;
  const current = () => generation === discoveryMapGeneration && root.isConnected && document.documentElement.dataset.panel === "discover";
  root.innerHTML = '<p role="status">Opening the money map…</p>';
  try {
    const data = await loadMoneyFile('federal');
    if (!current()) return;
    const donor = data?.nodes?.find((node) => node.kind === "donor" && node.label.trim().toLocaleLowerCase() === signal.entity.trim().toLocaleLowerCase());
    if (!donor) { root.innerHTML = '<p class="status">This organisation isn’t in the money map’s selected donor set. You can still search its name in the record.</p>'; return; }
    const { mountMoneyMap } = await import("/money-map.js?v=522ac1e9d7");
    if (!current()) return;
    root.textContent = "";
    const handle = await mountMoneyMap(root, "/graph/money.json", { focus: donor.id, chrome: "mini", reveal: true, openCard: false,
      askUrl: (industry) => askHash(`What has parliament said about ${industryLabel(industry)}?`) });
    if (!current()) { handle.destroy(); return; }
    discoveryMapHandle = handle;
    if ("IntersectionObserver" in window) {
      discoveryMapObserver = new IntersectionObserver((entries) => handle.setPaused(!entries[entries.length - 1].isIntersecting));
      discoveryMapObserver.observe(root);
    }
  } catch {
    if (current()) root.innerHTML = '<p class="status">The map couldn’t open here. Try the full money map below.</p>';
  }
}
function selectDiscovery(signal, focus = false) {
  destroyDiscoveryMap();
  discoverySelected = signal.id;
  for (const button of $("discover-results").querySelectorAll("[data-discovery-id]")) button.setAttribute("aria-pressed", String(button.dataset.discoveryId === signal.id));
  $("discover-detail").innerHTML = discoveryDetailHTML(signal);
  $("discover-map-toggle")?.addEventListener("click", () => mountDiscoveryMap(signal));
  replaceRoute(discoveryUrl());
  if (focus) {
    const title = $("discover-detail-title");
    title?.focus({ preventScroll: true });
    if (matchMedia("(max-width: 700px)").matches) title?.scrollIntoView({ block: "start", behavior: "instant" });
  }
}
function filterDiscoveries() {
  if (!discoveryData) return;
  destroyDiscoveryMap();
  const category = discoveryCategory();
  const query = $("discover-query").value.trim().toLocaleLowerCase();
  const signals = discoveryData.signals.filter((signal) => signal.category === category &&
    (!query || `${signal.entity} ${discoveryName(signal)}`.toLocaleLowerCase().includes(query)));
  signals.sort((a, b) => ($("discover-sort").value === "share" ? discoveryShare(b) - discoveryShare(a) : discoveryTotal(b) - discoveryTotal(a)) || discoveryName(a).localeCompare(discoveryName(b)));
  $("discover-count").textContent = `${signals.length} ${category === DISCOVERY_DEFAULT ? "agencies" : category === "recipient_concentration" ? "parties" : "companies"}`;
  $("discover-sort").disabled = category === "donor_contract_overlap";
  const selected = signals.find((signal) => signal.id === discoverySelected) || signals[0];
  if (selected) discoveryVisible = Math.max(discoveryVisible, signals.indexOf(selected) + 1);
  $("discover-results").innerHTML = signals.length ? signals.slice(0, discoveryVisible).map((signal) => `<button type="button" class="discovery-choice" data-discovery-id="${esc(signal.id)}" aria-pressed="${signal.id === selected?.id}" aria-controls="discover-detail">
    <span class="discovery-choice-name">${esc(discoveryName(signal))}</span>
    <span class="discovery-choice-measure">${signal.chart ? `<span class="discovery-mini-track" aria-hidden="true"><i style="width:${discoveryBarWidth(discoveryShare(signal))}%"></i></span><strong>${esc(discoveryPercent(discoveryShare(signal)))}</strong>` : `<span>${esc(discoveryMoney(discoveryTotal(signal)))} in contracts</span>`}</span>
  </button>`).join("") + (signals.length > discoveryVisible ? '<button type="button" id="discover-more" class="discovery-more">Show more</button>' : "") : '<div class="discovery-empty"><p>No matches. Try another name.</p><button type="button" id="discover-clear">Clear search</button></div>';
  $("discover-list-note").textContent = category === "donor_contract_overlap" ? "Companies found in both datasets." : `Bars show the biggest ${category === DISCOVERY_DEFAULT ? "supplier’s" : "contributor’s"} share.`;
  $("discover-more")?.addEventListener("click", () => { const firstNew = discoveryVisible; discoveryVisible += 8; filterDiscoveries(); $("discover-results").querySelectorAll("[data-discovery-id]")[firstNew]?.focus(); });
  $("discover-clear")?.addEventListener("click", () => { $("discover-query").value = ""; filterDiscoveries(); replaceRoute(discoveryUrl()); });
  if (selected) selectDiscovery(selected);
  else { discoverySelected = null; $("discover-detail").innerHTML = '<p class="discovery-detail-empty">Choose another name to see the comparison.</p>'; }
}
async function renderDiscoveryPage(params, manageFocus) {
  const renderId = ++discoveryRenderId;
  destroyContractsTable();
  const tableGeneration = contractsTableGeneration;
  const tableController = contractsTableController = new AbortController();
  const slot = $("contracts-hub-table");
  slot.innerHTML = '<p role="status">Loading contracts…</p>';
  const seedNode = document.querySelector('#prerender [data-contracts-seed]');
  const seed = seedNode ? JSON.parse(seedNode.textContent) : null;
  import('/contracts-table.js?v=e7d0babae2').then(async ({mountContractsTable}) => {
    if (tableGeneration !== contractsTableGeneration) return;
    const handle = await mountContractsTable(slot, {seed: seed?.supplierId === null ? seed : undefined, signal: tableController.signal});
    if (tableGeneration === contractsTableGeneration) contractsTableHandle = handle; else handle.destroy();
  }).catch(() => { if (tableGeneration === contractsTableGeneration) slot.innerHTML = '<p role="alert">The contract records could not be loaded.</p>'; });
  const category = Object.hasOwn(DISCOVERY_CATEGORIES, params.get("category")) ? params.get("category") : DISCOVERY_DEFAULT;
  destroyDiscoveryMap();
  discoverySelected = params.get("item");
  discoveryVisible = 8;
  $("discover-categories").value = category;
  $("discover-query").value = params.get("q") || "";
  $("discover-sort").value = params.get("sort") === "share" ? "share" : "value";
  $("discover-query-label").textContent = category === DISCOVERY_DEFAULT ? "Find an agency or company" : category === "recipient_concentration" ? "Find a party or contributor" : "Find a company";
  // Script focus on a <select> counts as keyboard focus to Chrome, so a bare
  // focus() after a tab click drew the ring; focusVisible: false keeps it
  // for a real Tab onto the switcher.
  if (manageFocus) $("discover-categories").focus({ preventScroll: true, focusVisible: false });
  $("discover-scope").textContent = "";
  $("discover-results").setAttribute("aria-busy", "true");
  $("discover-results").innerHTML = '<p role="status">Loading comparisons…</p>';
  $("discover-detail").innerHTML = "";
  try {
    discoveryRequest ??= fetch("/discovery.json?view=visual-1").then((response) => {
      if (!response.ok) throw new Error("Discovery unavailable");
      return response.json();
    }).then((data) => {
      if (!Array.isArray(data.signals) || !data.coverage || !Array.isArray(data.methodology)) throw new Error("Invalid discovery data");
      return data;
    }).catch((error) => { discoveryRequest = null; throw error; });
    const data = await discoveryRequest;
    if (renderId !== discoveryRenderId || document.documentElement.dataset.panel !== "discover") return;
    discoveryData = data;
    $("discover-scope").textContent = discoveryScope(data.coverage, category);
    const snapshot = data.coverage.snapshot_at || data.generated_at;
    $("discover-methodology-body").innerHTML = `<p>A concentration is a reason to look closer, not proof of wrongdoing. The comparison samples cover ${Number(data.coverage.contracts).toLocaleString("en-AU")} contracts and ${Number(data.coverage.donations).toLocaleString("en-AU")} party receipts.${snapshot ? ` Updated ${esc(fmtDate(String(snapshot).slice(0, 10)))}.` : ""}</p><ul>${data.methodology.map((method) => `<li>${esc(method)}</li>`).join("")}</ul>`;
    filterDiscoveries();
  } catch {
    if (renderId !== discoveryRenderId || document.documentElement.dataset.panel !== "discover") return;
    $("discover-results").innerHTML = '<div role="alert"><p>We couldn’t load the comparisons.</p><button type="button" id="discover-retry">Try again</button></div>';
    $("discover-retry").addEventListener("click", () => renderDiscoveryPage(parseHash().params, false));
  } finally {
    if (renderId === discoveryRenderId) $("discover-results").setAttribute("aria-busy", "false");
  }
}
$("discover-categories").addEventListener("change", () => {
  goRoute(`/money/contracts?category=${encodeURIComponent(discoveryCategory())}`);
});
$("discover-results").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-discovery-id]");
  const signal = discoveryData?.signals.find((item) => item.id === button?.dataset.discoveryId);
  if (signal) selectDiscovery(signal, true);
});
$("discover-query").addEventListener("input", () => { discoveryVisible = 8; filterDiscoveries(); replaceRoute(discoveryUrl()); });
$("discover-sort").addEventListener("change", () => { discoverySelected = null; discoveryVisible = 8; filterDiscoveries(); });

// --- money map (lazy-loaded 3D bundle) --------------------------------------
// One export per jurisdiction, all in the same node/edge shape, loaded one at
// a time: AEC returns of federally registered parties already include their
// state branches' receipts, so a Queensland gift to the LNP can sit in both
// the federal and the Queensland file. Jurisdiction is a filter, never a sum.
// Western Australia, the ACT and the Northern Territory are in parli.db but
// WAEC, Elections ACT and the NTEC each assert copyright with no open licence,
// so they are not shipped (docs/DATA-MONEY.md section 1.1).

const STATE_NOT_SUMMED =
  "State and federal returns are not summed: AEC returns already include state branch receipts.";

const MONEY_JURISDICTIONS = {
  federal: { label: "Federal", file: "/graph/money.json" },
  qld: { label: "Queensland", file: "/graph/money.qld.json" },
  vic: { label: "Victoria", file: "/graph/money.vic.json" },
  tas: { label: "Tasmania", file: "/graph/money.tas.json" },
};

const moneyFiles = {}; // jurisdiction -> promise of the capped drawing export
function loadMoneyFile(jur) {
  const cfg = MONEY_JURISDICTIONS[jur];
  if (!cfg) return Promise.resolve(null);
  // A failed load is not kept, so the page's "Try again" fetches again.
  moneyFiles[jur] ??= fetch(cfg.file,{cache:"no-cache"})
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => { if (!d) delete moneyFiles[jur]; return d; });
  return moneyFiles[jur];
}

function moneyHash(jur, industry, keepView = false) {
  const p = new URLSearchParams();
  if (jur && jur !== "federal") p.set("jur", jur);
  if (industry) p.set("industry", industry);
  if (keepView) {
    const current = parseHash().params;
    for (const key of ["from", "to", "cpi", "type", "party", "industry", "min", "q", "focus"]) {
      const value = current.get(key);
      if (value) p.set(key, value);
    }
  }
  const q = p.toString();
  return q ? `/money?${q}` : "/money";
}

function renderMoneySwitch(jur) {
  const box = $("money-jur");
  if (!box) return;
  box.innerHTML = `<select aria-label="Jurisdiction">${Object.entries(MONEY_JURISDICTIONS).map(([k,c]) => `<option value="${esc(k)}"${k === jur ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select>`;
  box.querySelector('select').addEventListener('change', e => goRoute(moneyHash(e.target.value, moneyMapIsolate, true)));
}

/** The panel fineprint, from the loaded file's meta block where it has one. */
function moneyFineprintHTML(jur, meta) {
  const cfg = MONEY_JURISDICTIONS[jur];
  const parts = [];
  if (meta?.jurisdiction) {
    parts.push(`Source: ${meta.commission} (${meta.sourceShort}), ${meta.coverage}; licence: ${meta.licence}.`);
    parts.push(meta.threshold, "Totals are a floor, not a ceiling.");
    parts.push("Only records assigned to a party are included. Party totals leave out public funding identified by the reported donor name. Donor totals and flows also exclude public funding under variant spellings, government entities and internal party transfers; party totals include transfers.");
    parts.push(meta.not_summed || STATE_NOT_SUMMED);
  } else {
    parts.push("Source: Australian Electoral Commission annual and election returns, financial years 1998-99 to 2025-26.");
    parts.push(AEC_NOTE, "Party totals leave out public funding identified by the reported donor name. Donor totals and flows also exclude public funding under variant spellings, government entities and internal party transfers; party totals include transfers.", STATE_NOT_SUMMED);
  }
  const fullParams = new URLSearchParams();
  if (jur !== "federal") fullParams.set("jur", jur);
  const current = parseHash().params;
  for (const key of ["from", "to", "cpi"]) {
    const value = current.get(key);
    if (value) fullParams.set(key, value);
  }
  const fullQuery = fullParams.toString();
  $("money-more")?.querySelector("[data-full-map]")?.setAttribute("href", fullQuery ? `/map?${fullQuery}` : "/map");
  // The map's one source line: its date, its commission and its state; the
  // sheet holds what the fold used to (the coverage, the exclusions, the data).
  return sourceLineHTML({
    updated: meta?.generated || "", source: meta?.jurisdiction ? (meta.sourceShort || meta.commission) : "AEC annual returns",
    state: "totals are a floor",
    originals: [{ label: "Download the data (JSON)", href: cfg.file },
      { label: meta?.jurisdiction ? meta.commission : "AEC Transparency Register", href: meta?.jurisdiction ? (safeUrl(meta.source_url) || "/methods") : "https://transparency.aec.gov.au/" }],
    notes: parts.filter(Boolean).map((t) => esc(fy(t))),
  });
}

let moneyMapHandle = null;
let moneyResearch = null;
let moneyRecordsHandle = null;
let moneyRecordsGeneration = 0;
async function openMoneyRecords(kind, params) {
  const generation = ++moneyRecordsGeneration;
  moneyRecordsHandle?.destroy(); moneyRecordsHandle = null;
  const grants = kind === 'grants';
  const grantTable = grants && !params.has('program') && !params.has('open') && !params.has('largest');
  $('money-records-head').hidden = false;
  $('receipts-shortcuts').hidden = grants;
  $('money-records-title').textContent = grants ? 'Government grants' : 'Political receipts';
  // The note on what the figures mean; grants' is GRANTS_COVERAGE (grants-table.js), word for word.
  $('money-records-meta').textContent = grantTable
    ? 'This table covers selected recipients. Some funding histories are incomplete. Federal awards show commitments. Queensland reports yearly spending, including service agreements.'
    : grants ? 'Federal awards show commitments. Queensland reports yearly spending, including service agreements.'
    : 'Receipts as disclosed in federal and state returns. Amounts under the disclosure threshold are not reported, so totals are a floor, not a ceiling.';
  const body = $('money-records-body'); body.innerHTML = '<p class="status">Loading the records…</p>';
  try {
    if (grantTable) {
      const mod = await import('/grants-table.js?v=f26ec3d66c');
      if (generation !== moneyRecordsGeneration) return;
      const controller = new AbortController();
      moneyRecordsHandle = {destroy() {controller.abort();}};
      const handle = await mod.mountGrantsTable(body, params, {signal: controller.signal});
      if (generation !== moneyRecordsGeneration) {handle.destroy(); return;}
      moneyRecordsHandle = handle;
      return;
    }
    const mod = await import(grants ? '/grants.js?v=4b1f088079' : '/ledger.js?v=9af614a2e0');
    if (generation !== moneyRecordsGeneration) return;
    body.replaceChildren();
    // Both modules report their shareable state (open file, filters) so the
    // address bar carries it; a stale mount or a route change is ignored.
    const onParamsChange = (path) => (next, { replace = false } = {}) => {
      if (generation !== moneyRecordsGeneration || location.pathname !== path) return;
      const query = next.toString();
      const to = query ? `${path}?${query}` : path;
      if (to === location.pathname + location.search) return false;
      syncRecordCore(to);
      history[replace ? 'replaceState' : 'pushState'](null, '', to);
      return true;
    };
    moneyRecordsHandle = grants
      ? mod.mountGrants(body, { showHeading: false, displayTitle, topics: TOPICS, topicPhrase, searchHash, subjectHash, jurisdiction: params.get('jur'), program: params.get('program'), onParamsChange: onParamsChange('/money/grants') })
      : mod.mountLedger(body, { jurisdiction: params.get('jur'), params, onParamsChange: onParamsChange('/money/receipts') });
    // /money/grants?jur=federal&program=GO3141 opens a program file; &open=abn:... a recipient file.
    if (grants && params.get('program')) moneyRecordsHandle.openProgram?.(params.get('program'), params.get('jur') || undefined);
    else if (grants && (params.get('open') || params.get('jur'))) moneyRecordsHandle.open?.(params.get('open'), params.get('jur') || undefined);
  } catch { if (generation === moneyRecordsGeneration) body.innerHTML = '<p role="alert">These records could not load. <a href="'+(grants?'/money/grants':'/money/receipts')+'">Try again</a>.</p>'; }
}
/** /money/explain?…: one disclosed-money flow, explained from the data alone
 *  (money-explain.js). The module settles the address before it draws: graph
 *  IDs only, and a donor OPAX withholds becomes the not-named aggregate. */
async function openMoneyExplain(params, manageFocus) {
  const generation = ++moneyRecordsGeneration;
  moneyRecordsHandle?.destroy(); moneyRecordsHandle = null;
  $('money-records-head').hidden = true;
  const body = $('money-records-body');
  try {
    const mod = await import('/money-explain.js?v=8408dcee4f');
    if (generation !== moneyRecordsGeneration) return;
    const current = () => generation === moneyRecordsGeneration && location.pathname === '/money/explain';
    moneyRecordsHandle = mod.mountMoneyExplain(body, {
      params, manageFocus, loadMoney: jur => jur === 'federal' ? fetch('/graph/money-receipts.json').then(r => { if (!r.ok) throw Error('Receipt data unavailable'); return r.json(); }) : loadMoneyFile(jur), loadAecExtras, loadBillsIndex, loadBill, loadAccess, loadFits, normName,
      partyName: partyAskName, electionYears: [...BALANCE_ELECTION_YEARS],
      onAddress(path) { if (current() && path !== location.pathname + location.search) replaceRoute(path); },
      // After syncPathMeta: on the landed URL it restores the Worker's generic title.
      onTitle(title) { if (current()) { syncPathMeta(); document.title = `${title} · OPAX`; } },
    });
  } catch { if (generation === moneyRecordsGeneration) body.innerHTML = '<p role="alert">This explanation could not load. <a href="/money">Open the money map</a>.</p>'; }
}
async function openGrantRecipient(jurisdiction, id, manageFocus) {
  const generation = ++moneyRecordsGeneration;
  moneyRecordsHandle?.destroy(); moneyRecordsHandle = null;
  $('money-records-head').hidden = true;
  const body = $('money-records-body');
  body.innerHTML = '<div class="grant-recipient-page" aria-busy="true"><p class="visually-hidden" role="status">Loading recipient records</p><div class="answer-skeleton grant-recipient-skeleton" aria-hidden="true"><i style="width:62%;height:2.75rem"></i><i style="width:38%"></i><i style="width:100%;height:6rem"></i><i style="width:84%"></i><i style="width:96%"></i><i style="width:74%"></i></div></div>';
  try {
    const mod = await import('/grant-recipient.js?v=581a775853');
    if (generation !== moneyRecordsGeneration) return;
    moneyRecordsHandle = mod.mountGrantRecipient(body, { jurisdiction, id, manageFocus,
      onTitle(name) {
        if (generation !== moneyRecordsGeneration) return;
        document.title = `${name} · Government grants · OPAX`;
        setCrumbs(crumbsFor('/money/grants', name).map((s) => s.href === '/money/grants' ? { ...s, href: '/money/grants?jur=' + jurisdiction } : s));
        syncPathMeta();
      },
    });
  } catch {
    if (generation === moneyRecordsGeneration) body.innerHTML = '<p role="alert">These recipient records could not load. <a href="'+esc(location.pathname)+'">Try again</a> or <a href="/money/grants">browse government grants</a>.</p>';
  }
}
async function openLargestGrants(month, manageFocus) {
  const generation = ++moneyRecordsGeneration;
  moneyRecordsHandle?.destroy(); moneyRecordsHandle = null;
  $('money-records-head').hidden = true;
  const body = $('money-records-body');
  try {
    const mod = await import('/grants-largest.js?v=loading-states-20261019');
    if (generation !== moneyRecordsGeneration) return;
    moneyRecordsHandle = mod.mountLargestGrants(body, { month,
      onTitle(title) {
        if (generation !== moneyRecordsGeneration) return;
        document.title = `${title} · OPAX`;
        syncPathMeta();
        if (manageFocus) body.querySelector('h1')?.focus();
      },
    });
  } catch {
    if (generation === moneyRecordsGeneration) body.innerHTML = '<p role="alert">This list could not load. <a href="/money/grants">Browse government grants</a>.</p>';
  }
}
let moneyMapGeneration = 0;
/* A map card while its module and data load: a sunken field that says what is
   coming (the server's boot frame shows the same field), in place of an empty
   plate with live controls. It goes once the map has drawn its first frame. */
const MAP_DRAWING_HTML = `<p class="map-drawing" role="status">Drawing the map</p>`;
function settleMapDrawing(root) {
  const field = root.querySelector(":scope > .map-drawing");
  if (!field) return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return field.remove();
    field.classList.add("is-done");
    setTimeout(() => field.remove(), 260);
  }));
}
let moneyMapSetup = null;
let moneyJourneys = null;
let moneyJourneyModule = null;
let moneyJourneyData = null;
let moneyMapJur = null;     // jurisdiction the mounted map shows
let moneyMapLoading = null; // jurisdiction of the mount in flight
let moneyMapIsolate = null; // industry cluster the route asked to isolate (/money?industry=)

function attachMoneyJourneys(params = new URLSearchParams()) {
  if (!moneyMapHandle || !moneyJourneyModule || !moneyJourneyData) return;
  moneyJourneys?.destroy();
  moneyJourneys = moneyJourneyModule.mountMoneyJourneys($("money-journey-controls"), $("money-journey-story"), $("money-stage"), moneyJourneyData, moneyMapHandle, {
    async loadStory(lens, focus, signal) {
      const response = await fetch('/api/journey-story', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jurisdiction:moneyMapJur || 'federal',lens,focus}),signal});
      if (!response.ok) throw new Error('Story unavailable');
      return response.json();
    },
    initialJourney: params.get("journey"), initialStep: params.get("step"), initialFocus: params.get("focus"),
    onRoute(id, step, focus) {
      $('money-journey-picker').open = false;
      if (id) { $('money-map-root').classList.remove('show-key'); const key = $('money-map-root').querySelector('.mm-key-toggle'); if (key) { key.setAttribute('aria-expanded', 'false'); key.textContent = 'Map key'; } const legend = $('money-map-root').querySelector('.mm-legend'); if (legend) legend.inert = true; }
      const next = new URLSearchParams(location.search);
      if (id) { next.set("journey", id); next.set("step", String(step)); next.delete("industry"); }
      else { next.delete("journey"); next.delete("step"); }
      if (id && focus) next.set("focus", focus); else next.delete("focus");
      replaceRoute(`/money${next.size ? `?${next}` : ""}`);
    },
  });
}
async function mountMoney(jurParam, industry, params = new URLSearchParams()) {
  const jur = MONEY_JURISDICTIONS[jurParam] ? jurParam : "federal";
  renderMoneySwitch(jur);
  const isolate = industry || null;
  if (moneyMapHandle && moneyMapJur === jur) {
    // A legend choice made on the page is left alone; only the route's own
    // parameter coming or going moves the map.

    moneyMapIsolate = isolate;
    moneyMapHandle.setPaused(false);
    if (!moneyJourneys) attachMoneyJourneys(params);
    else moneyJourneys.setRoute(params.get("journey"), params.get("step"), params.get("focus"));
    if (!params.get("journey")) {
      const { readMoneyFilters } = await import('/money-records.js?v=ia-ux-20260908-2');
      moneyMapHandle.setFilters(readMoneyFilters(params), params);
      if (params.get('focus')) moneyMapHandle.select(params.get('focus'));
    }
    return;
  }
  moneyMapIsolate = isolate;
  if (moneyMapLoading === jur) return;
  moneyMapSetup?.abort();
  const setup = moneyMapSetup = new AbortController();
  moneyMapLoading = jur;
  moneyResearch?.destroy(); moneyResearch = null;
  const generation = ++moneyMapGeneration;
  const isCurrent = () => !setup.signal.aborted && generation === moneyMapGeneration;
  moneyJourneys?.destroy(); moneyJourneys = null;
  if (moneyMapHandle) { moneyMapHandle.destroy(); moneyMapHandle = null; moneyMapJur = null; }
  const root = $("money-map-root");
  root.classList.remove("show-key");
  root.innerHTML = MAP_DRAWING_HTML;
  try {
    const [{ mountMoneyMap }, data, journeysModule, researchModule, recordsModule] = await Promise.all([import("/money-map.js?v=522ac1e9d7"), loadMoneyFile(jur), import("/money-journeys.js?v=machine-notice-20261116"), import("/map-research.js?v=2992fe3689"), import("/money-records.js?v=ia-ux-20260908-2")]);
    if (moneyMapLoading !== jur || generation !== moneyMapGeneration) return; // switched again while loading
    const fine = $("money-fineprint");
    if (fine) fine.innerHTML = moneyFineprintHTML(jur, data?.meta);
    // The "Drawing the map" field stays over the card until the map's first frame.
    for (const child of [...root.children]) if (!child.classList.contains("map-drawing")) child.remove();
    const research = await researchModule.mountMapResearch($('money-research'), data, {
      signal: setup.signal, isCurrent,
      resultsContainer: $('money-research-results'),
      onChange(filters) { moneyJourneys?.setRoute(null, null, null); const u = new URL(location.href); for (const key of ['journey','step','focus']) u.searchParams.delete(key); replaceRoute(u.pathname + u.search); moneyMapHandle?.setFilters(filters); },
      onFocus(id) { moneyJourneys?.pause('map'); moneyMapHandle?.select(id); $('money-stage').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); },
    });
    if (!isCurrent()) { research?.destroy(); return; }
    moneyResearch = research;
    const handle = await mountMoneyMap(root, data, {
      signal: setup.signal, isCurrent,
      filters: recordsModule.readMoneyFilters(new URLSearchParams(location.search)),
      focus: params.get('journey') ? undefined : params.get('focus') || undefined,
      onViewChange: (view, filters, years) => {
        moneyResearch?.update(view, filters, years);
        const full = document.querySelector('#money-more [data-full-map]');
        if (full) full.href = '/map' + location.search;
      },
      onSelect: (node) => { if (!new URLSearchParams(location.search).get('journey')) { const u = new URL(location.href); if (node) u.searchParams.set('focus', node.id); else u.searchParams.delete('focus'); replaceRoute(u.pathname + u.search); } },
      onInteract: () => moneyJourneys?.pause("map"),
      askUrl: (industry) =>
        askHash(`What has parliament said about ${industry.replace(/_/g, " ")}?`),
    });
    if (!isCurrent()) { handle.destroy(); return; }
    moneyMapHandle = handle;
    settleMapDrawing(root);
    const legend = root.querySelector('.mm-legend');
    if (legend) {
      legend.id = 'money-map-key';
      const key = document.createElement('button');
      key.type = 'button'; key.className = 'ui-button mm-key-toggle'; key.dataset.uiSize = 'compact'; key.textContent = 'Map key';
      key.setAttribute('aria-expanded', 'false'); key.setAttribute('aria-controls', legend.id);
      legend.inert = true;
      const toggleKey = (open) => {
        root.classList.toggle('show-key', open);
        legend.inert = !open;
        key.setAttribute('aria-expanded', String(open));
        key.textContent = open ? 'Close key ×' : 'Map key';
      };
      key.addEventListener('click', () => { toggleKey(!root.classList.contains('show-key')); key.focus({preventScroll:true}); });
      root.addEventListener('keydown', event => {
        if (event.key === 'Escape' && root.classList.contains('show-key')) {
          event.preventDefault(); toggleKey(false); key.focus({preventScroll:true});
        }
      });
      root.append(key);
    }
    moneyMapJur = jur;
    moneyJourneyModule = journeysModule; moneyJourneyData = data;
    attachMoneyJourneys(params);
    if (moneyMapIsolate && !params.get("journey")) handle.isolate?.(moneyMapIsolate);
  } catch (err) {
    if (!isCurrent()) return;
    root.textContent = "";
    const p = document.createElement("p");
    p.className = "ui-empty money-map-status";
    p.dataset.variant = "error";
    // A plain sentence and a retry, never the raw message (state rules).
    p.textContent = "The map could not load just now. ";
    const a = document.createElement("a");
    a.href = `${location.pathname}${location.search}`;
    a.textContent = "Try again";
    p.appendChild(a);
    root.appendChild(p);
  } finally {
    if (moneyMapLoading === jur && generation === moneyMapGeneration) moneyMapLoading = null;
    if (moneyMapSetup === setup) moneyMapSetup = null;
  }
}

// --- breadcrumb -------------------------------------------------------------
// The strip under the masthead. The router sets it on every route change;
// pages whose name arrives later (a document's speaker, a report's title)
// call it again once they know, guarded by their own stale-fetch checks.
// `items` is the trail after Home: [{ label, href? }], the last being the
// page itself (plain text, aria-current). Ancestors without an href are
// plain text too: a step in the hierarchy with no page of its own.

const CRUMB_SEP =
  '<svg class="crumb-sep" viewBox="0 0 6 10" aria-hidden="true"><path d="M1 1l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function setCrumbs(items) {
  const bar = $("crumbs");
  if (!bar) return;
  if (!items?.length) { bar.hidden = true; return; } // the home page needs none
  const trail = [{ label: "Home", href: "/" }, ...items];
  const list = bar.querySelector("ol");
  list.replaceChildren(...trail.map((it, i) => {
    const li = document.createElement("li");
    const here = i === trail.length - 1;
    if (i > 0) li.insertAdjacentHTML("afterbegin", CRUMB_SEP);
    const el = document.createElement(!here && it.href ? "a" : "span");
    el.className = "crumb-label";
    el.textContent = String(it.label || "");
    if (el.tagName === "A") el.href = it.href;
    if (here) { li.className = "crumb-here"; li.setAttribute("aria-current", "page"); }
    li.appendChild(el);
    return li;
  }));
  bar.hidden = false;
  list.scrollLeft = 0;
}

/** The trail for an address, from the one list in navigation.js: Home › the
 *  section page › the record. Every label is the page's one name (the menu's);
 *  a record's own name comes from the caller, as a string or { label, href }. */
function crumbsFor(address, ...records) {
  return OpaxNavigation.trail(address, ...records);
}

// The band is sticky, so scroll targets and sticky asides offset by its real
// height: measured once it has rendered, and again whenever it reflows
// (breakpoints, font load). style.css carries per-breakpoint estimates so
// the first paint is right too.
{
  const band = document.querySelector("header");
  const measure = () => document.documentElement.style.setProperty("--header-h", `${band.offsetHeight}px`);
  if (band && "ResizeObserver" in window) new ResizeObserver(measure).observe(band);
  if (band) measure();
}

let firstRoute = true;
// Set by a navigation inside the app (a link, back or forward) for the route() it causes.
let routeNavigated = false;
// The question a cold /ask?q= address put in the box, while it waits for the reader to press Ask.
let askDirectWaiting = null;
let supplierPage = null;
let supplierPageGeneration = 0;
function destroySupplierPage() {
  supplierPageGeneration += 1;
  supplierPage?.destroy();
  supplierPage = null;
}
async function openSupplierPage(name, params, manageFocus) {
  const generation = supplierPageGeneration;
  currentSubjectKey = `supplier:${name || "directory"}`;
  destroySubjectMap();
  activeDirectory = null;
  const body = $("subject-body");
  body.classList.remove("subject-person", "subject-party");
  body.innerHTML = '<p role="status">Loading suppliers…</p>';
  try {
    const module = await import("/suppliers.js?v=06e7dd2c31");
    if (generation !== supplierPageGeneration) return;
    const helpers = {
      params,
      onTitle(title) {
        if (generation !== supplierPageGeneration) return;
        document.title = `${title} · OPAX`;
        if (manageFocus) $("subject-title")?.focus();
      },
      onCanonical(id, label) {
        if (generation !== supplierPageGeneration) return;
        const current = new URL(location.href);
        replaceRoute(`/subject/supplier/${encodeURIComponent(id)}${current.search}${current.hash}`);
        setCrumbs(crumbsFor("/subject/supplier", label));
      },
      onMentions: (label, container) => subjectMentions(label, container, "In parliament", true),
    };
    supplierPage = name
      ? module.mountSupplierProfile(body, name, helpers)
      : module.mountSupplierDirectory(body, helpers);
  } catch {
    if (generation === supplierPageGeneration) body.innerHTML = '<p role="alert">Supplier records could not be loaded. <a href="/subject/supplier">Try again</a>.</p>';
  }
}

// --- connections: organisations, programs and places across the records -----
// The module owns the panel's controls and list while the route is open and
// hands them back clean on destroy, so a later visit mounts on a blank slate.
let connectionsPage = null;
let connectionsGeneration = 0;
function destroyConnectionsPage() {
  connectionsGeneration += 1;
  connectionsPage?.destroy();
  connectionsPage = null;
}
async function openConnectionsPage(params, manageFocus) {
  const generation = connectionsGeneration;
  const status = $("connection-status");
  if (status) status.textContent = "Opening the records…";
  if (manageFocus) $("connections-title")?.focus({ preventScroll: true });
  try {
    const module = await import("/connections.js?v=title-case-20261113");
    if (generation !== connectionsGeneration) return;
    connectionsPage = module.mountConnections($("connections-body"), {
      params,
      // A selection or a filter rewrites the address in place, so the page a
      // reader copies reopens on the same connection: /connections?entity=…
      onAddress(search) {
        if (generation !== connectionsGeneration) return;
        replaceRoute(`/connections${search}`);
        syncPathMeta(); // canonical and og:url follow the selection, as the address bar does
      },
    });
  } catch {
    if (generation === connectionsGeneration && status) status.textContent = "Connection records are unavailable. Please try again later.";
  }
}

async function openAgencyPage(name, params, manageFocus) {
  const generation = supplierPageGeneration;
  currentSubjectKey = `agency:${name || "directory"}`;
  destroySubjectMap();
  activeDirectory = null;
  const body = $("subject-body");
  body.classList.remove("subject-person", "subject-party");
  body.innerHTML = '<p role="status">Loading agencies…</p>';
  try {
    const module = await import("/agencies.js?v=agency-notices-20261224");
    if (generation !== supplierPageGeneration) return;
    const helpers = {
      params,
      mountSort: (root, onChange) => mountSearchSort(root, onChange, "Sort suppliers"),
      onTitle(title) {
        if (generation !== supplierPageGeneration) return;
        document.title = `${title} · OPAX`;
        if (manageFocus) $("subject-title")?.focus();
      },
      onCanonical(id, label) {
        if (generation !== supplierPageGeneration) return;
        replaceRoute(`/subject/agency/${encodeURIComponent(id)}`);
        setCrumbs(crumbsFor("/subject/agency", label));
      },
      onMentions: (label, container) => subjectMentions(label, container, "In parliament", true),
    };
    supplierPage = name
      ? module.mountAgencyProfile(body, name, helpers)
      : module.mountAgencyDirectory(body, helpers);
  } catch {
    if (generation === supplierPageGeneration) body.innerHTML = '<p role="alert">Agency records could not be loaded. <a href="/subject/agency">Try again</a>.</p>';
  }
}


function rawFragment() {
  // location.hash is percent-DECODED in Firefox; parse from href so encoded
  // & / = / % inside queries survive reload and back/forward everywhere.
  return location.href.split("#")[1] || "";
}

/* --- routes are real paths --------------------------------------------------
   /subject/person/anthony-albanese, /reports/gambling, /ask?view=search&q=…: the
   Worker serves each one with its own head (docs/SEO.md) and the address bar
   shows what a reader can copy. The older "#/…" form is still understood
   everywhere it survives — bookmarks, shared links, the bundled explore
   modules, anything assigning location.hash — and is folded to the path form
   as it arrives, so one page never has two URLs. */

/** The route now showing, as "/path?query"; a route-shaped hash still wins. */
function hereRoute() {
  const frag = rawFragment();
  return frag.startsWith("/") ? frag : `${location.pathname}${location.search}`;
}

/** The path form of a link target: "#/money", "/#/money" and "/money" all give "/money". */
function pathFor(target) {
  let s = String(target ?? "");
  // A full URL on this site routes by its path: joining it onto the root gave /https://opax.com.au/doc/...
  if (/^https?:\/\//i.test(s) && isSiteUrl(s)) { const u = new URL(s); s = `${u.pathname}${u.search}${u.hash}`; }
  const cut = s.startsWith("/#") ? s.slice(2) : s.startsWith("#") ? s.slice(1) : s;
  const path = cut.startsWith("/") ? cut : `/${cut}`;
  const url = new URL(path, location.origin);
  if (/^\/search\/?$/.test(url.pathname)) {
    url.pathname = '/ask';
    url.searchParams.set('view', 'search');
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** A full URL that points at this site (sources carry https://opax.com.au/doc/... hrefs). */
function isSiteUrl(s) {
  try { const u = new URL(s); return u.origin === location.origin || u.hostname === "opax.com.au"; } catch { return false; }
}

/** Rewrite the address bar to a route without adding a history entry. */
function replaceRoute(target) {
  history.replaceState(null, "", pathFor(target));
}

/** Navigate inside the app: a history entry, then a render. */
function goRoute(target, options) {
  // Somewhere else entirely: leave the app rather than push a foreign URL as a route.
  if (/^https?:\/\//i.test(String(target ?? "")) && !isSiteUrl(String(target))) { location.assign(String(target)); return; }
  const to = pathFor(target);
  // These pages render on the server. The Money panel cannot display a state award or a donations year.
  if (/^\/(?:money\/(?:state-contracts|political-donations(?:\/[^?#]*)?))?(?:[?#]|$)/.test(to)) { location.assign(to); return; }
  if (rawFragment() || to !== `${location.pathname}${location.search}`) history.pushState(null, "", to);
  routeNavigated = true;
  route(options);
}

function parseHash() {
  const h = hereRoute().replace(/^\/?/, "");
  const [pathPart, queryPart] = h.split("?");
  const segs = pathPart.split("/").filter(Boolean);
  const params = new URLSearchParams(queryPart || "");
  return { segs, params };
}

// The server overview belongs to the landed record, including its canonical alias.
function syncRecordCore(path = location.pathname + location.search) {
  const core = document.querySelector('#prerender[data-record-core]');
  if (core) {
    const landed = core.dataset.route || (core.dataset.route = location.pathname + location.search);
    if (path !== landed && path !== core.dataset.recordPath) core.remove();
  }
  document.documentElement.classList.toggle('record-core-ready', Boolean(document.querySelector('#prerender[data-record-core]')));
}
let routeRequest = 0;
function routePrerequisites(segs) {
  const [view, kind] = segs;
  const needsRecords = ['subject','bill','bills','doc','search','declared','reports','chat'].includes(view) || view === 'ask';
  // The grants and contracts tables use their own endpoints. The receipts ledger
  // resolves names from its selected return, and grant details load their own index.
  // A person profile needs the formatting helpers up front. Only a donor
  // match in their interests or a ministerial diary needs donor identities.
  const personProfile = view === 'subject' && kind === 'person' && Boolean(segs[2]);
  const needsDonorIdentity = (view === 'subject' && !personProfile) || view === 'reports' ||
    (view === 'money' && !['grants','contracts','receipts'].includes(kind));
  return [uiLabelsReady,
    ...(needsRecords ? [attributionReady,personUrlsReady] : []),
    ...(personProfile ? [donorHelpersReady] : []),
    ...(needsDonorIdentity ? [donorViewReady] : []),
    // Historical chat turns are the only client-side SA payload transformation.
    // Fresh Ask/search/resource responses already apply policy in the Worker.
    ...(view === 'chat' ? [saDisplayReady] : []),
  ];
}
function warmRouteHelpers(segs) {
  const [view, kind] = segs;
  const helpers = [];
  if (['subject', 'bill', 'bills', 'declared'].includes(view)) helpers.push(growthModulesReady);
  if (view === 'subject' || view === 'bill') helpers.push(voteTablesReady);
  if (view === 'subject' && kind === 'person') helpers.push(heldBackReady);
  if (view === 'declared' || view === 'subject' && ['person', 'party', 'donor'].includes(kind)) helpers.push(registerTablesReady);
  // Overlap the required route downloads with the identity gate without
  // holding the first panel on an optional renderer. Its own await still owns errors.
  for (const helper of helpers) Promise.resolve(helper).catch(() => {});
}
async function route({ searchPagerFocus = null } = {}) {
  const frag = rawFragment();
  if (frag && !frag.startsWith("/") && !firstRoute) return; // native anchors still need their page rendered on first load
  const { segs, params } = parseHash();
  const requested = ++routeRequest;
  const navigated = routeNavigated;
  routeNavigated = false;
  warmRouteHelpers(segs);
  await Promise.allSettled(routePrerequisites(segs));
  if (requested !== routeRequest) return;
  if (!segs.length) { location.replace('/' + location.search + location.hash); return; }
  syncRecordCore();
  const herePath = "/" + segs.join("/"); // the trail reads the address, not the hash form
  // Bills and subject directories live in different panels but reuse the
  // same control IDs. Retire the old list before mounting the next one.
  if (activeDirectory && activeDirectory.path !== herePath) {
    activeDirectory.destroy();
    activeDirectory = null;
  }
  // The script can boot before attribution helpers finish importing. Reveal
  // panels only when this requested route is ready to choose its own panel.
  document.documentElement.classList.add("spa-routed");
  if (segs[0] === 'search') { replaceRoute(pathFor(hereRoute())); params.set('view', 'search'); }
  const view = segs[0] === 'search' || (segs[0] === 'ask' && params.get('view') === 'search') ? 'search' : segs[0];
  // Back from a tool restores the Explore cards, including the scroll position.
  const openTool = document.querySelector("#panel-explore .game-dialog[open]");
  const returningToCards = openTool && view === "explore" && !params.get("game");
  if (openTool && (view !== "explore" || openTool.id !== GAMES[params.get("game")]?.dialog)) openTool.close();
  const manageFocus = !firstRoute;
  const firstLoad = firstRoute;
  let askedInPlace = false;
  firstRoute = false;
  if (view !== "chat") chatAskOnArrival = null; // a follow-up is asked only where it was headed
  destroySupplierPage();
  destroyConnectionsPage();
  settleOn.stop?.(); // a landing still settling belongs to the page being left
  grantsResearchGeneration++;
  grantsResearchHandle?.destroy(); grantsResearchHandle = null;

  if (view !== "subject") { destroySubjectMap(); currentSubjectKey = null; }
  if (view === "subject" && segs[1] === "supplier") {
    showPanel("subject");
    setCrumbs(crumbsFor(herePath));
    openSupplierPage(segs[2] ? decodeURIComponent(segs[2]) : null, params, manageFocus);
  } else if (view === "subject" && segs[1] === "agency") {
    showPanel("subject");
    setCrumbs(crumbsFor(herePath));
    openAgencyPage(segs[2] ? decodeURIComponent(segs[2]) : null, params, manageFocus);
  } else if (view === "subject" && segs[1] === "topic") {
    showPanel("subject");
    document.title = TITLES.subject;
    if (segs[2]) {
      const slug = decodeURIComponent(segs[2]);
      setCrumbs(crumbsFor("/subject/topic", TOPICS[slug] || slug));
      openTopicPage(slug, manageFocus);
    } else {
      setCrumbs(crumbsFor("/subject/topic"));
      openTopicsIndex(manageFocus);
    }
  } else if (view === "subject" && segs[1] && segs[2]) {
    showPanel("subject");
    document.title = TITLES.subject;
    const name = decodeURIComponent(segs[2]);
    // The kind's index is the section step. A donor's name waits for the
    // Source metadata supplies the record name after loading.
    setCrumbs(crumbsFor(herePath, segs[1] === "donor" ? "" : name));
    openSubject(segs[1], name, manageFocus, params);
  } else if (view === "subject" && DIRECTORY_KINDS[segs[1]]) {
    showPanel("subject");
    document.title = `${DIRECTORY_KINDS[segs[1]]} · OPAX`;
    setCrumbs(crumbsFor(herePath));
    openDirectory(segs[1], params, manageFocus);
  } else if (view === "bill" || view === "bills") {
    showPanel("bill");
    // /bill/<key> is one bill; /bills and a bare /bill are the index.
    const key = view === "bill" && segs[1] ? decodeURIComponent(segs[1]) : null;
    if (key) {
      document.title = TITLES.bill;
      setCrumbs(crumbsFor("/bills", "Bill"));
      openBill(key, manageFocus);
    } else {
      document.title = TITLES.bills;
      setCrumbs(crumbsFor("/bills"));
      openBillsIndex(params, manageFocus);
    }
  } else if (view === "declared") {
    showPanel("declared");
    document.title = TITLES.declared;
    setCrumbs(crumbsFor("/declared"));
    renderDeclaredPage(params, manageFocus);
  } else if (view === "doc" && segs[1]) {
    showPanel("doc");
    document.title = TITLES.doc;
    // Provisional until the document loads and names its speaker.
    setCrumbs(crumbsFor("/ask?view=search", segs[1].split("-")[0] === "division" ? "Division" : "Document"));
    openDocPage(segs[1], manageFocus);
  } else if (view === "chat") {
    showPanel("chat");
    document.title = TITLES.chat;
    // The Ask step returns to the question this conversation began with.
    setCrumbs(crumbsFor("/chat").map((s) => s.href === "/ask" && lastAsk.question ? { ...s, href: askHash(lastAsk.question) } : s));
    initChat(manageFocus);
  } else if (view === "search") {
    showPanel("search");
    document.title = TITLES.search;
    setCrumbs(crumbsFor("/ask?view=search"));
    applySearchParams(params, searchPagerFocus);
    if (!searchPagerFocus) focusEntry("search-input");
  } else if (view === "discover" || (view === "money" && segs[1] === "contracts")) {
    // /discover was the contracts page's first address; the Worker forwards it
    // (301) with its query, and an in-app link to it lands here the same way.
    if (view === "discover") replaceRoute(`/money/contracts${location.search}`);
    showPanel("discover");
    document.title = TITLES.discover;
    setCrumbs(crumbsFor("/money/contracts"));
    renderDiscoveryPage(params, manageFocus);
  } else if (view === "reports" && reportsPublished()) {
    showPanel("reports");
    document.title = TITLES.reports;
    if (segs[1]) {
      // The index (when loaded) has the title; the slug stands in until the
      // report itself arrives and openReport sets the real one.
      const known = reportsIndex?.find((r) => r.slug === segs[1]);
      setCrumbs(crumbsFor("/reports", known?.title || segs[1].replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())));
      openReport(segs[1], segs[3] ? Number(segs[3]) : null, manageFocus);
    } else {
      setCrumbs(crumbsFor("/reports"));
      loadReportsList(manageFocus);
    }
  } else if (view === "money" && segs[1] === "explain") {
    showPanel("money-records");
    document.title = "Explain this flow · OPAX";
    setCrumbs(crumbsFor("/money/explain"));
    openMoneyExplain(params, manageFocus);
  } else if (view === "money" && ["receipts", "grants"].includes(segs[1])) {
    showPanel("money-records");
    const isGrantRecipient = segs[1] === 'grants' && ((segs[3] === 'recipient' && segs[4]) || (params.get('open') && !params.get('program')));
    if (isGrantRecipient) {
      const jurisdiction = segs[3] === 'recipient' ? segs[2] : (params.get('jur') || 'federal');
      let id;
      try { id = segs[3] === 'recipient' ? decodeURIComponent(segs[4]) : params.get('open'); } catch { id = ''; }
      if (segs[3] !== 'recipient' && hasEntityId(id)) replaceRoute(`/money/grants/${encodeURIComponent(jurisdiction)}/recipient/${encodeURIComponent(id)}`);
      document.title = 'Grant recipient · OPAX';
      setCrumbs(crumbsFor('/money/grants', 'Recipient'));
      if (hasEntityId(id)) openGrantRecipient(jurisdiction, id, manageFocus);
      else { $("money-records-head").hidden = true; $("money-records-body").textContent = "Recipient not recorded."; }
    } else if (segs[1] === 'grants' && /^\d{4}-\d{2}$/.test(params.get('largest') || '')) {
      // /money/grants?jur=federal&largest=2026-08: the month's largest awards (the daily edition links here).
      document.title = 'Largest grants · OPAX';
      setCrumbs(crumbsFor('/money/grants', 'Largest grants').map((s) => s.href === '/money/grants' ? { ...s, href: '/money/grants?jur=federal' } : s));
      openLargestGrants(params.get('largest'), manageFocus);
    } else {
      const title = segs[1] === 'grants' ? 'Government grants' : 'Political receipts';
      document.title = `${title} · OPAX`;
      setCrumbs(crumbsFor(`/money/${segs[1]}`));
      openMoneyRecords(segs[1], params);
    }
  } else if (view === "connections") {
    showPanel("connections");
    document.title = TITLES.connections;
    setCrumbs(crumbsFor("/connections"));
    openConnectionsPage(params, manageFocus);
  } else if (view === "money") {
    showPanel("money");
    document.title = TITLES.money;
    setCrumbs(crumbsFor("/money"));
    mountMoney(params.get("jur"), params.get("industry"), params);
  } else if (view === "explore") {
    showPanel("explore");
    // A dialog reopened via Back from Search has no focused opener to restore.
    if (returningToCards) {
      const tool = Object.values(GAMES).find(g => g.dialog === openTool.id);
      if (tool) $(tool.body + "-btn")?.focus({ preventScroll: true });
    }
    // A link into one module, and for the grants explorer into one recipient's
    // file (/explore?game=grants&jur=federal&open=abn:12345678901) or one
    // program's file (&program=GO3141)
    const game = params.get("game");
    if (game && ["ledger", "grants"].includes(game)) { openGame(game, params); return; }
    if (game && Object.hasOwn(GAMES, game)) openGame(game, params);
    document.title = TITLES.explore;
    // A game already open (e.g. reload with its dialog up) keeps its own crumb.
    const open = Object.entries(GAMES).find(([, g]) => $(g.dialog)?.open);
    setCrumbs(crumbsFor("/explore", open?.[1].name || ""));
  } else if (view === "about") {
    showPanel("about");
    document.title = TITLES.about;
    setCrumbs(crumbsFor("/about"));
  } else if (view === "methods") {
    showPanel("methods");
    document.title = TITLES.methods;
    setCrumbs(crumbsFor("/methods"));
    const section = pendingAnchor || (/^#[\w-]+$/.test(location.hash) ? location.hash.slice(1) : "");
    pendingAnchor = "";
    const target = section && $(section);
    if (target && $("panel-methods").contains(target)) requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
  } else if (view === "stats") {
    showPanel("stats");
    setupCollectionFilter();
    renderSearchInventory();
    loadLiveStats();
    renderEvidenceStats();
    document.title = TITLES.stats;
    setCrumbs(crumbsFor("/stats"));
    const anchor = pendingAnchor || location.hash.slice(1);
    pendingAnchor = "";
    if (anchor === "stats-sources-title" || anchor === "stats-live-title" || anchor === "stats-annual") {
      requestAnimationFrame(() => $(anchor)?.scrollIntoView({block: "start"}));
    }
  } else if (view === "expenses") {
    showPanel("expenses");
    document.title = TITLES.expenses;
    setCrumbs(crumbsFor("/expenses"));
    renderExpenseGlossary(params.get("category"));
  } else if (view === "privacy") {
    showPanel("privacy");
    document.title = TITLES.privacy;
    setCrumbs(crumbsFor("/privacy"));
    // The voice panel's privacy link lands on /privacy#voice. The panel was
    // hidden when the browser looked for the section, so land on it once it
    // shows; route() scrolls to the top first, so wait a frame.
    const section = pendingAnchor || (/^#[\w-]+$/.test(location.hash) ? location.hash.slice(1) : "");
    pendingAnchor = "";
    const target = section && $("panel-privacy").querySelector(`[id="${section}"]`);
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
  } else if (view === "support") {
    showPanel("support");
    document.title = TITLES.support;
    setCrumbs(crumbsFor("/support"));
    renderSupport(params);
  } else if (view === "terms" || view === "security") {
    showPanel(view);
    document.title = TITLES[view];
    setCrumbs(crumbsFor(`/${view}`));
  } else {
    // A link on the Ask page that asks again (a next step under an answer)
    // finds the panel already showing.
    const onAskPage = manageFocus && !$("panel-ask").hidden;
    showPanel("ask");
    document.title = TITLES.ask;
    const q = params.get("q");
    // Ask and Search share a research workspace; unknown paths retain a not-found trail.
    setCrumbs(crumbsFor(view !== "ask" && view !== "" ? herePath : "/ask"));
    if (view === "ask" && q && (params.get("draft") === "1" || q !== lastAsk.question)) {
      const draft = params.get("draft") === "1";
      if (draft) resetAsk();
      setQueryValue("ask-input", q);
      if ($("ask-wide")) $("ask-wide").checked = params.get("kind") !== "speech";
      // A topic page hands its label over as the ask's topic filter; an
      // unknown slug leaves the select at "any topic".
      const askTopic = params.get("topic");
      if (askTopic && $("a-topic")) $("a-topic").value = TOPICS[askTopic] ? askTopic : "";
      renderAskFilterChips(); // preserve an explicitly shared speech-only scope
      if (draft) focusEntry("ask-input");
      else if (askWaitsForTap({ first: firstLoad, navigated, arrivedInSite: askArrival.inSite, waiting: askDirectWaiting === q })) holdDirectAsk(q);
      else { runAsk(q, askArrivalTrigger()); askedInPlace = onAskPage; }
    } else if (!q && $("ask-result").hidden) {
      if (!takeEarlyAsk()) focusEntry("ask-input");
    }
  }
  syncPathMeta();
  // A pushState fires no event of its own, so the render announces itself:
  // gtm.js counts a page view from this (title and canonical already set).
  dispatchEvent(new Event("opax:route"));
  // A view change can hide the element that held focus (e.g. a button on the
  // page just left); catch the drop so keyboard users keep a place in the page.
  if (manageFocus && !searchPagerFocus && document.activeElement === document.body) {
    document.querySelector("main").focus();
  }
  // Fresh view, fresh top of page (section deep-links re-scroll themselves).
  // A question asked again from under an answer goes to its own top instead.
  if (askedInPlace) bringAskIntoView();
  else if (manageFocus && !returningToCards) window.scrollTo(0, 0);
}

function resetAsk() {
  if (askAbort) { askAbort.abort(); askAbort = null; }
  foldHero(false);
  clearInterval(askTimer);
  // The abandoned ask's finally no longer sees itself as current, so the
  // button is restored here.
  const askBtn = $("ask-form").querySelector('button[type="submit"]');
  if (askBtn) { askBtn.disabled = false; askBtn.removeAttribute("aria-busy"); askBtn.textContent = "Ask the record"; }
  hideWombat();
  setQueryValue("ask-input", "");
  setStatus($("ask-status"), "");
  $("ask-result").hidden = true;
  setAskQuestion("");
  $("ask-money").hidden = true;
  $("quote-rail").hidden = true;
  renderAnswerOverview($("ask-overview"), "");
  $("ask-machine").replaceChildren(); $("ask-machine").hidden = true;
  lastAsk = { question: "", sources: [] };
  renderChips();
}

// Tapping the mark, or the name over the nav, always means "take me home, fresh".
// It owns the click (the delegated router below would otherwise navigate a
// second time), clears the ask, and lands on "/" with the front page rebuilt.
const goHomeFresh = (e) => {
  e?.preventDefault?.();
  resetAsk();
  goRoute("/");
  window.scrollTo(0, 0);
};
for (const el of document.querySelectorAll(".logo, .masthead-name a")) el.addEventListener("click", goHomeFresh);

// Skip to content lands on the page's title: the H1 showing in the panel on screen.
document.querySelector('a[href="#main"]')?.addEventListener("click", (e) => {
  e.preventDefault();
  const main = document.querySelector("main");
  const title = [...main.querySelectorAll("h1")].find((h) => h.getClientRects().length > 0);
  if (title && !title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
  (title || main).focus();
});

// --- quick search (masthead and drawer) -----------------------------------
// One input over everything with a page: speakers, topics, donors and
// parties, reports — plus a plain search of the record as the first row.
// The masthead field and the drawer field share the engine; only where the
// panel lives and what happens on the way out differ.
/* `source(q)` swaps the site-wide suggestions for a caller's own list (the
   directories offer their entries); `enterFallback: null` leaves Enter to the
   form when nothing is highlighted; `clearOnGo: false` keeps what was typed. */
const quickSearchSuggestions = OpaxQuickSearch.suggestions;
function attachQuickSearch(input, panel, options = {}) {
  return OpaxQuickSearch.attach(input, panel, { source: quickSearchSuggestions, navigate: href => options.source ? goRoute(href) : location.assign(href), searchHref: q => searchHash(q, {}), ...options });
}
// Query text remains readable after submission, including shared links and
// suggestions. Empty fields keep the compact single-line placeholder.
function fitQueryField(field) {
  if (!field || field.tagName !== "TEXTAREA") return;
  field.classList.toggle("is-empty", !field.value);
  // The ask box's clear cross shows only while there is something to clear.
  field.parentElement?.classList.toggle("has-text", !!field.value);
  if (!field.getClientRects().length) return; // refit when its panel becomes visible
  field.style.height = "auto";
  const height = field.scrollHeight + 2; // include the field's borders
  field.style.height = `${Math.min(height, 260)}px`;
  field.style.overflowY = height > 260 ? "auto" : "hidden";
}
function setQueryValue(id, value) {
  const field = $(id);
  field.value = value;
  fitQueryField(field);
}
for (const id of ["ask-input", "search-input"]) {
  const field = $(id);
  if (!field || field.tagName !== "TEXTAREA") continue;
  const form = field.closest("form");
  const fit = () => fitQueryField(field);
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      field.value = field.value.replace(/\s*\n\s*/g, " ").trim();
      fit();
      form?.requestSubmit ? form.requestSubmit() : form?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    }
  });
  for (const event of ["focus", "input", "blur"]) field.addEventListener(event, fit);
  form?.addEventListener("reset", () => requestAnimationFrame(fit));
  // Width changes include route reveals, rotation and desktop resizing. Ignore
  // height changes from fitting so the observer cannot feed back on itself.
  let width = -1;
  new ResizeObserver(([entry]) => {
    if (entry.contentRect.width === width) return;
    width = entry.contentRect.width;
    requestAnimationFrame(fit);
  }).observe(field);
  // FontFaceSet.ready and field measurements can force style and layout.
  // Let the boot task finish before fitting, still before the next paint.
  requestAnimationFrame(() => {
    if (!field.isConnected) return;
    document.fonts.ready.then(fit);
    fit();
  });
}

// The ask box after an answer. The answered question stays in the box (the
// link and the filters key on it), so the next question used to land on the
// end of it and the site answered the concatenation. Now: focusing the box
// while it still holds the answered question selects the lot, so typing
// replaces it; the cross empties it. The box carries no placeholder.
{
  const field = $("ask-input");
  let holdSelection = false;
  field.addEventListener("focus", () => {
    if (!lastAsk.question || field.value.trim() !== lastAsk.question.trim()) return;
    holdSelection = true;
    field.select();
  });
  // The mouseup that follows a click would collapse the selection to a caret.
  field.addEventListener("mouseup", (e) => { if (holdSelection) { e.preventDefault(); holdSelection = false; } });
  for (const event of ["blur", "keydown"]) field.addEventListener(event, () => { holdSelection = false; });
  $("ask-clear")?.addEventListener("click", () => {
    setQueryValue("ask-input", "");
    field.focus();
  });
}
const headerSearch = OpaxQuickSearch.header;
attachQuickSearch($("mast-q"), $("mast-sugg"), { idPrefix: "ms", beforeGo: () => headerSearch.close() });
attachQuickSearch($("drawer-q"), $("drawer-sugg"), { idPrefix: "ds", beforeGo: () => closeNavDrawer() });

// --- the masthead constellation ---------------------------------------------
// Every now and then two (sometimes three) of the seven federation stars
// acknowledge each other: a hairline thread breathes in and fades away.
// Decorative only; still under reduced motion.
(() => {
  const svg = document.querySelector(".logo-mark");
  if (!svg || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let stars = null; // measured lazily: getBBox needs a rendered SVG
  const NS = "http://www.w3.org/2000/svg";
  const thread = (a, b, delay) => {
    const line = document.createElementNS(NS, "line");
    line.setAttribute("x1", a.x); line.setAttribute("y1", a.y);
    line.setAttribute("x2", b.x); line.setAttribute("y2", b.y);
    line.setAttribute("class", "logo-thread");
    if (typeof line.animate !== "function") return; // nothing would fade it away
    svg.insertBefore(line, svg.firstChild); // beneath the land and stars
    line.animate(
      [{ opacity: 0 }, { opacity: 0.4, offset: 0.4 }, { opacity: 0 }],
      { duration: 3600, delay, easing: "ease-in-out" },
    ).onfinish = () => line.remove();
  };
  const glint = () => {
    // A star is measured only if it can be: a page a browser has rewritten
    // (translated, or read through a proxy) can hold a node here that is not an
    // SVG graphics element, and getBBox throws on one that is not rendered.
    stars ??= [...svg.querySelectorAll(".logo-star")].flatMap((p) => {
      if (typeof p.getBBox !== "function") return [];
      try {
        const b = p.getBBox();
        return [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }];
      } catch { return []; }
    });
    // Fewer than two stars to join: there is nothing to draw, now or later.
    if (stars.length < 2) return;
    // Two or, one time in three, three distinct stars in a short chain.
    const picks = [...stars].sort(() => Math.random() - 0.5)
      .slice(0, Math.random() < 1 / 3 ? 3 : 2);
    for (let i = 0; i + 1 < picks.length; i++) thread(picks[i], picks[i + 1], i * 450);
    schedule();
  };
  const schedule = () => setTimeout(glint, 8000 + Math.random() * 14000);
  schedule();
})();

// A file under a route's own prefix is still a file: /reports/gambling.json is
// the report's data download, not the report page.
const ROUTE_FILE = /\.(json|csv|xml|txt|pdf|zip|png|jpe?g|webp|svg|js|css|html?)$/i;
/** Is this path one of ours to render, or a real file for the browser to fetch? */
const isRoute = (path) => {
  const bare = path.split("?")[0];
  if (ROUTE_FILE.test(bare)) return false;
  const first = bare.replace(/^\//, "").split("/")[0];
  return first === "" || PANELS.includes(first) || first in PANEL_ALIASES;
};
// One delegated listener owns in-app navigation. An anchor whose href is a
// route of ours — the path form, or the "#/…" form still written by the app's
// own markup and by the bundled explore modules — is followed in place, so the
// address bar keeps the real path and nothing reloads. Modified clicks, new
// tabs, downloads, off-site links, real files (/map, /reports/x.json) and
// plain in-page anchors (#main) are left to the browser.
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(a instanceof HTMLAnchorElement) || a.target || a.hasAttribute("download")) return;
  const raw = a.getAttribute("href") || "";
  let to;
  if (raw.startsWith("#/")) to = raw.slice(1);
  else if (raw.startsWith("/#/")) to = raw.slice(2);
  else if (raw.startsWith("#")) return; // native in-page anchor
  else if (a.origin === location.origin) to = `${a.pathname}${a.search}`;
  else return;
  if (!isRoute(to)) return;
  e.preventDefault();
  // A route never keeps a hash, so a link to a section of another page
  // (/subject/person/x#person-pay) hands the section over for that page to
  // scroll to once it has drawn it.
  pendingAnchor = a.hash.length > 1 && !a.hash.startsWith("#/") ? a.hash.slice(1) : "";
  goRoute(to);
});
let pendingAnchor = "";

// Back and forward now move between real paths, so popstate does the routing.
// hashchange stays for anything still assigning location.hash (older code, and
// code arriving from another branch); it folds that assignment to the path
// form before rendering, so the hash never survives a navigation.
window.addEventListener("popstate", () => { routeNavigated = true; route(); });
window.addEventListener("hashchange", () => {
  const frag = rawFragment();
  if (frag.startsWith("/")) replaceRoute(frag);
  route();
});

document.addEventListener('click', (event) => {
  const link = event.target.closest('[data-entry-mode]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault(); event.stopImmediatePropagation();
  if (link.dataset.entryMode === 'search') {
    goRoute(searchHash($('ask-input').value.trim(), { ...askFilters(), kind: askKind() }));
  } else {
    const f = currentFilters();
    for (const key of ['speaker','party','state','topic']) $('a-'+key).value = f[key] || '';
    $('a-from').value = f.from || '1993'; $('a-to').value = f.to || '2026';
    $('ask-wide').checked = f.kind !== 'speech';
    updateAskYearsLabel();
    goRoute(askHash($('search-input').value.trim(), f.kind === 'speech' ? 'speech' : 'all'));
  }
}, true);

// --- the band: menus, sheet and current-page marks live in navigation.js ----
// (one list for the menu bar, the sheet, the footer index and every trail; it
// marks the current section itself on each "opax:route").

// Report pictograms, keyed by slug: hairline line art on a 24-unit grid, the
// same stroke and bronze as the house icons. Unknown slugs
// get no glyph. First Nations is the continent (Country) with an open ring at
// its heart: no sacred or ceremonial symbols, no dot-painting imitation.
const REPORT_GLYPHS = {
  'grants-allocation': '<path d="M3 10l9-7 9 7M5 8.5V21h14V8.5M3 21h18M10 21v-6h4v6"/><circle cx="12" cy="9" r="1.5"/>',
  climate: '<circle cx="12" cy="10" r="1.3"/><path d="M12 8.4C9.9 6.6 10.2 3.4 12 2 13.8 3.4 14.1 6.6 12 8.4Z"/><path d="M12 8.4C9.9 6.6 10.2 3.4 12 2 13.8 3.4 14.1 6.6 12 8.4Z" transform="rotate(120 12 10)"/><path d="M12 8.4C9.9 6.6 10.2 3.4 12 2 13.8 3.4 14.1 6.6 12 8.4Z" transform="rotate(240 12 10)"/><path d="M12 11.3V21M8.5 21h7"/>',
  gambling: '<path d="M11 9V4.6a1.6 1.6 0 0 1 1.6-1.6h6.8A1.6 1.6 0 0 1 21 4.6v6.8a1.6 1.6 0 0 1-1.6 1.6H15"/><circle cx="13.9" cy="5.9" r=".7"/><circle cx="18.1" cy="10.1" r=".7"/><rect x="3" y="9" width="12" height="12" rx="1.6"/><circle cx="6.2" cy="12.2" r=".7"/><circle cx="9" cy="15" r=".7"/><circle cx="11.8" cy="17.8" r=".7"/>',
  housing: '<path d="M3 11.2L12 3.2l9 8"/><path d="M5.2 9.3V21h13.6V9.3"/><path d="M10.94 14.87A1.9 1.9 0 1 1 13.06 14.87L13.5 18.5H10.5Z"/>',
  immigration: '<rect x="5" y="2.5" width="14" height="19" rx="1.6"/><circle cx="12" cy="9.8" r="3.4"/><path d="M8.6 9.8h6.8"/><path d="M12 6.4c-2 1.9-2 4.9 0 6.8 2-1.9 2-4.9 0-6.8z"/><path d="M8.5 16.4h7M8.5 18.9h4"/>',
  indigenous: '<path d="M16.3 3L17.9 5.6L19.6 8L21.3 10L21.4 11.8L20.3 14.6L19.7 16.4L18.1 17.4L15.4 16.8L14 15.3L10.8 13.2L7.4 14.3L4.7 15.1L3.4 14.5L3.4 12.6L2.6 10.3L3 8L4.7 7.1L6.8 6L8.2 4.4L10.2 4.5L10.8 3.3L12.4 3.1L13.3 4.6L14.6 5.5L15.7 4.6Z"/><path d="M17.3 18.6L18.9 18.7L18.4 20.4L17.6 19.7Z"/><circle cx="12.2" cy="9.8" r="1.7"/>',
  media: '<path d="M17 8.5h4v9a2 2 0 0 1-4 0V4.5H3v13a2 2 0 0 0 2 2h14"/><path d="M6 7.5h4.6v3.6H6z"/><path d="M6 13.7h8M6 16.2h5.5"/>',
};

function reportGlyph(slug, cls) {
  const d = REPORT_GLYPHS[slug];
  if (!d) return "";
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

OpaxNavigation.mountDesktop();

// Shared with the homepage so mobile navigation stays consistent.
const navDrawer = OpaxNavigation.mountDrawer({ navigate: goRoute });
function closeNavDrawer() { navDrawer.close(); }

// --- ask --------------------------------------------------------------------

let askAbort = null;
let askTimer = null;
let askSteps = null; // the live list of a stepped answer's lookups, while it runs

/* --- answer markdown, ported from corpuskit ---------------------------------
   parseDocBlocks + normaliseAnswerBullets come from corpuskit's tested
   lib/resource-view.ts and lib/answer-text.ts (the parser its document reader
   and AI answers share); renderAnswer below replaces the React shell
   (AnswerMarkdown.tsx) with plain DOM building. Injection-safe: model text
   only ever reaches textContent — no innerHTML on this path. */

/**
 * The model is asked for markdown but sometimes runs a whole bulleted section
 * onto one line — `**Tiers** * The SESSF uses ... * Tier 3 ...`. A lone ` * `
 * after a sentence-ish boundary is never legitimate prose here, so it moves
 * onto its own line and parses as the bullet it was meant to be. Emphasis
 * (`*word*`) and arithmetic (`0.2 * 3`) never match.
 */
function normaliseAnswerBullets(text) {
  return text.replace(/([.:;!?\]"”)*]) \* (?=\S)/g, "$1\n* ");
}

function tableCells(line) {
  // Split only on unescaped pipes, including on older Safari.
  const cells = [];
  const row = line.trim().replace(/^\|/, "");
  let cell = "";
  for (let i = 0; i < row.length; i++) {
    if (row[i] === "\\" && row[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (row[i] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else cell += row[i];
  }
  // Row citations follow the closing pipe and belong in the last cell.
  const tail = cell.trim();
  if (cells.length && /^(?:⟦source:\d+⟧)*$/.test(tail)) cells[cells.length - 1] += tail;
  else cells.push(tail);
  return cells;
}

function isTableSeparator(line) {
  return /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(line) && line.includes("-");
}

/** Collapse the soft line wraps inside a single paragraph into spaces. */
function unwrapText(text) {
  return text.replace(/\s*\n\s*/g, " ").trim();
}

/** Width of a line's leading whitespace, counting a tab as two spaces. */
function indentWidth(line) {
  const leading = /^[ \t]*/.exec(line)?.[0] ?? "";
  return leading.replace(/\t/g, "  ").length;
}

/**
 * Parse a body (markdown, or flattened extracted text) into renderable
 * blocks: headings, block quotes, fenced code, ordered/unordered lists with
 * one level of nesting and soft-wrap continuations, pipe tables; everything
 * else is a paragraph. Blank-line separation is used when present; otherwise
 * each source line becomes its own block.
 */
function parseDocBlocks(body) {
  const source = String(body ?? "").replace(/\r\n?/g, "\n");
  if (source.trim().length === 0) return [];
  const hasBlankLines = /\n[ \t]*\n/.test(source);
  const lines = source.split("\n");
  const blocks = [];

  let i = 0;
  let paragraph = [];
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push({ kind: "paragraph", text: unwrapText(paragraph.join("\n")) });
    paragraph = [];
  };

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      flushParagraph();
      i += 1;
      continue;
    }

    if (/^```/.test(trimmed)) {
      flushParagraph();
      const buf = [];
      i += 1;
      while (i < lines.length && !/^```/.test((lines[i] ?? "").trim())) {
        buf.push(lines[i] ?? "");
        i += 1;
      }
      i += 1; // closing fence
      blocks.push({ kind: "code", text: buf.join("\n") });
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2].trim() });
      i += 1;
      continue;
    }

    // Table: a pipe row followed by a separator row.
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? "")) {
      flushParagraph();
      const headers = tableCells(trimmed);
      const rows = [];
      i += 2;
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim()) {
        rows.push(tableCells(lines[i] ?? ""));
        i += 1;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      flushParagraph();
      const buf = [];
      while (i < lines.length && /^>\s?/.test((lines[i] ?? "").trim())) {
        buf.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "quote", text: unwrapText(buf.join("\n")) });
      continue;
    }

    // List: bullet/number lines with soft-wrap continuations, blank-line
    // "loose" gaps, and one level of nesting (a bullet indented two-plus
    // spaces past the first item nests under the item above it).
    const bullet = /^([-*+]|\d+[.)])\s+/.exec(trimmed);
    if (bullet) {
      flushParagraph();
      const ordered = /^\d/.test(bullet[1]);
      const baseIndent = indentWidth(line);
      const items = [];
      let lastWasChild = false;
      while (i < lines.length) {
        const raw = lines[i] ?? "";
        const t = raw.trim();
        const m = /^([-*+]|\d+[.)])\s+(.*)$/.exec(t);
        if (m) {
          const parent = items[items.length - 1];
          if (parent && indentWidth(raw) >= baseIndent + 2) {
            parent.children.push(m[2].trim());
            lastWasChild = true;
          } else {
            items.push({ text: m[2].trim(), children: [] });
            lastWasChild = false;
          }
          i += 1;
          continue;
        }
        if (t.length === 0) {
          // Continue across a blank line only when the list resumes after it.
          let j = i + 1;
          while (j < lines.length && (lines[j] ?? "").trim().length === 0) j += 1;
          if (j < lines.length && /^([-*+]|\d+[.)])\s+/.test((lines[j] ?? "").trim())) {
            i = j;
            continue;
          }
          break;
        }
        // An indented, non-bullet line continues the most recent entry's text.
        const target = items[items.length - 1];
        if (/^\s/.test(raw) && target) {
          if (lastWasChild && target.children.length > 0) {
            target.children[target.children.length - 1] += ` ${t}`;
          } else {
            target.text += ` ${t}`;
          }
          i += 1;
          continue;
        }
        break;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }

    if (hasBlankLines) {
      paragraph.push(line);
      i += 1;
    } else {
      blocks.push({ kind: "paragraph", text: trimmed });
      i += 1;
    }
  }
  flushParagraph();
  return blocks;
}

function safeAnswerLink(href) {
  if (typeof href !== "string" || !/^(?:https?:\/\/|\/(?!\/))/i.test(href) || /[\\\u0000-\u0020]/.test(href)) return null;
  try {
    const url = new URL(href, "https://opax.com.au");
    if (url.origin !== "https://opax.com.au" || url.username || url.password) return null;
    // Encode each URL component explicitly before it is written into the DOM.
    // Decode individual components first so an existing %3A or %20 is not doubled.
    const path = url.pathname.split("/").map(part => encodeURIComponent(decodeURIComponent(part))).join("/");
    if (path.startsWith("//")) return null;
    const query = [...url.searchParams].map(([key, value]) => encodeURIComponent(key) + "=" + encodeURIComponent(value)).join("&");
    const hash = url.hash ? "#" + encodeURIComponent(decodeURIComponent(url.hash.slice(1))) : "";
    return path + (query ? "?" + query : "") + hash;
  } catch { return null; }
}

/** Render links and emphasis as DOM nodes; model text never becomes HTML. */
function appendInline(el, text) {
  const value = String(text);
  const links = /`[^`\n]+`|\[([^\]\n]+)\]\(([^\s()]+)\)/g;
  let last = 0;
  for (const match of value.matchAll(links)) {
    appendStyledText(el, value.slice(last, match.index));
    const href = safeAnswerLink(match[2]);
    if (href) {
      const link = document.createElement("a");
      // Keep the origin literal: source/model text can supply only an Opax path.
      link.href = "https://opax.com.au" + href;
      appendStyledText(link, match[1]);
      el.appendChild(link);
    } else appendStyledText(el, match[0]);
    last = match.index + match[0].length;
  }
  appendStyledText(el, value.slice(last));
}

function appendStyledText(el, text) {
  // Bold splits first so a ** pair is never read as two italics markers.
  const parts = String(text).split(/\*\*(.+?)\*\*/);
  parts.forEach((part, j) => {
    if (!part) return;
    if (j % 2 === 1) {
      const b = document.createElement("strong");
      appendEmphasis(b, part);
      el.appendChild(b);
    } else {
      appendEmphasis(el, part);
    }
  });
}

// Italics (*text* or _text_ standing on word boundaries) and `code` inside a
// run of text. Everything else stays a text node; model text never reaches
// innerHTML.
function appendEmphasis(el, text) {
  const re = /(^|[\s(\["“'])(?:\*(\S(?:[^*\n]*?\S)?)\*|_(\S(?:[^_\n]*?\S)?)_)(?=$|[\s.,;:!?)\]"”'])|`([^`\n]+?)`/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    const isCode = m[4] !== undefined;
    const start = m.index + (isCode ? 0 : m[1].length);
    if (start > last) el.appendChild(document.createTextNode(text.slice(last, start)));
    const node = document.createElement(isCode ? "code" : "em");
    node.textContent = isCode ? m[4] : (m[2] ?? m[3]);
    el.appendChild(node);
    last = m.index + m[0].length;
  }
  if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
}

function renderEvidenceAnswer(container, text, response) {
  container.replaceChildren();
  const note = document.createElement("p");
  note.className = "evidence-notice";
  note.textContent = String(text).split("\n\n")[0];
  container.appendChild(note);
  for (const excerpt of response.evidence_excerpts || []) {
    const source = (response.sources || []).find(s => s.resource === excerpt.resource);
    if (!source) continue;
    const card = document.createElement("section");
    card.className = "evidence-passage";
    const meta = document.createElement("p");
    meta.className = "evidence-passage-meta";
    meta.textContent = [source.date ? fmtDate(source.date) : source.dateLabel,
      source.state ? STATE_NAMES[source.state] || source.state : null].filter(Boolean).join(" · ");
    const quote = document.createElement("blockquote");
    quote.textContent = excerpt.text;
    const link = document.createElement("a");
    link.className = "evidence-passage-link";
    const target = new URL(searchResultHref(source), location.origin);
    if (target.protocol === "https:" || (target.protocol === "http:" && target.origin === location.origin)) link.href = target.href;
    link.textContent = "Read the original record";
    if (source.title) link.setAttribute("aria-label", `Read the original record: ${source.title}`);
    if (meta.textContent) card.appendChild(meta);
    card.append(quote, link);
    container.appendChild(card);
  }
  if (response.onRetry) {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "ui-button";
    retry.textContent = "Try the answer again";
    retry.addEventListener("click", response.onRetry);
    container.appendChild(retry);
  }
}

/**
 * The written opening above a calculated money answer's figures.
 *
 * The figures are added up from the disclosed receipts; this paragraph is
 * written from those same figures by a model, which may use no number that is
 * not among them (the Worker checks every one before it leaves). It is drawn
 * in the panel this site uses wherever a model wrote something - sunken, with
 * a bronze edge - so the reader can tell at a glance which part is the record
 * and which part is prose about it.
 */
function renderAnswerOverview(box, text) {
  if (!box) return;
  const overview = typeof text === "string" ? text.trim() : "";
  box.replaceChildren();
  box.hidden = !overview;
  if (!overview) return;
  // No eyebrow of its own: the answer's kicker sits just above, and the
  // sunken panel with the bronze edge is the site's mark for a written passage.
  const body = document.createElement("p");
  body.textContent = overview;
  box.append(body);
}

// A collapsed table is laid out in fractions of a pixel and can come out a
// hair wider than its column; the scroll wrapper would then grow a scrollbar
// to move it one pixel. Clip when the table fits within a couple of pixels;
// scroll when it is genuinely wider (five columns on a phone).
const tableFit = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const fits = target.scrollWidth - target.clientWidth <= 2;
    target.classList.toggle("table-fits", fits);
    if (fits) target.removeAttribute("tabindex");
    else target.tabIndex = 0;
  }
});

function renderNoAnswer(container, response) {
  const line = document.createElement("p");
  line.textContent = "OPAX couldn't find a clear answer to this in the record.";
  const link = document.createElement("a");
  const step = response.next_step;
  const href = safeAnswerLink(step?.href);
  const profile = href && /^\/subject\/person\/[^/?#]+$/.test(href);
  link.href = profile ? href : "/ask?view=search";
  link.textContent = profile ? step.label : "Search records";
  const browse = document.createElement("p");
  browse.appendChild(link);
  container.classList.remove("answer-evidence");
  container.replaceChildren(line, browse);
}

function renderAnswer(container, text, response = {}) {
  if (response.answered === false) { renderNoAnswer(container, response); return; }
  container.classList.toggle("answer-evidence", response.answer_status === "evidence_only");
  if (response.answer_status === "evidence_only" && Array.isArray(response.evidence_excerpts)) {
    renderEvidenceAnswer(container, text, response);
    return;
  }
  const evidence = container.askEvidence || [];
  text = askCitationText(String(text), evidence);
  container.replaceChildren();
  for (const block of parseDocBlocks(normaliseAnswerBullets(String(text)))) {
    if (block.kind === "heading") {
      // An answer sits below the page's own headings: model headings render
      // at one visual level (h3, h4 beneath) to keep the outline sensible.
      const h = document.createElement(block.level <= 3 ? "h3" : "h4");
      appendInline(h, block.text);
      container.appendChild(h);
    } else if (block.kind === "list") {
      const list = document.createElement(block.ordered ? "ol" : "ul");
      if (response.money_ranking && response.answer_status === "needs_scope" && block.items.every(item => /\]\(\/ask\?q=/.test(item.text))) list.className = "answer-money-choices";
      for (const item of block.items) {
        const li = document.createElement("li");
        appendInline(li, item.text);
        // Correction choices are navigation within this app, including previews.
        if (list.className === "answer-money-choices") {
          for (const link of li.querySelectorAll("a")) {
            if (link.pathname === "/ask") link.setAttribute("href", link.pathname + link.search);
          }
        }
        if (item.children.length) {
          const sub = document.createElement("ul");
          for (const child of item.children) {
            const cli = document.createElement("li");
            appendInline(cli, child);
            sub.appendChild(cli);
          }
          li.appendChild(sub);
        }
        list.appendChild(li);
      }
      container.appendChild(list);
    } else if (block.kind === "quote") {
      const q = document.createElement("blockquote");
      appendInline(q, block.text);
      container.appendChild(q);
    } else if (block.kind === "code") {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = block.text;
      pre.appendChild(code);
      container.appendChild(pre);
    } else if (block.kind === "table") {
      const scroll = document.createElement("div");
      scroll.className = "table-scroll";
      scroll.setAttribute("role", "region");
      scroll.setAttribute("aria-label", "Answer table");
      const table = document.createElement("table");
      table.className = "about-table";
      if (response.money_ranking && block.headers[0] === "Recipient") table.classList.add("answer-recipients");
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      for (const header of block.headers) {
        const th = document.createElement("th");
        th.scope = "col";
        appendInline(th, header);
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);
      const tbody = document.createElement("tbody");
      for (const row of block.rows) {
        const tr = document.createElement("tr");
        for (const [index, cell] of row.entries()) {
          const td = document.createElement(index === 0 ? "th" : "td");
          if (index === 0) td.scope = "row";
          // Keep qualifiers with their figures, but out of the numeric alignment.
          const text = cell.replace(/⟦source:\d+⟧/g, "").trim();
          const note = /^(\$[\d,.]+) (\(mostly other receipts\))$/.exec(text);
          const value = note ? note[1] : text;
          appendInline(td, note ? cell.replace(note[0], value) : cell);
          if (note) {
            const aside = document.createElement("span");
            aside.className = "cell-note";
            aside.textContent = note[2];
            td.appendChild(aside);
          }
          if (value && !/\s/.test(value) && !value.startsWith("[")) td.classList.add("cell-token");
          if (/^[$€£]?[<>]?[\d.,]+%?$/.test(value) || value === "none") td.classList.add("cell-num");
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      // A header sits with its figures: right, when every cell beneath it is one.
      headRow.querySelectorAll("th").forEach((th, i) => {
        const cells = [...tbody.rows].map((r) => r.cells[i]).filter(Boolean);
        if (cells.length && cells.every((c) => c.classList.contains("cell-num"))) th.classList.add("cell-num");
      });
      table.append(thead, tbody);
      scroll.appendChild(table);
      container.appendChild(scroll);
      tableFit.observe(scroll);
    } else if ((response.money_ranking || response.pay_answer) && response.money_context && block.text.startsWith("Coverage: ")) {
      const details = document.createElement("details");
      details.className = "answer-money-method";
      const summary = document.createElement("summary");
      summary.textContent = "About these numbers";
      const p = document.createElement("p");
      appendInline(p, block.text.slice("Coverage: ".length));
      details.append(summary, p);
      container.appendChild(details);
    } else {
      const p = document.createElement("p");
      if ((response.money_ranking || response.pay_answer) && block.text === response.money_context) p.className = "answer-money-context";
      appendInline(p, block.text);
      container.appendChild(p);
    }
  }
  // An answer kept without some or all of its citations says so, once, beneath it.
  if (response.answer_status === "uncited" || response.answer_status === "partly_cited") {
    const note = document.createElement("p");
    note.className = "answer-uncited-note";
    note.textContent = "Some of this answer could not be matched to a source passage.";
    container.appendChild(note);
  }
  wireAskCitations(container, evidence);
}

// Citation ranges come from the response, never from guessed [n] numbering.
function askCitationText(text, sources) {
  const points = Array.from(text);
  const ends = new Map();
  sources.forEach((source, index) => {
    for (const range of source.answerRanges || []) {
      if (!Array.isArray(range) || range.length !== 2) continue;
      const [start, end] = range;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > points.length) continue;
      let at = end;
      while (at > start && /\s/.test(points[at - 1])) at--;
      // Keep footnotes outside the sentence punctuation and closing quotes.
      // Only cross adjacent punctuation, never another word or paragraph.
      const closing = points.slice(at).join("").match(/^[.!?,;:…"'”’)\]]+/);
      if (closing) at += Array.from(closing[0]).length;
      if (!ends.has(at)) ends.set(at, new Set());
      ends.get(at).add(index + 1);
    }
  });
  for (const [at, numbers] of [...ends].sort((a, b) => b[0] - a[0])) {
    points.splice(at, 0, [...numbers].map((n) => `⟦source:${n}⟧`).join(""));
  }
  return points.join("");
}

function wireAskCitations(container, sources) {
  if (!sources.length) return;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.textContent;
    const re = /⟦source:(\d+)⟧/g;
    if (!re.test(text)) continue;
    re.lastIndex = 0;
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of text.matchAll(re)) {
      fragment.append(document.createTextNode(text.slice(last, match.index)));
      const source = sources[Number(match[1]) - 1];
      if (!source) { fragment.append(document.createTextNode(match[0])); continue; }
      const sup = document.createElement("sup");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ask-citation";
      button.textContent = match[1];
      button.setAttribute("aria-label", `Source ${match[1]}: ${displayTitle(source)}`);
      button.addEventListener("click", () => {
        const scope = container.closest("#ask-result, .chat-turn-answer");
        const row = [...(scope?.querySelectorAll("li[data-resource]") || [])]
          .find((el) => el.dataset.resource === (source.resource || source.slug));
        if (!row) return;
        for (let parent = row.parentElement; parent && parent !== scope; parent = parent.parentElement) {
          if (parent.tagName === "DETAILS") parent.open = true;
        }
        scope.querySelector(".ask-source-back")?.remove();
        const back = document.createElement("button");
        back.type = "button";
        back.className = "link ask-source-back";
        back.textContent = "Back to answer";
        back.addEventListener("click", () => {
          button.focus({ preventScroll: true });
          button.scrollIntoView({ block: "center", behavior: "instant" });
          back.remove();
        });
        row.appendChild(back);
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      });
      sup.appendChild(button);
      fragment.appendChild(sup);
      last = match.index + match[0].length;
    }
    fragment.append(document.createTextNode(text.slice(last)));
    node.replaceWith(fragment);
  }
}

/* The records the research drew on (done.research.sources) join the
   answer's own sources block: one panel, nothing listed twice. A record that
   is already there, cited or retrieved, is left out by its address; the rest
   follow the citations as compact rows, a title with its kind and date. */
const RESEARCH_KINDS = {
  speech: "Speech", committee: "Committee hearing", hearing: "Committee hearing", vote: "Vote", division: "Division",
  donation: "Donation", donor: "Receipt source", grant: "Grant", contract: "Contract", bill: "Bill", interest: "Declared interest",
  interests: "Declared interests", expense: "Expense", expenses: "Expenses", person: "Person", party: "Party",
  electorate: "Electorate", press_release: "Press release", report: "Report", record: "Record",
};
function researchKindLabel(kind) {
  const k = String(kind || "").trim().toLowerCase();
  if (!k) return "";
  if (RESEARCH_KINDS[k]) return RESEARCH_KINDS[k];
  const words = k.replace(/[_-]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
function researchHrefKey(href) {
  try {
    const u = new URL(href, location.origin);
    return `${u.origin === location.origin ? "" : u.origin}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch { return ""; }
}
function researchSourceExtras(research, sources) {
  const list = Array.isArray(research?.sources) ? research.sources : [];
  if (!list.length) return [];
  const have = new Set();
  for (const s of sources) {
    for (const href of [searchResultHref(s), s.url]) if (typeof href === "string" && href) have.add(researchHrefKey(href));
  }
  const extras = [];
  for (const r of list) {
    const title = String(r?.title || "").replace(/\s+/g, " ").trim();
    const url = typeof r?.url === "string" ? r.url.trim() : "";
    const key = url && researchHrefKey(url);
    if (!title || !key || have.has(key)) continue;
    have.add(key);
    extras.push({ title, url, date: r.date, kind: r.kind });
  }
  return extras;
}
function researchSourceItem(r) {
  const li = document.createElement("li");
  li.className = "ask-research-source";
  let target = null;
  try { target = new URL(r.url, location.origin); } catch { /* shown, not linked */ }
  const linked = target && (target.protocol === "https:" || (target.protocol === "http:" && target.origin === location.origin));
  const title = document.createElement(linked ? "a" : "span");
  title.className = "ask-research-source-title";
  title.textContent = r.title;
  if (linked) title.href = target.href;
  const meta = document.createElement("span");
  meta.className = "ask-research-source-meta";
  meta.textContent = [researchKindLabel(r.kind), r.date ? fmtDate(r.date) : ""].filter(Boolean).join(" · ");
  li.append(title, meta);
  return li;
}
/** The research's own records in a sources block, under its citations. */
function renderResearchSources(container, extras, { alone = false } = {}) {
  if (!container) return;
  if (!extras.length) { container.replaceChildren(); container.hidden = true; return; }
  const head = document.createElement("p");
  head.className = "ask-research-sources-head";
  head.textContent = alone ? "Records the research used" : "Also used in the research";
  const list = document.createElement("ol");
  list.className = "ask-research-source-list";
  list.setAttribute("aria-label", head.textContent);
  list.append(...extras.map(researchSourceItem));
  container.replaceChildren(head, list);
  container.hidden = false;
}

/* A source row names and opens its record; it never repeats the answer. Rows from answers saved before the
   Worker tidied them (a chat session, a cached page) get the same treatment here: no bare URLs pasted into
   titles, no repeated or internal checking lines, no party link to the retired /money/party/<name> path. */
function sourceText(text) {
  return String(text || "").replace(/\s*(?:·|—|-)?\s*https?:\/\/[^\s)]+/g, "").replace(/\s*·\s*$/, "").replace(/[ \t]{2,}/g, " ").trim();
}
function tidySource(s) {
  const SOURCE_CHECK_LINE = /^Donor: .+ — \$[\d,.]+\. Financial years: .+\.$/;
  const seen = new Set();
  const snippet = String(s.snippet || "").split("\n").map(sourceText)
    .filter((line) => { const k = line.replace(/\s+/g, " ").toLowerCase(); if (!line || SOURCE_CHECK_LINE.test(line) || seen.has(k)) return false; seen.add(k); return true; })
    .join("\n");
  const title = sourceText(s.title) || s.title;
  let href = s.href || s.url;
  const party = /^(?:https:\/\/opax\.com\.au)?\/money\/party\/([^/?#]+)$/.exec(String(href || ""));
  if (party) href = `/money?jur=federal&type=receipts&party=${encodeURIComponent("party:" + decodeURIComponent(party[1]))}`;
  // A quote that only restates the row's title adds nothing.
  const same = snippet.replace(/\s+/g, " ").replace(/[.]$/, "").toLowerCase() === String(title || "").replace(/\s+/g, " ").replace(/[.]$/, "").toLowerCase();
  return { ...s, title, snippet: same ? "" : snippet, ...(party ? { href, url: href } : {}) };
}

function sourceItem(s, num, passage = false) {
  s = tidySource(s);
  const li = document.createElement("li");
  const btn = document.createElement("a");
  btn.className = "link source-title";
  // A record titled only "Speaker — 2013-03-19" has no debate name to show:
  // the row leads with the speaker in words and the byline carries the rest,
  // rather than the name twice and an ISO date in the title.
  const receiptCalculation = /^receipt-(?:ranking|comparison|years)-/.test(s.resource || "");
  const subject = titleSubject(s);
  const nameOnly = !isMultiSpeaker(s) && !subject && s.speaker;
  btn.textContent = subject || String(s.title || s.slug || "");
  if (nameOnly) li.classList.add("source-name-only");
  // A row with no page of its own (no link and no record slug) is shown as plain text, never a dead /doc/ link.
  const target = s.href || s.url || s.slug ? new URL(searchResultHref(s), location.origin) : new URL("about:blank");
  if (receiptCalculation && /^\/graph\/money(?:\.[a-z]+)?\.json$/.test(target.pathname)) {
    target.pathname = "/methods";
    target.search = "";
    btn.textContent = "How these funding totals were calculated";
  }
  if (target.protocol === "https:" || (target.protocol === "http:" && target.origin === location.origin)) btn.href = target.href;
  if (num) {
    const numEl = document.createElement("span");
    numEl.className = "source-num";
    numEl.textContent = `${num}.`;
    li.appendChild(numEl);
  }
  // A speaker-and-date record has no title to open: the byline leads, with
  // the portrait, the speaker and the party opening their own pages, and a
  // plain "Read the speech" link opens the record.
  if (!nameOnly) li.appendChild(btn);
  if (passage) {
    li.dataset.resource = s.resource || s.slug;
    li.tabIndex = -1;
  }
  if (nameOnly) {
    // Byline-led row: portrait (or the blank circle), the speaker and party as links,
    // the parliament and date beneath.
    const by = document.createElement("span");
    by.className = "source-byline";
    const where = [STATE_NAMES[s.state] || (s.state ? String(s.state) : "Federal"), s.date ? fmtDate(s.date) : ""].filter(Boolean).join(" · ");
    by.innerHTML = `<span class="source-face" aria-hidden="true"></span>
      <span class="source-byline-text">
        <span class="source-byline-name"><a class="meta-speaker" ${entityHrefAttr(speakerHref(s, subjectHash("person", s.speaker)))}>${esc(s.speaker)}</a>${isWitness(s) ? ` <span class="topic-arc-witness">witness</span>` : ""}${s.party && !isUnattributed(s) ? ` <a class="meta-party" ${entityHrefAttr(subjectHash("party", s.party))}>${partyChipHTML(s.party)}</a>` : ""}</span>
        <span class="source-byline-sub">${esc(where)}</span>
      </span>`;
    li.appendChild(by);
    loadPhotoMap().then(() => {
      const url = !isUnattributed(s) ? photoUrlFor(s.speaker) : null;
      const face = by.querySelector(".source-face");
      if (url && face) face.innerHTML = `<img src="${esc(url)}" alt="" width="40" height="40" loading="lazy">`;
    });
  } else {
    const meta = s.machine === true && s.excerpt_label
      ? [s.excerpt_label, s.sponsor && `Sponsored by ${s.sponsor}`].filter(Boolean).map(esc).join(" · ")
      : receiptCalculation
      ? [s.source || "Published political disclosure records", "Calculated by Opax", s.date ? `Data updated ${fmtDate(s.date)}` : ""].filter(Boolean).map(esc).join(" · ")
      : s.resource?.startsWith("USER_CONTEXT_") || /^pay-\d+$/.test(s.resource || "")
      ? [s.source, s.dateLabel || (s.date ? fmtDate(s.date) : "")].filter(Boolean).map(esc).join(" · ")
      : metaHTML(s, { linkSpeaker: true, linkParty: true, portrait: !passage });
    if (meta) {
      const span = document.createElement("span");
      span.className = "source-meta";
      span.innerHTML = meta;
      li.appendChild(span);
      if (!passage) decorateMetaPortraits(li);
    }
  }
  if (passage && s.snippet?.trim()) {
    const quote = document.createElement("p");
    quote.className = "ask-source-passage";
    // Retrieval marks elided text with runs of ellipses; one is enough.
    const snippet = receiptCalculation
      ? s.snippet.replace(/\*\*/g, "").replace(/Calculated from donor-to-party edges in \/graph\/money(?:\.[a-z]+)?\.json\.?/g, "Based on published political disclosure records in Opax’s selected map.")
      : s.snippet;
    quote.textContent = snippet.trim().replace(/\s+/g, " ").replace(/^(?:[…\.]{1,3}\s*){2,}/, "… ").replace(/(?:\s*…){2,}/g, " …");
    li.appendChild(quote);
  }
  if (nameOnly) {
    const read = document.createElement("a");
    read.className = "source-read";
    read.href = `/doc/${s.slug}`;
    read.textContent = "Read the speech";
    li.appendChild(read);
  }
  if (passage) li.insertAdjacentHTML("beforeend", excerptNoticeHTML(s));
  if (isMultiSpeaker(s)) decorateMetaPortraits(li);
  return li;
}

/**
 * One speech in a report's reading list: the record's title (serif), the
 * speaker's byline, the brief (OPAX's own sentence, in the sans) and the way
 * into the record.
 */
function keySpeechItem(speech) {
  const item = document.createElement("li");
  item.className = "report-reading-item";

  const title = document.createElement("h4");
  title.className = "ui-row-title";
  title.textContent = isMultiSpeaker(speech) ? displayTitle(speech) : speech.title || displayTitle(speech);

  const byline = document.createElement("div");
  if (speech.speaker && !isUnattributed(speech)) {
    byline.className = "ui-byline";
    byline.appendChild(bylinePortrait(speech.speaker));
  }
  const identity = document.createElement("div");
  const nameLine = document.createElement("div");
  nameLine.className = "ui-byline-who";
  if (speech.speaker && !isMultiSpeaker(speech)) {
    const speaker = document.createElement("a");
    speaker.className = "ui-byline-name";
    if (hasEntityId(speech.speaker)) speaker.href = speakerHref(speech, subjectHash("person", speech.speaker));
    speaker.textContent = speech.speaker;
    nameLine.appendChild(speaker);
  }
  if (isMultiSpeaker(speech)) nameLine.innerHTML = speechIdentityHTML(speech);
  else if (!speech.speaker) nameLine.innerHTML = speechIdentityHTML(speech);
  else if (isWitness(speech)) nameLine.insertAdjacentHTML('beforeend', ' <span class="topic-arc-witness">witness</span>');
  if (speech.party && !isUnattributed(speech)) {
    const party = document.createElement("a");
    party.className = "meta-party";
    if (hasEntityId(speech.party)) party.href = subjectHash("party", speech.party);
    party.innerHTML = partyChipHTML(speech.party);
    nameLine.appendChild(party);
  }
  const quiet = document.createElement("span");
  quiet.className = "ui-byline-meta";
  const parliament = speech.state
    ? `${STATE_NAMES[speech.state] || speech.state} Parliament`
    : null;
  quiet.textContent = [parliament, fmtDate(speech.date || "")].filter(Boolean).join(" · ");
  identity.append(nameLine, quiet);
  byline.appendChild(identity);

  const brief = document.createElement("p");
  brief.className = "ui-row-text";
  brief.textContent = speech.brief;

  const link = document.createElement("a");
  link.className = "ui-source-link";
  link.href = `/doc/${speech.slug}`;
  link.textContent = "Read the speech";

  item.append(title, byline, brief, link);
  return item;
}

/** The reading list: one row per speech, a hairline between (each holds several lines). */
function reportReadingList(moments) {
  const list = document.createElement("ol");
  list.className = "ui-list report-reading-list";
  list.dataset.density = "airy";
  list.replaceChildren(...moments.map(keySpeechItem));
  return list;
}

// One engraved time scale for answers and searches. The geometry stays fixed
// at the public corpus window, so a sparse answer and a busy search remain
// directly comparable rather than each stretching to flatter its own dates.
const RECORD_FIRST_YEAR = 1993;
const RECORD_LAST_YEAR = 2026;
const RULER_LEFT = 16;
const RULER_RIGHT = 664;
const RULER_WIDTH = RULER_RIGHT - RULER_LEFT;

function rulerPoint(value) {
  const m = String(value || "").match(/^(\d{4})(?:-(\d{2})-(\d{2}))?/);
  if (!m) return null;
  const year = Number(m[1]);
  if (year < RECORD_FIRST_YEAR || year > RECORD_LAST_YEAR) return null;
  const at = Date.UTC(year, Number(m[2] || 7) - 1, Number(m[3] || 1));
  const start = Date.UTC(RECORD_FIRST_YEAR, 0, 1);
  const end = Date.UTC(RECORD_LAST_YEAR, 11, 31);
  const portion = Math.max(0, Math.min(1, (at - start) / (end - start)));
  const x = RULER_LEFT + portion * RULER_WIDTH;
  return { x, percent: (x / 680) * 100, year };
}

function rulerAxisHTML() {
  return [RECORD_FIRST_YEAR, 2000, 2010, 2020, RECORD_LAST_YEAR].map((year) => {
    const p = rulerPoint(`${year}-01-01`);
    const anchor = year === RECORD_FIRST_YEAR ? "start" : year === RECORD_LAST_YEAR ? "end" : "middle";
    return `<text class="date-ruler-year" x="${p.x.toFixed(2)}" y="73" text-anchor="${anchor}">${year}</text>`;
  }).join("");
}

function dateRulerLink({ percent, href, label }) {
  return `<a class="date-ruler-hit" style="--ruler-x:${percent.toFixed(3)}%" href="${esc(href)}"
    aria-label="${esc(label)}" title="${esc(label)}"></a>`;
}

function renderAskDateRuler(sources, isCited) {
  const box = $("ask-date-ruler");
  if (!box) return;
  const entries = (sources || []).map((source) => {
    const point = rulerPoint(source.date);
    return point && source.slug ? { source, point, cited: Boolean(isCited(source)) } : null;
  }).filter(Boolean).sort((a, b) => Number(a.cited) - Number(b.cited));
  if (!entries.length) { box.replaceChildren(); box.hidden = true; return; }
  const ticks = entries.map(({ point, cited }) =>
    `<line class="date-ruler-tick ${cited ? "is-cited" : "is-retrieved"}"
      x1="${point.x.toFixed(2)}" x2="${point.x.toFixed(2)}" y1="${cited ? 12 : 33}" y2="52"/>`).join("");
  box.innerHTML = `
    <h3 class="date-ruler-heading">Dates of the sources</h3>
    <div class="date-ruler-frame">
      <svg class="date-ruler-svg" viewBox="0 0 680 82" role="img" aria-label="Sources placed on a timeline from 1993 to 2026">
        <line class="date-ruler-axis" x1="${RULER_LEFT}" x2="${RULER_RIGHT}" y1="52" y2="52"/>
        ${ticks}${rulerAxisHTML()}
      </svg>
    </div>
    <p class="date-ruler-key">${(sources || []).some(source => isCited(source)) ? '<span><i class="is-cited"></i>Cited in the answer</span>' : ''}<span><i></i>Retrieved only</span></p>`;
  box.hidden = false;
}

function renderSearchDateRuler(years, q, f) {
  const box = $("search-date-ruler");
  if (!box) return;
  const counts = Object.entries(years || {}).map(([y, n]) => [Number(y), Number(n)])
    .filter(([y, n]) => y >= RECORD_FIRST_YEAR && y <= RECORD_LAST_YEAR && Number.isFinite(n) && n > 0);
  if (!counts.length) { box.replaceChildren(); box.hidden = true; return; }
  const max = Math.max(...counts.map(([, n]) => n));
  const byYear = Object.fromEntries(counts);
  // Annual bars retain their scale; five-year tap bands avoid overlapping
  // 44px hit areas on a phone. The final band ends at the last record year.
  const bands = [];
  for (let from = RECORD_FIRST_YEAR; from <= RECORD_LAST_YEAR; from += 5) {
    const to = Math.min(from + 4, RECORD_LAST_YEAR);
    const annual = Array.from({ length: to - from + 1 }, (_, i) => [from + i, byYear[from + i] || 0]);
    const total = annual.reduce((sum, [, n]) => sum + n, 0);
    const active = Number(f.from) === from && Number(f.to) === to;
    bands.push(`<a class="search-year-band" href="${esc(searchHash(q, { ...f, from: String(from), to: String(to) }, 1, lastSearch.sort))}"
      aria-label="Filter to ${from}–${to}: ${total.toLocaleString()} retrieved matches"${active ? ' aria-current="true"' : ''}>
      <span class="search-year-bars" aria-hidden="true">${annual.map(([year, n]) => `<i style="--year-height:${n / max * 100}%" title="${year}: ${n}"></i>`).join("")}</span>
      <span class="search-year-label" aria-hidden="true">${from}<br>–${String(to).slice(-2)}</span></a>`);
  }
  box.innerHTML = `<span class="date-ruler-heading">Matches by year</span>
    <span class="search-year-scale"><span>${max.toLocaleString()} matches</span></span>
    <nav class="search-year-chart" aria-label="Filter search by year range">${bands.join("")}</nav>`;
  box.hidden = false;
  // The chart is the year facet inside Filters: a band sets the years and applies.
  box.onclick = (e) => {
    const band = e.target.closest(".search-year-band");
    if (!band || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const target = new URL(band.href, location.origin).searchParams;
    $("f-from").value = target.get("from"); $("f-to").value = target.get("to");
    updateSearchYearsLabel();
    $("search-options-apply")?.click();
  };
}

// --- scroll quote rail ------------------------------------------------------
// As the reader scrolls the answer, the passage behind it fades up on the
// right: reading progress maps onto the CITED sources in list order. The [n]
// markers stay unwired (see the note above) — progress mapping paces the
// record alongside the answer without ever attributing a claim to a marker.

const quoteRail = { sources: [], idx: -1, raf: 0 };

function quoteCardHTML(s, i, n) {
  const full = (s.snippet || "").trim().replace(/\s+/g, " ");
  const meta = [
    s.kind === "speech" || isMultiSpeaker(s) ? speechIdentityHTML(s) : s.speaker ? `<span class="quote-speaker">${esc(s.speaker)}</span>` : "",
    s.party && !isUnattributed(s) ? partyChipHTML(s.party) : "",
    s.date ? esc(fmtDate(s.date)) : "",
  ].filter(Boolean).join(" · ");
  // Quote marks only around a real passage; with no snippet the title stands in.
  const body = full
    ? `“${esc(full.slice(0, 260))}${full.length > 260 ? "…" : ""}”`
    : esc(displayTitle(s));
  return `<span class="kicker">From the record · ${i + 1} of ${n}</span>` +
    `<blockquote>${body}</blockquote>` +
    (meta ? `<span class="quote-meta">${isMultiSpeaker(s) ? "" : `<span class="quote-portrait"></span>`}<span>${meta}</span></span>` : "") + excerptNoticeHTML(s);
}

function setQuoteRail(sources) {
  quoteRail.sources = (sources || []).filter(s => !s.resource?.startsWith("USER_CONTEXT_") && !/^receipt-(?:ranking|comparison|years)-/.test(s.resource || "") && !/^pay-\d+$/.test(s.resource || ""));
  quoteRail.idx = -1;
  updateQuoteRail();
}

// --- people rail ------------------------------------------------------------
// The rail opens on the people, not the passages: before a line has been read,
// the faces say whose words the answer rests on. The reader's first real
// scroll trades them for the quotes in the same slot, once and for good, so
// the rail never flickers between two panels on the way back up.

const peopleRail = { list: [], scrolled: false, base: 0, settleUntil: 0, fade: 0 };
const PEOPLE_MAX = 6;
/** Below this the page has not really moved: a trackpad twitch, not a read. */
const PEOPLE_SCROLL_PX = 24;
/* The card's out transition (see .people-card), plus a frame. */
const PEOPLE_FADE_MS = 280;

/**
 * The page also scrolls itself (the answer reveal, the hero folding away).
 * That motion is not the reader's, so hold the handover while it plays out.
 */
function holdPeopleRail(ms) {
  peopleRail.settleUntil = Math.max(peopleRail.settleUntil, Date.now() + ms);
  peopleRail.base = scrollY;
}

/** Distinct speakers behind these sources, in the order the answer cites them. */
function peopleFromSources(sources) {
  const seen = new Map();
  for (const s of sources || []) {
    const name = String(s.speaker || "").trim();
    if (!name || seen.has(name)) continue;
    seen.set(name, { name, party: s.party || "", state: s.state || "" });
  }
  return [...seen.values()];
}

function peopleCardHTML(people) {
  const rows = people.slice(0, PEOPLE_MAX).map((p) => {
    // Party where it is known; otherwise the parliament they sat in, which is
    // the only other thing a retrieved speech reliably says about a speaker.
    const sub = (p.party_now || p.party)
      ? partyChipHTML(p.party_now || p.party)
      : (p.state ? esc(STATE_NAMES[p.state] || p.state) : "");
    return `<li>` +
      `<a class="people-row" ${entityHrefAttr(subjectHash("person", p.name))} tabindex="-1">` +
      `<span class="people-face" data-speaker="${esc(p.name)}">` +
      `<span class="people-face-mono">${esc(p.name.slice(0, 1))}</span></span>` +
      `<span><span class="people-name">${esc(p.name)}</span>` +
      (sub ? `<span class="people-sub">${sub}</span>` : "") + `</span></a></li>`;
  }).join("");
  const rest = people.length - PEOPLE_MAX;
  return `<span class="kicker">Whose words this draws on</span>` +
    `<ul class="people-list">${rows}</ul>` +
    (rest > 0 ? `<p class="people-more">and ${rest} more in the sources</p>` : "");
}

/**
 * Hand the rail this answer's people. An answer that cites nobody nameable (a
 * procedural reply, or one drawn from news rather than speeches) leaves the
 * list empty and the quotes take the rail from the start, as they always did.
 */
function setPeopleRail(sources) {
  peopleRail.list = peopleRail.scrolled ? [] : peopleFromSources(sources);
  const card = $("people-card");
  card.innerHTML = peopleRail.list.length ? peopleCardHTML(peopleRail.list) : "";
  if (peopleRail.list.length) {
    loadPhotoMap().then(() => {
      for (const slot of card.querySelectorAll(".people-face[data-speaker]")) {
        const url = photoUrlFor(slot.dataset.speaker);
        if (url) slot.innerHTML = `<img src="${esc(url)}" alt="" width="28" height="28" loading="lazy" decoding="async">`;
      }
    });
  }
  updateQuoteRail();
}

/** A new question: the people clear, and the first-scroll gate is re-armed. */
function resetPeopleRail() {
  peopleRail.list = [];
  peopleRail.scrolled = false;
  clearTimeout(peopleRail.fade);
  $("people-card").classList.remove("shown");
  $("people-card").replaceChildren();
  // Long enough to cover the hero folding away 900ms in and its transition.
  holdPeopleRail(1600);
}

/** Has the reader scrolled, as opposed to the page moving under them? */
function notePeopleScroll() {
  if (peopleRail.scrolled) return;
  // Inside a settling window every sample is the new baseline, so the page's
  // own motion cannot accumulate into the threshold.
  if (Date.now() < peopleRail.settleUntil) { peopleRail.base = scrollY; return; }
  if (Math.abs(scrollY - peopleRail.base) < PEOPLE_SCROLL_PX) return;
  peopleRail.scrolled = true;
}

let heroWaitTimer = 0;
function updateQuoteRail() {
  const rail = $("quote-rail");
  const n = quoteRail.sources.length;
  const rect = $("ask-answer").getBoundingClientRect();
  // Room to the answer's right for the card (measured, so browser zoom and
  // odd widths are handled truthfully rather than by a breakpoint guess).
  const space = innerWidth - rect.right;
  // The sources list runs full width beneath the answer; the card yields
  // before that block climbs into its zone rather than sitting on top of it.
  const sourcesEl = $("ask-sources");
  const sourcesTop = sourcesEl.hidden ? Infinity : sourcesEl.getBoundingClientRect().top;
  const clearOfFrom = (top, h) => sourcesTop > top + (h || 280) + 12;
  const clearOf = (h) => clearOfFrom(innerHeight * 0.3, h);
  const clearOfSources = clearOf(rail.offsetHeight);
  // Both states want the same thing: room to the answer's right, and an answer
  // to sit beside. Narrow screens have no rail, so neither state appears.
  const room = space >= 348 && !$("ask-result").hidden && rect.height > 1;
  // The people hold the slot until the reader's first real scroll. Reduced
  // motion skips the state outright rather than snapping between two panels.
  // ...and only once the hero has finished folding away. A cached answer comes
  // back almost at once, so without this the rail faded up while the line above
  // was still collapsing and the two moves fought each other.
  const heroLeft = heroSettledAt - Date.now();
  if (heroLeft > 0) {
    clearTimeout(heroWaitTimer);
    heroWaitTimer = setTimeout(updateQuoteRail, heroLeft + 16);
  }
  // The rail sits at 30vh (see .quote-rail), but the ask form runs wider than
  // the answer, so a card placed to the ANSWER's right still lands under the
  // form's button while the form is on screen. The quote state avoids this by
  // waiting for the answer to scroll up; the people state shows before any
  // scroll by design, so it drops below the form instead of hiding.
  const peopleTop = Math.max(innerHeight * 0.3, $("ask-form").getBoundingClientRect().bottom + 16);
  const people = room && heroLeft <= 0 && peopleRail.list.length > 0 && !peopleRail.scrolled &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    rect.bottom > peopleTop + 24 && clearOfFrom(peopleTop, $("people-card").offsetHeight);
  // The card is fixed at 30vh: it may only appear once the answer's top has
  // actually scrolled up to that zone — otherwise it floats over the ask form
  // on short answers before any scrolling happens.
  const visible = room && !people && n > 0 &&
    rect.top < innerHeight * 0.3 + 8 && rect.bottom > innerHeight * 0.28 && clearOfSources;
  const peopleCard = $("people-card");
  // The people do not blink out. When the reader's first scroll takes the slot
  // from them the card keeps its place and fades; the rail is hidden only once
  // the fade has run, so hiding it cannot cut the transition short.
  const peopleLeaving = !people && peopleCard.classList.contains("shown");
  if (peopleLeaving) {
    clearTimeout(peopleRail.fade);
    peopleRail.fade = setTimeout(updateQuoteRail, PEOPLE_FADE_MS);
  }
  rail.hidden = !(visible || people || peopleLeaving);
  // Both states ride the answer's right edge, so the left is set for whichever
  // one is up, not only for the quotes.
  if (visible || people) rail.style.left = `${Math.round(rect.right + Math.min(48, space - 316))}px`;
  // Only the people state moves; the quotes keep the stylesheet's 30vh so they
  // stay aligned with the answer as it scrolls past. A card on its way out
  // holds the people's top, or it would jump up as it faded.
  rail.style.top = !visible && (people || peopleLeaving) ? `${Math.round(peopleTop)}px` : "";
  // The rail was display:none a statement ago; give the browser its zero state
  // to leave from, or the faces would land at full strength with no fade.
  if (people && !peopleCard.classList.contains("shown")) void peopleCard.offsetWidth;
  peopleCard.classList.toggle("shown", people);
  if (!visible) {
    quoteRail.idx = -1;
    // The rail can still be up with the people in it, so the quote has to be
    // put away by name rather than left to the rail's own hidden flag. A swap
    // already in flight would otherwise land on top of them.
    clearTimeout(quoteRail.swap);
    $("quote-card").classList.remove("shown");
    return;
  }
  // The reading line: whichever slice of the answer crosses it decides the quote.
  const progress = Math.min(1, Math.max(0, (innerHeight * 0.38 - rect.top) / rect.height));
  const idx = Math.min(n - 1, Math.floor(progress * n));
  if (idx === quoteRail.idx) return;
  quoteRail.idx = idx;
  const s = quoteRail.sources[idx];
  const card = $("quote-card");
  // Let the old quote fade out before the new one rises in; a swap mid-fade
  // (fast scrolling) simply restarts the timer with the newest quote.
  clearTimeout(quoteRail.swap);
  card.classList.remove("shown");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  quoteRail.swap = setTimeout(() => {
    card.innerHTML = quoteCardHTML(s, idx, n);
    card.onclick = (e) => { e.preventDefault(); goRoute(searchResultHref(s)); };
    void card.offsetWidth; // restart the fade-up from the bottom
    card.classList.add("shown");
    loadPhotoMap().then(() => {
      const url = !isUnattributed(s) ? photoUrlFor(s.speaker) : null;
      const slot = card.querySelector(".quote-portrait");
      if (url && slot && quoteRail.idx === idx) {
        slot.innerHTML = `<img src="${esc(url)}" alt="" width="28" height="28">`;
      }
    });
  }, reduced ? 0 : 260);
}

addEventListener("scroll", () => {
  if (quoteRail.raf) return;
  quoteRail.raf = requestAnimationFrame(() => {
    quoteRail.raf = 0;
    notePeopleScroll();
    updateQuoteRail();
  });
}, { passive: true });
addEventListener("resize", () => updateQuoteRail());
addEventListener("hashchange", () => updateQuoteRail());


// --- money answers ----------------------------------------------------------
// "Who gives money to gambling?" deserves figures, not only quotes. The AEC
// uncapped receipt export supplies factual totals; the map has its own capped file, so a
// money-intent question renders the structured answer INSTANTLY, while the
// model composes the words alongside.

let moneyData = null;
// The same graph with each donor and donor-to-party flow read through its typed
// cells (receiptGraph in donor-disclosure.js): each receipt once, from the
// party's own return, as on the donor and party pages. Every donor list on the
// site reads its figures from here; party nodes are unchanged.
let moneyReceipts = null;
let moneyDonationReceipts = null;
let moneyDonationScope = "";
let moneyReceiptScope = "";
let moneyDataPromise = null;
function loadMoneyData() {
  // Factual profiles and Ask share the uncapped parse. Map mounts load their capped file separately.
  moneyDataPromise ??= import('/donor-views.js?v=890db601f8').then((module) => Promise.all([module.loadMoneyGraph("/graph/money-receipts.json"), donorViewReady]).then(async ([d]) => {
    const {donationGraph} = await import("/money-receipts.js");
    moneyDonationReceipts = donationGraph(d);
    moneyDonationScope = module.receiptGraphScope(moneyDonationReceipts).replace(/^All receipt types/, "Donations only");
    moneyReceipts = module.receiptGraph(d);
    moneyReceiptScope = module.receiptGraphScope(moneyReceipts);
    // Do not combine receipt projection and the dependent view's DOM work
    // into one microtask. The same cached graph is published after yielding.
    await yieldMainThread();
    return d;
  }))
    .then((d) => (moneyData = d)).catch(() => null)
    .then((d) => { if (!d) moneyDataPromise = null; return d; });
  return moneyDataPromise;
}

// Never publish the small profile file as the full graph used by party pages,
// donor pages and Ask. loadMoneyGraph shares concurrent reads by file path.
async function loadProfileMoney() {
  if (moneyDataPromise) return moneyDataPromise;
  const helpers = await donorHelpersReady;
  if (!helpers) return null;
  try {
    const graph = await helpers.loadMoneyGraph("/growth/party-money/money-receipts/nodes.json");
    if (graph?.meta?.jurisdiction === "federal" && graph.meta.uncapped === true &&
        Array.isArray(graph.nodes) && graph.nodes.some(n => n?.kind === "party") &&
        graph.nodes.every(n => n?.label && (n.kind === "donor" || (n.kind === "party" && n.by_type_year)))) return graph;
  } catch { /* Fall back to the same federal selection below. */ }
  return loadMoneyData();
}

const MONEY_INTENT = /donat|donor|who (gives|takes|funds|pays)|money|funds?\b|funding|financ(es|ed|ing)|bankroll/i;
const INDUSTRY_ALIASES = {
  gambling: ["gambling", "pokies", "poker machine", "casino", "wagering", "betting", "bookmaker"],
  finance: ["bank", "finance", "financial", "insurance", "superannuation"],
  mining: ["mining", "miner", "resources sector"],
  fossil_fuels: ["coal", " gas", "oil ", "fossil", "petroleum", "energy compan"],
  property: ["property", "real estate", "developer", "construction"],
  unions: ["union"],
  media: ["media", "newspaper", "television", "broadcast"],
  tech: ["tech ", "technology", "platforms"],
  telecom: ["telco", "telecom"],
  pharmacy: ["pharmac", "chemist"],
  health: ["private health", "health insur", "hospital operator"],
  alcohol: ["alcohol", "liquor", "brewer", "wine industry"],
  hospitality: ["hotel", "clubs", "pub ", "hospitality"],
  defence: ["defence industry", "weapons", "arms "],
  agriculture: ["agricultur", "farm lobby"],
  retail: ["retail", "supermarket"],
  lobbying: ["lobby"],
};

function detectMoneyIndustry(q) {
  const s = ` ${q.toLowerCase()} `;
  if (!MONEY_INTENT.test(s)) return null;
  for (const [ind, aliases] of Object.entries(INDUSTRY_ALIASES)) {
    if (aliases.some((a) => s.includes(a))) return ind;
  }
  return null;
}

function industryLabel(ind) {
  return sharedIndustryName(ind);
}

function renderMoneyPanel(ind) {
  const box = $("ask-money");
  if (!moneyDonationReceipts) { box.hidden = true; return; }
  // A donor the parties' returns hold nothing from (only its own return does) is left out, as on the party page.
  const donors = moneyDonationReceipts.nodes.filter(
    (n) => n.kind === "donor" && (n.industry === ind || !moneyDonationReceipts.meta?.uncapped && n.group === ind) && hasPartyReceipts(n));
  if (!donors.length) { box.hidden = true; return; }
  const donorIds = new Set(donors.map((n) => n.id));
  const total = donors.reduce((a, n) => a + (n.total || 0), 0);
  const years = [
    Math.min(...donors.map((n) => n.firstYear || 9999)),
    Math.max(...donors.map((n) => n.lastYear || 0)),
  ];
  const byParty = new Map();
  for (const e of moneyDonationReceipts.edges) {
    if (!donorIds.has(e.source)) continue;
    const party = String(e.target).replace(/^party:/, "");
    byParty.set(party, (byParty.get(party) || 0) + (e.total || 0));
  }
  const partyRows = [...byParty.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const receipts = donors.reduce((a, n) => a + (n.count || 0), 0);
  const rankedDonors = donorRows(donors.map(n => [n.label,n.total || 0]), donorViewIndex, 8);
  box.hidden = false;
  box.innerHTML = `
    <p class="kicker">The money: ${esc(industryLabel(ind))} (AEC disclosures)</p>
    ${moneyDonationScope ? `<p class="entry-scope">${esc(moneyDonationScope)}. Uncapped recipient selection (AEC Donation Received)</p>` : ""}
    <div class="tiles">
      ${tile(fmtMoney(total), `received from ${industryLabel(ind)} sources`)}
      ${tile(String(donors.length), "receipt sources shown")}
      ${tile(receipts.toLocaleString(), `disclosed donation${receipts === 1 ? "" : "s"}`)}
      ${tile(`${years[0]}–${years[1]}`, "years covered")}
    </div>
    <div class="money-charts">
      ${barList(rankedDonors, { fmt: fmtMoney, heading: "Largest receipt sources", linkTo: (nm) => subjectHash("donor", nm) })}
      ${barList(partyRows, { fmt: fmtMoney, heading: "Where it went", linkTo: (nm) => subjectHash("party", nm), partyDots: true })}
    </div>
    <p class="fineprint">${esc(AEC_NOTE)}
      <a href="/money">Explore on the money map</a> ·
      <a href="/graph/money-receipts.json">Download the data</a></p>`;
  // Blocks rise in sequence (kicker, each figure, each chart, the note); fresh
  // nodes on every render, so a second question replays it. Motion is CSS-side.
  box.querySelectorAll(":scope > :not(.tiles, .money-charts), :scope > .tiles > .tile, :scope > .money-charts > .chart").forEach((el, i) => {
    el.classList.add("rise-in");
    el.style.setProperty("--i", i);
  });
}

/** "What did John Howard say about pokies?" → filter retrieval to the speaker. */
function parseSpeakerIntent(q) {
  const m = /^(?:what|how) (?:did|has|have|does|would|might) ([A-Za-z'\u2019 .-]{4,40}?) (?:say|said|says|propos(?:e|ed)|recommend(?:ed)?)(?: about| on)? /i.exec(q.trim());
  if (!m) return null;
  const who = m[1].trim();
  if (/\b(parliament|house|senate|mps?|senators?|government|labor|liberal|greens|nationals|coalition|minister|ministers|politicians?|members|people|courts?|they)\b/i.test(who)) return null;
  const words = who.split(/\s+/);
  // A lone word ("howard") passes so resolveSpeaker can try it as a surname
  // at submit time; it is dropped there unless it resolves to a real speaker.
  if (words.length > 4) return null;
  return who;
}

// --- speaker name resolution -------------------------------------------------
// The ARAG speaker filter matches origin collaborators exactly ("John Howard"),
// so casual inputs ("howard", "John howard", "McDONALD") resolve against
// speakers.json — [name, speech_count] rows exported from the corpus with the
// same normalization that produced the collaborator values (5+ speeches each).
// Bare-surname entries ("Hume") are real collaborator values from surname-only
// Hansard prints and compete as candidates like any full name.

const SPEAKER_NICKNAMES = { albo: "Anthony Albanese", scomo: "Scott Morrison" };

// Folded for matching only: curly and straight apostrophes, case and accents are one name.
function speakerKey(s) {
  return String(s || "").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[‘’ʼ`]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
}

/** One row per speakerKey: the most-used spelling, with every spelling's speeches. The record
 *  spells some names two ways ("Brendan O'Connor" 879, "Brendan O’Connor" 598), and the smaller
 *  spelling used to win the lookup (speeches-press-002); the Worker's speaker filter matches both. */
function mergeSpeakerRows(rows) {
  const merged = new Map();
  for (const [name, count] of rows || []) {
    const key = speakerKey(name), row = merged.get(key);
    if (!row) merged.set(key, { name, top: count, count });
    else { row.count += count; if (count > row.top) Object.assign(row, { name, top: count }); }
  }
  return [...merged.values()].sort((a, b) => b.count - a.count).map(({ name, count }) => [name, count]);
}

let speakersDirPromise = null;
function loadSpeakersDir() {
  speakersDirPromise ??= fetch("/speakers.json")
    .then((r) => r.json())
    .then((raw) => {
      const rows = mergeSpeakerRows(raw);
      const exact = new Map(), bySurname = new Map();
      for (const [name, count] of rows) {
        const key = speakerKey(name);
        exact.set(key, name);
        const sur = key.split(" ").pop();
        if (!bySurname.has(sur)) bySurname.set(sur, []);
        bySurname.get(sur).push([name, count]);
      }
      for (const list of bySurname.values()) list.sort((a, b) => b[1] - a[1]);
      return { exact, bySurname, names: rows.map(([n]) => n) };
    })
    .catch(() => null);
  return speakersDirPromise;
}

/** Casual name → canonical Hansard name, or null to leave the input as typed.
 * Full names casefix by exact match only; a lone surname resolves when one
 * person holds it, or when the biggest holder has 5x the speeches of the
 * next — never a guess between comparable namesakes. */
async function resolveSpeaker(input) {
  const key = speakerKey(input);
  if (!key) return null;
  const dir = await loadSpeakersDir();
  if (!dir) return null;
  const nick = SPEAKER_NICKNAMES[key];
  if (nick && dir.exact.has(speakerKey(nick))) return nick;
  if (key.includes(" ")) return dir.exact.get(key) || null;
  const holders = dir.bySurname.get(key) || [];
  if (holders.length === 1) return holders[0][0];
  if (holders.length > 1 && holders[0][1] >= 5 * holders[1][1]) return holders[0][0];
  return null;
}

// Every speaker input shares one <datalist> typeahead over the directory,
// populated lazily the first time any of them takes focus.
let speakersDatalistStarted = false;
function ensureSpeakersDatalist() {
  if (speakersDatalistStarted) return;
  speakersDatalistStarted = true;
  loadSpeakersDir().then((dir) => {
    if (!dir?.names || $("speakers-list")) return;
    const dl = document.createElement("datalist");
    dl.id = "speakers-list";
    for (const name of dir.names) {
      const o = document.createElement("option");
      o.value = name;
      dl.appendChild(o);
    }
    document.body.appendChild(dl);
  });
}
for (const id of ["a-speaker", "f-speaker"]) {
  $(id)?.addEventListener("focus", ensureSpeakersDatalist, { once: true });
}


// --- subject entries (the encyclopedia) -------------------------------------
// Every donor, party and parliamentarian gets an entry page: an infobox of
// quick facts, honest fun-facts computed from the disclosed data, and a mini
// 3D money map seeded at the subject — click any bubble to jump to ITS page.

let subjectMapHandle = null;
let currentSubjectKey = null;
// The address segment of the person page on screen (a slug or a name), so a route to the same person keeps it.
let subjectSegment = "";

// The page's map renders only while it can be seen: it pauses when it scrolls
// off-screen and while any dialog stands over it (the Explain scene is a
// second WebGL loop, and two at once stutter on a laptop).
const subjectMapPauses = new Set();
let subjectMapObserver = null;
function pauseSubjectMap(reason, on) {
  if (on) subjectMapPauses.add(reason); else subjectMapPauses.delete(reason);
  subjectMapHandle?.setPaused?.(subjectMapPauses.size > 0);
}
function watchSubjectMap(el) {
  subjectMapObserver?.disconnect();
  subjectMapPauses.delete("offscreen");
  if (!("IntersectionObserver" in window)) return;
  subjectMapObserver = new IntersectionObserver((entries) => pauseSubjectMap("offscreen", !entries[entries.length - 1].isIntersecting), { threshold: 0.05 });
  subjectMapObserver.observe(el);
}
document.addEventListener("close", (e) => { if (e.target instanceof HTMLDialogElement) pauseSubjectMap("dialog", document.querySelector("dialog[open]") !== null); }, true);

function destroySubjectMap() {
  subjectMapObserver?.disconnect();
  subjectMapObserver = null;
  subjectMapPauses.clear();
  if (subjectMapHandle) {
    try { subjectMapHandle.destroy(); } catch { /* already gone */ }
    subjectMapHandle = null;
  }
}


// House icon idiom: stroked, never filled, rounded caps, 20-unit grid.
const ICONS = {
  ask: '<path d="M3 4.5h14v9H9.5L6 16.5v-3H3z"/><path d="M8.2 8.6c0-1 .8-1.7 1.8-1.7s1.8.7 1.8 1.6c0 1.2-1.8 1.3-1.8 2.4"/><path d="M10 12.9h.01"/>',
  search: '<circle cx="9" cy="9" r="5.2"/><path d="M13 13l4 4"/>',
  download: '<path d="M10 3v9"/><path d="M6.5 8.5L10 12l3.5-3.5"/><path d="M3.5 15.5h13"/>',
  speeches: '<path d="M4 3.5h12v13H4z"/><path d="M7 7h6M7 10h6M7 13h4"/>',
  external: '<path d="M8 4H4v12h12v-4"/><path d="M11 3.5h5.5V9"/><path d="M16.5 3.5L9.5 10.5"/>',
  map: '<circle cx="6" cy="7" r="2.2"/><circle cx="14" cy="5.5" r="1.7"/><circle cx="12" cy="13.5" r="2.6"/><path d="M7.9 8.1l2.4 3.3M13.3 7.1l-.7 4"/>',
  cite: '<path d="M7.6 6.3c-1.7.6-2.8 2-2.8 3.9 0 1.2.8 2 1.9 2s1.9-.8 1.9-1.9c0-1-.7-1.8-1.7-1.9"/><path d="M15 6.3c-1.7.6-2.8 2-2.8 3.9 0 1.2.8 2 1.9 2s1.9-.8 1.9-1.9c0-1-.7-1.8-1.7-1.9"/>',
  link: '<path d="M8.3 11.7l3.4-3.4"/><path d="M9.2 13.6l-1.7 1.7a2.85 2.85 0 0 1-4-4l2.5-2.5a2.85 2.85 0 0 1 4 0"/><path d="M10.8 6.4l1.7-1.7a2.85 2.85 0 0 1 4 4L14 11.2a2.85 2.85 0 0 1-4 0"/>',
  entry: '<path d="M5 3.5h10v13H5z"/><path d="M8 7.5h4M8 10.5h4"/>',
  prev: '<path d="M12 4.5L6.5 10l5.5 5.5"/>',
  next: '<path d="M8 4.5L13.5 10 8 15.5"/>',
};

function iconSvg(name) {
  return `<svg class="btn-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

/** An action link on the shared button: icon + label; primary = navy fill. */
function actionBtn(icon, href, label, { external = false, primary = false } = {}) {
  // Nowhere to go: drawn as the action, but plainly not one you can press.
  if (!entityHrefAttr(href)) return `<span class="ui-button" aria-disabled="true">${iconSvg(icon)}<span>${esc(label)}</span></span>`;
  const ext = external ? ` rel="noopener" target="_blank"` : "";
  return `<a class="ui-button"${primary ? ' data-variant="primary"' : ""} href="${esc(href)}"${ext}>` +
    `${iconSvg(icon)}<span>${esc(label)}${external ? " ↗︎" : ""}</span></a>`;
}

/** A page's "Explain" action: a link to /money/explain for the graph IDs it names (money-explain.js).
 *  Its look in an action column lives in money-explain.css, linked once here. */
function explainBtn(query, label, { primary = false } = {}) {
  if (!document.querySelector("link[data-money-explain]")) {
    const sheet = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/money-explain.css?v=98bb42435e" });
    sheet.dataset.moneyExplain = "";
    document.head.append(sheet);
  }
  return `<a class="ui-button"${primary ? ' data-variant="primary"' : ""} data-explain-link href="${esc(`/money/explain?${new URLSearchParams(query)}`)}">` +
    `${iconSvg("map")}<span>${esc(label)}</span></a>`;
}


// --- portraits & monograms ---------------------------------------------------
// 200 self-hosted MP portraits (WebP, sourced from official APH/OpenAustralia
// photos by the ingest pipeline) keyed by normalised full name. Donors get
// industry-coloured monogram tiles — most are private companies with no clean,
// legally safe logo source.

// The files that say who is who (whose face, which pid, whose votes, pay, expenses, interests) are
// fetched with { cache: "no-cache" }: the browser revalidates its copy (an ETag round trip, a 304 with
// no body when nothing changed), so a corrected identity reaches a returning reader on the next load
// instead of after a stale day. Headers alone cannot retire a copy cached under the old ones
// (docs/PHOTOS.md, "Caches"; the bills use the same rule).
let photoMap = null;
let photoMapPromise = null;
function loadPhotoMap() {
  photoMapPromise ??= fetch("/photos/people.json", { cache: "no-cache" })
    .then((r) => r.json()).then((d) => (photoMap = d)).catch(() => null);
  return photoMapPromise;
}

function photoIdFor(name) {
  return photoMap?.[String(name || "").trim().toLowerCase()] || null;
}
function photoUrlFor(name) {
  const pid = photoIdFor(name);
  return pid ? `/photos/${pid}.webp` : null;
}

// Portraits keyed "wd-<QID>" come from Wikimedia Commons under a per-file licence
// (photos/credits.json, written by scripts/fetch_commons_portraits.py). The credit is
// the licence condition, so it stays visible: at the foot of a person page's rail. Numeric keys are
// the official APH portraits (via OpenAustralia) under the site-wide CC BY-NC-ND and
// need no per-image line.
let portraitCreditsPromise = null;
async function renderPortraitCredit(name, key) {
  const id = photoIdFor(name);
  if (!id || !id.startsWith("wd-")) return;
  portraitCreditsPromise ??= fetch("/photos/credits.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const c = (await portraitCreditsPromise)?.[id];
  if (!c || currentSubjectKey !== key) return;
  const who = c.artist || c.credit || "author not recorded";
  const lic = c.licence ? (c.licence_url
    ? `, <a href="${esc(c.licence_url)}" rel="noopener" target="_blank">${esc(c.licence)}</a>` : `, ${esc(c.licence)}`) : "";
  const page = safeUrl(c.page);
  const credit = `${esc(who)}${lic}, via ${page ? `<a href="${esc(page)}" rel="noopener" target="_blank">Wikimedia Commons ↗︎</a>` : "Wikimedia Commons"}`;
  // On a person page the credit stays visible, at the foot of the rail.
  const line = $("person-photo-credit");
  if (line) { line.innerHTML = `Photo: ${credit}`; line.hidden = false; return; }
  $("subject-infobox")?.querySelector("dl")?.insertAdjacentHTML("beforeend", `<dt>Photo</dt><dd>${credit}</dd>`);
}

// Voting records for the same 200 people, exported from the division tables
// by scripts/export_votes.py and served static; keyed by the portrait id.
// Fetched only by the front-page encyclopedia slider.
let votesData = null;
let votesPromise = null;
function loadVotes() {
  votesPromise ??= fetch("/votes.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).then((d) => (votesData = d)).catch(() => null);
  return votesPromise;
}

// Records join on who a person is, never on which portrait they have: the roster's pid is verified
// (scripts/roster_identity.py), and each export's own name index names its people. A portrait key can
// be a Commons id, or once was somebody else's (docs/PHOTOS.md, "Identity check").
function votesFor(name, pid) {
  const keys = [pid, ...(votesData?._names?.[String(name || "").trim().toLowerCase()] || [])].filter(Boolean);
  return keys.map((k) => votesData?.[k]).find((r) => r && typeof r === "object") || null;
}

let personUrls = null;
const personUrl = name => personUrls?.personUrl(name) || '/subject/person';
const personUrlsReady = import('/canonical-urls.js?v=3248d0175f').then(module => { personUrls = module; });

function subjectHash(kind, label) {
  // Person links use the roster's verified slugs and reviewed name aliases.
  if (!hasEntityId(label) || !hasEntityId(kind)) return null;
  if (kind === "person") return personUrl(label);
  if (kind === "donor") return donorDisclosure(disclosedDonor(label)).href;
  const slug = kind === "party" ? personSlug(label) : null;
  return `/subject/${kind}/${slug || encodeURIComponent(label)}`;
}

/* --- person slugs -------------------------------------------------------------
   /api/person-slugs is the Worker's slug -> name map (src/person-slug.ts): the
   roster's people, one slug each. It is fetched once at boot to resolve profile routes;
   links use the built canonical URL lookup. personSlug() must match the Worker's:
   test/person-slug.test.mjs holds the two together. */
const personSlugs = { byName: new Map(), bySlug: new Map(), ready: null };
function personSlug(name) {
  return String(name ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/['’‘ʼ`.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** The suffixed slug a spelling twin held (src/person-slug.ts twinSlug), kept as a forward once folded. */
function twinPersonSlug(name) {
  return `${personSlug(name)}-${Array.from(String(name ?? "")).map((c) => c.codePointAt(0).toString(16)).join("")}`;
}

/** Point each sponsor link at the roster row the bill names (sponsor-person.js: the bill's person ID
 *  decides, never a surname print); an unresolved sponsor stays plain text. */
const sponsorSummaries = new Map();
async function loadSponsorSummary(bill) {
  const path = await growthModules.sponsorSummaryPath(bill);
  if (!path) return null;
  if (!sponsorSummaries.has(path)) sponsorSummaries.set(path, fetch(path).then(r=>r.ok?r.json():null).catch(()=>null));
  return sponsorSummaries.get(path);
}
async function linkBillSponsors(root, bill) {
  if (!bill.sponsor) {
    root.querySelector(".growth-ask")?.setAttribute("data-questions-ready", "true");
    return;
  }
  const summary = await loadSponsorSummary(bill);
  if (!root.isConnected || root.querySelector(".growth-ask-form")?.dataset.recordKey !== bill.key) return;
  const person = summary?.person;
  for (const printed of root.querySelectorAll("[data-sponsor]")) {
    if (!person) continue;
    const a = document.createElement("a");
    a.href = subjectHash("person", person.name);
    a.textContent = person.name;
    printed.replaceWith(a);
  }
  appendGrowthQuestions(root, growthModules.billQuestions(bill, person ? [person] : []), "bill");
  root.querySelector(".growth-ask")?.setAttribute("data-questions-ready", "true");
}
function loadPersonSlugs() {
  personSlugs.ready ??= fetch("/api/person-slugs").then((r) => (r.ok ? r.json() : null)).then((data) => {
    for (const [slug, name] of Object.entries(data?.slugs || {})) {
      personSlugs.bySlug.set(slug, name);
      personSlugs.byName.set(name, slug);
    }
    upgradePersonLinks(document);
  }).catch(() => { /* names still work as addresses */ });
  return personSlugs.ready;
}
/** Links written before the slugs arrived (and by modules with their own URL builders). */
function upgradePersonLinks(root) {
  for (const a of root.querySelectorAll('a[href^="/subject/person/"]')) {
    const href = a.getAttribute("href");
    const cut = href.search(/[?#]/);
    const path = cut < 0 ? href : href.slice(0, cut);
    let name;
    try { name = decodeURIComponent(path.slice("/subject/person/".length)); } catch { continue; }
    const slug = personSlugs.byName.get(name);
    if (slug && slug !== name) a.setAttribute("href", `/subject/person/${slug}${cut < 0 ? "" : href.slice(cut)}`);
  }
}

const DECLARED_BUCKET_LABELS = {
  shareholdings: "Shareholding", real_estate: "Real estate", trusts: "Trust",
  directorships: "Directorship", gifts: "Gift", travel: "Sponsored travel or hospitality",
  memberships: "Membership or office", liabilities: "Liability",
  other: "Other interest",
};
let recentInterestsPromise = null;
function loadRecentInterests() {
  recentInterestsPromise ??= fetch("/interests/recent.json")
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => {
      if (Array.isArray(d?.items)) return d;
      recentInterestsPromise = null;
      return null;
    });
  return recentInterestsPromise;
}

function partyMapForRoster(roster) {
  const map = new Map();
  for (const p of roster?.people || []) {
    const party = p.party_now || p.party;
    if (!party) continue;
    for (const name of [p.name, p.full]) {
      if (name) map.set(String(name).toLowerCase(), party);
    }
  }
  return map;
}

function declaredTieHTML(ties) {
  ties = growthModules.publicOrganisationTies(Array.isArray(ties) ? ties : []);
  if (!ties.length) return "";
  return `<p class="declared-match">Name match: ${ties.map((tie) => {
    const kinds = Array.isArray(tie.kinds) ? tie.kinds : [tie.kind];
    const labels = [];
    if (kinds.includes("donor")) labels.push(`AEC donor${tie.industry ? ` · ${industryLabel(tie.industry)}` : ""}`);
    if (kinds.includes("lobbyist")) labels.push("registered lobbying firm");
    if (kinds.includes("fits")) labels.push("FITS registrant");
    const org = tie.donor_id ? donorNameHTML(tie.organisation)
      : safeUrl(tie.fits_url) ? `<a href="${esc(tie.fits_url)}" rel="noopener" target="_blank">${esc(tie.organisation)} ↗︎</a>` : `<span>${esc(tie.organisation)}</span>`;
    return `${org}${labels.length ? ` <span class="result-meta">${esc(labels.join(" · "))}</span>` : ""}`;
  }).join("; ")}. Exact names only; this identifies a shared name across public registers, not wrongdoing.</p>`;
}

function declaredRowHTML(item, partyByName, { showDate = true } = {}) {
  const party = partyByName.get(String(item.name || "").toLowerCase());
  const source = safeUrl(item.url);
  const photo = photoUrlFor(item.name);
  const chamber = item.chamber === "house" ? "House" : item.chamber === "senate" ? "Senate"
    : item.chamber === "qld_la" ? "Queensland Legislative Assembly" : jurName(item.jurisdiction);
  const category = DECLARED_BUCKET_LABELS[item.bucket] || String(item.bucket || "Interest").replace(/_/g, " ");
  const kind = item.kind === "deletion" ? "Deletion" : "Addition";
  const holder = item.holder === "self" ? "Holder listed as member"
    : item.holder === "spouse" ? "Holder listed as spouse or partner"
    : item.holder === "children" ? "Holder listed as dependent child" : "Holder not stated";
  const sourceText = item.page ? `page ${Number(item.page) || 1}` : "register";
  return `<li class="declared-row${item.kind === "deletion" ? " interests-deleted" : ""}">
    ${showDate ? `<time datetime="${esc(item.date)}">${esc(fmtDate(item.date))}</time>` : ""}
    <span class="declared-portrait">${photo
      ? `<img src="${esc(photo)}" width="48" height="48" loading="lazy" decoding="async" alt="">`
      : `<span aria-hidden="true"></span>`}</span>
    <div class="declared-entry">
      <div class="declared-person"><a ${entityHrefAttr(subjectHash("person", item.name))}>${esc(item.name)}</a>${party ? ` ${partyChipHTML(party)}` : ""}${chamber ? ` <span class="result-meta">${esc(chamber)}</span>` : ""}</div>
      <div class="declared-kind">${esc(kind)} · ${esc(category)} · ${holder}${item.ocr ? ` <span class="result-meta">· machine-read from a scan</span>` : ""}</div>
      <p class="declared-description">“${esc(item.description || "")}”${source ? ` <a class="declared-source-link" href="${esc(source)}" rel="noopener" target="_blank">${esc(sourceText)} ↗︎</a>` : ""}</p>
      ${declaredTieHTML(item.ties)}
    </div>
  </li>`;
}

function weekStart(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function declaredLedgerHTML(items, partyByName) {
  const weeks = new Map();
  for (const item of items) {
    const week = weekStart(item.date);
    if (!weeks.has(week)) weeks.set(week, new Map());
    const days = weeks.get(week);
    if (!days.has(item.date)) days.set(item.date, []);
    days.get(item.date).push(item);
  }
  return `<div class="declared-ledger">${[...weeks].map(([week, days]) => `
    <section class="declared-week" aria-labelledby="declared-week-${week}">
      <h3 id="declared-week-${week}">Week of ${esc(fmtDate(week))}</h3>
      ${[...days].map(([day, rows]) => `<section class="declared-day">
        <h4>${esc(fmtDate(day))}</h4>
        <ul class="subject-list" role="list">${rows.map((item) => declaredRowHTML(item, partyByName)).join("")}</ul>
      </section>`).join("")}
    </section>`).join("")}</div>`;
}

function declaredPage(items, partyByName, { category = "", party = "", person = "", pid = null, q = "", page = 1 } = {}) {
  const normalise = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const terms = normalise(q).trim().split(/\s+/).filter(Boolean);
  const matches = items.filter((item) => {
    const itemParty = partyByName.get(String(item.name || "").toLowerCase()) || "";
    if (category && item.bucket !== category || party && itemParty !== party) return false;
    // Keep old name-only links usable. A supplied register key must never fall back to a shared name.
    if (pid !== null ? item.person_id !== pid : person && normalise(item.name) !== normalise(person)) return false;
    const text = normalise([item.name, item.description, itemParty, item.kind, item.date,
      DECLARED_BUCKET_LABELS[item.bucket] || item.bucket, item.jurisdiction, item.chamber,
      ...(item.ties || []).map((tie) => tie.organisation)].join(" "));
    return terms.every((term) => text.includes(term));
  });
  const pages = Math.max(1, Math.ceil(matches.length / 20));
  const requested = Number(page);
  const current = Math.min(pages, Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 1));
  return { items: matches.slice((current - 1) * 20, current * 20), page: current, pages };
}

async function renderDeclaredPage(params, manageFocus) {
  // A newer render (a filter change, a route) owns the list once it starts.
  const run = renderDeclaredPage.run = (renderDeclaredPage.run || 0) + 1;
  const root = $("declared-list");
  root.innerHTML = `<div id="declared-loader" class="subject-loader" role="status"></div>`;
  showPageLoader("declared-loader", "Opening the register ledger.");
  await growthModulesReady;
  const [data, roster] = await Promise.all([loadRecentInterests(), loadParliamentarians(), loadPhotoMap()]);
  if (run !== renderDeclaredPage.run) return;
  clearPageLoader("declared-loader");
  const items = Array.isArray(data?.items) ? data.items : [];
  const available = data?.meta?.available;
  const count = Number.isInteger(available) && available > items.length
    ? `${items.length.toLocaleString("en-AU")} most recent of ${available.toLocaleString("en-AU")} changes` : "Registers of interests";
  const scope = items.length && items.every(item => item.jurisdiction === "federal") ? "Federal entries only"
    : items.length && items.every(item => item.jurisdiction === "qld") ? "Queensland entries only" : "";
  $("declared-updated").innerHTML = data ? sourceLineHTML({
    updated: data.meta?.generated || "", dateLabel: "As at", source: count, state: scope,
    originals: [
      { label: "Federal registers of interests", href: "https://www.aph.gov.au/Senators_and_Members/Parliamentarian_Search_Results/Registers_of_Interests" },
      { label: "Queensland register of interests", href: "https://www.parliament.qld.gov.au/Members/Current-Members/Register-of-Interests" },
    ],
    notes: ["Search and filters cover the dated changes in this snapshot. Each entry carries the date recorded in the register.",
      scope === "Federal entries only" ? "Queensland entries are available in the register snapshot, outside this list of federal changes." : ""],
  }) : "";
  // No file is an error, not an empty ledger.
  if (!data) {
    $("declared-pagination").innerHTML = "";
    $("declared-summary").hidden = true;
    root.innerHTML = `<p class="status" role="alert">The register ledger could not be loaded. <a href="${esc(location.pathname + location.search)}">Try again</a></p>`;
    return;
  }
  if (!items.length) {
    root.innerHTML = `<p class="status">This snapshot contains no dated changes.</p>`;
    return;
  }
  const partyByName = partyMapForRoster(roster);
  const bucket = params.get("category") || "";
  const party = params.get("party") || "";
  const pid = params.get("pid");
  const person = pid === null ? params.get("person") || "" : items.find(item => item.person_id === pid)?.name || "";
  const query = params.get("q") || "";
  const searchInput = $("declared-query");
  searchInput.value = query;
  const bucketSelect = $("declared-bucket");
  const partySelect = $("declared-party");
  const buckets = [...new Set(items.map((x) => x.bucket).filter(Boolean))]
    .sort((a, b) => (DECLARED_BUCKET_LABELS[a] || a).localeCompare(DECLARED_BUCKET_LABELS[b] || b));
  const parties = [...new Set(items.map((x) => partyByName.get(String(x.name || "").toLowerCase())).filter(Boolean))].sort();
  bucketSelect.innerHTML = `<option value="">All</option>${buckets.map((b) => `<option value="${esc(b)}">${esc(DECLARED_BUCKET_LABELS[b] || b)}</option>`).join("")}`;
  partySelect.innerHTML = `<option value="">All</option>${parties.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}`;
  bucketSelect.value = buckets.includes(bucket) ? bucket : "";
  partySelect.value = parties.includes(party) ? party : "";
  const result = declaredPage(items, partyByName, {
    category: bucketSelect.value, party: partySelect.value, person, pid, q: query, page: params.get("page") || 1,
  });
  const scoped = pid !== null || !!person;
  $("declared-summary").hidden = !scoped;
  $("declared-summary").innerHTML = scoped
    ? `${person ? `For <a ${entityHrefAttr(subjectHash("person", person))}>${esc(person)}</a> · ` : ""}<a href="/declared">View everyone</a>` : "";
  const pageHref = (page) => {
    const next = new URLSearchParams(params);
    if (page > 1) next.set("page", String(page)); else next.delete("page");
    return `/declared${next.size ? `?${next}` : ""}`;
  };
  const pager = (label) => `<nav class="declared-pagination" aria-label="${label}">
    ${result.page > 1 ? `<a class="ui-button" href="${esc(pageHref(result.page - 1))}">Previous</a>` : `<button type="button" class="ui-button" disabled>Previous</button>`}
    <span aria-live="polite">Page ${result.page} of ${result.pages}</span>
    ${result.page < result.pages ? `<a class="ui-button" href="${esc(pageHref(result.page + 1))}">Next</a>` : `<button type="button" class="ui-button" disabled>Next</button>`}
  </nav>`;
  $("declared-pagination").innerHTML = result.items.length ? pager("Declarations pages") : "";
  const empty = scoped && !bucketSelect.value && !partySelect.value && !query.trim()
    ? "This snapshot lists no recent changes for this register. Check the original register for other entries."
    : "No changes in this snapshot match these filters.";
  root.innerHTML = result.items.length ? declaredLedgerHTML(result.items, partyByName) + pager("Declarations pages, bottom") : `<p class="status" role="status">${empty}</p>`;
  const navigate = () => {
    const next = new URLSearchParams();
    if (bucketSelect.value) next.set("category", bucketSelect.value);
    if (partySelect.value) next.set("party", partySelect.value);
    if (person) next.set("person", person);
    if (pid !== null) next.set("pid", pid);
    if (searchInput.value.trim()) next.set("q", searchInput.value.trim());
    goRoute(`/declared${next.size ? `?${next}` : ""}`);
  };
  bucketSelect.onchange = navigate;
  partySelect.onchange = navigate;
  $("declared-filters").onsubmit = (event) => { event.preventDefault(); navigate(); };
  // Chrome can deliver the search event after Back has restored an empty
  // query. Only clear an active search, or this would reset the page too.
  searchInput.onsearch = () => { if (query && !searchInput.value) navigate(); };
  if (manageFocus) $("panel-declared").querySelector("h1")?.focus?.({ preventScroll: true });
}

// Declared interests on person pages: the registers of members' interests
// (House 48th, Senate 48th, QLD 58th) exported by scripts/export_interests.py
// as /interests/index.json plus one file per person. Facts with a link to the
// page of the source PDF, never the statement re-rendered (aph.gov.au is
// CC BY-NC-ND). Federal people are keyed by the portrait id; QLD and unmatched
// members by a name slug the index resolves. The slot is placed synchronously
// so the section keeps its position however long the fetches take.
async function renderPersonVicGifts(name, sections, roster) {
  if (!roster?.representation?.some(r => r.jurisdiction === 'vic')) return;
  const styled = vicGiftsStyles();
  const key = currentSubjectKey, slot = document.createElement('div');
  sections.appendChild(slot);
  await Promise.all([personUrlsReady, registerTablesReady]);
  const path = personUrl(name);
  const response = await fetch('/api/register/vic-gifts?' + new URLSearchParams({person:path,view:'person'})).catch(() => null);
  const data = response?.ok ? await response.json().catch(() => null) : null;
  if (currentSubjectKey !== key || !slot.isConnected || !data?.html) { slot.remove(); return; }
  await styled;
  if (currentSubjectKey !== key || !slot.isConnected) { slot.remove(); return; }
  slot.innerHTML = data.html;
  registerTables.hydrateRegisterTables(slot);
}

/* The Victorian gifts section's plum accent and ink links live in vic-gifts.css. The Worker
   links it on a person page it serves; a member reached inside the app gets it here, linked
   once, before the register is fetched. Settles when the sheet has loaded or failed, or after
   a second at most: a cold cache never draws the section in the money green for a frame,
   and a sheet that never answers does not hold the section back. */
function vicGiftsStyles() {
  let link = document.querySelector('link[data-vic-gifts-style]');
  if (link?.vicGiftsReady) return link.vicGiftsReady;
  const fresh = !link;
  if (fresh) {
    link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/vic-gifts.css?v=1ca1219d32' });
    link.dataset.vicGiftsStyle = '';
  }
  // The Worker's own link may have loaded already; a new one is watched before it is added.
  link.vicGiftsReady = !fresh && link.sheet ? Promise.resolve() : new Promise((resolve) => {
    const done = () => { clearTimeout(cap); resolve(); };
    const cap = setTimeout(done, 1000);
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
  });
  if (fresh) document.head.append(link);
  return link.vicGiftsReady;
}

/* The Senate's own video of this senator's first speech (public/video-card.js): a navy
   card that loads YouTube's player only when pressed. Matched by the slug the fetcher
   (scripts/senate_video/) wrote from the roster row this page stands on, never by
   a printed surname: this page's slug, or its roster pid where the title prints its
   surname (a bare-surname row like "Gatenby" opens under the full-name row the
   electorate reference adds, with the same pid). No match, no section. */
async function renderPersonFirstSpeech(name, sections, roster) {
  const key = currentSubjectKey, slot = document.createElement("section");
  slot.id = "person-first-speech";
  sections.appendChild(slot);
  const [data, cards] = await Promise.all([
    fetch("/video/senate.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    import("/video-card.js").catch(() => null),
    loadPersonSlugs(),
  ]);
  const rows = cards?.personVideos(data?.videos, personSlugs.byName.get(roster?.name ?? name), roster) || [];
  if (currentSubjectKey !== key || !slot.isConnected || !rows.length) { slot.remove(); return; }
  slot.innerHTML = `<h2 class="subject-section-title">First speech</h2>
    <div class="video-cards">${rows.map((v) => cards.videoCardHTML(v)).join("")}</div>
    <p class="video-more"><a href="/video/senate?kind=first-speech">All first speeches</a></p>
    ${sourceLineHTML({ updated: String(rows[0].published || "").slice(0, 10), dateLabel: "Published", source: "AuSenate YouTube channel",
      originals: [{ label: "AuSenate: The Senate Public Information Office", href: "https://www.youtube.com/@AuSenate" }] })}`;
  cards.wireVideoCards(document);
}

// Profiles count every addition and deletion. The separate ledger keeps a
// limited selection of dated changes, with repeated copies removed.
function recentInterestLinkHTML(data, id, recent) {
  if (!recent) return 'Recent changes could not be loaded. <button type="button" class="ui-button" data-ui-size="compact">Try again</button>';
  const count = recent.items.filter(item => item.person_id === id).length;
  const snapshot = recent.meta?.generated ? `the ${esc(fmtDate(recent.meta.generated))} snapshot` : "this snapshot";
  if (!count) return `The recent changes list for ${snapshot} has no entries for this member.`;
  const query = new URLSearchParams({person: data.name, pid: id});
  return `<a href="/declared?${esc(query.toString())}">View ${count} recent change${count === 1 ? "" : "s"}</a> in ${snapshot}.`;
}

async function renderPersonInterests(name, personId, sections, onRecord = () => {}) {
  const key = currentSubjectKey;
  const slot = document.createElement("div");
  slot.id = "subject-interests";
  slot.dataset.accent = "interests";
  sections.appendChild(slot);
  const getJSON = (url, init) => fetch(url, init).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  renderPersonInterests.index ??= getJSON("/interests/index.json", { cache: "no-cache" });
  const index = await renderPersonInterests.index;
  if (currentSubjectKey !== key) return;
  const lname = String(name || "").trim().toLowerCase();
  const id = personId && index?.people?.[personId] ? personId : index?._by_name?.[lname];
  if (!id || !/^[\w-]+$/.test(id)) { slot.remove(); return; }
  const [data,projection] = await Promise.all([getJSON(`/interests/${encodeURIComponent(id)}.json`),getJSON(`/api/register/interests?pid=${encodeURIComponent(id)}`),registerTablesReady]);
  if (currentSubjectKey !== key) return;
  if (!data?.total || !data.buckets) { slot.remove(); return; }
  onRecord({interests: data});
  Object.assign(slot.dataset, {module: "declared_interests", pageType: "person", modulePosition: "3"});

  const LABELS = {
    shareholdings: "Shareholdings", real_estate: "Real estate", trusts: "Trusts",
    directorships: "Directorships", gifts: "Gifts", travel: "Sponsored travel and hospitality",
    memberships: "Memberships and offices", liabilities: "Liabilities",
    other: "Other (savings, income, assets, partnerships)",
  };
  const TIE_LABELS = {
    shareholdings: "Shareholding", real_estate: "Real estate", trusts: "Trust",
    directorships: "Directorship", gifts: "Gift", travel: "Sponsored travel or hospitality",
    memberships: "Membership or office",
  };
  const HOLDER = { self: "Self", spouse: "Spouse", children: "Dependent" };
  const REGISTER = {
    house: "Register of Members' Interests", senate: "Register of Senators' Interests",
    qld_la: "Queensland Register of Members' Interests",
  };
  const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : (n % 10 < 4 ? n % 10 : 0)]}`;
  const num = (n) => (Number(n) || 0).toLocaleString();
  const base = safeUrl(data.source_url);
  const buckets = Object.keys(LABELS).filter((b) => data.buckets[b]?.count > 0);
  const hasHolders = buckets.some((b) => (data.buckets[b].items || []).some((it) => HOLDER[it.holder]));
  const register = `${REGISTER[data.chamber] || "Register of interests"}${data.parliament ? `, ${ordinal(Number(data.parliament))} Parliament` : ""}${data.as_at ? `, as at ${esc(fmtDate(data.as_at))}` : ""}`;

  const ties = growthModules.publicOrganisationTies(Array.isArray(data.ties) ? data.ties : []);
  if (ties.some(tie => tie.donor_id)) {
    await donorViewReady;
    if (currentSubjectKey !== key) return;
  }
  const tiesByOrg = new Map();
  for (const tie of ties) {
    const org = String(tie.organisation || "").trim();
    if (!org) continue;
    if (!tiesByOrg.has(org)) tiesByOrg.set(org, []);
    tiesByOrg.get(org).push(tie);
  }
  const aecRegister = "https://transparency.aec.gov.au/";
  // What the flows count, in the party page's words (receiptScopeLabel), once the exporter
  // marks them typed (export_interests.py); a file written before then keeps the older note.
  const tieFlows = ties.flatMap((t) => Array.isArray(t.flows) ? t.flows : []);
  const tieYears = tieFlows.flatMap((f) => [f.from, f.to]).filter((y) => Number.isFinite(y));
  const tieScope = tieFlows.length && tieFlows.every((f) => f.typed) ? registerTables.receiptScopeLabel({
    typed: true, firstYear: tieYears.length ? Math.min(...tieYears) : null, lastYear: tieYears.length ? Math.max(...tieYears) : null }) : "";
  const tieKindLine = (tie) => {
    const kinds = Array.isArray(tie.kinds) ? tie.kinds : [tie.kind];
    const parts = [];
    if (kinds.includes("donor")) parts.push(`AEC donor${tie.industry ? ` · ${industryLabel(tie.industry)}` : ""}`);
    if (kinds.includes("lobbyist")) {
      const where = (tie.lobbyist_jurisdictions || []).filter(Boolean).join(", ");
      parts.push(`registered lobbying firm${where ? ` · ${where}` : ""}`);
    }
    if (kinds.includes("fits")) parts.push("FITS registrant");
    return parts.join(" · ");
  };
  const tieFlowLine = (tie) => {
    const flows = Array.isArray(tie.flows) ? tie.flows : [];
    if (!flows.length) return "";
    const shown = flows.slice(0, 4);
    const years = flows.flatMap((f) => [Number(f.from), Number(f.to)]).filter(Number.isFinite);
    return `<p class="tie-flow">gave ${shown.map((f) => `${partyDotHTML(f.party)}${esc(f.party)} ` +
      `<a href="${aecRegister}" rel="noopener" target="_blank"><b>${esc(fmtMoney(f.total || 0))}</b></a>`).join(" · ")}` +
      `${flows.length > shown.length ? ` · <span class="result-meta">and ${flows.length - shown.length} more</span>` : ""}` +
      `${years.length ? ` <span class="result-meta">${Math.min(...years)}–${Math.max(...years)}</span>` : ""}</p>`;
  };
  const tiesHTML = tiesByOrg.size ? `
    <section id="person-ties" class="declared-ties" data-accent="interests" data-rail-figure="${tiesByOrg.size}" aria-labelledby="declared-ties-heading">
      <h2 class="subject-section-title" id="declared-ties-heading">Disclosed money records</h2>
      ${growthModules.associationHTML()}
      <p class="interests-summary">${base ? `<a href="${esc(base)}" rel="noopener" target="_blank"><b>${tiesByOrg.size}</b></a>` : `<b>${tiesByOrg.size}</b>`}
        ${tiesByOrg.size === 1 ? "organisation named" : "organisations named"} in this register also ${tiesByOrg.size === 1 ? "appears" : "appear"} in an AEC donor return, on a lobbyist register or on the Foreign Influence Transparency Scheme register.</p>
      ${tieScope ? `<p class="entry-scope">Receipts: ${esc(tieScope)}.</p>` : ""}
      <ul class="subject-list ties-list" role="list">${[...tiesByOrg].map(([org, orgTies]) => {
        const sourceTie = orgTies.find((t) => t.kind === "donor") || orgTies[0];
        const lead = { ...sourceTie, kinds: [...new Set(orgTies.flatMap((t) => t.kinds || [t.kind]))] };
        const orgLabel = lead.donor_id ? donorNameHTML(org) : `<span class="source-title">${esc(org)}</span>`;
        const declarations = orgTies.map((tie) => {
          const row = tie.register || {};
          const source = safeUrl(row.url);
          const changed = row.kind === "addition" ? `, added ${esc(fmtDate(row.date) || "later")}`
            : row.kind === "deletion" ? `, deleted ${esc(fmtDate(row.date) || "later")}` : "";
          return `<p class="tie-declaration${row.kind === "deletion" ? " interests-deleted" : ""}">` +
            `${HOLDER[row.holder] ? `<span class="interests-holder">${esc(HOLDER[row.holder])}</span>` : ""}` +
            `<span>${esc(TIE_LABELS[row.category] || row.category || "Interest")}${changed}, as declared: “${esc(row.description || "")}”</span>` +
            `${source ? `<a class="tie-source" href="${esc(source)}" rel="noopener" target="_blank">${row.page ? `page ${esc(String(row.page))}` : "register"} ↗︎</a>` : ""}</p>`;
        }).join("");
        const fits = (lead.kinds || []).includes("fits") && safeUrl(lead.fits_url)
          ? ` <a href="${esc(lead.fits_url)}" rel="noopener" target="_blank">register ↗︎</a>` : "";
        return `<li><div>${orgLabel}</div><div class="result-meta">${esc(tieKindLine(lead))}${fits}</div>${declarations}${tieFlowLine(lead)}</li>`;
      }).join("")}</ul>
      ${sourceLineHTML({
        updated: data.as_at || "", source: `${REGISTER[data.chamber] || "Register of interests"} and AEC returns`,
        originals: [base && { label: REGISTER[data.chamber] || "Register of interests", href: base }, { label: "AEC disclosure returns", href: aecRegister }].filter(Boolean),
        notes: [
          "A name matches when the register spells it as the AEC or the lobbyist register does; subsidiaries, trading names and funds that hold the shares are not matched, so this list is a floor.",
          tieScope ? "Flows are what each party reported receiving from that organisation, each receipt counted once, and say nothing about the member."
            : "Flows are that organisation's disclosed gifts to each party, 1998-99 to 2025-26, and say nothing about the member.",
          ties.some((t) => (t.kinds || []).includes("fits")) ? "FITS registration is a disclosure required by law, not a finding of wrongdoing." : "",
        ],
        licence: "AEC disclosure returns, CC BY 4.0.",
      })}
    </section>` : "";

  const {rows: registerRows} = projection?.rows ? projection : registerTables.interestTableData(data);
  const registerConfig = registerTables.interestTableConfig(registerRows);
  const registerHTML = registerTables.registerTableHTML(registerConfig);
  // "28 entries" above 14 rows: the file keeps up to six entries per category (register-tables.js).
  const shownNote = registerTables.interestShownNote(data, registerRows.length, base)
    || (base ? `<a href="${esc(base)}" rel="noopener" target="_blank">Open the full register entry ↗︎</a>` : "");
  const {added, deleted} = data.alterations || {};
  const since = data.statement_date ? `since the statement of ${esc(fmtDate(data.statement_date))}` : "since the statement";
  const counted = [added, deleted].every(n => Number.isInteger(n) && n >= 0);
  const hasChanges = counted && (added > 0 || deleted > 0);
  const alterations = hasChanges
    ? `+${num(added)} addition${added === 1 ? "" : "s"}, -${num(deleted)} deletion${deleted === 1 ? "" : "s"} ${since}`
    : data.jurisdiction === "qld" ? "This Queensland register snapshot does not include a change history."
    : counted ? "No changes shown in this snapshot." : "Change counts unavailable.";
  slot.innerHTML = `
    ${tiesHTML}
    <h2 id="person-register" class="subject-section-title" data-rail-figure="${num(data.total)}">Declared interests</h2>
    <p class="interests-summary"><b>${num(data.total)}</b> ${data.total === 1 ? "entry" : "entries"} across ${num(buckets.length)} ${buckets.length === 1 ? "category" : "categories"} · ${alterations}</p>
    ${hasChanges ? '<p class="person-register-updates" role="status"></p>' : ""}
    ${shownNote ? `<p class="interests-shown">${shownNote}</p>` : ""}
    ${registerHTML}

    <p class="fineprint">Entries include statements and notified changes; they do not establish current holdings. Date is the notification date where supplied, otherwise the register snapshot date. Check the official entry.</p>
    ${sourceLineHTML({
      updated: data.as_at || "", source: REGISTER[data.chamber] || "Register of interests",
      // Scanned pages read by machine: the register is complete, OPAX's reading of it may not be.
      state: data.ocr_rows > 0 || data.unread_pages > 0 ? "partial" : "",
      originals: base ? [{ label: "Open the register entry", href: base }] : [],
      notes: [
        `${esc(register)}; entries as declared, not verified by OPAX. One entry is one cell of the form, so a list typed in one cell counts once.`,
        data.ocr_rows > 0 ? `${num(data.ocr_rows)} ${data.ocr_rows === 1 ? "entry comes" : "entries come"} from scanned pages and may contain recognition errors.` : "",
        data.unread_pages > 0 ? `${num(data.unread_pages)} ${data.unread_pages === 1 ? "page" : "pages"} of the source could not be read by machine; the register itself is complete.` : "",
      ],
    })}`;
  registerTables.hydrateRegisterTables(slot);
  // The member's table and original stay usable if the recent list fails.
  if (hasChanges) {
    const updates = slot.querySelector(".person-register-updates");
    const showRecent = async () => {
      updates.textContent = "Checking recent changes…";
      const recent = await loadRecentInterests();
      if (currentSubjectKey !== key || !updates.isConnected) return;
      updates.innerHTML = recentInterestLinkHTML(data, String(id), recent);
      updates.querySelector("button")?.addEventListener("click", showRecent);
    };
    showRecent();
  }
}

let interestsTiesPromise = null;
function loadInterestsTies() {
  interestsTiesPromise ??= fetch("/interests/ties-by-donor.json")
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return interestsTiesPromise;
}

/** The donor-side mirror of the exact-name join made by export_interests.py. */
async function renderDonorInterests(name, sections) {
  const key = currentSubjectKey;
  const slot = document.createElement("section");
  slot.className = "donor-interests";
  slot.id = "donor-interests";
  sections.appendChild(slot);
  // The photo map too: photoUrlFor() answers null until it is in, which drew
  // every row here as a blank circle.
  const [index, roster] = await Promise.all([loadInterestsTies(), loadParliamentarians(), loadPhotoMap()]);
  if (currentSubjectKey !== key) return;
  const rows = index?.donors?.[name];
  if (!Array.isArray(rows) || !rows.length) { slot.remove(); return; }
  const partyByName = new Map((roster?.people || []).map((p) => [String(p.name || "").toLowerCase(), p.party_now || p.party]));
  const byPerson = new Map();
  for (const row of rows) {
    const personKey = row.id || row.name;
    if (!byPerson.has(personKey)) byPerson.set(personKey, []);
    byPerson.get(personKey).push(row);
  }
  const chamberName = { house: "House", senate: "Senate", qld_la: "Queensland Assembly" };
  const categoryName = {
    shareholdings: "shareholding", real_estate: "real estate", trusts: "trust",
    directorships: "directorship", gifts: "gift", travel: "sponsored travel or hospitality",
    memberships: "membership or office",
  };
  slot.innerHTML = `
    <h2 class="subject-section-title">Named in members' registers</h2>
    <p class="interests-summary"><b>${byPerson.size}</b> ${byPerson.size === 1 ? "parliamentarian names" : "parliamentarians name"} ${esc(name)} in their current register.</p>
    <ul class="declared-list donor-ties-list" role="list">${rows.map((row) => {
      const party = partyByName.get(String(row.name || "").toLowerCase());
      const photo = photoUrlFor(row.name);
      const source = safeUrl(row.url);
      const holder = row.holder && row.holder !== "unspecified" ? String(row.holder) : "";
      const category = categoryName[row.category] || String(row.category || "").replace(/_/g, " ");
      return `<li class="declared-row">
        <span class="declared-portrait">${photo
          ? `<img src="${esc(photo)}" width="48" height="48" loading="lazy" decoding="async" alt="">`
          : `<span aria-hidden="true"></span>`}</span>
        <div class="declared-entry">
          <div class="declared-person"><a ${entityHrefAttr(subjectHash("person", row.name))}>${esc(row.name)}</a>${party ? ` ${partyChipHTML(party)}` : ""}<span class="result-meta">${esc(chamberName[row.chamber] || chamberLabel(row.chamber) || "Register")}</span></div>
          <div class="declared-kind tie-tags"><span class="tie-tag">${esc(category.charAt(0).toUpperCase() + category.slice(1))}</span>${holder ? `<span class="tie-tag tie-tag-holder">${esc(holder)}</span>` : ""}</div>
          <p class="declared-description">“${esc(row.description || "")}”${source ? ` <a class="declared-source-link" href="${esc(source)}" rel="noopener" target="_blank">register ↗︎</a>` : ""}</p>
        </div>
      </li>`;
    }).join("")}</ul>
    ${sourceLineHTML({ source: "Registers of interests", notes: ["From the registers of members' and senators' interests (48th Parliament) and the Queensland Register of Members' Interests (58th Parliament), matched on the exact name. Entries as declared, not verified by OPAX."] })}`;
}

function normName(x) {
  return String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(pty|ltd|limited|the|inc|co|holdings)\b/g, "").replace(/\s+/g, " ").trim();
}

function findMoneyNode(kind, name, graph = moneyData) {
  if (!graph) return null;
  const nn = normName(name);
  let best = null, byAlias = null;
  for (const n of graph.nodes) {
    if (kind && n.kind !== kind) continue;
    const c = normName(n.label);
    if (c === nn) return n;
    // A donor answers to every spelling the money data records for it, so a
    // /subject/donor/Westpac%20Bank link still opens Westpac Banking
    // Corporation after the seven Westpac spellings became one entity.
    if (!byAlias && [...n.aliases || [],...n.lookup_names || []].some((a) => normName(a) === nn)) byAlias = n;
    if (!best && nn && (c.startsWith(nn) || nn.startsWith(c))) best = n;
  }
  // A party is its exact name or its URL slug, never a prefix: "Liberal
  // Democratic Party" is not the Liberal Party.
  if (kind === "party") return byAlias || graph.nodes.find((n) => n.kind === "party" && personSlug(n.label) === String(name).toLowerCase()) || null;
  return kind === "donor" ? byAlias : byAlias || best;
}

/* No kicker: the breadcrumb already says where the reader is, so an entry says
   who it is once (principle 3). `kindLabel` decides the portrait. */
function subjectSkeleton(kindLabel, name, tagHTML, withPortrait = kindLabel === "Parliamentarian") {
  const portraitUrl = withPortrait ? photoUrlFor(name) : null;
  const portrait = portraitUrl
    ? `<img class="subject-portrait" src="${esc(portraitUrl)}" alt="${/^\d+$/.test(photoIdFor(name) || "") ? "Official portrait" : "Portrait"} of ${esc(name)}" width="112" height="112">`
    : withPortrait && !photoMap ? '<span class="subject-portrait subject-portrait-pending" aria-hidden="true"></span>'
    // No portrait: OPAX's blank circle, never initials.
    : withPortrait && kindLabel === "Parliamentarian" ? '<span class="subject-portrait subject-portrait-blank" aria-hidden="true"></span>' : "";
  return `
    <div class="subject-head">
      ${portrait}
      <h1 id="subject-title" tabindex="-1">${esc(name)}</h1>
      <p class="subject-tag">${tagHTML}</p>
    </div>
    <div class="subject-grid">
      <div class="subject-main" id="subject-main">
        <div class="subject-map" id="subject-map" hidden></div>
        <p class="fineprint" id="subject-map-hint" hidden>Drag to spin · click any bubble to jump to it ·
          <a href="/money">open the full map</a></p>
        <div id="subject-sections">${skelHTML("section-skel", [26, 100, 92, 78])}</div>
      </div>
      <section class="infobox" id="subject-infobox" aria-label="Quick facts">${skelHTML("infobox-skel", [34, 72, 58, 66, 48])}</section>
    </div>`;
}

/* Placeholder bars, one per width in percent, in the paper tones of the search
   skeleton: the shape of the quick facts and the first section while an entry
   opens. They step aside in subjectTag() when the entry has something to say. */
function skelHTML(cls, widths) {
  return `<div class="answer-skeleton subject-skel ${cls}" aria-hidden="true">${
    widths.map((w) => `<i style="width:${w}%"></i>`).join("")}</div>`;
}

/** The entry's tag line, once the entry has something to say: the loader under
 *  the title and the placeholder bars beneath it step aside first. */
function subjectTag(body) {
  clearPageLoader("subject-loader");
  for (const el of body.querySelectorAll(".subject-skel")) el.remove();
  return body.querySelector(".subject-tag");
}

/** A tag line from its parts, each dot bound to the part after it (style.css
 *  .subject-tag-next), so a line that wraps never ends in a dot; the dot of a
 *  part that starts a line is clipped away, so no line starts with one either. */
function tagLineHTML(parts) {
  return parts.filter(Boolean).map((part, i) => i ? `<span class="subject-tag-next">${part}</span>` : part).join("");
}

function infoboxHTML(rows, funfact, actions) {
  return `<p class="kicker" style="margin-top:0">Quick facts</p>
    <dl>${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>
    ${funfact ? `<div class="funfact">${funfact}</div>` : ""}
    <div class="actions" data-ui-size="compact">${actions.join("")}</div>`;
}

/* On a phone an entry's map is a link card, not the 3D plate: the plate
   docks its card over most of the screen and costs a WebGL scene to scroll
   past (design review, party page). */
const SUBJECT_MAP_CARD = "(max-width: 600px)";

/** Hold (or release) the entry-page map's height before it has anything to show. */
function reserveSubjectMap(on) {
  const el = $("subject-map");
  if (!el) return;
  if (on && window.matchMedia(SUBJECT_MAP_CARD).matches) return; // the card needs no plate
  el.hidden = !on;
  el.classList.toggle("is-waiting", !!on);
  const hint = $("subject-map-hint");
  if (hint) hint.hidden = !on;
}

async function mountSubjectMap(nodeId, label = "") {
  const key = currentSubjectKey;
  const el = $("subject-map");
  if (!el) return;
  const drawing = await loadMoneyFile('federal').catch(() => null);
  if (currentSubjectKey !== key) return;
  if (!drawing?.nodes?.some(node => node.id === nodeId)) { reserveSubjectMap(false); return; }
  if (window.matchMedia(SUBJECT_MAP_CARD).matches) {
    el.outerHTML = `<a class="subject-map-card" id="subject-map" href="/money?${new URLSearchParams({ focus: nodeId })}">
      <span class="subject-map-card-title">${label ? `${esc(label)} on the money map` : "Open the money map"}</span>
      <span class="subject-map-card-line">Who gave to whom, by industry and year</span></a>`;
    $("subject-map-hint").hidden = true;
    return;
  }
  el.hidden = false;
  $("subject-map-hint").hidden = false;
  try {
    const { mountMoneyMap } = await import("/money-map.js?v=522ac1e9d7");
    if (currentSubjectKey !== key) return; // navigated away while loading
    destroySubjectMap();
    const handle = await mountMoneyMap(el, "/graph/money.json", {
      focus: nodeId,
      subject: nodeId, // this page IS the profile: its own card offers no "Full profile"
      chrome: "mini",
      reveal: true, // open on the subject, then pull out to the money
      // On a phone the card docks over most of the plate and would hide that
      // reveal: the subject is lit and framed, and the card waits for a tap.
      openCard: !window.matchMedia("(max-width: 720px)").matches,
      scrub: true, // the year window, so a reader can watch the donors change
      askUrl: (industry) => askHash(`What has parliament said about ${industry.replace(/_/g, " ")}?`),
      onSelect: (node) => {
        if (!node || node.id === nodeId) return;
        goRoute(subjectHash(node.kind === "party" ? "party" : "donor", node.label));
      },
    });
    if (currentSubjectKey !== key) { handle.destroy?.(); return; } // navigated away while mounting
    el.classList.remove("is-waiting");
    subjectMapHandle = handle;
    subjectMapHandle.select?.(nodeId);
    watchSubjectMap(el);
    if (document.querySelector("dialog[open]")) subjectMapPauses.add("dialog");
    subjectMapHandle.setPaused?.(subjectMapPauses.size > 0);
  } catch {
    el.innerHTML = `<p class="status" style="padding:1rem">The map could not load here. <a href="/map">Open the full map</a>.</p>`;
  }
}


/** "In the news" on subject pages: live headlines mentioning the subject,
 *  matched on significant name tokens, plus outlet searches for the rest. */
async function subjectNews(name, container) {
  const key = currentSubjectKey;
  const tokens = String(name).split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(party|australia|australian|limited|pty|ltd|holdings|the)$/i.test(w));
  let items = [];
  try {
    const data = await api("/api/news");
    items = (data.items || []).filter((i) =>
      tokens.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}`, "i").test(i.title)));
  } catch { /* outlet links still render */ }
  if (currentSubjectKey !== key) return;
  const q = encodeURIComponent(name);
  const srcName = { ABC: "ABC News", Guardian: "The Guardian" };
  const list = items.slice(0, 4).map((i) => `
    <li><a class="news-headline" href="${esc(safeUrl(i.url) || "#")}" rel="noopener" target="_blank">${esc(i.title)}</a>
      <span class="news-meta"><span class="news-source">${esc(srcName[i.source] || i.source || "")}</span>${i.published ? ` · ${esc(relTime(i.published))}` : ""}</span></li>`).join("");
  // Live headlines are a bonus: nothing matching, nothing drawn.
  if (!list) return;
  container.insertAdjacentHTML("beforeend", `
    <h2 class="subject-section-title">In the news</h2>
    <ol class="news-list" role="list">${list}</ol>
    <p class="news-outlets">Search the outlets:
      <a href="https://www.abc.net.au/news/search?query=${q}" rel="noopener" target="_blank">ABC News ↗︎</a> ·
      <a href="https://www.theguardian.com/australia-news?query=${q}#search" rel="noopener" target="_blank">The Guardian ↗︎</a></p>`);
}

/** A passage that is a ministry or attendance list ("Anthony Albanese MPShadow Minister for
 *  TourismHon. ..."): office titles packed together, not a sentence about anyone. */
function isRosterPassage(text) {
  const head = String(text || "").slice(0, 240);
  return (head.match(/\bHon\.?(?=\s|[A-Z])|\bMP\b|MP(?=[A-Z])|\bSenator\b|\bMinister\b/g) || []).length >= 4;
}
/** A mention row worth a reader's time: a debate to title it and a passage that is prose.
 *  Its title is the debate; the speaker and date stay in the meta line. */
function mentionTitle(r) {
  const debate = [r.debate, r.metadata?.debate, r.metadata?.topic, titleSubject(r)]
    .map((value) => typeof value === "string" ? value.trim() : "").find(Boolean) || "";
  return /^\d{4}-\d{2}-\d{2}$/.test(debate) ? "" : debate;
}
function goodMentions(results, limit = 3) {
  return results.filter((r) => mentionTitle(r) && !isRosterPassage(r.snippet)).slice(0, limit);
}

/** A person's dated seats (the electorate service periods) and offices (pay.json's Handbook spells),
 *  matched by exact name or alias; [] when neither file knows them. */
async function personMentionAliases(name) {
  try {
    const [reference, pay] = await Promise.all([
      loadElectorateModule().then((m) => m.loadPeople()).catch(() => null), loadPay()]);
    const key = String(name || "").trim().toLowerCase();
    const seats = (reference?.people || []).filter((p) => [p.name, ...(p.aliases || [])].some((n) => String(n || "").trim().toLowerCase() === key));
    const payPerson = pay?.people?.[pay.names?.[payNameKey(name)]];
    // Two people of one name are not one person's seats.
    return heldBackHelpers?.mentionAliases?.({ electorates: seats.length === 1 ? seats[0].electorates : [], spells: payPerson?.spells || [], party: payPerson?.party || "" }) || [];
  } catch { return []; }
}

async function subjectMentions(name, container, heading, moneyContext = false, { person = false } = {}) {
  try {
    const [data, roster] = await Promise.all([
      api(`/api/search?${new URLSearchParams({ q: `"${name}"`, top_k: person ? "12" : "6" })}`), loadParliamentarians()]);
    if (!data.results?.length) return;
    // On a person page: three rows that read as debates, or no block at all.
    // A person's mentions are rows whose passage names them, by surname or by a seat or office they
    // held on the passage's date (held-back-transcripts.js mentionNamesPerson, mentionAliases).
    const aliases = person ? await personMentionAliases(name) : [];
    const rows = person ? goodMentions(data.results.filter((r) => heldBackHelpers?.mentionNamesPerson ? heldBackHelpers.mentionNamesPerson(r, name, { aliases }) : true))
      : data.results.slice(0, 5);
    if (!rows.length) return;
    fillDatedMentionParties(rows, roster);
    // A row with no passage (retrieval matched only the record's speaker
    // label) says where its words are, as the search view does.
    const items = rows.map((r) => `
      <li><a href="/doc/${esc(r.slug)}" class="source-title doc-title">${esc(person ? (heldBackHelpers?.mentionTitleCase || String)(mentionTitle(r)) : displayTitle(r))}</a>
        <span class="result-meta">${metaHTML(r, { linkSpeaker: true, linkParty: true })}</span>
        <p class="snippet">${esc(cleanPassage(r.snippet).slice(0, 220) || (r.kind === "speech" ? "Open the speech to read the passage." : "Open the record to read the passage."))}</p>${excerptNoticeHTML(r)}</li>`).join("");
    container.insertAdjacentHTML("beforeend",
      `<div class="entry-section-head"><h2 class="subject-section-title">${esc(heading)}</h2>
        <a href="${esc(searchHash(`"${name}"`, {}))}">All mentions</a></div>
       ${moneyContext ? growthModules.associationHTML() : ""}
       <ul class="subject-list" role="list">${items}</ul>`);
  } catch { /* mentions are a bonus, not a dependency */ }
}

/** Missing speech labels need dated evidence, never the profile's current party. */
function fillDatedMentionParties(results, roster) {
  const people = roster?.people || [];
  const byName = new Map(people.map(person => [person.name.toLowerCase(), person]));
  for (const row of results) {
    const person = byName.get(String(row.speaker || "").toLowerCase()) || splitPerson(people, row.speaker);
    row.speakerNotNamed = String(row.speaker || "").replace(/[^a-z]/gi, "").length < 4 || !person;
    if (!row.party && row.speaker) row.party = datedAffiliationParty(row, person);
  }
}

/**
 * "Also disclosed to state commissions" on a donor page: one hairline row per
 * state file the donor appears in (exact match after normalising case and
 * company suffixes), linking to that jurisdiction's map. A placeholder keeps
 * the section's place under the money flows while the files load. State and
 * federal figures sit side by side and are never added together.
 */
/** A donor page's own block when the money map does not draw the donor: the totals its
 *  returns carry under this exact spelling, or the source a reference comes from. The
 *  return references are the block's originals, never inline text. */
function donorRecordHTML(record, meta) {
  const returns = Array.isArray(record?.returnReferences) ? record.returnReferences : [];
  const originals = [...new Map(returns.map((r) => [safeUrl(r.url), r]).filter(([href]) => href)).entries()].slice(0, 3)
    .map(([href, r]) => ({ label: r.return_type || "Disclosure return", href }));
  if (record?.kind === "reference") {
    return `<section class="donor-record" id="donor-record">
      <h2 class="subject-section-title">Where the name comes from</h2>
      <p>${esc(record.source_note || "A source record names this organisation; no matching electoral return is established.")}</p>
      ${sourceLineHTML({ source: returns[0]?.return_type || "Source record", originals })}
    </section>`;
  }
  if (!Number.isFinite(record?.total)) return "";
  if (record.by_type) {
    if (!hasPartyReceipts(record)) return `<section class="donor-record" id="donor-record"><p>${esc(notListedLine(record))}.</p></section>`;
    record = {...record, ...receiptFigures(record)};
  }
  const records = record.jurisdiction === "federal" && !record.by_type;
  const source = meta?.sourceShort || (record.jurisdiction === "federal" ? "AEC annual returns" : MONEY_JURISDICTIONS[record.jurisdiction]?.label || "Disclosure returns");
  const scope = records ? receiptScopeLabel({typed:false}) : "";
  return `<section class="donor-record" id="donor-record" data-accent="money" data-rail-figure="${esc(fmtMoney(record.total))}">
    <h2 class="subject-section-title">${records ? "Federal source records" : record.jurisdiction === "federal" ? "Federal disclosed receipts" : "Disclosed receipts"}</h2>
    ${scope ? `<p class="entry-scope">${esc(scope)}</p>` : ""}
    <div class="tiles tiles-compact">
      ${tile(fmtMoney(record.total), "disclosed")}
      ${tile((record.count || 0).toLocaleString(), `${records ? "record" : "receipt"}${record.count === 1 ? "" : "s"}`)}
      ${record.firstYear ? tile(yearSpan(record.firstYear, record.lastYear), "years") : ""}
    </div>
    ${record.by_type ? `<p class="entry-scope">${esc(receiptScopeLabel({typed:true,firstYear:record.firstYear,lastYear:record.lastYear}))}. ${esc(receiptTypeLine(record))}.</p>` : ""}
    ${sourceLineHTML({ source, state: "totals are a floor", originals,
      notes: [esc(offMapDonorNote(record)), esc(AEC_NOTE)],
      licence: record.jurisdiction === "federal" ? AEC_LICENCE : "" })}
  </section>`;
}

async function renderDonorStateMoney(name, sections, { only = false } = {}) {
  const key = currentSubjectKey;
  const slot = document.createElement("section");
  slot.className = "state-money";
  slot.id = "state-money";
  sections.appendChild(slot);
  const jurs = Object.keys(MONEY_JURISDICTIONS).filter((j) => j !== "federal");
  const files = await Promise.all(jurs.map((j) => loadMoneyFile(j)));
  if (currentSubjectKey !== key) return;
  const nn = normName(name);
  const hits = [];
  jurs.forEach((jur, i) => {
    const data = files[i];
    if (!nn) return;
    const node = data?.nodes?.find((n) => n.kind === "donor" && normName(n.label) === nn);
    const retained = disclosedDonor(name, jur);
    const figures = Number.isFinite(retained?.total) ? retained : node;
    if (!figures) return;
    const parties = (data?.edges || []).filter((e) => e.source === node?.id)
      .sort((a, b) => (b.total || 0) - (a.total || 0))
      .map((e) => String(e.target).replace(/^party:/, ""));
    hits.push({ jur, node: figures, meta: data?.meta || {}, parties });
  });
  if (!hits.length) { slot.remove(); return; }
  const items = hits.map(({ jur, node, meta, parties }) => {
    const years = node.firstYear === node.lastYear ? String(node.firstYear) : `${node.firstYear}–${node.lastYear}`;
    const detail = [
      `${fmtMoney(node.total || 0)} across ${(node.count || 0).toLocaleString()} disclosed gifts`,
      years,
      meta.sourceShort || "",
    ].filter(Boolean).map(esc);
    // The recipients link to their party pages, which every party now has.
    if (parties.length) detail.push(`to ${parties.map((p) => `<a class="dir-party-link" ${entityHrefAttr(subjectHash("party", p))}>${esc(p)}</a>`).join(", ")}`);
    return `<li><a class="source-title" href="${esc(moneyHash(jur))}">${esc(meta.jurisdictionLabel || MONEY_JURISDICTIONS[jur].label)}</a>
      <span class="result-meta">${detail.join(" · ")}</span></li>`;
  }).join("");
  const commissions = [...new Set(hits.map((h) => h.meta.commission).filter(Boolean))];
  slot.innerHTML = `
    <h2 class="subject-section-title">${only ? "Disclosed to state commissions" : "Also disclosed to state commissions"}</h2>
    <ul class="subject-list" role="list">${items}</ul>
    ${sourceLineHTML({ source: commissions.join("; ") || "State electoral commissions", state: "totals are a floor",
      notes: ["Gifts under each state's disclosure threshold are not reported, so these totals are a floor, not a ceiling.", esc(STATE_NOT_SUMMED)] })}`;
}

/**
 * "Charity and tax transparency" on a donor page: the ACNC register and Annual
 * Information Statement, and the ATO's Corporate Tax Transparency report, all by
 * ABN (tax-charity.js). A donor reaches an ABN through its donor entity, never by
 * matching the name to a charity or taxpayer; the block is absent when there is
 * no ABN or no row. Suppliers and grant recipients mount the same block from
 * their own ABN.
 */
async function renderDonorTaxCharity(name, sections) {
  const key = currentSubjectKey;
  const slot = document.createElement("section");
  slot.id = "donor-tax";
  slot.hidden = true;
  sections.appendChild(slot);
  try {
    const { mountTaxCharity } = await import("/tax-charity.js?v=tax-charity-20260929c");
    await mountTaxCharity(slot, { name, alive: () => currentSubjectKey === key && slot.isConnected });
  } catch { slot.remove(); }
}

// --- parliamentary expenses (IPEA) ------------------------------------------
// Per-person totals, category split and per-year series, exported by
// scripts/export_expenses.py from the IPEA quarterly
// reports and served static. Keyed by person_id, with a name index for the
// people who have no portrait entry; fetched only when a person page opens.
let expensesData = null;
let expensesPromise = null;
function loadExpenses() {
  expensesPromise ??= fetch("/expenses.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).then((d) => (expensesData = d)).catch(() => null);
  return expensesPromise;
}

// The licence line comes from the export's meta: the data.gov.au datasets' own licence, not the
// CC BY 4.0 notice on ipea.gov.au, which covers the website.
const IPEA_NOTE =
  "Figures are as published; IPEA corrects prior quarters, so treat totals as indicative.";

let expenseBenchmarks = null;
function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Annualised category baselines from long-running people still present in
 *  the latest IPEA year. The export has years, rather than a sitting flag, so
 *  `to === latestYear` is the deliberately plain proxy used by the memo. */
function getExpenseBenchmarks() {
  if (expenseBenchmarks || !expensesData?.people) return expenseBenchmarks;
  const latestQuarter = String(expensesData.meta?.to || "");
  const latestYear = Number(latestQuarter.slice(0, 4)) || Math.max(...Object.values(expensesData.people).map((p) => Number(p.to) || 0));
  const fromCutoff = latestYear - 3;
  const cohort = Object.values(expensesData.people).filter((p) => Number(p.to) === latestYear && Number(p.from) <= fromCutoff);
  const categories = new Map();
  const totals = [];
  for (const person of cohort) {
    const years = Math.max((Number(person.to) || latestYear) - (Number(person.from) || latestYear) + 1, 1);
    totals.push((Number(person.total) || 0) / years);
    for (const [category, total] of person.by_category || []) {
      if (!categories.has(category)) categories.set(category, []);
      categories.get(category).push((Number(total) || 0) / years);
    }
  }
  const byCategory = new Map([...categories].map(([category, values]) => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    return [category, {
      median: median(sorted),
      p90: sorted[Math.max(0, Math.ceil(sorted.length * 0.9) - 1)] || 0,
      count: sorted.length,
    }];
  }));
  expenseBenchmarks = {
    latestQuarter, latestYear, fromCutoff, count: cohort.length,
    totalMedian: median(totals), byCategory,
  };
  return expenseBenchmarks;
}

function expenseComparisonHTML(person, benchmark) {
  const years = Math.max(Number(person.to) - Number(person.from) + 1, 1);
  const rows = (person.by_category || []).map(([category, total]) => ({
    category, total: Number(total) || 0, annual: (Number(total) || 0) / years,
    baseline: benchmark.byCategory.get(category),
  }));
  if (!rows.length) return "";
  const scale = Math.max(...rows.flatMap((r) => [r.annual, r.baseline?.median ?? 0]), 1);
  // The figures are words in the row ("median $138.9k"), so the tick needs no
  // label of its own over the bar. The section's source line opens the IPEA
  // reports, so the figures are not each a link to the same page; the row is
  // one target, the category's definition.
  return `<section class="expense-comparison" aria-labelledby="expense-comparison-heading">
    <h3 class="expense-comparison-title" id="expense-comparison-heading">Average per year by category</h3>
    <p class="expense-key">The bar shows the annual average. The tick shows the median for people in the comparison group with a positive balance in that category.</p>
    <div class="expense-rows">${rows.map((r) => {
      const term = expenseTermKey(r.category);
      const comparison = r.baseline
        ? `median ${fmtMoney(r.baseline.median)} across ${r.baseline.count}${r.baseline.count === 1 ? " person" : " people"}`
        : "No comparison";
      const tick = r.baseline
        ? `<i class="expense-median" style="left:${Math.min((r.baseline.median / scale) * 100, 100).toFixed(1)}%"></i>` : "";
      const title = `${r.category} · ${fmtMoney(r.total)} over ${years} ${years === 1 ? "year" : "years"} · ${comparison}${r.baseline?.p90 ? ` · 90th percentile ${fmtMoney(r.baseline.p90)}` : ""}`;
      return `<div class="expense-row" title="${esc(title)}">
        ${term ? `<button type="button" class="expense-name barrow-term" data-term="${esc(term)}">${esc(r.category)}</button>` : `<span class="expense-name">${esc(r.category)}</span>`}
        <span class="expense-track" aria-hidden="true"><i class="expense-bar" style="width:${Math.max((r.annual / scale) * 100, r.annual ? 1 : 0).toFixed(1)}%"></i>${tick}</span>
        <span class="expense-value"><b>${esc(fmtMoney(r.annual))}</b> a year<small>${esc(comparison)} · total ${esc(fmtMoney(r.total))}</small></span>
      </div>`;
    }).join("")}</div>
  </section>`;
}

/** "2026Q02" as the day its quarter ends, "30 Jun 2026"; anything else as given. */
function quarterEnd(code) {
  const m = /^(\d{4})Q0?([1-4])$/.exec(String(code || ""));
  return m ? fmtDate(`${m[1]}-${["03-31", "06-30", "09-30", "12-31"][Number(m[2]) - 1]}`) : String(code || "");
}

/** "Parliamentary expenses" on a person page; its total is the block's rail figure.
 *  Silent when the person has no IPEA entry (state MPs, pre-2017 members). */
async function renderPersonExpenses(name, personId, sections) {
  const key = currentSubjectKey;
  const [, , coverage] = await Promise.all([loadExpenses(), loadExpenseDefs(), import("/expense-coverage.js?v=1").catch(() => null)]);
  if (currentSubjectKey !== key || !expensesData?.people) return;
  const nameKey = String(name || "").trim().toLowerCase();
  // The roster's verified pid, then IPEA's own name index; only a candidate with an expense
  // record may take priority over the name index.
  const e = [personId, expensesData.names?.[nameKey]]
    .map((pid) => pid && expensesData.people[pid]).find(Boolean);
  if (!e) return;
  const span = e.from === e.to ? `in ${e.from}` : `${e.from} to ${e.to}`;
  const lines = Number(e.lines || 0);
  const src = safeUrl(expensesData.meta?.source_url);
  const licenceUrl = safeUrl(expensesData.meta?.licence_url);
  const licence = !expensesData.meta?.licence ? "" : licenceUrl
    ? `, <a href="${esc(licenceUrl)}" rel="license noopener" target="_blank">${esc(expensesData.meta.licence)} ↗︎</a>`
    : `, ${esc(expensesData.meta.licence)}`;
  // A net credit can still include positive entries. Keep the signs and
  // reporting years separate from any dates attached to individual lines.
  const netOnly = (Number(e.total) || 0) <= 0;
  const cohort = netOnly ? null : getExpenseBenchmarks();
  const benchmark = cohort?.count ? cohort : null;
  const years = Math.max(Number(e.to) - Number(e.from) + 1, 1);
  const annual = (Number(e.total) || 0) / years;
  const netAdjustments = Number(e.net_adjustments) || 0;
  // The one dataset URL covers only the last quarter, so keep it in Sources.
  const amount = value => `<b>${esc(fmtMoney(value))}</b>`;
  const entries = (e.top || []).filter(row => Number.isFinite(row.amount) && row.amount > 0);
  const largest = !entries.length ? "" : `<details class="ui-disclosure expense-lines">
    <summary>${entries.length === 1 ? "Largest positive entry" : `Largest positive entries (${entries.length})`}</summary>
    <div class="ui-disclosure-body">
      <p>These entries are already in the total. An aggregate can cover several costs. Dates show the service date or reporting period.</p>
      <ol>${entries.map(row => {
        const when = /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? fmtDate(row.date) : row.date;
        const detail = [row.description === "Aggregated Total" ? "Aggregate" : "", when].filter(Boolean).join(" · ");
        return `<li><span>${esc(row.category)}</span><b>$${row.amount.toLocaleString("en-AU")}</b><small>${esc(detail)}</small></li>`;
      }).join("")}</ol>
    </div>
  </details>`;
  const lineCount = `${lines.toLocaleString()} published line${lines === 1 ? "" : "s"}`;
  // A year IPEA has not finished publishing says what its figure covers, from the quarters the export holds
  // (never from today's date); a finished year says nothing. The same words as Ask (expense-coverage.js).
  const partialYears = netOnly || !coverage || !Array.isArray(expensesData.meta?.reporting_periods) ? ""
    : (e.by_year || []).map(([year]) => [year, coverage.yearCoverage(expensesData.meta.reporting_periods, year)])
      .filter(([, c]) => !c.complete && c.quarters.length)
      .map(([year, c]) => `The ${year} figure covers ${c.text}.`).join(" ");
  const lead = netOnly
    ? `IPEA reports ${lineCount} ${e.from === e.to ? "" : "from "}${esc(span)}, netting to ${amount(e.total)} after adjustments and repayments.`
    : `${amount(e.total)} claimed, ${esc(span)}, across ${lineCount}.${benchmark ? ` That averages ${amount(annual)} a year. The comparison group’s median is ${amount(benchmark.totalMedian)}.` : ""}`;
  sections.insertAdjacentHTML("beforeend", `<section id="person-expenses" data-accent="money"${netOnly ? "" : ` data-rail-figure="${esc(fmtMoney(e.total))}"`}>
    <h2 class="subject-section-title">Parliamentary expenses</h2>
    <p class="expense-lead">${lead}</p>
    ${largest}
    ${benchmark ? expenseComparisonHTML(e, benchmark) : ""}
    ${!netOnly && e.by_year?.length > 1 ? columnChart(e.by_year, {
      fmt: fmtMoney, heading: "Claimed per year", note: partialYears,
    }) : partialYears ? `<p class="chart-note">${esc(partialYears)}</p>` : ""}
    ${sourceLineHTML({
      updated: expensesData.meta?.generated || "",
      source: `IPEA quarterly reports${expensesData.meta?.to ? ` to ${quarterEnd(expensesData.meta.to)}` : ""}`,
      originals: [src && { label: "Latest quarter on data.gov.au", href: src },
        { label: "What the categories mean", href: "/expenses" }].filter(Boolean),
      notes: [
        partialYears ? "Summed by reporting quarter. IPEA data starts in April 2017 and runs to the latest published quarter."
          : "Summed by reporting quarter. IPEA data starts in April 2017 and runs to the latest published quarter, so the first and last years can be partial.",
        !netOnly && netAdjustments < 0 ? `The total includes ${esc(fmtMoney(netAdjustments))} of IPEA adjustments and repayments in categories that net below zero; those categories are not drawn as bars.` : "",
        benchmark ? `The comparison group includes ${benchmark.count.toLocaleString()} current and former parliamentarians with entries in ${esc(benchmark.latestYear)} and a first entry in ${esc(benchmark.fromCutoff)} or earlier. Averages include every calendar year from the first to the last entry, including partial years. Travel and office costs vary by role and electorate. ${esc(IPEA_NOTE)}` : esc(IPEA_NOTE),
      ],
      licence: licence ? `Independent Parliamentary Expenses Authority${licence}.` : "",
    })}
  </section>`);
}

// --- pay for the posts held ----------------------------------------------------
// /pay.json (scripts/build_pay.py) joins the Remuneration Tribunal's base salary
// and office loadings to the Parliamentary Handbook's record of who held which
// post, federal parliament only, from 7 December 1999. Entitlements by
// instrument, never payslips; the section says so. Fetched when a person page
// opens; silent for anyone the file does not know (state members, pre-1999).
let payPromise = null;
function loadPay() {
  payPromise ??= fetch("/pay.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return payPromise;
}
/** Folded exactly as build_pay.py folds the keys of pay.json's `names`. */
function payNameKey(name) {
  return String(name || "").normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase()
    .replace(/[^a-z' -]/g, " ").replace(/\s+/g, " ").trim();
}
/** A salary to the dollar: fmtMoney's "$507.0K" suits a chart label, not a rate of pay. */
const payMoney = fmtDollars;
const payYear = (start) => `${start}–${String(start + 1).slice(2)}`;
const payAsPost = (post) => post === "Senator" ? "a senator" : post === "Member of Parliament" ? "a member of parliament" : post;

async function renderPersonPay(name, sections) {
  const key = currentSubjectKey;
  const slot = document.createElement("section");
  slot.id = "person-pay";
  sections.appendChild(slot);
  const data = await loadPay();
  if (currentSubjectKey !== key) return;
  const person = data?.people?.[data.names?.[payNameKey(name)]];
  if (!person?.spells?.length) { slot.remove(); return; }
  const base = data.base[data.base.length - 1];
  const last = person.spells[person.spells.length - 1];
  const notice = (assumed) => assumed ? " if named in the Opposition Leader’s notice" : "";
  const lead = person.now
    ? `<b>${esc(payMoney(person.now.salary))}</b> a year as ${esc(payAsPost(person.now.post))}${notice(person.now.assumed)}: the ${esc(payMoney(base.amount))} base salary${person.now.pct ? ` plus a ${esc(String(person.now.pct))}% loading` : ", with no loading"}, since ${esc(fmtDate(person.now.since))}.`
    : `Left parliament${person.to ? ` in ${esc(fmtDate(person.to).replace(/^\d+\s/, ""))}` : ""} on <b>${esc(payMoney(last[4]))}</b> a year as ${esc(payAsPost(last[2]))}.`;
  const peak = person.peak.salary > (person.now?.salary || last[4])
    ? ` The highest rate was <b>${esc(payMoney(person.peak.salary))}</b> a year as ${esc(payAsPost(person.peak.post))}, in ${esc(payYear(person.peak.year))}.` : "";
  const total = person.total >= 1e6 ? `$${(person.total / 1e6).toFixed(1)} million` : payMoney(Math.round(person.total / 1000) * 1000);
  const years = person.by_year;
  const fromStart = person.from <= data.meta.from;
  const sources = Object.fromEntries((data.meta.sources || []).map((src) => [src.id, src]));
  const original = (id, label) => sources[id] && safeUrl(sources[id].url) ? { label, href: sources[id].url } : null;
  // As in pay-records.mjs, a spell's end is the first day outside the post.
  const period = (from, to) => {
    const end = to ? new Date(Date.parse(to + "T00:00:00Z") - 86400000).toISOString().slice(0, 10) : null;
    return end === from ? fmtDate(from) : fmtDate(from) + " to " + (end ? fmtDate(end) : "now");
  };
  const rows = [...person.spells].reverse().map(([from, to, post, pct, salary, assumed]) => `
    <li class="pay-row">
      <span class="pay-when">${esc(period(from, to))}</span>
      <span class="pay-post">${esc(post)}${assumed ? ` <small>if named in the notice</small>` : ""}</span>
      <span class="pay-rate"><b>${esc(payMoney(salary))}</b> a year<small>${pct ? `base plus ${esc(String(pct))}%` : "base salary"}</small></span>
    </li>`).join("");
  const notes = (data.meta.not_covered || []).filter((note) => note.id !== "shadow-notice" || person.spells.some((spell) => spell[5]))
    .map((note) => esc(note.text)).join(" ");
  const allowance = data.meta.electorate_allowance;
  slot.dataset.railFigure = payMoney(person.now?.salary || last[4]);
  slot.dataset.accent = "money";
  slot.innerHTML = `
    <h2 class="subject-section-title">Pay for the posts held</h2>
    <p class="pay-lead">${lead}${peak}</p>
    <p class="pay-lead">About <b>${esc(total)}</b> in salary entitlements, ${esc(payYear(years[0][0]))} to ${esc(payYear(years[years.length - 1][0]))}${fromStart ? `, counted from ${esc(fmtDate(data.meta.from))}, where this record starts` : ""}.</p>
    ${years.length > 1 ? columnChart(years.map(([year, amount]) => [payYear(year), amount]), {
      fmt: fmtMoney, heading: "Salary entitlement by financial year",
    }) : ""}
    <ol class="pay-rows" aria-label="Posts held and their salary">${rows}</ol>
    <p class="person-caveat">Entitlements set by instrument, not payslips.</p>
    ${sourceLineHTML({
      updated: data.meta.as_of || "", source: "Remuneration Tribunal",
      originals: [original("mp-determination", "Remuneration Tribunal determinations"),
        original("ministerial-report", "Its report on ministerial salaries"), original("handbook", "Parliamentary Handbook")].filter(Boolean),
      notes: [
        "Remuneration Tribunal determinations and its report on ministerial salaries for what each post pays; the Parliamentary Handbook for who held it and when.",
        "Each day at the base salary then in force plus the loading of the post then held. The first and last years are part years; nothing is adjusted for inflation.",
        "The rate on each row is the one in force when the spell ended; a new row starts whenever the post or its loading changed.",
        `These entitlements leave out the electorate allowance${allowance ? ` (${esc(payMoney(allowance.min))} to ${esc(payMoney(allowance.max))} a year)` : ""}, expenses, superannuation and outside income.`,
        notes,
      ],
    })}`;
  if (location.hash === "#person-pay" || pendingAnchor === "person-pay") {
    pendingAnchor = "";
    settleOn(slot);
  }
}

// --- /support: a report names its record ------------------------------------
// /support?record=<path> names the record a report is about and pre-fills the
// GitHub issue, which is public. The record is named only when the path is
// exactly the page of a record OPAX publishes, found in the search catalog's
// path index (record-paths.js), and is shown by its own title. Until that
// answer arrives, and on any miss, failure or offline, the report stays
// general, with no path in it.
const SUPPORT_ISSUES = "https://github.com/jaketracey/opax/issues/new";
let supportGeneration = 0;
function supportIssueUrl(record) {
  const body = [record ? `Record: ${SITE_ORIGIN}${record.path}` : "Record or page:", "", "What is wrong:", "", "The source that shows it:", ""].join("\n");
  return `${SUPPORT_ISSUES}?${new URLSearchParams({ title: record ? `Correction: ${record.title}` : "Correction", body })}`;
}
function showSupportRecord(record) {
  $("support-record").hidden = !record;
  if (record) {
    $("support-record-link").href = record.path;
    $("support-record-link").textContent = record.title;
  }
  $("support-issue-link").href = supportIssueUrl(record);
}
async function supportJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}
function renderSupport(params) {
  const generation = ++supportGeneration;
  showSupportRecord(null);
  const raw = params.get("record");
  if (!raw) return;
  import("/record-paths.js?v=record-paths-2")
    .then(({ lookupRecordPath }) => lookupRecordPath(raw, supportJson))
    .then((record) => { if (record && generation === supportGeneration) showSupportRecord(record); })
    .catch(() => { /* the report stays general */ });
}

// --- expense categories: definitions, popover and glossary page --------------
// IPEA publishes its own category names and OPAX reproduces them unchanged, so
// most readers meet "COMCAR" or "Private-Plated Vehicle" with no idea what they
// cover. /expense-categories.json carries one definition per category, kept out
// of expenses.json because that is a per-person export regenerated from the DB
// by scripts/export_expenses.py and this is editorial copy. The same file feeds
// the row popovers and the /expenses glossary.

let expenseDefs = null;         // { meta, groups, byName, categories }
let expenseDefsPromise = null;

function loadExpenseDefs() {
  expenseDefsPromise ??= fetch("/expense-categories.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!Array.isArray(d?.categories) || !d.categories.length || !Array.isArray(d.groups)) return null;
      d.byName = Object.fromEntries(d.categories.map((c) => [c.name, c]));
      expenseDefs = d;
      initTermTips();
      return d;
    })
    .catch(() => null)
    .then((d) => {
      if (!d) expenseDefsPromise = null;
      return d;
    });
  return expenseDefsPromise;
}

/** The bar list's key for a category label, or null when nothing defines it.
 *  export_expenses.py rolls the tail up as "Other (N categories)". */
function expenseTermKey(name) {
  if (!expenseDefs) return null;
  if (expenseDefs.byName[name]) return name;
  return /^Other \(\d+ categor/.test(name) && expenseDefs.byName.Other ? "Other" : null;
}

// One popover for the whole page, moved next to whichever trigger opened it so
// Tab reaches its link, positioned in viewport coordinates so it can flip above
// the trigger and clamp to the screen edges.
let termTipEl = null;
let termTipTrigger = null;
let termTipTimer = 0;
let termTipsWired = false;

// A `data-term` category name opens its definition card.
const TERM_TIP_TRIGGER = "[data-term]";

/** The card's content for a trigger, as { name, text, note, action }, or null
 *  when nothing describes it (a category whose definitions have not landed yet). */
function termTipDef(trigger) {
  if (trigger.dataset.term) {
    const def = expenseDefs?.byName?.[trigger.dataset.term];
    return def ? { ...def, action: { href: `/expenses?category=${encodeURIComponent(def.name)}`, text: "View definition and sources" } } : null;
  }
  return null;
}

function termTip() {
  if (termTipEl) return termTipEl;
  const tip = document.createElement("div");
  tip.id = "term-tip";
  tip.className = "term-tip";
  tip.hidden = true;
  tip.setAttribute("role", "tooltip");
  tip.innerHTML = '<b class="term-tip-name"></b><p class="term-tip-text"></p>' +
    '<p class="term-tip-note"></p>' +
    '<a class="term-tip-action"></a>';
  // WebKit can blur the trigger to the page on mousedown. Keep the link
  // in place until click, including when the trigger was keyboard-focused.
  tip.querySelector(".term-tip-action").addEventListener("mousedown", (event) => {
    if (event.button === 0) event.preventDefault();
  });
  tip.addEventListener("pointerenter", cancelTermTipHide);
  tip.addEventListener("pointerleave", scheduleTermTipHide);
  document.body.append(tip);
  termTipEl = tip;
  return tip;
}

function showTermTip(trigger) {
  const def = termTipDef(trigger);
  if (!def) return;
  cancelTermTipHide();
  const tip = termTip();
  tip.querySelector(".term-tip-name").textContent = def.name;
  tip.querySelector(".term-tip-text").textContent = def.text || "";
  const note = tip.querySelector(".term-tip-note");
  note.textContent = def.note || "";
  note.hidden = !def.note;
  const action = tip.querySelector(".term-tip-action");
  if (def.action) { action.href = def.action.href; action.textContent = def.action.text; }
  action.hidden = !def.action;
  if (termTipTrigger && termTipTrigger !== trigger) termTipTrigger.removeAttribute("aria-describedby");
  termTipTrigger = trigger;
  trigger.setAttribute("aria-describedby", "term-tip");
  if (tip.previousElementSibling !== trigger) trigger.insertAdjacentElement("afterend", tip);
  tip.hidden = false;
  placeTermTip();
}

/** Below the trigger by default; above it when the card would run off the
 *  bottom; always inside the viewport horizontally. */
function placeTermTip() {
  const tip = termTipEl;
  if (!tip || tip.hidden || !termTipTrigger) return;
  const M = 8, GAP = 8;
  const r = termTipTrigger.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let top = r.bottom + GAP;
  if (top + h > vh - M && r.top - GAP - h >= M) top = r.top - GAP - h;
  top = Math.max(M, Math.min(top, vh - h - M));
  const left = Math.max(M, Math.min(r.left, vw - w - M));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

function hideTermTip(refocus) {
  cancelTermTipHide();
  if (!termTipEl || termTipEl.hidden) return;
  termTipEl.hidden = true;
  const trigger = termTipTrigger;
  termTipTrigger = null;
  trigger?.removeAttribute("aria-describedby");
  if (refocus) trigger?.focus();
}

function scheduleTermTipHide() {
  clearTimeout(termTipTimer);
  termTipTimer = setTimeout(() => hideTermTip(false), 160);
}
function cancelTermTipHide() { clearTimeout(termTipTimer); }

const termTipTarget = (e, sel) => (e.target instanceof Element ? e.target.closest(sel) : null);

const termTipIsOpenFor = (trigger) => trigger === termTipTrigger && !termTipEl?.hidden;

/** Whether the card was already up when the press that is now becoming a click
 *  began. A trigger is a button, so pressing it focuses it, and focus opens the
 *  card: without this, the click that follows would read its own gesture's
 *  handiwork as "already open" and shut it again. On touch, where nothing
 *  hovers first, that made a tap show nothing at all. */
let termTipOpenAtPress = false;

/** Hover, focus and tap all open the popover; Escape, blur, a pointer that
 *  leaves both trigger and card, and any route change close it. */
function initTermTips() {
  if (termTipsWired) return;
  termTipsWired = true;
  document.addEventListener("pointerover", (e) => {
    const trigger = termTipTarget(e, TERM_TIP_TRIGGER);
    if (trigger) { if (e.pointerType !== "touch") showTermTip(trigger); return; }
    if (!termTipTarget(e, ".term-tip")) scheduleTermTipHide();
  });
  // Both run before the browser moves focus, so they see the state the reader
  // meant to act on.
  document.addEventListener("pointerdown", (e) => {
    const trigger = termTipTarget(e, TERM_TIP_TRIGGER);
    if (trigger) termTipOpenAtPress = termTipIsOpenFor(trigger);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const trigger = termTipTarget(e, TERM_TIP_TRIGGER);
    if (trigger) termTipOpenAtPress = termTipIsOpenFor(trigger);
  }, true);
  document.addEventListener("click", (e) => {
    const trigger = termTipTarget(e, TERM_TIP_TRIGGER);
    if (trigger) {
      if (termTipOpenAtPress) hideTermTip(false);
      else showTermTip(trigger);
      return;
    }
    if (!termTipTarget(e, ".term-tip")) hideTermTip(false);
  });
  document.addEventListener("focusin", (e) => {
    const trigger = termTipTarget(e, TERM_TIP_TRIGGER);
    if (trigger) { showTermTip(trigger); return; }
    if (!termTipTarget(e, ".term-tip")) hideTermTip(false);
  });
  document.addEventListener("focusout", (e) => {
    if (!termTipTarget(e, `${TERM_TIP_TRIGGER}, .term-tip`)) return;
    const to = e.relatedTarget instanceof Element ? e.relatedTarget : null;
    if (to && (to.closest(".term-tip") || to.closest(TERM_TIP_TRIGGER) === termTipTrigger)) return;
    hideTermTip(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !termTipEl || termTipEl.hidden) return;
    const inside = document.activeElement === termTipTrigger ||
      (document.activeElement instanceof Element && termTipEl.contains(document.activeElement));
    hideTermTip(inside);
  });
  window.addEventListener("scroll", placeTermTip, { passive: true, capture: true });
  window.addEventListener("resize", placeTermTip);
  window.addEventListener("hashchange", () => hideTermTip(false));
}

/** A profile link selects exactly one category, even when "Other" also
 *  appears in the names or explanatory notes of several other entries. */
async function renderExpenseGlossary(category) {
  const body = $("expenses-defs");
  if (!body) return;
  const d = await loadExpenseDefs();
  if (!d) {
    body.innerHTML = '<p class="ui-empty" data-variant="error">The category definitions could not be loaded. <button type="button" class="ui-button" id="expense-retry">Try again</button></p>';
    $("expense-retry").onclick = () => renderExpenseGlossary(category);
    return;
  }
  const input = $("expense-filter");
  const clear = $("expense-clear");
  const selected = d.categories.find((c) => c.name === category);
  $("expense-controls").hidden = false;
  input.value = selected?.name || "";
  input.oninput = () => {
    const url = new URL(location.href);
    if (url.searchParams.has("category")) {
      url.searchParams.delete("category");
      history.replaceState(history.state, "", url);
    }
    renderExpenseRows(d, input.value);
  };
  clear.onclick = () => {
    input.value = "";
    input.oninput();
    input.focus();
  };
  renderExpenseRows(d, input.value, selected);
}

function renderExpenseRows(d, query, selected) {
  const body = $("expenses-defs");
  const meta = d.meta || {};
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = d.categories.filter((c) => {
    if (selected) return c === selected;
    const text = [c.name, c.text, c.note].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const groups = d.groups.map((g) => [g, matches.filter((c) => c.group === g.id)]).filter(([, rows]) => rows.length);
  const count = matches.length;
  $("expense-clear").hidden = !query;
  $("expense-results").textContent = !count ? "No categories match. Try another word or show all categories."
    : `${count} of ${d.categories.length} categories`;
  body.innerHTML = groups.map(([g, rows]) => `<section class="ui-section">
      <h2 class="ui-section-title">${esc(g.title)}</h2>
      ${g.blurb && !selected ? `<p class="ui-section-note">${esc(g.blurb)}</p>` : ""}
      <ul class="ui-list defs">${rows.map((c) => {
        const url = safeUrl(c.url);
        return `<li><h3 class="ui-row-name">${esc(c.name)}</h3>
          <p class="ui-row-text">${esc(c.text)}${c.note ? ` ${esc(c.note)}` : ""}</p>
          <p class="ui-row-meta">${esc(c.source || "")}${url ? ` <a href="${esc(url)}" rel="noopener" target="_blank">Source<span class="visually-hidden"> for ${esc(c.name)}</span> ↗︎</a>` : ""}</p>
        </li>`;
      }).join("")}</ul></section>`).join("") +
    (meta.licence_note
      ? `<section class="ui-section"><h2 class="ui-section-title">Sources and licences</h2><p class="fineprint">${licenceNoteHTML(meta)}</p></section>`
      : "");
}

/** The note as written, with each of meta.licences' works and licences linked
 *  where the note names them: "<work>" and "<licence> (<licence_url>)". */
function licenceNoteHTML(meta) {
  let html = esc(meta.licence_note);
  for (const l of Array.isArray(meta.licences) ? meta.licences : []) {
    const work = safeUrl(l.url), deed = safeUrl(l.licence_url);
    if (work && l.work) html = html.replace(esc(l.work),
      () => `<a href="${esc(work)}" rel="noopener" target="_blank">${esc(l.work)} ↗︎</a>`);
    if (deed && l.licence) html = html.replace(`${esc(l.licence)} (${esc(deed)})`,
      () => `<a href="${esc(deed)}" rel="license noopener" target="_blank">${esc(l.licence)} ↗︎</a>`);
  }
  return html;
}

// --- access: the money <-> access join ---------------------------------------
// scripts/export_access.py joins the money map's 250 donors to the NSW and QLD
// ministerial diary disclosures and the six lobbyist registers, and summarises
// each minister's disclosed diary. One static file, fetched by the first donor
// or minister page that needs it.

let accessData = null;
let accessPromise = null;
const ACCESS_JUR = { federal: "Federal", nsw: "NSW", qld: "QLD", vic: "VIC", sa: "SA", wa: "WA" };

/** Donor page "Access": meetings, lobbying clients and logged contacts. A placeholder keeps the section's place while access.json
 *  loads; a donor that matches nothing gets no section at all. */
async function renderDonorAccess(label, container) {
  const key = currentSubjectKey;
  container.insertAdjacentHTML("beforeend", `<section id="subject-access"></section>`);
  accessPromise ??= fetch("/access.json",{cache:"no-cache"}).then((r) => (r.ok ? r.json() : null)).then((d) => (accessData = d)).catch(() => null);
  const [acc, roster, { lobbyingEntry, lobbyingText, lobbyingSources }] = await Promise.all([
    accessPromise, loadParliamentarians(), import("/lobbying.js?v=9f1d0b7650"), loadPhotoMap(),
  ]);
  if (currentSubjectKey !== key) return;
  const partyByName = new Map((roster?.people || []).map((p) => [String(p.name || "").toLowerCase(), p.party_now || p.party]));
  const slot = $("subject-access");
  if (!slot) return;
  const d = acc?.donors?.[label];
  if (!d) { slot.remove(); return; }
  const jur = (j) => ACCESS_JUR[j] || String(j || "").toUpperCase();
  const meta = (safeText) => `<span style="color:var(--ink-faint);font-size:0.8125rem"> · ${safeText}</span>`;
  const meetings = d.meetings || [];
  const lobbying = (d.lobbyists || []).map(row => lobbyingEntry(row));
  const total = d.meetings_total || 0;
  // A donor can appear in access.json with neither list populated. The heading
  // and the sourcing note are not content, so the section goes rather than
  // standing over an empty space.
  if (!meetings.length && !lobbying.length) { slot.remove(); return; }
  const kicker = meetings.length && lobbying.length ? "Meetings and lobbying"
    : meetings.length ? "Who they met" : "Lobbying records";
  let html = `<h2 class="subject-section-title">${esc(kicker)}</h2>`;
  if (meetings.length) {
    // The same row as the register list: portrait (a blank circle when the
    // roster has none), name, party chip, then where and when.
    html += `<ul class="subject-list met-list" role="list">${meetings.map((m) => {
      const who = m.page || m.minister;
      const party = partyByName.get(String(who || "").toLowerCase()) || partyByName.get(String(m.minister || "").toLowerCase());
      const photo = photoUrlFor(who) || photoUrlFor(m.minister);
      const when = [esc(jur(m.jurisdiction)), m.date ? esc(fmtDate(m.date)) : ""].filter(Boolean).join(" · ");
      return `<li class="declared-row">
        <span class="declared-portrait">${photo
          ? `<img src="${esc(photo)}" width="48" height="48" loading="lazy" decoding="async" alt="">`
          : `<span aria-hidden="true"></span>`}</span>
        <div class="declared-entry">
          ${m.page
            ? `<a class="source-title" ${entityHrefAttr(subjectHash("person", m.page))}>${esc(m.minister)}</a>`
            : `<span class="source-title">${esc(m.minister)}</span>`}
          <span class="result-meta">${[party ? partyChipHTML(party) : "", when].filter(Boolean).join(" · ")}</span>
          ${m.purpose ? `<p class="snippet">${esc(m.purpose)}</p>` : ""}
        </div>
      </li>`;
    }).join("")}</ul>
      <p class="entry-more"><b>${total.toLocaleString()}</b> disclosed meeting${total === 1 ? "" : "s"}${total > meetings.length ? `, newest ${meetings.length} shown` : ""}.</p>`;
  }
  if (lobbying.length) {
    const partial = d.lobbyists_total > lobbying.length;
    html += `${meetings.length ? `<h3 class="entry-subhead">Lobbying records</h3>` : ""}
      ${partial ? `<p class="entry-more"><b>${lobbying.length} of ${esc(d.lobbyists_total)} lobbying records shown.</b> This OPAX snapshot lacks the remaining details.</p>` : ""}
      <p class="entry-more">A client listing or a logged contact alone doesn’t establish an ongoing relationship.</p>
      <ul class="subject-list" role="list">${lobbying.map(entry => `
      <li><span class="source-title">${esc(entry.firm || "Queensland client list")}</span>${meta(esc(entry.firm ? lobbyingText(entry, fmtDate) : "No firm named"))}</li>`).join("")}</ul>`;
  }
  html += sourceLineHTML({
    updated: acc.meta?.generated?.slice(0, 10), dateLabel: "OPAX snapshot",
    source: lobbying.length ? "Search official lobbying registers" : "Ministerial diaries",
    originals: lobbyingSources(lobbying),
    notes: [
      ...(lobbying.length ? [`These links open the registers for the entries shown. Search for ${esc(label)} or a listed firm. The registers may have changed since this snapshot.`] : []),
      "OPAX matches names after normalising spelling and checking known aliases. A company using several trading names may be under-counted.",
      ...(meetings.length ? ["Meetings come from NSW and Queensland ministerial diary disclosures."] : []),
    ] });
  slot.innerHTML = html;
}

/** Person page "Ministerial diary" for NSW and QLD ministers in access.json.
 *  Unresolved pages, bare-surname keys and alias hits only count when the
 *  page's chamber matches the diary's jurisdiction, so a namesake in another
 *  parliament never inherits a minister's meetings. */
async function renderPersonDiary(name, container, chambers) {
  const key = currentSubjectKey;
  container.insertAdjacentHTML("beforeend", `<div id="subject-diary"></div>`);
  accessPromise ??= fetch("/access.json",{cache:"no-cache"}).then((r) => (r.ok ? r.json() : null)).then((d) => (accessData = d)).catch(() => null);
  const acc = await accessPromise;
  if (currentSubjectKey !== key) return;
  const slot = $("subject-diary");
  if (!slot) return;
  const nn = normName(name);
  const mkey = acc?.ministers?.[nn] ? nn : acc?.aliases?.[nn];
  const m = mkey ? acc.ministers[mkey] : null;
  const states = (chambers || []).map((c) => String(c).toLowerCase());
  if (!m || ((!m.page || m.surname_key || mkey !== nn) && !states.includes(m.jurisdiction))) { slot.remove(); return; }
  // Only use the preselected donor labels with the diary release they cover.
  const [profile] = await Promise.all([loadProfileMoney(), donorViewReady]);
  if (currentSubjectKey !== key) return;
  const diaryMoney = profile && (!acc.meta?.generated || profile.meta?.diaryGenerated !== acc.meta.generated)
    ? await loadMoneyData() : profile;
  if (currentSubjectKey !== key) return;
  const linkTo = (org) => {
    const node = findMoneyNode("donor", org, diaryMoney);
    return node && normName(node.label) === normName(org) ? subjectHash("donor", node.label) : searchHash(`"${org}"`, {});
  };
  const recent = (m.recent || []).map((r) => `
    <li><span class="source-title">${esc(r.org)}</span><span style="color:var(--ink-faint);font-size:0.8125rem"> · ${esc(fmtDate(r.date))}</span>
      ${r.purpose ? `<p class="snippet" style="margin-top:0.15rem">${esc(r.purpose)}</p>` : ""}
      ${safeUrl(r.source_url) ? reportSourceLink({ title: `${r.org}, ${fmtDate(r.date)}` }, r.source_url) : ""}</li>`).join("");
  const scheme = m.jurisdiction === "qld"
    ? `From the Queensland Government's monthly ministerial diary disclosures, published for ${esc(m.name)}.`
    : "From the NSW Cabinet Office's quarterly ministers' diary disclosures. NSW diaries are published by office, so meetings are attributed to the minister holding that office on the date.";
  slot.innerHTML = `
    <p class="kicker">Ministerial diary</p>
    <div class="tiles">
      ${tile((m.meetings_total || 0).toLocaleString(), "disclosed meetings")}
      ${tile((m.external_total || 0).toLocaleString(), "with people and organisations outside government")}
    </div>
    ${m.by_org?.length ? barList(m.by_org, { heading: "Most-met organisations", linkTo }) : ""}
    ${recent ? `<p class="kicker kicker-sub">Recent meetings</p><ul class="subject-list" role="list">${recent}</ul>` : ""}
    ${sourceLineHTML({
      source: m.jurisdiction === "qld" ? "Queensland ministerial diaries" : "NSW ministers' diaries",
      updated: acc.meta?.generated?.slice(0, 10), dateLabel: "OPAX snapshot",
      originals: safeUrl(m.latest_pdf) ? [{ label: "Latest diary in this snapshot (PDF)", href: m.latest_pdf }] : [],
      notes: [scheme, "The publisher may have newer diaries. Individual meetings can appear in earlier files.", `Staff, cabinet, departmental and other government meetings are counted but left out of the
        lists. Organisation names link to a donor's entry where the name matches an AEC donor exactly, otherwise to the record.`],
    })}`;
  slot.dataset.railFigure = (m.meetings_total || 0).toLocaleString();
}

// --- debts and other funding on party pages -----------------------------------
// scripts/export_aec_extras.py reads the ext_aec_* tables (the AEC Transparency
// Register's debts, discretionary benefits and return totals) into one static
// file, /graph/aec-extras.json. Fetched by the first party page that needs it.
// Who sat for each party, from the division records (scripts/build_party_index.mjs),
// and the party page's builders (party-page.js); both only on party pages.
let partyMembersPromise = null;
function loadPartyMembers() {
  partyMembersPromise ??= fetch("/graph/party-members.json")
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => { if (!d) partyMembersPromise = null; return d; });
  return partyMembersPromise;
}
let partySpeechesPromise = null;
/** The search index's party labels with their speech counts (scripts/build_party_speeches.mjs). */
function loadPartySpeeches() {
  partySpeechesPromise ??= fetch("/graph/party-speeches.json")
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return partySpeechesPromise;
}
let partyPagePromise = null;
const loadPartyPage = () => (partyPagePromise ??= import('/party-page.js?v=0e518d91d5'));

let aecExtrasPromise = null;
function loadAecExtras() {
  aecExtrasPromise ??= fetch("/graph/aec-extras.json")
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return aecExtrasPromise;
}

/** The party return's own receipts, separated using the AEC's three columns.
 *  Historic returns occasionally itemise more than the headline total; those
 *  rows keep the headline as the scale and clamp the segments to its width. */
const AEC_LICENCE = 'AEC Transparency Register returns, <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener" target="_blank">CC BY 4.0 ↗︎</a>.';

function partyReceiptsHTML(rows, registerURL, updated = "", returnsTo = "") {
  const source = safeUrl(registerURL) || "https://transparency.aec.gov.au/";
  const series = (rows || []).map((r) => {
    const receipts = Math.max(0, Number(r[1]) || 0);
    const rawDonations = Math.max(0, Number(r[5]) || 0);
    const rawOther = Math.max(0, Number(r[6]) || 0);
    const donations = Math.min(rawDonations, receipts);
    const other = Math.min(rawOther, Math.max(0, receipts - donations));
    const notItemised = Math.max(0, receipts - donations - other);
    return {
      year: String(r[0] || ""), receipts, donations, other, notItemised,
      branches: Number(r[4]) || 0,
      clamped: rawDonations + rawOther > receipts,
    };
  }).filter((r) => r.year && r.receipts > 0).sort((a, b) => b.year.localeCompare(a.year));
  if (!series.length) return "";
  const latest = series[0];
  const max = Math.max(...series.map((r) => r.receipts), 1);
  const pct = (value, total) => total > 0 ? Math.round((value / total) * 100) : 0;
  const clamped = series.filter((r) => r.clamped).length;
  // The rows are a picture of the table below them (read by screen readers):
  // one bar a year, the newest ten until "All n years" opens the rest.
  const rowHTML = series.map((r, index) => {
    const donationPct = r.receipts ? (r.donations / r.receipts) * 100 : 0;
    const otherPct = r.receipts ? (r.other / r.receipts) * 100 : 0;
    const missingPct = r.receipts ? (r.notItemised / r.receipts) * 100 : 0;
    return `<div class="receipts-row${index >= 10 ? " receipts-older" : ""}" aria-hidden="true">
      <span class="receipts-year">${esc(fy(r.year))}</span>
      <span class="receipts-track"><span class="receipts-bar" style="width:${((r.receipts / max) * 100).toFixed(1)}%">
        <i class="receipts-donations" style="flex-basis:${donationPct.toFixed(1)}%"></i>
        <i class="receipts-other" style="flex-basis:${otherPct.toFixed(1)}%"></i>
        <i class="receipts-unitemised" style="flex-basis:${missingPct.toFixed(1)}%"></i>
      </span></span>
      <span class="receipts-value">${esc(fmtMoney(r.receipts))}</span>
      <span class="receipts-pct">${pct(r.notItemised, r.receipts)}%<span class="receipts-pct-label"> not itemised</span></span>
    </div>`;
  }).join("");
  const table = `<div class="visually-hidden"><table><caption>Receipts on the return</caption>
    <thead><tr><th scope="col">Year</th><th scope="col">Receipts</th><th scope="col">Itemised donations</th><th scope="col">Itemised other receipts</th><th scope="col">Not itemised</th></tr></thead>
    <tbody>${series.map((r) => `<tr><th scope="row">${esc(fy(r.year))}</th>${[r.receipts, r.donations, r.other, r.notItemised].map((v) => `<td>${esc(fmtDollars(v))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  return `<section class="party-receipts" id="party-receipts" data-accent="money" data-rail-figure="${esc(fmtMoney(latest.receipts))}" aria-labelledby="party-receipts-heading">
    <h2 class="subject-section-title" id="party-receipts-heading">Receipts on the return</h2>
    <div class="tiles receipts-tiles">
      ${tile(fmtMoney(latest.receipts), moneyScope("return", latest))}
      ${tile(fmtMoney(latest.donations), "itemised as donations")}
      ${tile(`${pct(latest.notItemised, latest.receipts)}%`, "of receipts not itemised")}
    </div>
    <div class="receipts-legend" aria-label="Receipt categories">
      <span><i class="receipts-swatch receipts-donations" aria-hidden="true"></i>Donations</span>
      <span><i class="receipts-swatch receipts-other" aria-hidden="true"></i>Other receipts</span>
      <span><i class="receipts-swatch receipts-unitemised" aria-hidden="true"></i>Not itemised</span>
    </div>
    <div class="receipts-rows" id="party-receipts-rows">${rowHTML}</div>
    ${table}
    ${series.length > 10 ? `<button type="button" class="ui-button party-years-toggle" aria-expanded="false" aria-controls="party-receipts-rows" data-years="${series.length}">All ${series.length} years</button>` : ""}
    ${sourceLineHTML({
      updated, source: `AEC annual returns${returnsTo}`,
      originals: [{ label: "AEC Transparency Register", href: source }],
      notes: [
        `Bars share one scale across all ${series.length} years. “Not itemised” is receipts minus the sums itemised as donations and as other receipts on the same return; the AEC does not require receipts under the disclosure threshold to be itemised. Public election funding is left where the return puts it.`,
        clamped ? `${clamped} historic ${clamped === 1 ? "row reports" : "rows report"} itemised components above the headline receipts total; ${clamped === 1 ? "its bar is" : "their bars are"} clamped to that total.` : "",
      ],
      licence: AEC_LICENCE,
    })}
  </section>`;
}

/** Party page "Debts and other funding": the creditors on the party's own
 *  latest annual return, its discretionary benefits and the associated
 *  entities whose returns name it. Silent for a party the register lacks. */
async function renderPartyDebts(label, sections) {
  const key = currentSubjectKey;
  const slot = document.createElement("div");
  slot.id = "subject-party-debts";
  sections.appendChild(slot);
  const [extras, partyPage] = await Promise.all([loadAecExtras(), loadPartyPage()]);
  if (currentSubjectKey !== key || !slot.isConnected) return;
  // A renamed party's returns under each name it lodged as, combined, with which name each part was
  // under (party-page.js partyReturns). Debts and entities stay the single entry's: they are not summed.
  const lodged = partyPage.partyReturns(label, extras?.parties, samePartyLabel);
  const p = extras?.parties?.[label] || lodged.entry;
  const returns = lodged.names.length > 1 ? lodged.rows : p?.returns || [];
  const d = p?.debts, b = p?.benefits, ents = p?.associated_entities || [];
  if (!returns.length && !d && !b && !ents.length) { slot.remove(); return; }
  const endOf = (fy) => String(Number(String(fy).slice(0, 4)) + 1); // "2024-25" -> "2025"
  const reg = safeUrl(extras.meta?.register_url);
  const updated = extras.meta?.generated || "";
  // "AEC annual returns to 2024–25": the returns' own reach, so this date and
  // the money map's read as two different things.
  const returnsTo = extras.meta?.latest_year ? ` to ${String(extras.meta.latest_year).replace("-", "–")}` : "";
  const originals = [{ label: "AEC Transparency Register", href: reg || "https://transparency.aec.gov.au/" }];
  let html = partyReceiptsHTML(returns, reg, updated, returnsTo);
  // The header's one money line: the figure the receipts block leads with, and its scope.
  const returnLine = html ? partyPage.latestReturnLine?.(returns, fmtMoney) : null;
  const head = document.getElementById("subject-title")?.closest(".subject-head");
  if (returnLine && head && !head.querySelector(".party-return-line")) {
    head.querySelector(".subject-tag")?.insertAdjacentHTML("afterend",
      `<p class="party-return-line"><a href="#party-receipts">${esc(returnLine.text)}</a></p>`);
  }
  if (html && lodged.note) html = html.replace(/<\/section>\s*$/, `<p class="party-lodged-as">${esc(fy(lodged.note))}</p></section>`);
  if (d || b) {
    const lenders = (d?.top || []).map((l) => [l.type === "Financial" ? `${l.name} (financial institution)` : l.name, l.amount || 0]);
    const top = (b?.top || []).slice(0, 3).map((t) => `${t.name} ${fmtMoney(t.amount || 0)}`).join(", ");
    html += `<section class="party-debts" id="party-debts" data-accent="money"${d ? ` data-rail-figure="${esc(fmtMoney(d.total || 0))}"` : ""}>
      <h2 class="subject-section-title">Debts and other funding</h2>
      ${d ? `<div class="tiles">
        ${tile(fmtMoney(d.total || 0), `owed at 30 June ${endOf(d.year)}`)}
        ${tile(fmtMoney(d.financial_total || 0), "of it to banks and other financial institutions")}
        ${tile(String(d.lenders || 0), d.lenders === 1 ? "creditor listed" : "creditors listed")}
      </div>
      ${lenders.length ? barList(lenders, { sourceNames: true, fmt: fmtMoney, heading: `Largest creditors, ${fy(d.year)}` }) : ""}
      ${d.by_year?.length > 1 ? columnChart(d.by_year.map(([y, t]) => [fy(y), t || 0]), {
        fmt: fmtMoney, heading: "Owed at each 30 June",
        note: "Year-end balances, not new borrowing; a year with no debt itemised shows nothing.",
      }) : ""}` : ""}
      ${b ? `<p class="party-benefits"><b>${esc(fmtMoney(b.total || 0))}</b> in discretionary benefits in ${esc(fy(b.year))}${top ? `: ${esc(top)}` : ""}.
        These are government payments other than public election funding, as listed on the return.</p>` : ""}
      ${sourceLineHTML({
        updated, source: `AEC annual returns${returnsTo}`, originals,
        notes: ["Debts are the balances the party's branches listed as owed at 30 June on their own AEC annual returns, all branches summed: bank loans sit beside trade creditors and tax owed, and a balance is not new borrowing. Creditors under the disclosure threshold are not itemised."],
        licence: AEC_LICENCE,
      })}
    </section>`;
  }
  if (ents.length) {
    const shown = ents.slice(0, 6);
    const total = p.associated_entities_total || shown.length;
    html += `<section class="party-entities" id="party-entities" data-accent="money" data-rail-figure="${esc(total.toLocaleString())}">
      <h2 class="subject-section-title">Associated entities</h2>
      <ul class="subject-list" role="list">${shown.map((e) => `
      <li><a class="source-title" ${entityHrefAttr(subjectHash("campaigner", e.name))}>${esc(e.name)}</a>
        <span class="result-meta">${esc([fy(e.year), e.receipts != null ? `receipts ${fmtMoney(e.receipts)}` : "",
          e.payments != null ? `payments ${fmtMoney(e.payments)}` : "", e.debts ? `debts ${fmtMoney(e.debts)}` : ""].filter(Boolean).join(" · "))}</span></li>`).join("")}</ul>
      ${sourceLineHTML({
        updated, source: "AEC associated-entity returns", originals,
        notes: [total > shown.length
          ? `${total} entities have named ${esc(label)} on an associated-entity return; the ${shown.length} with the largest receipts on their latest return are shown, each with that return's year.`
          : `Entities that named ${esc(label)} on an associated-entity return, each with its latest return's year.`],
        licence: AEC_LICENCE,
      })}
    </section>`;
  }
  // The receipts, debts and entities are blocks of the entry in their own
  // right: the slot that held their place in the column steps aside for them.
  slot.insertAdjacentHTML("beforebegin", html);
  slot.remove();
  const yearsToggle = sections.querySelector(".party-years-toggle");
  yearsToggle?.addEventListener("click", () => {
    const expanded = yearsToggle.getAttribute("aria-expanded") !== "true";
    yearsToggle.setAttribute("aria-expanded", String(expanded));
    yearsToggle.closest(".party-receipts").classList.toggle("party-years-expanded", expanded);
    yearsToggle.textContent = expanded ? "Newest 10 years" : `All ${yearsToggle.dataset.years} years`;
  });
}

/** Count people, not the multiple Hansard spellings of one member. The sitting
 *  count joins the meta line, linked to the directory; the speakers and the
 *  directory's date join the figures' source sheet. Nothing shows if the
 *  directory cannot be read. */
async function renderPartyMembers(label, body, key) {
  const [data, partyPage] = await Promise.all([loadParliamentarians(), loadPartyPage()]);
  if (currentSubjectKey !== key || !data?.people?.length) return;
  const identity = (person) => person.pid ? `pid:${person.pid}` : `name:${String(person.full || person.name).trim().toLowerCase()}`;
  const sitting = new Set(), speakers = new Set();
  for (const person of data.people) {
    if (person.current && samePartyLabel(person.party_now || person.party, label)) sitting.add(identity(person));
    if ((person.speeches > 0 || person.speech_scope) && [person.party, ...(person.parties || [])].some((party) => party && samePartyLabel(party, label))) speakers.add(identity(person));
  }
  const directoryParty = data.people.flatMap((person) => [person.party, ...(person.parties || [])])
    .find((party) => party && samePartyLabel(party, label)) || label;
  // Its own part of the tag line, before the years (tagLineHTML: the dot travels with the part).
  const active = body.querySelector(".subject-tag .entry-active");
  if (sitting.size) (active?.closest(".subject-tag-next") || active)?.insertAdjacentHTML("beforebegin",
    `<span class="subject-tag-next"><a href="${esc(directoryHash("person", { party: directoryParty }))}">${sitting.size.toLocaleString()} marked current in the directory</a></span>`);
  body.querySelector("#entry-flows .ui-sheet-facts")?.insertAdjacentHTML("beforeend",
    `<div><dt>Members</dt><dd>${esc(`${sitting.size.toLocaleString()} marked current in the directory; ${speakers.size.toLocaleString()} recorded ${speakers.size === 1 ? "speaker" : "speakers"} since ${String(data.meta?.since || "1993").slice(0, 4)}, with at least ${Number(data.meta?.floor) || 5} speeches`)}${
      data.meta?.generated ? ` (directory, ${esc(fmtDate(data.meta.generated))})` : ""}. Sitting members use their current party; member IDs counted once.</dd></div>`);
}

/** The helpers party-page.js draws with. */
function partyPageHelpers() {
  return { esc, photoUrlFor, personUrl, partyChipHTML, yearSpan, sourceLineHTML, fmtMoney, donorNameHTML,
    same: samePartyLabel, stateName: (s) => STATE_NAMES[s] || s, moneyHref: (jur) => moneyHash(jur),
    jurisdictionLabel: (jur) => MONEY_JURISDICTIONS[jur]?.label || jur, notSummed: STATE_NOT_SUMMED };
}

/** The Members block: everyone the roster or the division records place in the party, with
 *  portraits, sitting members first. Its slot is placed at once so the column order is fixed. */
async function renderPartyMemberList(label, sections, key, { speechesLink = true } = {}) {
  const slot = document.createElement("section");
  slot.id = "party-members";
  sections.appendChild(slot);
  const [roster, divisions, partyPage, indexed] = await Promise.all([loadParliamentarians(), loadPartyMembers(), loadPartyPage(), loadPartySpeeches(), loadPhotoMap(), personUrlsReady]);
  if (currentSubjectKey !== key || !slot.isConnected) return null;
  const members = partyPage.partyMembers(label, { roster, divisions, same: samePartyLabel });
  const directoryParty = roster?.people?.find((p) => p.party && samePartyLabel(p.party, label))?.party;
  // Only a party the index holds speeches for, under the label the index files them as.
  const speeches = partyPage.partySpeechLabel(label, { indexed, roster, same: samePartyLabel });
  const speechDate = indexed?.generated || roster?.meta?.generated;
  const html = partyPage.partyMembersHTML(label, members, partyPageHelpers(), {
    speechesHref: speechesLink && speeches ? partySpeechSearch(speeches.label) : "",
    speechSummary: speeches && speechDate ? `${speeches.count.toLocaleString('en-AU')} speeches in the record, as of ${partyPage.dayMonthYear(speechDate)}.` : "",
    directoryHref: directoryParty ? directoryHash("person", { party: directoryParty }) : "",
    updated: roster?.meta?.generated || "",
  });
  if (!html) { slot.remove(); return members; }
  slot.insertAdjacentHTML("beforebegin", html);
  slot.remove();
  return members;
}

/** "Bills sponsored": the bills the register records a sponsor of this party for (party-page.js partyBills,
 *  from the party index). Its slot is placed at once, like the Members block; a party with none has no block. */
async function renderPartySponsoredBills(label, sections, key) {
  const slot = document.createElement("section");
  slot.id = "party-sponsored-bills";
  sections.appendChild(slot);
  const [divisions, partyPage] = await Promise.all([loadPartyMembers(), loadPartyPage()]);
  if (currentSubjectKey !== key || !slot.isConnected) return;
  const html = divisions ? partyPage.partyBillsHTML(label, partyPage.partyBills(label, divisions, samePartyLabel), partyPageHelpers(),
    { updated: divisions.bills_generated_at || "" }) : "";
  if (html) slot.insertAdjacentHTML("beforebegin", html);
  slot.remove();
}

/** A party with no money-map node: one senator's own party, a party from before the
 *  disclosure files, a state-only party. Named from the roster, the division records,
 *  the state money files or the record's party labels; a name none of them holds is not
 *  a party, and the page says so rather than titling itself with the address. */
async function renderRosterParty(segment, key, body) {
  const states = ["qld", "vic", "tas"];
  const [roster, divisions, partyPage, indexed, ...stateFiles] = await Promise.all([
    loadParliamentarians(), loadPartyMembers(), loadPartyPage(), loadPartySpeeches(), ...states.map(loadMoneyFile)]);
  if (currentSubjectKey !== key) return;
  const sources = { money: [moneyData, ...stateFiles], roster, divisions };
  const page = partyPage.resolvePartyPage(segment, partyPage.canonicalPartyPages(sources));
  if (currentSubjectKey !== key) return;
  const sections = $("subject-sections");
  const box = $("subject-infobox");
  // A file that failed to load cannot vouch that the name is unknown: say so rather than "not found".
  if (!page && (!roster || !divisions || stateFiles.some((file) => !file))) {
    $("subject-title").textContent = "Party";
    subjectTag(body).innerHTML = `<span role="alert">This party's record could not load just now. <a href="${esc(location.pathname + location.search)}">Try again</a></span>`;
    sections.innerHTML = "";
    box.innerHTML = "";
    return;
  }
  if (!page) {
    $("subject-title").textContent = "Party not found";
    subjectTag(body).innerHTML = `<span>This party isn't in OPAX's record. <a href="/subject/party">All parties</a></span>`;
    sections.innerHTML = "";
    box.innerHTML = "";
    return;
  }
  // A code the roster files under ("JLN", "DLP") is titled with the party's own name.
  const label = page.label;
  const independent = partyPage.isIndependent(label);
  $("subject-title").textContent = page.name;
  if (page.href !== location.pathname) replaceRoute(page.href);
  currentSubjectKey = key = `party:${label}`;
  setCrumbs(crumbsFor("/subject/party", label));
  const members = partyPage.partyMembers(label, { roster, divisions, same: samePartyLabel });
  // A party with money or divisions but no speech in the record ("Reason Party") offers no empty search.
  const speeches = partyPage.partySpeechLabel(label, { indexed, roster, same: samePartyLabel });
  const everyone = [...members.current, ...members.former];
  const first = Math.min(...everyone.map((m) => m.first || 9999));
  const last = Math.max(0, ...everyone.map((m) => m.last || 0));
  subjectTag(body).innerHTML = tagLineHTML([
    independent ? `<span>${esc(partyPage.INDEPENDENTS_DESCRIPTION)}</span>` : partyChipHTML(label, { full: true }) || `<span>${esc(label)}</span>`,
    first < 9999 ? `<span class="entry-active">${independent ? 'Parliamentarians' : 'Members'} in the record ${esc(yearSpan(first, last))}</span>` : "",
  ].filter(Boolean));
  // A renamed party: its name history, from the registers' notices (labels.js PARTY_RENAMES).
  const history = partyPage.partyHistoryHTML(label, partyPageHelpers());
  if (history) body.querySelector(".subject-head").insertAdjacentHTML("beforeend", history);
  body.querySelector(".subject-head").insertAdjacentHTML("beforeend", `<div class="page-actions entry-actions">
    ${speeches ? actionBtn("search", partySpeechSearch(speeches.label), "Their speeches", { primary: true }) : ""}
    ${moreMenuHTML([
      { href: askHash(`What has parliament said about ${partyAskName(label)}?`), label: "Ask what parliament said about them" },
      { href: searchHash(`"${label}"`, {}), label: "Search mentions in the record" },
      { href: "/subject/party", label: "All parties" },
    ], independent ? "More about independents" : "More about this party")}
  </div>`);
  box.classList.add("entry-rail");
  box.innerHTML = entryRailHTML();
  sections.innerHTML = "";
  const settle = (p) => Promise.resolve(p).then(() => refreshEntryRail(sections, PARTY_RAIL));
  settle(renderPartyMembers(label, body, key));
  await settle(renderPartyMemberList(label, sections, key, { speechesLink: false })); // the head's button says it
  if (currentSubjectKey !== key) return;
  settle(renderPartySponsoredBills(label, sections, key));
  const stateMoney = partyPage.partyStateMoneyHTML(label, states.map((jur, i) => [jur, stateFiles[i]]), partyPageHelpers());
  if (stateMoney) sections.insertAdjacentHTML("beforeend", stateMoney);
  settle(renderPartyDebts(label, sections));
  settle(renderPartyBillDivisions(label, sections, key));
  settle(renderDonorAccess(label, sections));
  await settle(renderPartyMentions(label, sections, key));
  if (currentSubjectKey !== key) return;
  const news = Object.assign(document.createElement("section"), { id: "entry-news" });
  sections.appendChild(news);
  settle(subjectNews(label, news).then(() => { if (!news.querySelector(".news-list")) news.remove(); }));
}

/** Party-only mentions: existing result styling with optional stored briefs. */
async function renderPartyMentions(label, sections, key) {
  const slot = document.createElement("section");
  slot.className = "party-mentions";
  slot.id = "entry-mentions";
  const headHTML = `<div class="entry-section-head"><h2 class="subject-section-title">Mentions in Parliament</h2>
    <a href="${esc(searchHash(`"${label}"`, {}))}">All mentions</a></div>`;
  slot.innerHTML = `${headHTML}<p class="status">Finding mentions in the record…</p>`;
  sections.appendChild(slot);
  try {
    const [data, roster] = await Promise.all([
      api(`/api/search?${new URLSearchParams({ q: `"${label}"`, top_k: "6" })}`), loadParliamentarians(),
    ]);
    if (currentSubjectKey !== key || !slot.isConnected) return;
    const results = (data.results || []).slice(0, 5);
    fillDatedMentionParties(results, roster);
    const paint = (briefs) => {
      if (currentSubjectKey !== key || !slot.isConnected) return;
      if (!results.length) { slot.remove(); return; }
      slot.innerHTML = `${headHTML}
        <ul class="subject-list" role="list">${results.map((result) => {
          const brief = briefs[result.resource];
          const passage = String(result.snippet || "").trim();
          const excerpt = passage.length > 240 ? `${passage.slice(0, 240).replace(/\s+\S*$/, "")}…` : passage;
          return `<li><a ${entityHrefAttr(`/doc/${encodeURIComponent(result.slug)}`)} class="source-title doc-title">${esc(displayTitle(result))}</a>
            <span class="result-meta">${metaHTML(result, { linkSpeaker: true, linkParty: true })}</span>
            <p class="${brief ? "party-mention-brief" : "snippet"}">${brief ? machineLabelHTML({ inline: true, className: "party-brief-label" }) : ""}${esc(brief || excerpt || "Open the speech to read the passage.")}</p>${excerptNoticeHTML(result)}</li>`;
        }).join("")}</ul>${results.some((result) => briefs[result.resource]) ? machineNoticeHTML({ notice: briefNotice }) : ""}`;
    };
    paint({});
    const briefs = await fetchBriefMap(results);
    if (Object.keys(briefs).length) paint(briefs);
  } catch {
    // An optional block that fails collapses (principle: no hole, no raw error).
    if (currentSubjectKey === key) slot.remove();
  }
}

// --- voting record on person pages -------------------------------------------
// Reads the static votes.json (scripts/export_votes.py): federal divisions via
// TheyVoteForYou keyed by TVFY person id, state divisions from the Hansard
// sample keyed "{jurisdiction}:{slug}", plus a `_names` index so a page with no
// portrait id still finds its records. Lazy: fetched on first use, never at boot.

/** Reuse the voting section for counts and the latest bill votes (up to six,
 *  newest first, tagged by jurisdiction), with one provenance line.
 *  A placeholder holds the section's place while votes.json loads. */
// A profile reads its own buckets of votes.json (1.3 MB) and seo/recent-votes.json (3 MB), which
// the release build splits by person key (recent-votes-buckets.js), and the whole files only when
// a bucket is unreadable or the whole of votes.json is already loaded. The module is hand-versioned
// (public/_headers has no rule left for another stamp); each bucket names its layout, so a cached
// older copy that splits differently reads the whole files rather than the wrong bucket.
const VOTE_BUCKETS_MODULE = "/recent-votes-buckets.js?v=1";
let voteBucketsPromise = null;
const voteBuckets = () => (voteBucketsPromise ??= import(VOTE_BUCKETS_MODULE).catch((error) => { voteBucketsPromise = null; throw error; }));
const readVoteJson = (init) => (path) => fetch(path, init).then((r) => (r.ok ? r.json() : null)).catch(() => null);
async function loadPersonVotes(name, personId, states) {
  if (votesData) return votesData;
  try {
    const [buckets] = await Promise.all([voteBuckets(), voteTablesReady]);
    const slice = await buckets.votesSlice(readVoteJson({ cache: "no-cache" }), (names) => voteTables.personVoteKeys(name, personId, names, states));
    if (slice) return slice;
  } catch {}
  await loadVotes();
  return votesData;
}
async function loadPersonRecentVotes(keys) {
  try {
    const slice = await (await voteBuckets()).recentVotesSlice(readVoteJson(undefined), keys);
    if (slice) return slice;
  } catch {}
  return fetch("/seo/recent-votes.json").then(r => r.ok ? r.json() : null).catch(() => null);
}

/** `states` is given for a person known only from a seat roster: another member of the same name can hold the other records. */
async function renderPersonVotes(name, personId, sections, onRecord = () => {}, states = null) {
  const key = currentSubjectKey;
  sections.insertAdjacentHTML("beforeend", `<div id="subject-votes"></div>`);
  const votes = await loadPersonVotes(name, personId, states);
  if (currentSubjectKey !== key) return;
  const slot = $("subject-votes");
  if (!slot) return;
  const namesake = voteTables.namesakeVotesLine(name, votes, states);
  if (namesake) slot.insertAdjacentHTML("afterend", `<p class="votes-scope">${esc(namesake)}</p>`);
  const keys = voteTables.personVoteKeys(name, personId, votes, states);
  const recs = keys.map((k) => votes?.[k]).filter((r) => r && typeof r === "object");
  if (!recs.length) { slot.remove(); return; }
  const sum = (field) => recs.reduce((a, r) => a + (Number(r[field]) || 0), 0);
  const years = recs.flatMap((r) => (Array.isArray(r.years) ? r.years : [])).map(Number).filter(Number.isFinite);
  const jurs = [...new Set(recs.map((r) => r.jurisdiction).filter(Boolean))];
  const jurName = (j) => STATE_NAMES[j] || String(j || "").toUpperCase();
  const all = recs.flatMap(r => ["for", "against"].flatMap(field => (r[field] || []).map(d => ({...d, jur: d.jur || r.jurisdiction, vote: field === "for" ? "For the bill" : "Against the bill"}))));
  if (currentSubjectKey !== key) return;
  const latestBills = growthModules.latestBillVotes(all.filter(v => !voteTables.isProceduralDivision(v.title || v.name)));
  const billIndex = await loadBillTitles().catch(() => null);
  if (currentSubjectKey !== key || !slot.isConnected) return;
  onRecord({votes: latestBills, bills: billIndex?.bills || []});
  Object.assign(slot.dataset, {module: "latest_bills", pageType: "person", modulePosition: "2"});
  const recentData = await loadPersonRecentVotes(keys);
  if (currentSubjectKey !== key || !slot.isConnected) return;
  const recent = voteTables.personVoteRecords(keys, votes, recentData);
  const rows = voteTables.votingRows(recent.rows, billIndex?.bills || []);
  nextSteps?.fillNextSteps($("person-next"), nextSteps.memberVoteSteps(rows), "No votes on bills in the record for this member.");
  const config = voteTables.voteTableConfig(keys, recent.recorded ? "Recorded votes" : "Latest bill votes");
  const total = sum("divisions_total");
  const ayes = sum("ayes");
  const noes = sum("noes");
  const ayePct = ayes + noes ? Math.round((ayes / (ayes + noes)) * 100) : 0;
  const span = years.length ? `${esc(String(Math.min(...years)))} to ${esc(String(Math.max(...years)))}` : "";
  const where = jurs.length ? `${esc(jurs.map(jurName).join(" and "))} parliament${jurs.length > 1 ? "s" : ""}` : "";
  const federal = recs.some((r) => r.jurisdiction === "federal");
  slot.dataset.railFigure = total.toLocaleString();
  slot.dataset.accent = "votes";
  slot.innerHTML = `
    <h2 class="subject-section-title votes-title">Voting record</h2>
    <div class="tiles tiles-compact votes-tiles">
      <div class="tile"><b>${esc(total.toLocaleString())}</b><span>recorded division${total === 1 ? "" : "s"}</span></div>
      <div class="tile"><b>${esc(ayes.toLocaleString())}</b><span>ayes</span></div>
      <div class="tile"><b>${esc(noes.toLocaleString())}</b><span>noes</span></div>
    </div>
    ${ayes + noes ? `<div class="votes-split" role="img" aria-label="${esc(ayePct)} percent ayes, ${esc(100 - ayePct)} percent noes"><i style="width:${ayePct}%"></i></div>
    <p class="votes-lede">${esc(ayePct)}% ayes${where ? ` in the ${where}` : ""}${span ? `, ${span}` : ""}.</p>` : ""}
    ${rows.length ? `<p class="votes-scope">${esc(voteTables.voteScopeLine(rows.length, total, recent.recorded))}</p>` : ""}
    ${voteTables.voteTableHTML(config, voteTables.voteTablePage(rows, config))}
    ${sourceLineHTML({
      updated: votes?._meta?.content_changed_at || "",
      source: federal ? "They Vote For You" : "State Hansard",
      asAt: votes?._meta?.latest_division_date ? `Latest division in the record: ${fmtDate(votes._meta.latest_division_date)}.` : "",
      originals: federal ? [{ label: "Full record on They Vote For You", href: `https://theyvoteforyou.org.au/search?query=${encodeURIComponent(name)}` }] : [],
      notes: [
        "Only formal divisions are counted; most questions are decided on the voices and leave no per-member record.",
        "This list covers the votes OPAX holds. A bill missing here was not necessarily unvoted on.",
        "Party position is shown only when this vote's source records it. Open a division for the question and the party tallies.",
      ],
      licence: "They Vote For You (federal divisions, OpenAustralia Foundation, ODbL) and the NSW, Victorian and Queensland Hansard for state divisions.",
    })}`;
  voteTables.mountVoteTables(slot);
}

/** "Topics in 7,546 speeches, 1998 to 2026": the speeches the shares are counted over, and their
 *  years, from the person's own first and last speech where the roster records them. */
function topicsHeading(profile, era, years = {}) {
  const n = Number(profile?.labelled || 0).toLocaleString("en-AU");
  const first = Number(years.first), last = Number(years.last);
  let from = era === "all" ? first : Math.max(Number(profile?.from) || 0, first || 0);
  let to = era === "all" ? last : Math.min(Number(profile?.to) || Infinity, last || Infinity);
  if (era !== "all" && !Number.isFinite(to)) to = Number(profile?.to);
  const span = Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from
    ? (from === to ? `, ${from}` : `, ${from} to ${to}`) : "";
  return `Topics in ${n} speech${n === "1" ? "" : "es"}${span}`;
}

async function renderPersonTopics(name, sections, onRecord = () => {}, years = {}) {
  const key = currentSubjectKey;
  const slot = document.createElement("section");
  slot.className = "person-topics";
  slot.id = "person-topics";
  slot.setAttribute("aria-busy", "true");
  slot.innerHTML = `<h2 class="subject-section-title">What they talk about</h2><p class="status">Counting their speeches by topic…</p>${skelHTML("person-topics-skel", [78, 64, 88, 58, 74, 52, 66, 46])}`;
  sections.appendChild(slot);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const nameQuery = new URLSearchParams({ name });
    const [data, allTopics] = await Promise.all([
      api(`/api/person-topics?${nameQuery}`, { signal: controller.signal }),
      aggregateApi("/api/topics", { signal: controller.signal }),
    ]);
    if (currentSubjectKey !== key || !slot.isConnected) return;
    const baseline = new Map((allTopics.topics || []).map((topic) => [
      topic.slug,
      allTopics.labelled ? Number(topic.count || 0) / Number(allTopics.labelled) : 0,
    ]));
    if (!data.profiles?.all?.topics?.length) {
      slot.remove();
      return;
    }
    onRecord({topics: data.profiles.all.topics.map(t => ({name: TOPICS[t.slug] || t.slug, count: t.count}))});
    let era = "all";
    const paint = () => {
      const profile = data.profiles?.[era];
      if (!profile) return;
      const rows = (profile.topics || []).slice(0, 8).map((topic) => [
        TOPICS[topic.slug] || topic.slug, Number(topic.share) || 0, Number(topic.count) || 0, topic.slug,
      ]);
      const max = Math.max(
        ...rows.flatMap((row) => [Number(row[1]) || 0, Number(baseline.get(row[3])) || 0]),
        Number.EPSILON,
      );
      const from = era === "all" ? "" : String(profile.from);
      const to = era === "all" ? "" : String(profile.to);
      const chart = rows.length ? barList(rows, {
        heading: topicsHeading(profile, era, years),
        fmt: (share) => `${(Number(share) * 100).toFixed(1)}%`,
        detail: (_topic, _share, row) => `${Number(row[2]).toLocaleString()} speeches`,
        linkTo: (_topic, _share, row) => searchHash("", { speaker: name, topic: row[3], from, to }),
        maxValue: max,
        marker: (_topic, _share, row) => {
          const share = baseline.get(row[3]);
          return Number.isFinite(share) ? {
            value: share,
            label: `All parliamentarians: ${(share * 100).toFixed(1)}%`,
          } : null;
        },
        className: "person-topic-bars",
      }) : `<p class="status">No speeches with a topic in this period.</p>`;
      slot.innerHTML = `
        <div class="person-topics-head">
          <h2 class="subject-section-title">What they talk about</h2>
          <div class="ui-segmented" data-ui-size="compact" role="group" aria-label="Speech era">
            <button type="button" class="ui-button" data-person-era="all" aria-pressed="${era === "all"}">All</button>
            <button type="button" class="ui-button" data-person-era="then" aria-pressed="${era === "then"}">Then</button>
            <button type="button" class="ui-button" data-person-era="now" aria-pressed="${era === "now"}">Now</button>
          </div>
        </div>
        ${chart}
        <p class="person-topic-legend"${rows.length ? "" : " hidden"}><span><i></i>Their speeches</span><span><b></b>All parliamentarians</span></p>`;
      for (const button of slot.querySelectorAll("[data-person-era]")) {
        button.addEventListener("click", () => {
          if (button.dataset.personEra === era) return;
          era = button.dataset.personEra;
          paint();
          slot.querySelector(`[data-person-era="${era}"]`)?.focus({ preventScroll: true });
        });
      }
    };
    paint();
  } catch {
    // A failed optional block collapses rather than leaving a hole (§2).
    if (currentSubjectKey === key && slot.isConnected) slot.remove();
  } finally {
    clearTimeout(timeout);
    slot.setAttribute("aria-busy", "false");
  }
}


/* The Worker's first paint of a member (src/seo-content.ts personHeadPrerender and
   personBootBlocks) already has the head's meta line and source line, the ask block and "Next in
   the record", in this page's own markup. The page the reader landed on keeps those nodes rather
   than drawing them again, so the top of the page is painted once, at its final height, and the
   record under it never moves. Looked for once, by the first person opened; another person's
   page drops them. */
let bootPerson; // undefined: not looked for yet; null: none to keep
function takeBootPerson(segment) {
  if (bootPerson === undefined) {
    bootPerson = null;
    const pre = document.querySelector("#prerender.subject-person");
    let landed = "";
    try { landed = decodeURIComponent(location.pathname.split("/")[3] || ""); } catch {}
    // Out of the hidden crawler block either way: their ids (person-next, growth-ask-input)
    // must name the app's blocks, not copies left in #prerender.
    const blocks = pre ? [...pre.querySelectorAll(":scope > .profile-lead, :scope > .growth-ask, :scope > .next-steps")] : [];
    for (const block of blocks) block.remove();
    if (pre && location.pathname.startsWith("/subject/person/") && landed === segment) {
      const head = pre.querySelector(":scope > .subject-head");
      bootPerson = {
        segment,
        title: head?.querySelector("h1")?.textContent || "",
        tag: head?.querySelector(".subject-tag")?.innerHTML || "",
        source: head?.querySelector(":scope > .ui-source") || null,
        blocks,
      };
    }
  }
  if (bootPerson && bootPerson.segment !== segment) bootPerson = null;
  return bootPerson;
}
/** A reader typing in the member's ask field as the page is redrawn round it: moving the field
 *  drops the focus, so seatBootPerson gives it back, the caret where it was. Read before the move. */
function typingIn() {
  const field = document.activeElement;
  return field?.id === "growth-ask-input" ? { field, caret: [field.selectionStart, field.selectionEnd] } : null;
}
/** Put the landed member's kept nodes into a fresh person skeleton (subjectSkeleton). */
function seatBootPerson(body, segment, { title = false, typing = typingIn() } = {}) {
  const boot = takeBootPerson(segment);
  const head = body.querySelector(".subject-head");
  if (!boot || !head) return;
  if (title && boot.title) $("subject-title").textContent = boot.title;
  const tag = head.querySelector(".subject-tag");
  if (boot.tag && tag) tag.innerHTML = boot.tag;
  if (boot.source) (tag || head).after(boot.source);
  head.after(...boot.blocks);
  if (typing?.field.isConnected && document.activeElement !== typing.field) {
    typing.field.focus({ preventScroll: true });
    typing.field.setSelectionRange(...typing.caret);
  }
  wireGrowthAsk(body); // the field takes its text's height before this frame is drawn
}
/** A person's record stays out of the layout until the blocks above it are final (style.css
 *  .subject-grid.is-settling): from the skeleton's first frame, or a record drawn there would
 *  be pushed down by them. Shown by revealGrid, or after four seconds at the latest. */
function settleGrid(body) {
  const grid = body.querySelector(".subject-grid");
  if (!grid) return;
  grid.classList.add("is-settling");
  setTimeout(() => grid.classList.remove("is-settling"), 4000);
}
async function openSubject(kind, name, manageFocus, params = new URLSearchParams()) {
  if (kind === "person") {
    // The address may be a slug or a name; the page works from the name, and
    // the address bar settles on the slug (keeping any ?query and #anchor).
    const segment = String(name);
    // Still the page being asked for? The waits below outlive a quick reader.
    const stillHere = () => {
      try { return decodeURIComponent(hereRoute().split(/[?#]/)[0].split("/")[3] || "") === segment; } catch { return false; }
    };
    // The waits below can take seconds, and the page under them may be someone else's:
    // the person skeleton goes up at once (title as a bar until the name is settled).
    if (!(String(currentSubjectKey).startsWith("person:") && subjectSegment === segment)) {
      currentSubjectKey = `pending:person:${segment}`;
      subjectSegment = segment;
      destroySubjectMap();
      const body = $("subject-body");
      body.classList.add("subject-person"); body.classList.remove("subject-party");
      body.innerHTML = subjectSkeleton("Parliamentarian", "", `<span class="answer-skeleton subject-skel tag-skel" aria-hidden="true"><i></i></span>`, true);
      $("subject-title").innerHTML = `<span class="visually-hidden">Loading parliamentarian</span><span class="answer-skeleton subject-skel title-skel" aria-hidden="true"><i></i></span>`;
      $("subject-infobox")?.classList.add("entry-rail");
      settleGrid(body);
      if (params.get('attribution') !== 'unattributed') seatBootPerson(body, segment, { title: true });
    }
    // Never wait long on the map: a name opens without it.
    // Load the portrait lookup alongside the slug map so a known portrait
    // has its 112px slot in the first skeleton, rather than arriving above it.
    await Promise.race([Promise.all([loadPersonSlugs(), loadPhotoMap()]), new Promise((done) => setTimeout(done, 2500))]);
    if (!stillHere()) return;
    name = personSlugs.bySlug.get(segment) ?? segment;
    if (name === segment && /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(segment)) {
      // A slug the map could not read (the request failed, or is still out):
      // the static roster answers the same question, only heavier.
      const roster = await loadParliamentarians();
      if (!stillHere()) return;
      name = (roster?.people || []).filter((p) => personSlug(p.name) === segment)
        .sort((a, b) => (b.speeches || 0) - (a.speeches || 0))[0]?.name
        // A row folded into its person keeps its old slug, its own or a spelling twin's suffixed one
        // (src/person-slug.ts formerSlugs): open the person.
        ?? (roster?.people || []).find((p) => (p.prints || []).some((n) => personSlug(n) === segment || twinPersonSlug(n) === segment))?.name
        ?? segment;
    }
    const slug = personSlugs.byName.get(name);
    if (slug && slug !== segment) {
      const anchor = rawFragment() && !rawFragment().startsWith("/") ? `#${rawFragment()}` : "";
      replaceRoute(`${subjectHash("person", name)}${location.search}${anchor}`);
      syncPathMeta(); // canonical and og:url follow the address bar
    }
    if (name !== segment) setCrumbs(crumbsFor("/subject/person", name));
  }
  // A bare surname with one holder in the speaker index ("Albanese"; a state
  // stub the roster has since named, so "Picton" is Chris Picton): open the
  // full name, so an old link or a typed surname lands on the person.
  const scopedPerson = kind === 'person' && (await loadParliamentarians())?.people?.find(p => p.name === name && p.speech_scope);
  if (kind === "person" && !scopedPerson && params.get('attribution') !== 'unattributed' && !String(name).trim().includes(" ")) {
    // A surname print the roster folded into its person ("Shoebridge", scripts/roster_fold.py).
    const foldedInto = (await loadParliamentarians())?.people?.find(p => (p.prints || []).some(n => speakerKey(n) === speakerKey(name)));
    if (foldedInto) {
      replaceRoute(subjectHash("person", foldedInto.name));
      route();
      return;
    }
    const holders = ((await loadSpeakersDir())?.bySurname.get(speakerKey(name)) || [])
      .filter(([n]) => speakerKey(n) !== speakerKey(name));
    if (holders.length === 1) {
      replaceRoute(subjectHash("person", holders[0][0]));
      route();   // crumbs, title and the entry all from the full name
      return;
    }
  }
  let key = `${kind}:${name}${kind === "electorate" ? `:${params.get("asof") || ""}` : ""}${params.get('attribution') === 'unattributed' ? ':unattributed' : ''}`;
  if (currentSubjectKey === key) { if (manageFocus) $("subject-title")?.focus(); return; }
  currentSubjectKey = key;
  destroySubjectMap();
  const body = $("subject-body");
  const typing = kind === "person" ? typingIn() : null; // before the skeleton takes the field out
  body.classList.toggle("subject-person", kind === "person");
  body.classList.toggle("subject-party", kind === "party" || kind === "donor");
  const SUBJECT_LABELS = {
    person: "Parliamentarian", party: "Political party", donor: "Receipt source", electorate: "Electorate",
    // Provisional: the entry names its own AEC category once the register
    // file has loaded and the entity is known.
    campaigner: "Campaigner or third party",
  };
  // A single bar where the tag line will be: the same height as the line it
  // becomes, so nothing under the title moves when the entry arrives.
  body.innerHTML = subjectSkeleton(SUBJECT_LABELS[kind] || "Receipt source", kind === "electorate" ? "" : name,
    `<span class="answer-skeleton subject-skel tag-skel" aria-hidden="true"><i></i></span>`,
    kind === "person" && params.get('attribution') !== 'unattributed');
  // Reserve the map in the skeleton's first frame, before a lazy helper yields.
  if (kind === "donor" || kind === "party") reserveSubjectMap(true);
  // A person's aside is the "On this page" rail, not a Quick facts card.
  if (kind === "person") {
    $("subject-infobox")?.classList.add("entry-rail");
    settleGrid(body);
    if (params.get('attribution') !== 'unattributed') seatBootPerson(body, subjectSegment, { typing });
  }
  // An electorate's address is a reference slug ("vic-vic-la-vic-berwick"), not
  // its name, so the title is a bar until the index says what the place is.
  // An electorate's or a party's address is a slug ("vic-vic-la-vic-berwick",
  // "labor"), not its name, so the title is a bar until the record says what
  // it is.
  if (kind === "electorate" || kind === "party") $("subject-title").innerHTML = `<span class="visually-hidden">Loading ${kind === "party" ? "party" : "electorate"}</span><span class="answer-skeleton subject-skel title-skel" aria-hidden="true"><i></i></span>`;
  if (manageFocus) $("subject-title")?.focus();
  await Promise.allSettled([growthModulesReady,voteTablesReady,nextStepsReady]);
  if (currentSubjectKey !== key) return;

  if (kind === "electorate") {
    try {
      const module = await loadElectorateModule();
      if (currentSubjectKey !== key) return;
      await module.renderProfile({ body, slug: name, on: params.get("asof") || "",
        isActive: () => currentSubjectKey === key, setCrumbs, goRoute, manageFocus,
        loadPhotos: () => loadPhotoMap().then(() => photoUrlFor) });
    } catch {
      if (currentSubjectKey === key) body.innerHTML = `<h1 id="subject-title" tabindex="-1">Electorate</h1><p>The electorate's record could not load just now. <a href="${esc(location.pathname + location.search)}">Try again</a></p>`;
    }
    return;
  }
  if (kind === "campaigner") { await renderCampaignerEntry(name, key); return; }

  if (kind === "donor" || kind === "party") {
    const [, fits, annual] = await Promise.all([
      loadMoneyData(), loadFits(), kind === "donor" ? import("/donor-annual.js?v=9bc03e2dbd").catch(() => null) : null,
    ]);
    if (currentSubjectKey !== key) return;
    const node = findMoneyNode(kind, name);
    // The breadcrumb uses the disclosure spelling, as the server does.
    if (kind === "donor") {
      const named = donorDisclosure(node || disclosedDonor(name) || '').name;
      if (named) setCrumbs(crumbsFor("/subject/donor", named));
    }
    // The title is always the record's own name, never the address's slug.
    if (kind === "party" && node) $("subject-title").textContent = node.label;
    // An old spelling reaches the canonical entry: retitle to the canonical
    // name so the totals below are never attributed to one of its aliases.
    if (node && normName(node.label) !== normName(name)) {
      const h = $("subject-title");
      if (h) h.textContent = node.label;
      replaceRoute(kind === "donor" ? "/subject/donor/"+encodeURIComponent(node.label) : subjectHash(kind, node.label));
      currentSubjectKey = `${kind}:${node.label}`;
      key = currentSubjectKey;
      setCrumbs(crumbsFor(`/subject/${kind}`, node.label));
    }
    const sections = $("subject-sections");
    const box = $("subject-infobox");
    if (!node && kind === "party") {
      // Outside the money map: the party is still the people who sat for it.
      reserveSubjectMap(false);
      await renderRosterParty(name, key, body);
      return;
    }
    if (!node && kind === "donor" && donorViewIndex.size && !donorViewIndex.has(donorViewKey(name))) {
      // A name in no return (the donor index holds every published spelling): the
      // not-found block. A name in any return keeps its page (Jake, 16 Oct).
      reserveSubjectMap(false);
      currentSubjectKey = null;
      await showNotFound(body, "donor", name, { headingId: "subject-title", manageFocus: true,
        crumbs: crumbsFor("/subject/donor", "Not found"), isActive: () => currentSubjectKey === null });
      return;
    }
    if (!node) {
      // A donor outside the money map's bounded selection: its own returns,
      // the state commissions' files and the record, under its exact spelling.
      reserveSubjectMap(false); // no map for this one: give the space back
      const record = disclosedDonor(name, "federal") || disclosedDonor(name);
      const display = donorDisclosure(record).name || name;
      $("subject-title").textContent = sourceDisplayName(display).replace(/\bLTD\b/g, "Ltd");
      $("subject-title").title = display;
      name = display;
      const reference = record?.kind === "reference";
      const ownFile = record?.jurisdiction ? await loadMoneyFile(record.jurisdiction) : null;
      if (currentSubjectKey !== key) return;
      subjectTag(body).innerHTML = reference ? "<span>Source reference; electoral donation not established.</span>" : tagLineHTML([
        `<span>${esc(sentenceCase(industryLabel(record?.industry || "")) || "Receipt source")}</span>`,
        record?.firstYear ? `<span class="entry-active">${esc(returnsSpan(record.firstYear, record.lastYear))}</span>` : "",
      ].filter(Boolean));
      // State figures appear once in their labelled commission rows below; the
      // page keeps the same off-map note as the server page, without figures.
      sections.innerHTML = record?.jurisdiction === "federal" || reference ? donorRecordHTML(record, ownFile?.meta)
        : record?.jurisdiction ? `<p class="donor-offmap-note">${esc(offMapDonorNote(record))}</p>` : "";
      box.innerHTML = infoboxHTML(
        [["Type", reference ? "Source reference" : "Disclosed donor"], fitsInfoRow(fits, "by_entity", name)], "",
        [actionBtn("search",searchHash(`"${name}"`,{}),"Search the record for them",{primary:true}),actionBtn("map","/money","Open the money map")]);
      renderDonorStateMoney(name, sections, { only: record?.jurisdiction !== "federal" });
      renderDonorTaxCharity(name, sections);
      subjectMentions(name, sections, "In parliament");
      return;
    }
    if (kind === "donor") {
      $("subject-title").textContent = sourceDisplayName(node.label).replace(/\bLTD\b/g, "Ltd");
      $("subject-title").title = node.label;
    }
    // Factual ranks use every eligible recipient receipt, independently of map admission.
    await donorViewReady;
    if (currentSubjectKey !== key) return;
    // A donor only its own return declares (hasPartyReceipts) has no each-gift-once figure, so no rank.
    const donors = moneyData.nodes.filter((n) => n.kind === node.kind && (n.kind === "party" || hasPartyReceipts(n)));
    const isParty = node.kind === "party";
    // The money data's spelling of the name is the entry's; the trail follows it.
    if (node.label && node.label !== name) {
      setCrumbs(crumbsFor(`/subject/${node.kind}`, node.label));
    }
    if (currentSubjectKey !== key) return;
    const flows = moneyData.edges.filter((e) => (isParty ? e.target : e.source) === node.id);
    // A party page also says a renamed party's name history and which name its returns were lodged under.
    const [partyPage, indexed] = await Promise.all([
      isParty ? loadPartyPage() : null, isParty ? loadPartySpeeches() : null, registerTablesReady,
    ]);
    if (currentSubjectKey !== key) return;
    // One measure for every donor figure on this page, the map card's: the
    // parties' own returns, all receipt types (receiptFigures says why).
    const { receiptFigures, receiptScopeLabel, partyReturnFigures, partyReturnScopeLabel } = registerTables;
    const counter = new Map();
    for (const e of flows) {
      // A flow the parties' returns list nothing for is not a $0 bar.
      if (!hasPartyReceipts(e)) continue;
      const other = String(isParty ? e.source : e.target).replace(/^(donor|party):/, "");
      const label = (moneyData.nodes.find((n) => n.id === (isParty ? e.source : e.target)) || {}).label || other;
      counter.set(label, (counter.get(label) || 0) + receiptFigures(e).total);
    }
    // A party's headline is its own returns, each receipt line once (partyReturnFigures);
    // its by_type cells sum the uncapped eligible recipient receipts.
    const own = isParty ? partyReturnFigures(node) : receiptFigures(node);
    const ownScope = isParty ? partyReturnScopeLabel(own) : receiptScopeLabel(own);
    // Declared only on the donor's own return, or listed only as public funding: the page says
    // which in place of $0 and 0 receipts (notListedLine).
    const reported = isParty || hasPartyReceipts(node);
    const declaredOnlyLine = notListedLine(node) || "No party return lists a matching receipt";
    const donorScope = isParty ? "" : ownScope;
    // Receipt projections walk every year/type cell. Compute each once per
    // ranking, rather than again for every sort comparison. Keep ties stable.
    const rankTotals = new Map(donors.map(n => [n, (isParty ? partyReturnFigures(n) : receiptFigures(n)).total || 0]));
    const rank = donors.sort((a, b) => rankTotals.get(b) - rankTotals.get(a)).findIndex((n) => n.id === node.id) + 1;
    // The party's table counts each receipt once, as the donor page does, and says so (partyMoneyData's scope).
    const partyMoney=isParty ? registerTables.partyMoneyData(moneyData,node.id) : null;
    // While the map draws no donor to a party (its donor side held, export rule 10), the section says so, never an empty table.
    const partyTable=!partyMoney ? '' : partyMoney.rows.length ? registerTables.registerTableHTML(registerTables.partyMoneyTableConfig(partyMoney.rows,undefined,undefined,undefined,{party:node.label,jurisdiction:'federal'}))
      : '<p class="entry-scope">The selected recipient receipts list no source for this party. The figures below count its own returns.</p>';
    const flowRows = [...counter.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10);
    // Identity once (principle 3): the title, then one meta line with the
    // party's own dot and full name (or the donor's industry) and its years.
    // Quick facts became the head's source sheet and the "On this page" rail;
    // speech searches use the exact label held by the speech index.
    subjectTag(body).innerHTML = tagLineHTML([
      isParty ? partyChipHTML(node.label, { full: true })
        : `<span>${esc(sentenceCase(industryLabel(node.industry || "")) || "Receipt source")}</span>`,
      (own?.firstYear ?? node.firstYear) ? `<span class="entry-active">${esc(returnsSpan(own?.firstYear ?? node.firstYear, own?.lastYear ?? node.lastYear))}</span>` : "",
    ].filter(Boolean));
    const head = body.querySelector(".subject-head");
    const guide = !isParty && annual?.matchedGiftGuide?.(node);
    if (guide) {
      document.title = guide.question + ' · OPAX';
      head.insertAdjacentHTML('beforeend', `<section class="ui-section" aria-label="2024–25 donations"><h2 class="ui-section-title">${esc(guide.question)}</h2><p>${esc(guide.answer)}</p>${guide.evidence}</section>`);
    }
    const aliasRow = !isParty && (node.aliases || []).length > 0 && ["Also disclosed as", (() => {
      // The registers spell one donor many ways; the totals cover them all.
      // A merged donor can carry dozens of spellings: three, then the rest.
      const a = node.aliases;
      const first = a.slice(0, 3).map(esc).join("; ");
      if (a.length <= 3) return `<span class="alias-list">${first}</span>`;
      return `<details class="alias-more"><summary><span class="alias-list">${first}</span>` +
        `<span class="alias-toggle">and ${a.length - 3} more</span></summary>` +
        `<span class="alias-list alias-rest">${a.slice(3).map(esc).join("; ")}</span></details>`;
    })()];
    // A party's head says who it is in its meta line; its figures and their
    // one source line sit with "Where it came from", so the page says the
    // map's date once (principle 4).
    // A renamed party's own-return total under each name it was lodged as (money.json return_by_name).
    const lodgedAs = isParty && own?.typed ? partyPage.partyLodgedAsText(node, fmtMoney) : "";
    const entryFacts = [
      [isParty ? "Received (disclosed)" : "Received by parties (disclosed)", reported ? `<b>${esc(fmtMoney((own ? own.total : node.total) || 0))}</b>` : esc(declaredOnlyLine)],
      reported && ["Receipts counted", esc(((own ? own.count : node.count) || 0).toLocaleString())],
      reported && ["Measured as", esc(ownScope)],
      !isParty && reported && receiptTypeLine(node) && ["Receipt types", esc(receiptTypeLine(node))],
      lodgedAs && ["Lodged as", esc(lodgedAs)],
      node.via === "public_money"
        ? ["On the map for", `${esc(fmtMoney(node.publicMoney || 0))} in Commonwealth contracts and grants`]
        : reported && ["Rank", esc(`#${rank} of ${donors.length} ${isParty ? "parties" : "disclosed receipt sources"}`)],
      !isParty && fitsInfoRow(fits, "by_entity", node.label),
      aliasRow,
    ];
    const entryNote = `${esc(AEC_NOTE)}${!isParty ? "" : own.typed
      ? " The donor amounts below use the uncapped selected recipient receipts."
      : " The received total includes internal party transfers; the donor amounts below exclude them."}`;
    if (!isParty) head.insertAdjacentHTML("beforeend", sourceLineHTML({
      updated: moneyData.meta?.generated || "", source: "AEC annual returns", state: "totals are a floor",
      originals: [{ label: "AEC Transparency Register", href: "https://transparency.aec.gov.au/" },
        { label: "Funding records", href: `/money/receipts?${new URLSearchParams({ focus: node.id })}` },
        { label: "Selected receipt data (JSON)", href: "/graph/money-receipts.json" }],
      facts: entryFacts,
      notes: [entryNote, "The parties with the largest disclosed sums."],
      licence: 'AEC Transparency Register returns, <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener" target="_blank">CC BY 4.0 ↗︎</a>.',
    }));
    // A renamed party: its name history from the registers' notices, as on the roster-only page.
    const history = isParty ? partyPage.partyHistoryHTML(node.label, partyPageHelpers()) : "";
    if (history) head.insertAdjacentHTML("beforeend", history);
    const askAbout = isParty
      ? { href: askHash(`What has parliament said about ${partyAskName(node.label)}?`), label: "Ask what parliament said about them" }
      : ["individual", "other", ""].includes(String(node.industry || "").toLowerCase())
        ? { href: askHash(`What has parliament said about ${node.label}?`), label: "Ask what parliament said about this receipt source" }
        : { href: askHash(`What has parliament said about ${industryLabel(node.industry)}?`), label: "Ask what parliament said about this industry" };
    const speeches = isParty && partyPage.partySpeechLabel(node.label, { indexed, same: samePartyLabel });
    head.insertAdjacentHTML("beforeend", `<div class="page-actions entry-actions"${isParty ? ' data-ui-size="compact"' : ""}>
      ${speeches ? actionBtn("search", partySpeechSearch(speeches.label), "Speeches", { primary: true }) : ""}
      ${reported ? explainBtn(isParty ? { to: node.id } : { from: node.id },
        isParty ? "Explain funding" : "Explain this money") : "" /* nothing a party listed to explain: no $0 page */}
      ${moreMenuHTML([
        askAbout,
        { href: searchHash(`"${node.label}"`, {}), label: "Search mentions in the record" },
        { href: `/money?focus=${encodeURIComponent(node.id)}`, label: "Open the full money map" },
        { href: "/graph/money-receipts.json", label: "Download receipt data", detail: "JSON, uncapped party receipts" },
      ], isParty ? "More about this party" : "More about this donor")}
    </div>`);
    box.classList.add("entry-rail");
    box.innerHTML = entryRailHTML();
    const rail = isParty ? PARTY_RAIL : DONOR_RAIL;
    if (!isParty && reported) annual?.mountDonorAnnual(sections, flows);
    sections.insertAdjacentHTML("beforeend", `<section id="entry-flows" data-accent="money" data-rail-figure="${reported ? esc(fmtMoney((own ? own.total : node.total) || 0)) : ""}">
      ${isParty ? `<h2 class="subject-section-title">Where it came from</h2>${partyMoney?.scope ? `<p class="entry-scope">${esc(registerTables.partyTableScope(partyMoney.scope, moneyData?.meta))}</p>` : ""}${partyTable}`
        : !reported ? `<figure class="chart donor-flow-bars"><figcaption>Where the money went</figcaption><p class="entry-scope">${esc(declaredOnlyLine)}.</p></figure>` : barList(flowRows, {
        fmt: fmtMoney,
        heading: isParty ? "Where it came from" : "Where the money went",
        scope: donorScope,
        linkTo: (nm) => subjectHash(isParty ? "donor" : "party", nm),
        // The donor's split is already on the map card beside it; on a wide screen the
        // bar list under the map says it twice, so it shows only where the map is small.
        className: isParty ? "party-flow-bars" : "donor-flow-bars",
        detail: isParty ? (nm) => industryLabel(moneyData.nodes.find((n) => n.kind === "donor" && n.label === nm)?.industry || "Industry not recorded") : null,
        partyDots: !isParty, // donor page rows are parties; party page rows are donors
      })}
      ${!isParty && node.contracts ? `<p class="entry-more"><a href="/subject/supplier?donor=${encodeURIComponent(node.id)}">Their supplier records</a></p>` : ""}
      ${!isParty ? "" /* a donor's one source line is the head's, which carries these originals and notes */ : sourceLineHTML({
        updated: moneyData.meta?.generated || "", dateLabel: isParty ? "Map updated" : "Updated", source: "AEC annual returns", state: "totals are a floor",
        originals: [{ label: "AEC Transparency Register", href: "https://transparency.aec.gov.au/" },
          { label: "Funding records", href: `/money/receipts?${new URLSearchParams(isParty ? { party: node.id } : { focus: node.id })}` },
          isParty && { label: "Selected receipt data (JSON)", href: "/graph/money-receipts.json" }].filter(Boolean),
        facts: isParty ? entryFacts : [],
        notes: [isParty ? entryNote : "", `The ${isParty ? "donors" : "parties"} with the largest disclosed sums${isParty ? ", party transfers left out" : ""}.${isParty ? "" : ` ${esc(AEC_NOTE)}`}`],
        licence: 'AEC Transparency Register returns, <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener" target="_blank">CC BY 4.0 ↗︎</a>.',
      })}
    </section>`);
    if (isParty) registerTables.hydrateRegisterTables(sections.querySelector("#entry-flows"));
    if (!isParty) sections.insertAdjacentHTML("beforeend", donorBalanceHTML(flows, donorScope));
    if (!isParty) {
      const evidenceSlot = document.createElement('section');
      evidenceSlot.id = 'entry-evidence';
      evidenceSlot.hidden = true;
      sections.appendChild(evidenceSlot);
      import('/evidence.js').then(({mountEvidence}) => {
        if (currentSubjectKey === key && evidenceSlot.isConnected)
          return mountEvidence(evidenceSlot, {name: node.label}, {alive: () => currentSubjectKey === key && evidenceSlot.isConnected});
      }).catch(() => {}).then(() => refreshEntryRail(sections, rail));
    }
    const settle = (p) => Promise.resolve(p).then(() => refreshEntryRail(sections, rail));
    if (!isParty) settle(renderDonorInterests(node.label, sections));
    if (!isParty) settle(renderDonorStateMoney(node.label, sections));
    if (!isParty) settle(renderDonorTaxCharity(node.label, sections));
    if (isParty) {
      settle(renderPartyMembers(node.label, body, key));
      settle(renderPartyMemberList(node.label, sections, key));
      settle(renderPartySponsoredBills(node.label, sections, key));
      settle(renderPartyDebts(node.label, sections));
      settle(renderPartyBillDivisions(node.label, sections, key));
    }
    settle(renderDonorAccess(node.label, sections));
    if (isParty) await settle(renderPartyMentions(node.label, sections, key));
    else {
      const mentions = Object.assign(document.createElement("section"), { id: "entry-mentions" });
      sections.appendChild(mentions);
      await subjectMentions(node.label, mentions, "In parliament");
      if (!mentions.querySelector(".subject-list")) mentions.remove();
    }
    if (currentSubjectKey !== key) return;
    const news = Object.assign(document.createElement("section"), { id: "entry-news" });
    sections.appendChild(news);
    settle(subjectNews(node.label, news).then(() => { if (!news.querySelector(".news-list")) news.remove(); }));
    refreshEntryRail(sections, rail);
    mountSubjectMap(node.id, node.label);
    return;
  }

  // person
  const sections = $("subject-sections");
  const box = $("subject-infobox");
  // The record waits, unseen, until the head has its final height: the meta
  // line's second row, the source line and ⋯ arrive with their data, and each
  // pushed a visible grid down (CLS). Hidden content does not shift. Shown with
  // the finished head, on any early exit, or after four seconds at the latest.
  const grid = body.querySelector(".subject-grid");
  grid?.classList.add("is-settling");
  const revealGrid = () => grid?.classList.remove("is-settling");
  setTimeout(revealGrid, 4000);
  const unattributed = params.get('attribution') === 'unattributed';
  const [personData, heldBackCounts, chairRoleCounts] = await Promise.all([
    loadParliamentarians(), loadHeldBackTranscripts(), loadChairRoleTranscripts(), heldBackReady,
  ]);
  const people = personData?.people || [];
  const record = splitPerson(people, name) || people.find((p) => p.name.toLowerCase() === String(name).toLowerCase());
  const roster = unattributed ? null : record;
  const speechSpeaker = splitSpeakers(roster)[0] || name;
  const speechScope = personScope(roster);
  // The ask block's privacy file, read alongside the speeches: awaited after the
  // head is drawn, it landed a frame later and pushed the record down (CLS).
  if (currentSubjectKey !== key) return;
  loadPhotoMap().then(() => {
    if (currentSubjectKey !== key || unattributed) return;
    const url = photoUrlFor(name);
    const official = /^\d+$/.test(photoIdFor(name) || "");
    const portrait = body.querySelector(".subject-portrait-pending");
    if (url && portrait) portrait.outerHTML =
      `<img class="subject-portrait" src="${esc(url)}" alt="${official ? "Official portrait" : "Portrait"} of ${esc(name)}" width="112" height="112">`;
    else portrait?.classList.replace("subject-portrait-pending", "subject-portrait-blank");
  });
  // Static profile reads do not depend on the speech search. A verified roster
  // entry needs them, so start them together and retain the same head gate below.
  const loadElectorateReference = () => loadElectorateModule().then(async (module) => {
    const [data, people, manifest] = await Promise.all([module.loadIndex(), module.loadPeople().catch(() => ({ people: [] })), module.loadManifest()]);
    return { module, data, person: module.findPerson(people.people, name), sources: manifest.sources };
  }).catch(() => null);
  const earlyFits = roster ? loadFits() : null;
  const earlyElectorate = roster ? loadElectorateReference() : null;
  const earlyMoney = roster && (roster.party || roster.representation?.length || /\S\s+\S/.test(String(roster.name || '')))
    ? loadProfileMoney() : null;
  let speeches = [], speechesFailed = false;
  try {
    const data = await api(`/api/search?${new URLSearchParams({ q: speechScope ? '*' : speechSpeaker, speaker: speechSpeaker, top_k: "20", ...(speechScope ? { mode: 'keyword' } : {}), ...(unattributed ? { attribution: 'unattributed' } : {}) })}`);
    speeches = data.results || [];
    if (speechScope) speeches = speeches.filter(r => belongsToScope(r, speechScope));
  } catch { speechesFailed = true; /* the empty state below, unless nothing else names the person */ }
  if (currentSubjectKey !== key) return;
  const partyCount = new Map();
  for (const r of speeches) if (r.party) partyCount.set(r.party, (partyCount.get(r.party) || 0) + 1);
  const spokeAs = [...partyCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  // A sitting parliamentarian is shown under the party they sit for today (members table via
  // parliamentarians.json "party_now", refreshed from the APH list); the speeches say which
  // party they spoke for, so a defector reads "One Nation · formerly Nationals".
  if (currentSubjectKey !== key) return;
  const partyNow = roster?.party_now || null;
  const { profileJurisdictions, earlierSeats, profileAffiliations, profileHouses, profileLead, profileLeadHTML } = await import('/profile-jurisdictions.js?v=48f25b127f');
  if (currentSubjectKey !== key) return;
  const representation = profileJurisdictions(roster);
  let party = partyNow || roster?.party || spokeAs;
  // A verified dated seat roster can supersede a historical speech party.
  const rosterFallback = !partyNow && Boolean(roster?.representation?.length);
  // Else a full-name profile may take the latest dated official chamber list's party
  // (public/data/roster-list-parties.json); never a single-name print. A state member's speech
  // label can be older than that list (rosterProfileParty decides), as the server's answer reads it.
  const listFallback = !partyNow && /\S\s+\S/.test(String(roster?.name || "")) &&
    (!roster?.party || Boolean(roster?.representation?.some((r) => r.jurisdiction !== "federal")));
  let formerly = partyNow && spokeAs && !samePartyLabel(partyNow, spokeAs) ? spokeAs : null;
  const dates = speeches.map((r) => r.date).filter(Boolean).sort();
  const chambers = [...new Set(speeches.map((r) => STATE_NAMES[r.state] || r.state).filter(Boolean))];
  const head = body.querySelector(".subject-head");
  if (unattributed) {
    document.title = `${name} — unattributed evidence · OPAX`;
    subjectTag(body).innerHTML = '<span>Unattributed evidence</span>';
    box.innerHTML = entryRailHTML();
    // The one caveat drawn inline: without it a reader would take these for an MP's speeches.
    head.insertAdjacentHTML('beforeend', `<p class="person-caveat">Evidence printed as ${esc(name)} is kept separate from parliamentary speeches. No MP identity, party or portrait is assigned to these records.</p>`);
    renderPersonSpeeches(name, speeches, chambers, sections, { unattributed: true }).then(() => refreshEntryRail(sections));
    revealGrid();
    return;
  }
  if (roster?.speech_scope) {
    $('subject-title').textContent = roster.full || name;
    document.title = `${roster.full || name} · OPAX`;
    head.insertAdjacentHTML('beforeend', `<p class="person-caveat">Only own-house speeches within the reviewed service dates in the ${esc(roster.speech_scope.state.toUpperCase())} parliamentary chamber are attributed here. <a ${entityHrefAttr(hasEntityId(roster.name) ? subjectHash('person', roster.name) + "?attribution=unattributed" : null)}>Witness testimony and other unattributed records printed as ${esc(roster.name)}</a>.</p>`);
  }
  // What the speech count leaves out is said in the speeches section, the part of the page it qualifies.
  const speechNotes = heldBackHelpers.noHansardHeldHTML(roster)
    + heldBackHelpers.heldBackTranscriptsHTML(roster?.pid, heldBackCounts)
    + heldBackHelpers.chairRoleTranscriptsHTML(roster?.pid, chairRoleCounts);
  const witness = !roster && speeches.length > 0 &&
    speeches.every((r) => r.speaker_type === "witness" || (isCommitteeChamber(r.chamber) && r.person_id == null));
  if (witness) {
    revealGrid();
    renderCommitteeWitness(name, key, body, box, sections, speeches, dates);
    return;
  }
  // A name the index holds nothing under and no roster names: say so, rather
  // than dress an unknown string as a parliamentarian with profile searches.
  if (!roster && speeches.length === 0 && speechesFailed) {
    // A failed search is not proof the name is absent from the record.
    subjectTag(body).innerHTML = `<span role="alert">This record could not load just now. <a href="${esc(location.pathname + location.search)}">Try again</a></span>`;
    box.innerHTML = "";
    sections.innerHTML = "";
    currentSubjectKey = null;
    revealGrid();
    return;
  }
  if (!roster && speeches.length === 0) {
    // A bare surname the index once carried ("Perrett") now lives under the
    // member's full name: one holder of the surname and the old link goes
    // straight there; several, and the reader picks.
    const holders = String(name).trim().includes(" ") ? [] :
      ((await loadSpeakersDir())?.bySurname.get(speakerKey(name)) || []).filter(([n]) => speakerKey(n) !== speakerKey(name));
    if (currentSubjectKey !== key) return;
    // No roster entry and no speech under the name: the not-found block, never a
    // profile shell around the address (the Worker serves the same block).
    currentSubjectKey = null;
    await showNotFound(body, "person", subjectSegment || name, {
      headingId: "subject-title", manageFocus: true, crumbs: crumbsFor("/subject/person", "Not found"),
      isActive: () => currentSubjectKey === null && $("subject-body") === body,
      extra: holders.length ? `<section class="not-found-holders"><h2 class="ui-section-title">People in the record with this surname</h2>
        <ul class="subject-list" role="list">${holders.map(([n, c]) => `<li><a ${entityHrefAttr(subjectHash("person", n))}>${esc(n)}</a> <span class="meta">${c.toLocaleString()} speeches</span></li>`).join("")}</ul></section>` : "",
    });
    return;
  }
  const q = encodeURIComponent(name);
  const [fits, electorateReference, rosterData, profileMoney, rosterLists] = await Promise.all([
    earlyFits || loadFits(),
    earlyElectorate || loadElectorateReference(),
    loadParliamentarians(),
    // The party receipts row below only points at the party's map entry when
    // the money data has one; an independent's would land on "Not among the
    // top 250 disclosed donors", so they get the map itself instead.
    party || rosterFallback || listFallback ? earlyMoney || loadProfileMoney() : null,
    listFallback ? fetch("/data/roster-list-parties.json").then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
  ]);
  if (currentSubjectKey !== key) return;
  const seatParty = (rosterFallback || listFallback) && electorateReference
    ? electorateReference.module.rosterProfileParty?.(roster, electorateReference.data.electorates, rosterLists?.observations) || null : null;
  if (seatParty) party = seatParty.party;
  if (seatParty && roster?.party && !samePartyLabel(seatParty.party, roster.party)) formerly = roster.party;
  const partyOnMap = party && findMoneyNode("party", party, profileMoney);
  // The house a sitting member sits in now, from their verified current seats or, without
  // one, an open dated service record (profileHouses). Any other house in the record reads
  // "formerly"; where nothing says which house is current, the houses are left out.
  const seatsNow = roster?.current ? (electorateReference?.person?.electorates || []).filter((e) => e.current) : [];
  const housesHeld = profileHouses(roster, seatsNow);
  const housesNow = housesHeld.rows.filter((r) => r.status === "current");
  const house = housesNow.length ? (housesNow.length === 1 ? housesNow[0].house : "")
    : representation.chambers.length === 1 ? representation.chambers[0] : "";
  // Recorded seats may include past ones: beside a known current house, only its seats are named.
  const seatsRecorded = housesNow.length
    ? representation.representations.filter((r) => housesNow.some((h) => h.chamber === r.chamber)) : representation.representations;
  const electorateLinks = electorateReference
    ? electorateReference.module.personElectorateLinksHTML(electorateReference.person, seatsRecorded, electorateReference.data.electorates)
    : seatsRecorded.map((r) => esc(r.electorate)).join(', ');
  // "Member for Grayndler", "Senator for South Australia", "MLC for South Australia":
  // said only of a sitting member in one house, where the roster says so; otherwise the seat.
  const seatWord = roster?.current && electorateLinks
    ? (house === "Senate" ? "Senator for " : /council/i.test(house) ? "MLC for " : /representatives|assembly/i.test(house) ? "Member for " : "") : "";
  const termLine = roster && electorateReference ? electorateReference.module.personTermLineHTML?.(roster, electorateReference.data.electorates) || "" : "";
  // One meta line (principle 3): party, seat, house, parliament. The Quick
  // facts box said each of these again; its other facts are in the source
  // sheet under this line.
  subjectTag(body).innerHTML = tagLineHTML([
    party ? partyChipHTML(party, { full: true }) : "",
    // A roster party is dated beside the chip, as the server's person answer dates it.
    seatParty ? `<span>parliamentary roster as at ${esc(fmtDate(seatParty.as_of))}</span>` : "",
    formerly ? `<span>formerly ${esc(formerly)}</span>` : "",
    // A member of an expired Victorian house keeps the server's line ("Member for X until the Assembly
    // expired on 3 November") instead of the bare seat name.
    termLine ? `<span>${termLine}</span>` : electorateLinks ? `<span>${seatWord}${electorateLinks}</span>` : "",
    // Each house with its parliament as one part, so the pair wraps together; a former
    // house says so and comes last.
    ...housesHeld.rows.filter((r) => r.status === "current" || r.status === "").map((r) => `<span>${esc(r.label)}</span>`),
    ...housesHeld.parliamentsOnly.map((label) => `<span>${esc(label)}</span>`),
    ...[...earlierSeats(roster), ...housesHeld.rows.filter((r) => r.status === "former").map((r) => r.label)].map((label) => `<span>formerly ${esc(label)}</span>`),
  ]) || "<span>From the parliamentary record</span>";
  const electorateRows = electorateReference
    ? electorateReference.module.personRepresentationRows(electorateReference.person, representation.representations, electorateReference.data.electorates)
    : representation.representations.length ? [["Recorded representation", representation.representations.map((r) =>
      `${esc(r.electorate)}${r.state && r.chamber !== 'senate' ? `, ${esc(r.state)}` : ''}`).join('<br>') + '<small class="representation-note">Roster affiliation; may include past seats.</small>']] : [];
  const verified = (electorateReference?.person?.electorates || []).find((e) => e.current)?.as_of;
  // Who they are, dated: the identity block's one source line. Its sheet holds
  // what Quick facts held beyond the meta line, so every fact stays one tap away.
  const rosterChecked = verified || rosterData?.meta?.representation?.updated || rosterData?.meta?.generated || "";
  const lead = profileLead(roster);
  if (lead?.title) document.title = lead.title;
  // The Worker's source line (kept by seatBootPerson) gives way to this one: the same line, with its facts.
  head.querySelector(":scope > .ui-source")?.remove();
  head.insertAdjacentHTML("beforeend", sourceLineHTML({
    updated: rosterChecked,
    dateLabel: "As at",
    source: "Parliamentary roster",
    originals: [
      ...(electorateReference?.module.memberRosterSources?.(roster, electorateReference.person, electorateReference.sources) || []),
      lead?.description ? { label: lead.label, href: lead.href }
        : roster?.states?.includes('federal') && { label: "Parliamentary profile", href: `https://www.aph.gov.au/Senators_and_Members/Parliamentarian_Search_Results?q=${q}` },
      ...profileAffiliations(roster).map((r) => r.source_url && { label: `${r.jurisdictionLabel} service record`, href: r.source_url }),
    ].filter(Boolean),
    facts: [
      ["Status", esc(roster?.current ? "Sitting parliamentarian" : termLine.startsWith("former ") ? "Former parliamentarian" : "Parliamentarian")],
      // A roster party is said of the roster's date, not of the whole career.
      seatParty && ["Party", esc(`${seatParty.party} (parliamentary roster as at ${fmtDate(seatParty.as_of)})`)],
      ...electorateRows,
      ...profileAffiliations(roster).map((r) => ["Parliamentary service",
        `${esc(r.jurisdictionLabel)} · ${esc(r.chamberLabel)} · ${esc(r.electorate)} · ${esc(r.party || 'Party not recorded')}, ` +
        `${esc(r.start)} – ${esc(r.end || 'ongoing at the review date')}`]),
      dates.length && ["Speeches in the record", `${esc(fmtDate(dates[0]))} – ${esc(fmtDate(dates[dates.length - 1]))}`],
    ],
    notes: [rosterChecked ? `Checked ${esc(fmtDate(rosterChecked))}.` : ""],
  }));
  head.insertAdjacentHTML("beforeend", `<div class="page-actions person-actions">
      ${moreMenuHTML([
        { href: roster?.speech_scope ? splitSpeechSearch(speechSpeaker) : searchHash("", { speaker: speechSpeaker, kind: "speech" }), label: "View all their speeches" },
        { href: `https://en.wikipedia.org/w/index.php?search=${q}%20Australian%20politician`, label: "Wikipedia" },
      ], "More about this person")}
    </div>`);
  const promptName = roster?.full || name;
  if (currentSubjectKey !== key) return;
  // One question pill's room is held: the record's questions arrive with the record. The page
  // the reader landed on already has this block and the next one (seatBootPerson).
  if (!body.querySelector(":scope > .growth-ask")) head.insertAdjacentHTML("afterend", growthModules.askBlockHTML({name: promptName, pageType: "person", seed: `What has ${promptName} said in parliament?`, held: 1}));
  if (lead && !body.querySelector(":scope > .profile-lead")) head.insertAdjacentHTML("afterend", profileLeadHTML(lead, esc));
  // Where this member's record leads: the seat and the party are known now; two rows are held
  // for their newest recorded votes, which renderPersonVotes fills (the block's height is set here).
  const seatSteps = electorateReference?.module.memberSeats(electorateReference.person) || [];
  if (!$("person-next")) body.querySelector(".growth-ask")?.insertAdjacentHTML("afterend", nextSteps?.nextStepsHTML(nextSteps.memberNextSteps({
    seats: seatSteps, party: party ? { name: party, href: subjectHash("party", party) || "" } : null,
  }), { pageType: "person", id: "person-next", reserve: 2 }) || "");
  const askRecord = {name: promptName};
  const updateQuestions = (record) => {
    if (currentSubjectKey !== key) return;
    Object.assign(askRecord, record);
    appendGrowthQuestions(body, growthModules.personQuestions(askRecord), "person");
  };
  wireGrowthAsk(body);
  const fitsRow = fitsInfoRow(fits, "people", name);
  // A fact about the person, so it sits in the head's text column: the grid draws it under the
  // source line; on phones it comes before the source line, which keeps clear of the ⋯ button.
  const fitsAnchor = head.querySelector(":scope > .ui-source");
  if (fitsRow) (fitsAnchor || head).insertAdjacentHTML(fitsAnchor ? "beforebegin" : "beforeend", `<p class="person-fits">${fitsRow[1]}</p>`);
  revealGrid(); // the head is final: meta line, source line, ⋯, fits row and the ask block
  box.innerHTML = entryRailHTML();
  renderPortraitCredit(name, key);
  // The structured record first; the speeches follow it.
  // Each source renders independently. The topic section reserves its chart
  // space, so slower topic requests never hold back votes or other records.
  const topicQuestions = renderPersonTopics(name, sections, updateQuestions, { first: roster?.first, last: roster?.last }).then(() => refreshEntryRail(sections));
  // Records by the roster's verified pid (none for a print that holds more than one person).
  const voteQuestions = renderPersonVotes(name, roster?.pid ?? null, sections, updateQuestions, roster?.seat_only ? roster.states : null).then(() => refreshEntryRail(sections));
  // Every way the votes can end (none held, a failed read) settles the two rows held for them.
  voteQuestions.catch(() => {}).then(() => { if (currentSubjectKey === key) nextSteps?.fillNextSteps($("person-next"), [], "No votes on bills in the record for this member."); });
  // The federal interests, pay and expenses records are found by name: a state member known only from a seat
  // roster has none, and another person of the same name can (Steve Martin, a senator to 2019).
  const federalByName = !roster?.seat_only || roster.states.includes("federal");
  const interestQuestions = !federalByName ? Promise.resolve() : renderPersonInterests(name, roster?.pid ?? null, sections, updateQuestions).then(() => refreshEntryRail(sections));
  renderPersonVicGifts(name, sections, roster).then(() => refreshEntryRail(sections));
  Promise.allSettled([topicQuestions, voteQuestions, interestQuestions]).then(() => {
    if (currentSubjectKey !== key) return;
    const ask = body.querySelector(".growth-ask");
    ask?.setAttribute("data-questions-ready", "true");
    // No question came: the held pill's room goes (growth-modules.js HELD_QUESTION_HTML).
    for (const held of ask?.querySelectorAll(".growth-question-held") || []) held.remove();
  });
  renderPersonSpeeches(speechSpeaker, speeches, chambers, sections, { scope: speechScope, notes: speechNotes, current: roster?.current === true }).then(() => refreshEntryRail(sections));
  renderPersonFirstSpeech(name, sections, roster).then(() => refreshEntryRail(sections));
  renderPersonDiary(name, sections, chambers).then(() => { polishPersonSections(sections); refreshEntryRail(sections); });
  const news = document.createElement("section");
  sections.appendChild(news);
  await subjectNews(name, news);
  if (currentSubjectKey !== key) return;
  if (!news.querySelector(".news-list")) news.remove();
  if (federalByName) await renderPersonPay(name, sections);
  if (currentSubjectKey !== key) return;
  refreshEntryRail(sections);
  if (federalByName) await renderPersonExpenses(name, roster?.pid ?? null, sections);
  if (currentSubjectKey !== key) return;
  // The party's money is a row under the money block, its caveat beside it:
  // the receipts are the party's disclosures, not this person's finances. It
  // follows the block, so the block's source line closes the expenses and never
  // reads as this row's source. The one place on the page where money and this
  // person sit side by side carries the association line, once.
  if (party) {
    const money = sections.querySelector("#person-expenses") || sections.querySelector("#person-pay");
    const latest = personPartyFigure(partyOnMap, profileMoney?.meta);
    money?.insertAdjacentHTML("afterend", `<div class="person-party-money"><a href="${partyOnMap ? esc(subjectHash("party", party)) : '/money'}">${
      partyOnMap ? `${esc(party)} party receipts` : 'Party receipts on the money map'}</a>${latest
        ? `<p class="person-party-figure"><b>${esc(fmtMoney(latest.total))}</b> ${esc(latest.scope)}</p>` : ""}
      <p>Party disclosures, not this person’s finances.</p>${growthModules.associationHTML()}</div>`);
  }
  sections.insertAdjacentHTML("beforeend", growthModules.correctionHTML());
  refreshEntryRail(sections);
  const mentions = document.createElement("section");
  mentions.id = "person-mentions";
  sections.appendChild(mentions);
  await subjectMentions(name, mentions, "Mentions in parliament", false, { person: true });
  if (currentSubjectKey !== key) return;
  if (!mentions.querySelector(".subject-list")) mentions.remove();
  // The page ends on where to go next: all their speeches, or a question about them.
  sections.insertAdjacentHTML("beforeend", personClosingHTML(promptName,
    roster?.speech_scope ? splitSpeechSearch(speechSpeaker) : searchHash("", { speaker: speechSpeaker, kind: "speech" }, 1, "newest")));
  polishPersonSections(sections);
  refreshEntryRail(sections);
}

/** The person page's closing row: two links, the last block before the footer. */
function personClosingHTML(name, speechesHref) {
  return `<nav class="person-closing" aria-label="More about ${esc(name)}"><a href="${esc(speechesHref)}">All speeches</a>` +
    `<a href="${esc(growthModules.askEntry(`What has ${name} said in parliament?`, "person"))}" rel="nofollow">Ask about ${esc(name)}</a></nav>`;
}

function appendGrowthQuestions(root, questions, pageType) {
  const list = root.querySelector(".growth-questions");
  if (!list) return;
  const field = root.querySelector('#growth-ask-input');
  const key = value => String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  const seen = new Set([...list.querySelectorAll("a[href]")].map(a => key(new URL(a.href).searchParams.get("q"))));
  seen.add(key(field?.value));
  // Full questions identify links; shortened labels never replace a focused link.
  for (const question of questions) {
    if (seen.has(key(question.question))) continue;
    seen.add(key(question.question));
    // The first question takes the held pill's place, in the same frame (HELD_QUESTION_HTML).
    list.querySelector(".growth-question-held")?.remove();
    list.insertAdjacentHTML("beforeend", growthModules.questionsHTML([question], pageType,""));
  }
}

function wireGrowthAsk(root) {
  const form = root.querySelector(".growth-ask-form");
  // Once per form: a member's kept block is wired as its skeleton is drawn (seatBootPerson).
  if (!form || form.dataset.wired) return;
  form.dataset.wired = "true";
  const field = form.querySelector('[name="q"]');
  const fit = () => fitQueryField(field);
  for (const event of ["focus", "input", "blur"]) field.addEventListener(event, fit);
  field.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      field.value = field.value.replace(/\s*\n\s*/g, " ").trim();
      fit();
      form.requestSubmit();
    }
  });
  let width = -1;
  const observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width === width) return;
    width = entry.contentRect.width;
    requestAnimationFrame(() => { if (form.isConnected) fit(); });
  });
  observer.observe(field);
  const cleanup = () => {
    if (form.isConnected) return;
    observer.disconnect();
    removeEventListener("opax:route", cleanup);
  };
  addEventListener("opax:route", cleanup);
  // Keep the page's DOM construction and its first field measurement in
  // separate tasks. A height change must not feed back into another fit.
  requestAnimationFrame(() => {
    if (!form.isConnected) return;
    document.fonts.ready.then(() => { if (form.isConnected) fit(); });
    fit();
  });
  form?.addEventListener("submit", event => {
    // A member's kept form is wired before this module has loaded: until then it submits as
    // the Worker drew it, a GET to /ask with the question and the page type.
    if (!growthModules) return;
    event.preventDefault();
    const question = form.querySelector('[name="q"]').value.trim();
    if (question) {
      trackOutcome("opax_module_click", {module: "ask", page_type: form.closest("[data-page-type]").dataset.pageType, position: 1});
      goRoute(growthModules.askEntry(question, form.closest("[data-page-type]").dataset.pageType, {title: form.dataset.recordTitle, key: form.dataset.recordKey}));
    }
  });
}

/** The ask field under a person's header: "Ask about their speeches" opens it. */
function wireSubjectAsk(name) {
  const toggle = $("subject-ask-toggle"), form = $("subject-ask-form");
  if (!form) return;
  toggle?.addEventListener("click", () => {
    const open = form.hidden;
    form.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) $("subject-ask-topic").focus();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const topic = $("subject-ask-topic").value.trim();
    if (!topic) return;
    $("subject-ask-topic").value = "";
    askSpeakerInConversation(name, `What did ${name} say about ${topic}?`);
  });
}

/* "On this page": an entry's index, one row per record block (concept 2). It
   replaced Quick facts and the jump links on the person, party and donor
   entries. refreshEntryRail rebuilds the rows from the blocks on the page;
   the rail draws block names only, since each block opens on its own figure.
   Blocks still mark data-rail-figure; the rail no longer draws it. */
const PERSON_RAIL = [
  ["person-topics", "Topics"], ["subject-votes", "Voting record"], ["person-ties", "Disclosed money records"],
  ["person-register", "Declared interests"], ["person-speeches", "Speeches"], ["person-first-speech", "First speech"], ["subject-diary", "Ministerial diary"],
  ["person-pay", "Pay"], ["person-expenses", "Expenses"],
];
/* The same rail on a party's and a donor's entry (it replaced their Quick facts). */
const PARTY_RAIL = [
  ["party-bills", "Votes on bills"], ["party-sponsored-bills", "Bills sponsored"],
  ["party-members", "Members"], ["entry-mentions", "Mentions in Parliament"],
  ["entry-flows", "Funding sources"], ["party-receipts", "Annual receipts"],
  ["party-debts", "Debts"], ["party-entities", "Associated entities"],
  ["party-state-money", "State disclosures"], ["entry-news", "In the news"],
];
const DONOR_RAIL = [
  ["donor-annual", "Donations and other receipts"],
  ["entry-flows", "Where the money went"], ["donor-record", "Disclosed receipts"], ["donor-balance", "The balance, year by year"], ["entry-evidence", "Across the record"],
  ["donor-interests", "Named in members' registers"], ["state-money", "State commissions"], ["donor-tax", "Charity and tax"],
  ["subject-access", "Meetings and lobbying"], ["entry-mentions", "In parliament"], ["entry-news", "In the news"],
];
function entryRailHTML({ facts = [], actions = [], extra = "" } = {}) {
  return `<nav class="entry-rail-nav" aria-labelledby="entry-rail-head" hidden>
      <p class="entry-rail-head" id="entry-rail-head">On this page</p>
      <ul class="entry-rail-list" role="list"></ul>
    </nav>
    ${facts.length ? `<dl class="entry-facts">${facts.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>` : ""}
    ${actions.length ? `<div class="entry-rail-actions" data-ui-size="compact">${actions.join("")}</div>` : ""}
    ${extra}
    <p class="entry-rail-credit" id="person-photo-credit" hidden></p>`;
}

/* The entry for a committee witness: what the transcript calls them, the
   committees they answered, the hearing dates, and their evidence. No party,
   no seat, no profile searches on a surname: those would assert a person the
   record does not name. */
function renderCommitteeWitness(name, key, body, box, sections, speeches, dates) {
  const houses = [...new Set(speeches.map((r) => committeeHouse(r.chamber)))];
  const committees = [...new Set(speeches.map(committeeOf).filter(Boolean))];
  const hearings = [...new Set(dates.map((d) => String(d).slice(0, 10)))];
  setCrumbs([{ label: "Committee witnesses" }, { label: name }]);
  document.title = `${name}, committee witness · OPAX`;
  // The newest transcript's attendance list is the best account of who they are.
  const known = speeches.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).find((r) => r.role || r.organisation);
  // The meta line says what they are, once; there is no kicker above the name.
  subjectTag(body).innerHTML = [
    `<span>Committee witness</span>`,
    known?.organisation ? `<span>${esc(known.organisation)}</span>` : `<span>${esc(houses.join(" and "))} ${houses.length > 1 ? "committees" : "committee"}</span>`,
  ].join(" · ");
  const head = body.querySelector(".subject-head");
  head.insertAdjacentHTML("beforeend", sourceLineHTML({
    source: "Committee transcripts",
    notes: [known
      ? "Position and organisation as the hearing's attendance list recorded them on the day. A witness answering a parliamentary committee, not a member of parliament."
      : "Named as the transcript names them, usually a surname behind an honorific. A witness answering a parliamentary committee, not a member of parliament; the record here does not carry their full name or position."],
  }));
  head.insertAdjacentHTML("beforeend", `<div class="page-actions person-actions">
      <button type="button" class="ui-button" id="subject-ask-toggle" aria-expanded="false" aria-controls="subject-ask-form">${iconSvg("ask")}<span>Ask about their evidence</span></button>
      ${moreMenuHTML([{ href: searchHash("", { speaker: name, kind: "speech" }), label: "View their evidence" }], "More about this witness")}
    </div>`);
  head.insertAdjacentHTML("afterend", `
    <form class="query-line subject-ask-form" id="subject-ask-form" hidden>
      <label for="subject-ask-topic">What did ${esc(name)} say about…</label>
      <input id="subject-ask-topic" class="ui-input" type="text" autocomplete="off" placeholder="Enter a topic…">
      <button type="submit" class="ui-button" data-variant="primary">Ask</button>
    </form>`);
  wireSubjectAsk(name);
  // Their appearances are the entry's facts: no box, no kicker, beside the record.
  box.innerHTML = entryRailHTML({ facts: [
    known?.role && ["Position", esc(known.role)],
    known?.organisation && ["Organisation", esc(known.organisation)],
    committees.length && ["Appeared before", committees.slice(0, 4).map(esc).join("<br>") + (committees.length > 4 ? `<br>and ${committees.length - 4} more` : "")],
    hearings.length && ["Hearings", hearings.length === 1
      ? esc(fmtDate(hearings[0]))
      : `${hearings.length}, ${esc(fmtDate(hearings[0]))} – ${esc(fmtDate(hearings[hearings.length - 1]))}`],
  ] });
  renderPersonTopics(name, sections).then(() => refreshEntryRail(sections));
  renderPersonSpeeches(name, speeches, [], sections, { evidence: true }).then(() => { refreshEntryRail(sections); polishPersonSections(sections); });
}

async function renderPersonSpeeches(name, fallback, chambers, sections, opts = {}) {
  const key = currentSubjectKey;
  const slot = document.createElement("section");
  slot.id = "person-speeches";
  sections.appendChild(slot);
  let newest = [];
  let latest = true;
  let spanThrough = "";
  try {
    const data = await api(`/api/search?${new URLSearchParams({ q: opts.scope ? '*' : name, speaker: name, page: "1", per: "8", sort: "newest", ...(opts.scope ? { mode: 'keyword' } : {}), ...(opts.unattributed ? { attribution: 'unattributed' } : {}) })}`);
    newest = data.results || [];
    if (opts.scope) newest = newest.filter(r => belongsToScope(r, opts.scope));
    spanThrough = newest.map((r) => String(r.date || "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().at(-1) || "";
  } catch {
    latest = false;
    newest = [...fallback].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 8);
  }
  if (currentSubjectKey !== key || !slot.isConnected) return;
  // With no speeches to list, the notes on what the count leaves out still stand in this section's place.
  if (!newest.length) { if (opts.notes) slot.innerHTML = opts.notes; else slot.remove(); return; }
  const week = opts.evidence || opts.unattributed ? null : growthModules.recentSittingSpeeches(newest);
  if (week?.speeches.length) newest = week.speeches;
  if (week) Object.assign(slot.dataset, {module: "sitting_speeches", pageType: "person", modulePosition: "4"});
  const noun = opts.evidence || opts.unattributed ? "evidence" : "speeches";
  // Where the record's speeches stop, before the week they end in (person pages only).
  const span = noun === "speeches" && latest && heldBackHelpers?.speechSpanLine
    ? heldBackHelpers.speechSpanLine(spanThrough, { current: opts.current === true, today: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date()) }) : "";
  // A row is a brief (OPAX's words, in sans) or a passage (the record's, in
  // the serif); the list carries one machine label at its head while any row
  // is a brief, and each row says which it is to a screen reader.
  const safeText = value => typeof value==='string' ? value : '';
  const rowText = (brief, r) => safeText(brief)
    ? `<span class="visually-hidden">Machine-written brief: </span><span class="person-speech-text is-brief">${esc(brief)}</span>`
    : `<span class="visually-hidden">From the record: </span><span class="person-speech-text">${esc(safeText(r.snippet) && cleanPassage(r.snippet) || "Open the speech to read the record.")}</span>`;
  const machine = () => machineLabelHTML({ className: "person-speeches-machine",
    note: "Rows set in this type are briefs written by a model from each speech; rows in the record's serif are passages from the speech itself. A brief is not part of the record: open the speech to read what was said." });
  const paint = (briefs) => {
    const any = newest.some((r) => typeof briefs[r.resource] === "string" && briefs[r.resource].trim());
    slot.innerHTML = `<div class="person-section-head"><h2 class="subject-section-title">${week?.week ? `Speeches in the week of ${esc(fmtDate(week.week))}` : latest ? `Latest ${noun}` : noun === "evidence" ? "Evidence" : "Speeches"}</h2>${any ? machine() : ""}</div>
      ${span ? `<p class="person-speech-span">${esc(span)}</p>` : ""}
      <ul class="speech-rows" role="list">${newest.map((r) => {
        const brief = typeof briefs[r.resource] === "string" ? briefs[r.resource].trim() : "";
        const where = chambers.length > 1 && r.state ? ` · ${STATE_NAMES[r.state] || r.state}` : "";
        return `<li><a class="person-speech-link" href="/doc/${esc(r.slug)}">
          <time datetime="${esc(String(r.date || "").slice(0, 10))}">${esc(r.date ? fmtDate(r.date) : "Undated")}${esc(where)}</time>
          <span class="person-speech-body"><span class="speech-debate">${esc(safeText(titleSubject(r)) || (opts.evidence ? "Evidence" : "Speech"))}</span>
            ${rowText(brief, r)}
          </span></a>${isMultiSpeaker(r) ? speechIdentityHTML(r) : ""}${excerptNoticeHTML(r)}</li>`;
      }).join("")}</ul>${any ? machineNoticeHTML({ notice: briefNotice }) : ""}
      ${opts.unattributed ? '' : `<p class="person-more"><a href="${esc(opts.scope ? splitSpeechSearch(name) : searchHash("", { speaker: name }, 1, "newest"))}">View all their ${noun}</a></p>`}
      ${opts.notes || ""}
      ${sourceLineHTML({
        source: "Parliamentary Hansard",
        state: latest ? "" : "sample",
        updated: week?.speeches[0]?.date || "", dateLabel: "Latest speech",
        notes: [(week ? "The most recent sitting week in this person’s speeches, not necessarily the current calendar week. " : "") + (latest ? "The newest matches the search returns; this week may contain further speeches." : "The newest matches are unavailable; this is a sample of matching speeches.")],
      })}`;
  };
  paint({});
  refreshEntryRail(sections);
  if (week) return; // These landing rows quote the record; no undated model briefs.
  const briefs = await fetchBriefMap(newest);
  if (currentSubjectKey !== key || !slot.isConnected) return;
  if (!Object.values(briefs).some((b) => typeof b === "string" && b.trim())) return;
  // Preserve existing links and keyboard focus while optional briefs arrive.
  slot.querySelectorAll(".person-speech-link").forEach((link, index) => {
    const brief = briefs[newest[index].resource];
    if (typeof brief !== "string" || !brief.trim() || !safeText(brief.trim())) return;
    const body = link.querySelector(".person-speech-body");
    body.querySelector(".visually-hidden")?.remove();
    body.querySelector(".person-speech-text").remove();
    body.insertAdjacentHTML("beforeend", rowText(brief.trim(), newest[index]));
  });
  const headRow = slot.querySelector(".person-section-head");
  if (headRow && !headRow.querySelector(".ui-machine")) headRow.insertAdjacentHTML("beforeend", machine());
  ensureListNotice(slot.querySelector(".speech-rows"));
}

function splitSpeechSearch(speaker) {
  return `/ask?view=search&${new URLSearchParams({ q: '*', speaker, kind: 'speech', mode: 'keyword', sort: 'newest' })}`;
}
/** Every speech the record labels with a party, newest first. */
function partySpeechSearch(party) {
  return `/ask?view=search&${new URLSearchParams({ q: '*', party, kind: 'speech', mode: 'keyword', sort: 'newest' })}`;
}

function polishPersonSections(sections) {
  if (!sections.isConnected) return;
  // Adapt auxiliary sections only in this entry; their shared renderers stay intact.
  for (const label of sections.querySelectorAll(":scope > .kicker, #subject-diary .kicker")) {
    const heading = document.createElement(label.classList.contains("kicker-sub") ? "h4" : "h3");
    heading.className = "subject-section-title";
    heading.textContent = label.textContent;
    label.replaceWith(heading);
  }
}

/** Land on a section of a person page and stay there while the page settles.
 *  The sections above (speeches, votes, mentions) arrive from the record after
 *  this one is drawn, and each arrival would push it out from under the reader,
 *  so the landing is re-made whenever the column changes height, until the
 *  reader scrolls for themselves or the page has had time to finish. A jump
 *  the reader asked for glides there; an arrival from another page does not. */
function settleOn(target, { smooth = false, ms = 10000 } = {}) {
  settleOn.stop?.();
  const column = $("subject-sections");
  if (!target?.isConnected || !column) return;
  let gliding = smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const land = () => { if (target.isConnected) target.scrollIntoView({ behavior: "instant", block: "start" }); };
  const arrived = () => { if (gliding) { gliding = false; land(); } };
  target.scrollIntoView({ behavior: gliding ? "smooth" : "instant", block: "start" });
  const watch = new ResizeObserver(() => { if (!gliding) land(); });
  watch.observe(column);
  const intents = ["wheel", "touchmove", "keydown", "pointerdown"];
  const stop = () => {
    watch.disconnect();
    clearTimeout(cap); clearTimeout(glide);
    document.removeEventListener("scrollend", arrived);
    for (const type of intents) removeEventListener(type, stop, true);
    if (settleOn.stop === stop) settleOn.stop = null;
  };
  // scrollend is not everywhere yet; a glide this long is over in a second.
  document.addEventListener("scrollend", arrived, { once: true });
  const glide = setTimeout(arrived, 1200);
  const cap = setTimeout(stop, ms);
  for (const type of intents) addEventListener(type, stop, { capture: true, passive: true });
  settleOn.stop = stop;
}

function refreshEntryRail(sections, rail = PERSON_RAIL) {
  if (!sections.isConnected) return;
  const list = $("subject-infobox")?.querySelector(".entry-rail-list");
  if (!list) return;
  const nav = list.closest("nav");
  const markup = rail.map(([id, label]) => [id, label, sections.querySelector(`#${id}`)])
    .filter(([, , el]) => el?.textContent.trim())
    // A temporary loading message can disappear without leaving a record to jump to.
    .filter(([, , el]) => rail !== PARTY_RAIL || !el.querySelector(":scope > .status"))
    // Block names only: each block's figure is the first thing the block
    // itself says, so the rail does not say it a second time (principle 3).
    .map(([id, label, el]) => {
      // Independents are parliamentarians, not members of a party.
      const title = id === "party-members" ? el.querySelector("h2")?.textContent || label : label;
      return `<li><a href="#${id}" data-entry-jump="${id}"><span class="entry-rail-label">${esc(title)}</span></a></li>`;
    }).join("");
  if (list.dataset.markup === markup) return;
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.entryJump : null;
  list.dataset.markup = markup;
  list.innerHTML = markup;
  nav.hidden = !list.children.length;
  if (focused) list.querySelector(`[data-entry-jump="${focused}"]`)?.focus({ preventScroll: true });
  list.querySelectorAll("a").forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault();
    const target = sections.querySelector(`#${link.dataset.entryJump}`);
    if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); settleOn(target, { smooth: true, ms: 4000 }); }
  }));
}

// --- topic entries (the encyclopedia's ideas wing) ---------------------------
// Every enrichment topic gets an entry: live label counts, the party split,
// the newest labelled speeches, the money pairing where an AEC donor industry
// maps onto the debate, and the standing report where one exists. The machine
// labelling pass is still running, so every count reads "so far", never as a
// corpus total.

/** How a topic reads mid-sentence ("What has parliament said about …?"). */
function topicPhrase(slug) {
  if (slug === "indigenous-affairs") return "Indigenous affairs";
  return (TOPICS[slug] || slug).toLowerCase().replace(/ & /g, " and ");
}

/** The donors pairing for a topic that maps onto an AEC donor industry. */
function topicMoneyHTML(ind) {
  const donors = (moneyReceipts?.nodes || []).filter(
    (n) => n.kind === "donor" && (n.industry === ind || !moneyReceipts.meta?.uncapped && n.group === ind) && hasPartyReceipts(n));
  if (!donors.length) return "";
  const total = donors.reduce((a, n) => a + (n.total || 0), 0);
  const rankedDonors = donorRows(donors.map(n => [n.label,n.total || 0]), donorViewIndex, 6);
  return `
    <h2 class="subject-section-title ui-section-title">The money beside the words</h2>
    <p class="ui-section-note">While parliament debated this, ${esc(industryLabel(ind))}
      interests disclosed <b>${esc(fmtMoney(total))}</b> in receipts to political parties.</p>
    ${barList(rankedDonors, { fmt: fmtMoney, heading: `Largest ${industryLabel(ind)} receipt sources`,
      scope: moneyReceiptScope, linkTo: (nm) => subjectHash("donor", nm) })}
    <p class="action-row">${explainBtn({ industry: ind }, "Explain this flow", { primary: true })}</p>
    <p class="fineprint">${esc(AEC_NOTE)} <a href="/money">Explore on the money map</a></p>`;
}

/** Coverage windows are held in the corpus manifest, not repeated in topic data. */
function topicParliamentCoverage() {
  const matchers = {
    federal: /^Federal Hansard:/,
    nsw: /^NSW Parliament$/,
    vic: /^Victorian Parliament$/,
    sa: /^SA Parliament$/,
    qld: /^QLD Parliament$/,
    act: /^ACT Legislative Assembly$/,
  };
  const spans = {};
  for (const [state, re] of Object.entries(matchers)) {
    const years = (corpusManifest?.sources || [])
      .filter((source) => re.test(source.name || ""))
      .map((source) => String(source.coverage || "").match(/(\d{4})\D+(\d{4})/))
      .filter(Boolean)
      .map((m) => [Number(m[1]), Number(m[2])]);
    if (years.length) {
      spans[state] = `${Math.min(...years.map(([from]) => from))}–${Math.max(...years.map(([, to]) => to))}`;
    }
  }
  return spans;
}

/** The same denominator engraving sits beneath every time-based "so far" view. */
function coverageRuleHTML(decades, caption = "How much of the speech record carries a topic label") {
  if (!decades?.length) return "";
  const bands = decades.map((decade) => {
    const coverage = Math.max(0, Math.min(1, Number(decade.coverage) || 0));
    const pct = `${(coverage * 100).toFixed(1)}%`;
    const years = `${decade.from}–${String(decade.to).slice(-2)}`;
    const span = Math.max(1, Number(decade.to) - Number(decade.from) + 1);
    return `<span class="coverage-band" style="--coverage:${(coverage * 100).toFixed(3)}%;--years:${span}"
      title="${esc(`${years}: ${pct} labelled (${Number(decade.labelled || 0).toLocaleString()} of ${Number(decade.total || 0).toLocaleString()} speeches)`)}">
      <i aria-hidden="true"><b></b></i><span>${esc(decade.label)}</span><strong>${pct}</strong>
    </span>`;
  }).join("");
  const spoken = decades.map((d) => `${d.label} ${(Number(d.coverage || 0) * 100).toFixed(1)}%`).join(", ");
  return `<figure class="coverage-rule" aria-label="${esc(`${caption}: ${spoken}`)}">
    <figcaption>${esc(caption)}</figcaption><div class="coverage-bands">${bands}</div>
  </figure>`;
}

function topicTideHTML(data, slug, phrase) {
  const series = data?.topics?.[slug] || [];
  if (!series.length || !data?.decades?.length) return "";
  const byDecade = new Map(data.decades.map((decade) => [decade.slug, decade]));
  const max = Math.max(...series.map((point) => Number(point.share) || 0), Number.EPSILON);
  const bars = series.map((point) => {
    const decade = byDecade.get(point.decade);
    if (!decade) return "";
    const share = Number(point.share) || 0;
    const pct = `${(share * 100).toFixed(1)}%`;
    const height = Math.max(2, (share / max) * 100);
    return `<a class="topic-tide-decade" href="${esc(searchHash(phrase, {
      kind: "speech", state: "federal", topic: slug, from: String(decade.from), to: String(decade.to),
    }))}" aria-label="${esc(`${decade.label}: ${pct} of labelled speeches, ${Number(point.count || 0).toLocaleString()} speeches`)}">
      <span class="topic-tide-label">${esc(decade.label)}</span>
      <span class="topic-tide-track" aria-hidden="true"><i style="height:${height.toFixed(2)}%"></i></span>
      <strong>${pct}</strong><small>${Number(point.count || 0).toLocaleString()}</small>
    </a>`;
  }).join("");
  return `<section class="topic-tide ui-section">
    <h2 class="ui-section-title">The share over time</h2>
    <figure aria-label="The share over time"><div class="topic-tide-bars">${bars}</div></figure>
    ${coverageRuleHTML(data.decades, "Topic labels cover this share of each decade’s speeches:")}
    <p class="fineprint">Each bar is this topic's share of federal speeches carrying any topic label in that decade; the small figure is the count. Federal is the longest comparable run. Select a decade to search the labelled federal speeches from those years.</p>
  </section>`;
}

/* A passage as a reader should meet it. The index keeps each speech as the
   record prints it, which opens with the reporter's banner ("Mr DAVID MEHAN
   ( The Entrance ) ( 16:43 :38 ):", "Dr HUGH McDERMOTT ( Prospect )—") or,
   on a committee transcript, the hearing's context block and the witness's
   name ("[Legal and Constitutional … Police] Ms Barrett : Thank you"). None
   of that is the speech. Display only; exports and citations quote the record. */
// speaker-label:begin
// One definition of a transcript's speaker label, held as a copy in
// src/search-passages.ts and public/app.js; test/search-quality.test.mjs keeps
// the two copies identical. A label is a title, at most a name and any number
// of parentheticals, then a colon: "Senator ADA QUILL:", "The PRESIDENT:",
// "Mr ALBANESE (Grayndler—Prime Minister) (14:02):", "Dr de Brouwer:".
const LABEL_TITLES = ['the hon\\.?', 'hon\\.?', 'mr', 'mrs', 'ms', 'miss', 'dr', 'prof\\.?', 'professor', 'senator', 'madam', 'rev\\.?',
  '(?:deputy |assistant |acting )?commissioner', '(?:lieutenant |major )?general', 'brigadier', '(?:vice |rear )?admiral', 'air (?:chief |vice )?marshal',
  '(?:the )?(?:acting |deputy )?(?:chair|president|speaker)']
  .map(title => title.replace(/[a-z]/g, letter => '[' + letter + letter.toUpperCase() + ']').replace(/ /g, '\\s+')).join('|')
const LABEL_NAME = "(?:\\s+(?:[A-Z][A-Za-z'’.\\-]*|de|van|von|la|le|di|da|du|der|den|del))"
const LABEL_CORE = '(?:' + LABEL_TITLES + ')' + LABEL_NAME + '{0,5}\\s*(?:\\([^)]{0,80}\\)\\s*)*'
/** The whole text is a label. */
const SPEAKER_LABEL = new RegExp('^' + LABEL_CORE + ':$')
/** A label opens the text; what follows is what the speaker said. */
const SPEAKER_LABEL_LEAD = new RegExp('^' + LABEL_CORE + ':\\s*')
/** The "[committee, date, portfolio, agency]" block a committee transcript puts above a turn. */
const HEARING_HEADER = /^\[[^\]]{0,400}\]\s*/
// speaker-label:end
function cleanPassage(text) {
  let raw = String(text || "").replace(/\b(?:the\s+)?full\s+listing\s+can\s+be\s+found\s+at\s*:?\s*(?:\[[^\]\n]*\]\(https?:\/\/[^\s)]+\)|<https?:\/\/[^>\s]+>|https?:\/\/[^\s<>]+)\.?/gi, '');
  // A heading the source glued above the passage: "Gambling\n\nGambling is also…"
  const head = /^\s*([^\n]{1,80}?)[ \t]*\n(?:[ \t]*\n)+/.exec(raw);
  if (head && !/[.!?,;:]$/.test(head[1].trim()) && head[1].trim().split(/\s+/).length <= 8) raw = raw.slice(head[0].length);
  let s = raw.replace(/\s+/g, " ").trim().replace(/^…\s*/, "");
  s = s.replace(/^\[[^\]]{0,400}\]\s*/, "");
  // The same block when the highlighter's window opens inside it:
  // "PORTFOLIO Australian Communications and Media Authority] Given we know…"
  s = s.replace(/^(?![^\]]*\.\s)[^\[\]]{0,300}\]\s*/, "");
  // banner: honorific + name, one or more parentheticals, then a colon or dash
  s = s.replace(/^(?:(?:the\s+)?hon\.?|mr|mrs|ms|miss|dr|prof\.?|professor|senator|madam|rev\.?)\s+[A-Za-z][A-Za-z'’.\-]*(?:\s+[A-Za-z][A-Za-z'’.\-]*){0,4}\s*(?:\([^)]{0,80}\)\s*)+(?:[:—–-]|\.-)\s*/i, "");
  // banner: honorific + ALL-CAPS name, then a colon or dash
  s = s.replace(/^(?:(?:the\s+)?hon\.?|mr|mrs|ms|miss|dr|prof\.?|senator|madam)\s+[A-Z][A-Z'’.\-]+(?:\s+[A-Z][A-Za-z'’.\-]+){0,4}\s*[:—–-]\s*/, "");
  // committee turn: "Ms Barrett : " (a short name, then a colon)
  s = s.replace(/^(?:mr|mrs|ms|miss|dr|prof\.?|senator|chair|the chair)\s+[A-Za-z][A-Za-z'’.\-]*(?:\s+[A-Za-z][A-Za-z'’.\-]*)?\s*:\s+/i, "");
  s = s.replace(/^[:;,—–\-\s]+/, "");
  // A passage that is only the label of who is about to speak ("Senator DAVID
  // POCOCK:", "The PRESIDENT:") has no words of the record in it; a label that
  // opens a passage gives way to what was said.
  if (SPEAKER_LABEL.test(s)) return "";
  s = s.replace(SPEAKER_LABEL_LEAD, "");
  return s;
}
/* A committee record's title in a result list. Estimates get the short form
   (committeeShortTitle). An inquiry keeps its own name, with the committee
   said once: older records hold "X Committee - X Committee 27/05/2026 ...". */
function committeeResultTitle(title) {
  const t = String(title || "").replace(/\s+/g, " ").trim();
  const short = committeeShortTitle(t);
  if (short.includes(" · ")) return short;
  const m = /^(.+?) - (.+)$/.exec(t);
  if (!m || !m[2].toLowerCase().startsWith(m[1].toLowerCase())) return t;
  const rest = m[2].slice(m[1].length).replace(/^[\s:–—-]+/, "");
  return rest ? `${m[1]} - ${rest}` : m[1];
}

/* "Legal and Constitutional Affairs Legislation Committee - Legal and … 28/05/2026
   Estimates HOME AFFAIRS PORTFOLIO Australian Federal Police" -> the parts a
   reader needs: that it was estimates, the committee, the department. */
function committeeShortTitle(title) {
  const t = String(title || "").replace(/\s+/g, " ").trim();
  const m = /^(.+?committee)\b/i.exec(t);
  if (!m) return t;
  const committee = m[1].replace(/\s+Legislation Committee$/i, " Committee").replace(/\s+References Committee$/i, " References");
  const est = /\bEstimates\b/i.test(t) ? "Estimates" : "";
  const at = t.toLowerCase().lastIndexOf("portfolio");
  const tail = at >= 0 ? t.slice(at + 9).trim() : "";
  const dept = tail && tail.length < 120 && !/committee/i.test(tail) ? tail : "";
  return [est, committee, dept].filter(Boolean).join(" · ");
}

// Debate headings that name a procedure rather than a subject.
const GENERIC_DEBATE_RE = /^(?:bills?|constituency statements?|statements? by members|members'? statements?|private members'? (?:business|statements?)|community recognition statements?|adjournment(?: debate)?|matters? of public importance|questions?(?: without notice| on notice| time)?|answers to questions|ministerial statements?|motions?|committees?|documents?|business|statements?|second reading|consideration in detail|in committee|grievance debate|petitions?|notices?(?: of motion)?|condolences?|first speech|maiden speech|speech|debate|personal explanations?|take note of answers?|urgency motions?)$/i;

function topicArcItemHTML(item, brief, showYear) {
  const date = String(item.date || "").slice(0, 10);
  const year = date.slice(0, 4) || "—";
  const committee = isCommitteeChamber(item.chamber);
  const witness = item.speaker_type ? item.speaker_type === "witness" : (committee && item.person_id == null && !item.party);
  // The debate heading is the title's subject. A procedural one ("Bills", "Adjournment")
  // says nothing about the speech, so it rides on the byline instead of standing as a heading.
  const subject = committee ? committeeShortTitle(titleSubject(item) || item.title) : titleSubject(item);
  const generic = !committee && GENERIC_DEBATE_RE.test(subject.trim());
  const heading = generic && !isMultiSpeaker(item) ? "" : subject;
  const passage = cleanPassage(item.snippet);
  const portrait = item.speaker && !isUnattributed(item) ? photoUrlFor(item.speaker) : null;
  const where = PARLIAMENT_NAMES[item.state] || STATE_NAMES[item.state] || item.state || "";
  const role = witness ? [item.role, item.organisation].filter(Boolean).join(", ") : "";
  return `<li class="topic-arc-item${showYear ? " topic-arc-item-first" : ""}" data-arc-resource="${esc(item.resource || '')}">
    <time class="topic-arc-year"${date ? ` datetime="${esc(date)}"` : ""}${showYear ? "" : ' aria-hidden="true"'}>${showYear ? esc(year) : ""}</time>
    <div class="topic-arc-entry">
      <div class="topic-arc-who">
        ${isMultiSpeaker(item) ? `<span class="topic-arc-face topic-arc-face-group" aria-hidden="true">${groupAvatarHTML()}</span>` : item.speaker ? `<a class="topic-arc-face" ${entityHrefAttr(speakerHref(item, subjectHash('person', item.speaker)))} aria-hidden="true" tabindex="-1">${portrait ? `<img src="${esc(portrait)}" alt="" width="40" height="40" loading="lazy">` : ""}</a>` : `<span class="topic-arc-face topic-arc-face-none" aria-hidden="true"></span>`}
        <span class="topic-arc-byline">
          <span class="topic-arc-name">${isMultiSpeaker(item) ? 'Several speakers' : speechIdentityHTML(item)}${item.party && !isUnattributed(item) ? ` ${partyChipHTML(item.party)}` : ""}</span>
          ${participantLinksHTML(item)}
          <span class="topic-arc-when">${role ? `${esc(role)} · ` : ""}${esc(where)}${committee ? " · committee" : ""}${date ? ` · <time datetime="${esc(date)}">${esc(fmtDate(date))}</time>` : ""}${generic && !isMultiSpeaker(item) ? ` · ${esc(subject.trim())}` : ""}</span>
        </span>
      </div>
      ${heading ? `<a class="topic-arc-source" ${entityHrefAttr(`/doc/${encodeURIComponent(item.slug)}`)}>${esc(heading)}</a>` : ""}
      ${brief
        ? `<p class="topic-arc-brief">${machineLabelHTML({ inline: true, className: "topic-arc-tag" })}${esc(brief)}</p><a class="topic-arc-open" ${entityHrefAttr(`/doc/${encodeURIComponent(item.slug)}`)}>Read the speech</a>`
        : `<a class="topic-arc-passage" ${entityHrefAttr(`/doc/${encodeURIComponent(item.slug)}`)}>${esc(passage || "Open the speech to read the passage.")}</a>`}${excerptNoticeHTML(item)}
    </div>
  </li>`;
}

/* Who carried the debate in this window: parties by share of the matches,
   the parliaments it ran in, and how many machine briefs are on hand. */
function topicArcVoicesHTML(results, briefCount) {
  const parties = new Map();
  const parliaments = new Set();
  let witnesses = 0;
  for (const r of results) {
    if (r.party) parties.set(r.party, (parties.get(r.party) || 0) + 1);
    if (r.speaker_type === "witness") witnesses++;
    if (r.state) parliaments.add(PARLIAMENT_NAMES[r.state] || STATE_NAMES[r.state] || r.state);
  }
  const top = [...parties.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const chips = top.map(([party, n]) => `<span class="topic-arc-voice">${partyChipHTML(party)}<b>${Math.round(n / results.length * 100)}%</b></span>`).join("");
  const bits = [
    `<span>${results.length.toLocaleString()} labelled speeches in this view</span>`,
    parliaments.size ? `<span>${esc([...parliaments].join(", "))}</span>` : "",
    witnesses ? `<span>${witnesses} from committee witnesses</span>` : "",
    briefCount ? `<span data-brief-count>${briefCount} with a machine brief</span>` : "",
  ].filter(Boolean).join('<i aria-hidden="true">·</i>');
  return `<div class="topic-arc-voices">${chips ? `<div class="topic-arc-voice-row" aria-label="Parties by share of these speeches">${chips}</div>` : ""}<p class="topic-arc-counts">${bits}</p></div>`;
}

async function renderTopicArc(slug, phrase, key, mount) {
  mount.innerHTML = `<h2 class="topic-arc-heading ui-section-title">The arc of this debate</h2><p class="status" role="status">Reading the labelled speeches…</p>`;
  const active = () => currentSubjectKey === key && mount.isConnected;
  try {
    const params = searchQueryParams(phrase, {
      speaker: "", party: "", state: "", topic: slug, from: "", to: "",
      kind: "speech", mode: "hybrid",
    }, 1, "newest");
    params.set("per", String(SEARCH_EXPORT_MAX));
    const [data] = await Promise.all([api(`/api/search?${params}`), loadPhotoMap()]);
    if (!active()) return;
    const results = (data.results || []).filter((item) => item.slug);
    if (!results.length) {
      mount.remove();
      return false;
    }
    const {hydrateRecordCore} = await import('/record-core.js');
    if (!active()) return;
    if (hydrateRecordCore('topic',data,{slug})) {
      // The server table is the one speech list; the arc keeps its summary only.
      mount.innerHTML = `<div class="topic-arc-head ui-section-head"><h2 class="topic-arc-heading ui-section-title">The arc of this debate</h2></div>
        ${topicArcVoicesHTML(results, 0)}
        <div class="topic-arc-footer"><a href="${esc(searchHash(phrase, { topic: slug, kind: 'speech' }, 1, 'newest'))}">Search labelled speeches</a></div>`;
      return true;
    }
    const briefs = {};
    const attempted = new Set();
    let order = "newest", visible = 30, revision = 0;
    let queue = Promise.resolve();
    const sorted = () => [...results].sort((a, b) => {
      if (!a.date) return b.date ? 1 : 0;
      if (!b.date) return -1;
      const cmp = String(a.date).localeCompare(String(b.date));
      return order === "oldest" ? cmp : -cmp;
    });
    const enrich = (items) => {
      const version = revision;
      queue = queue.then(async () => {
        const pending = items.filter((item) => /^[0-9a-f]{32}$/.test(item.resource) && !attempted.has(item.resource));
        for (let i = 0; i < pending.length; i += 24) {
          if (!active() || version !== revision) return;
          const batch = pending.slice(i, i + 24);
          batch.forEach((item) => attempted.add(item.resource));
          Object.assign(briefs, await fetchBriefMap(batch));
          if (!active()) return;
          // Replace only passage text: controls, focus and list position survive reads.
          for (const row of mount.querySelectorAll('[data-arc-resource]')) {
            const brief = briefs[row.dataset.arcResource];
            const passage = row.querySelector('.topic-arc-passage');
            if (brief && passage) {
              const p = document.createElement("p");
              p.className = "topic-arc-brief";
              p.innerHTML = machineLabelHTML({ inline: true, className: "topic-arc-tag" });
              p.appendChild(document.createTextNode(brief));
              const open = document.createElement("a");
              open.className = "topic-arc-open";
              open.href = passage.getAttribute("href");
              open.textContent = "Read the speech";
              passage.replaceWith(p, open);
            }
          }
          if (results.some((r) => briefs[r.resource])) ensureListNotice(mount.querySelector('.topic-arc-list'), 'beforebegin');
          const counts = mount.querySelector('.topic-arc-counts');
          if (counts) {
            const n = results.filter((r) => briefs[r.resource]).length;
            const have = counts.querySelector('[data-brief-count]');
            if (have) have.textContent = `${n} with a machine brief`;
            else if (n) counts.insertAdjacentHTML('beforeend', `<i aria-hidden="true">·</i><span data-brief-count>${n} with a machine brief</span>`);
          }
        }
      });
    };
    const rowsHTML = (items, prevYear = null) => {
      let last = prevYear;
      return items.map((item) => {
        const y = String(item.date || "").slice(0, 4) || "—";
        const first = y !== last;
        last = y;
        return topicArcItemHTML(item, briefs[item.resource], first);
      }).join("");
    };
    const paint = () => {
      const items = sorted().slice(0, visible);
      const briefCount = results.filter((r) => briefs[r.resource]).length;
      mount.innerHTML = `<div class="topic-arc-head ui-section-head">
        <h2 class="topic-arc-heading ui-section-title">The arc of this debate</h2>
        <div class="ui-segmented" data-ui-size="compact" role="group" aria-label="Debate chronology">
          <button type="button" class="ui-button" data-arc-order="newest" aria-pressed="${order === 'newest'}">Newest</button>
          <button type="button" class="ui-button" data-arc-order="oldest" aria-pressed="${order === 'oldest'}">Oldest</button>
        </div></div>
        ${topicArcVoicesHTML(results, briefCount)}
        ${briefCount ? machineNoticeHTML({ notice: briefNotice }) : ""}<ol class="topic-arc-list">${rowsHTML(items)}</ol>
        <p class="fineprint topic-arc-note">Machine briefs are automated summaries and stand in for the passage where one exists; passages are extracts from the record, opened by the title. This view shows the newest labelled matches, not the whole debate.</p>
        <div class="topic-arc-footer"><p class="fineprint" role="status">Showing ${items.length} of ${results.length} matches.</p>
        ${items.length < results.length ? `<button type="button" class="ui-button" data-ui-size="compact" data-arc-more>Show ${Math.min(30, results.length - items.length)} more</button>` : ''}
        <a href="${esc(searchHash(phrase, { topic: slug, kind: 'speech' }, 1, 'newest'))}">Search labelled speeches</a></div>`;
      mount.querySelectorAll('[data-arc-order]').forEach((button) => button.addEventListener('click', () => {
        if (order === button.dataset.arcOrder) return;
        order = button.dataset.arcOrder;
        visible = 30;
        revision++;
        paint();
        mount.querySelector(`[data-arc-order="${order}"]`).focus({ preventScroll: true });
        enrich(sorted().slice(0, visible));
      }));
      mount.querySelector('[data-arc-more]')?.addEventListener('click', () => {
        const from = visible;
        visible += 30;
        const next = sorted().slice(from, visible);
        const prevYear = String(sorted()[from - 1]?.date || "").slice(0, 4) || "—";
        mount.querySelector('.topic-arc-list').insertAdjacentHTML('beforeend', rowsHTML(next, prevYear));
        const count = Math.min(visible, results.length);
        mount.querySelector('[role="status"]').textContent = `Showing ${count} of ${results.length} matches.`;
        const button = mount.querySelector('[data-arc-more]');
        if (count === results.length) button.remove();
        else button.textContent = `Show ${Math.min(30, results.length - count)} more`;
        const first = mount.querySelectorAll('.topic-arc-source')[from];
        first?.focus({ preventScroll: true });
        first?.closest('.topic-arc-item').scrollIntoView({ block: 'start', behavior: 'instant' });
        enrich(next);
      });
    };
    paint();
    enrich(sorted().slice(0, visible));
  } catch {
    if (active()) mount.innerHTML = `<h2 class="topic-arc-heading ui-section-title">The arc of this debate</h2><p class="status">The chronological view could not be loaded. <a href="${esc(searchHash(phrase, { topic: slug, kind: 'speech' }, 1, 'newest'))}">Search the labelled speeches instead</a>.</p>`;
    return false;
  }
}

async function openTopicPage(slug, manageFocus) {
  const key = `topic:${slug}`;
  if (currentSubjectKey === key) { if (manageFocus) $("subject-title")?.focus(); return; }
  currentSubjectKey = key;
  destroySubjectMap();
  const body = $("subject-body");
  body.classList.remove("subject-person", "subject-party");
  const name = TOPICS[slug];
  if (!name) {
    body.innerHTML = `<p class="status">No topic called “${esc(slug)}” in the taxonomy.
      <a href="/subject/topic">All topics</a></p>`;
    return;
  }
  body.innerHTML = subjectSkeleton("Topic", name, `<span id="subject-loader" class="subject-loader"></span>`);
  body.querySelector(".subject-grid").classList.add("topic-page-grid");
  const landed = document.querySelector('#prerender [data-record-list="topic"]');
  const overview = landed?.dataset.recordId === slug ? landed.closest('#prerender') : null;
  if (overview) body.querySelector('h1')?.remove();
  if (manageFocus) {
    const heading = overview?.querySelector('h1') || $("subject-title");
    if (heading) { heading.tabIndex = -1; heading.focus(); }
  }
  showPageLoader("subject-loader", "Counting the labelled record.");
  const sections = $("subject-sections");
  const box = $("subject-infobox"); // who speaks on it, at the reader's right hand
  const phrase = topicPhrase(slug);
  const tidePromise = aggregateApi("/api/tide").catch(() => null);
  // The money beside the words opens the column, so its data loads alongside the counts.
  const moneyInd = detectMoneyIndustry(`who donates money to ${phrase}`);
  const moneyPromise = moneyInd ? loadMoneyData() : Promise.resolve(null);

  let data = null;
  let countsUpdating = false;
  try {
    const [, , manifest] = await Promise.all([
      aggregateApi(`/api/topic/${encodeURIComponent(slug)}`).then((value) => { data = value; })
        .catch((err) => { countsUpdating = Boolean(err?.timedOut); }),
      loadReportsIndex().catch(() => null),
      corpusManifest
        ? Promise.resolve(corpusManifest)
        : fetch("/corpus.json").then((r) => r.ok ? r.json() : null).catch(() => null),
    ]);
    if (!corpusManifest && manifest) corpusManifest = manifest;
  } catch { /* the ask and search actions below work without counts */ }
  if (currentSubjectKey !== key) return;
  const report = reportsIndex?.find((r) => r.slug === TOPIC_REPORT[slug]) || null;

  const count = data?.count ?? null;
  const tag = subjectTag(body);
  const head = body.querySelector('.subject-head');
  const reportLink = report ? `<a href="/reports/${esc(report.slug)}">Read the ${esc(report.title)} report</a>` : '';
  // The landed overview already holds the title, counts and form. Keep its DOM
  // intact, including anything the reader typed before the app finished loading.
  let tools = overview?.querySelector('.topic-reader-tools');
  if (tools) {
    if (reportLink) head.innerHTML = `<p class="topic-reader-links">${reportLink}</p>`;
    else head.remove();
  } else {
    const {topicReaderControls, topicSummary} = await import('/record-core-content.js');
    if (currentSubjectKey !== key) return;
    tag.innerHTML = count === null
      ? `<span>${countsUpdating ? "Counts are updating." : "The live counts could not be loaded."} The searches below still work.</span>`
      : `<span>${esc(topicSummary(name, data))}</span>`;
    head.insertAdjacentHTML('beforeend', `<div class="topic-reader-tools">${topicReaderControls(slug, phrase)}</div>`);
    tools = head.querySelector('.topic-reader-tools');
    if (reportLink) tools.querySelector('.topic-reader-links').insertAdjacentHTML('beforeend', reportLink);
  }
  const topicQuestion = tools.querySelector('#topic-question');
  topicQuestion.addEventListener('input', () => fitQueryField(topicQuestion));
  topicQuestion.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); topicQuestion.form.requestSubmit(); }
  });
  topicQuestion.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = topicQuestion.value.trim();
    // The topic page's label rides along as the ask's topic filter.
    if (question) goRoute(`${askHash(question)}&topic=${encodeURIComponent(slug)}`);
  });

  // Who speaks on it sits in the card at the right hand: parties, then parliaments.
  const asideBlocks = [];
  if (data?.parties?.length) {
    asideBlocks.push(`<section class="topic-aside-block ui-section">${barList(data.parties.slice(0, 8), {
      heading: "Who speaks on it, by party",
      fmt: (v) => Number(v).toLocaleString(),
      linkTo: (nm) => searchHash(phrase, { kind: "speech", topic: slug, party: nm }),
      partyDots: true,
    })}<p class="fineprint">Labelled so far. A party name opens its speeches on this topic.
       Some speeches carry no party label, so the bars can sum below the total.</p></section>`);
  }
  if (data?.states?.length) {
    const rows = data.states
      .filter(([state]) => PARLIAMENT_NAMES[state])
      .map(([state, stateCount, stateShare]) => [PARLIAMENT_NAMES[state], stateShare, stateCount, state]);
    const coverage = topicParliamentCoverage();
    const order = ["federal", "nsw", "vic", "sa", "qld", "act"];
    const years = order.filter((state) => coverage[state])
      .map((state) => `${PARLIAMENT_NAMES[state]} ${coverage[state]}`).join(" · ");
    asideBlocks.push(`<section class="topic-aside-block ui-section">${barList(rows, {
      heading: "Which parliament argues it",
      fmt: (value) => `${(Number(value) * 100).toFixed(2)}%`,
      detail: (_name, _value, row) => Number(row[2]).toLocaleString(),
      linkTo: (_name, _value, row) => searchHash(phrase, { kind: "speech", topic: slug, state: row[3] }),
      maxValue: Math.max(...rows.map(([, value]) => value), Number.EPSILON),
      className: "topic-parliaments",
    })}<p class="fineprint">Share of that parliament's labelled record, then the count.${years
        ? ` Years held: ${esc(years)}.` : ""} Each row opens the speeches behind it.</p></section>`);
  }
  if (asideBlocks.length) { box.hidden = false; box.innerHTML = asideBlocks.join(""); }
  else box.hidden = true;

  // The money beside the words leads the column, ahead of the tide and the debate.
  await moneyPromise;
  if (currentSubjectKey !== key) return;
  const moneyHTML = moneyInd ? topicMoneyHTML(moneyInd) : "";
  if (moneyHTML) sections.insertAdjacentHTML("beforeend", `<section class="topic-money ui-section">${moneyHTML}</section>`);

  if (data) {
    if (count === 0) {
      sections.insertAdjacentHTML("beforeend",
        `<p class="status">No speeches carry this label yet.
         <a href="${esc(searchHash(phrase, {}))}">Search the record for ${esc(phrase)} instead</a>.</p>`);
    }
  }

  // The tide strip's slot holds its shape while the decades are counted.
  sections.insertAdjacentHTML("beforeend", `<div class="chart-skeleton tide-strip-skel" id="topic-tide-skel" aria-hidden="true">${
    [72, 44, 58, 30].map((h) => `<span class="sk-bars"><i style="height:${h}%"></i></span>`).join("")}</div>`);
  const tide = await tidePromise;
  if (currentSubjectKey !== key) return;
  const tideHTML = topicTideHTML(tide, slug, phrase);
  const tideSkel = $("topic-tide-skel");
  if (tideHTML) { if (tideSkel) tideSkel.outerHTML = tideHTML; else sections.insertAdjacentHTML("beforeend", tideHTML); }
  else tideSkel?.remove();

  const arc = document.createElement("section");
  arc.className = "topic-arc ui-section";
  sections.appendChild(arc);
  const jump = tools.querySelector('.topic-section-jump');
  if (await renderTopicArc(slug, phrase, key, arc) === false) { jump.remove(); return; }
  if (currentSubjectKey !== key) return;
  jump.disabled = false;
  jump.addEventListener('click', () => {
    const heading = arc.querySelector('h2');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    arc.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
}

async function openTopicsIndex(manageFocus) {
  const key = "topic:index";
  if (currentSubjectKey === key) { if (manageFocus) $("subject-title")?.focus(); return; }
  currentSubjectKey = key;
  destroySubjectMap();
  const body = $("subject-body");
  body.classList.remove("subject-person", "subject-party");
  body.innerHTML = `
    <div class="subject-head topic-index-head">
      <div class="topic-index-title">
        <h1 id="subject-title" tabindex="-1">Topics A–Z</h1>
        <p class="topic-index-lede">Find speeches by subject, see who spoke and follow the debate over time.
          Counts include only speeches with topic labels.</p>
      </div>
      <p class="subject-tag"><span id="subject-loader" class="subject-loader"></span></p>
    </div>
    <div id="subject-sections"></div>`;
  if (manageFocus) $("subject-title")?.focus();
  showPageLoader("subject-loader", "Counting the labelled record.");
  const tidePromise = aggregateApi("/api/tide").catch(() => null);
  let data = null;
  let countsUpdating = false;
  try { data = await aggregateApi("/api/topics"); } catch (err) { countsUpdating = Boolean(err?.timedOut); }
  if (currentSubjectKey !== key) return;
  const tag = body.querySelector(".subject-tag");
  clearPageLoader("subject-loader");
  // Without the counts the taxonomy still lists every topic and opens its page;
  // only the numbers stand down.
  const counted = Boolean(data?.topics?.length);
  const labelled = counted ? Math.max(0, Math.round(Number(data.labelled) || 0)) : 0;
  const known = (counted ? data.topics : Object.keys(TOPICS).map((slug) => ({ slug }))).filter((t) => TOPICS[t.slug])
    .sort((a, b) => TOPICS[a.slug].localeCompare(TOPICS[b.slug]));
  if (counted) {
    tag.innerHTML = `
    <span class="topic-index-stat"><span class="visually-hidden">${labelled.toLocaleString()} speeches labelled so far</span><span aria-hidden="true"><b id="topic-labelled-total">${Math.max(0, labelled - 32).toLocaleString()}</b><span>speeches labelled so far</span></span></span>
    <span class="topic-index-stat"><b>${known.length}</b><span>topics</span></span>`;
    countUp($("topic-labelled-total"), labelled, { duration: 700 });
  } else {
    tag.innerHTML = `<span class="topic-index-stat"><b>${known.length}</b><span>topics</span></span>`;
  }

  const maxCount = Math.max(...known.map((t) => Number(t.count) || 0), 1);
  // A share reads to the precision that tells topics apart: 14%, 6.1%, 0.7%.
  const fmtShare = (n) => {
    const pct = labelled > 0 ? (n / labelled) * 100 : 0;
    return `${pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)}%`;
  };
  const li = (t) => {
    const count = Number(t.count) || 0;
    const description = topicIndexDescription(t.slug);
    return `<li data-count="${count}" data-name="${esc(TOPICS[t.slug])}"><a ${entityHrefAttr(subjectHash("topic", t.slug))} class="topic-index-row">
    <span class="topic-index-cell">
      <span class="topic-index-name">${esc(TOPICS[t.slug])}</span>
      ${description ? `<span class="topic-index-description">${esc(description)}</span>` : ""}
    </span>
    ${counted ? `<span class="topic-index-count"><b>${esc(count.toLocaleString())}</b><span class="topic-index-unit"> speeches</span><span class="visually-hidden"> labelled so far, </span></span>
    <span class="topic-index-share"><i style="--share:${((count / maxCount) * 100).toFixed(2)}%" aria-hidden="true"></i><small>${esc(fmtShare(count))} of the labelled record</small></span>` : `<span class="topic-index-count"></span><span class="topic-index-share"></span>`}
    <span class="topic-index-spark" data-topic-spark="${esc(t.slug)}" aria-hidden="true"></span>
    <span class="visually-hidden topic-index-trend" data-topic-trend="${esc(t.slug)}"></span>
  </a></li>`;
  };
  $("subject-sections").innerHTML = `
    <div class="topic-index-tools">
      ${counted ? `<div class="ui-segmented topic-index-sort" data-ui-size="compact" role="group" aria-label="Order the topics">
        <button type="button" class="ui-button" data-sort="name" aria-pressed="true">A–Z</button>
        <button type="button" class="ui-button" data-sort="count" aria-pressed="false">Most discussed</button>
      </div>` : ""}
      <p class="topic-index-note">${counted ? "Counts are speeches labelled so far." : countsUpdating
        ? "Counts are updating. Each topic still opens its page."
        : "The live counts could not be loaded. Each topic still opens its page."} The small bars are each topic’s share of federal speeches by decade, 1993 to 2026, scaled within the topic.</p>
    </div>
    <div class="topic-index-cols" aria-hidden="true">
      <span>Topic</span><span>${counted ? "Speeches" : ""}</span><span>${counted ? "Share of the labelled record" : ""}</span><span>By decade</span>
    </div>
    <ul class="topic-index-list" role="list"${counted ? "" : ' data-counts="pending"'}>${known.map(li).join("")}</ul>
    <details class="topic-index-coverage"><summary>About these numbers</summary><p>A speech can carry more than one topic label, so the shares do not sum to one hundred. The decade bars use federal speeches only, the longest comparable run; each is that topic’s share of the decade’s labelled speeches, scaled to the topic’s own peak. Not every speech has a topic label yet.</p></details>`;

  const list = body.querySelector(".topic-index-list");
  body.querySelector(".topic-index-sort")?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-sort]");
    if (!button) return;
    for (const b of button.parentElement.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === button));
    const items = [...list.children];
    items.sort(button.dataset.sort === "count"
      ? (a, b) => Number(b.dataset.count) - Number(a.dataset.count)
      : (a, b) => a.dataset.name.localeCompare(b.dataset.name));
    list.append(...items);
  });

  const tide = await tidePromise;
  if (currentSubjectKey !== key || !tide) return;
  const decades = new Map((tide.decades || []).map((decade) => [decade.slug, decade]));
  for (const spark of body.querySelectorAll("[data-topic-spark]")) {
    const series = tide.topics?.[spark.dataset.topicSpark] || [];
    const max = Math.max(...series.map((point) => Number(point.share) || 0), Number.EPSILON);
    spark.innerHTML = series.map((point) => {
      const label = decades.get(point.decade)?.label || point.decade;
      const pct = `${((Number(point.share) || 0) * 100).toFixed(1)}%`;
      return `<i style="height:${Math.max(2, (Number(point.share) || 0) / max * 100).toFixed(1)}%" title="${esc(`${label}: ${pct}`)}"></i>`;
    }).join("");
    const trend = spark.parentElement.querySelector("[data-topic-trend]");
    if (trend) trend.textContent = `Share of federal speeches by decade: ${series.map((point) =>
      `${decades.get(point.decade)?.label || point.decade} ${((Number(point.share) || 0) * 100).toFixed(1)}%`).join(", ")}.`;
  }
}

// Display descriptions mirror the canonical enrichment taxonomy in scripts/arag_enrich.py.
function topicIndexDescription(slug) {
  return ({
    "gambling": "Gambling, poker machines, casinos, wagering, betting advertising and gambling harm.",
    "financial-services": "Banks, insurance, superannuation, financial regulation and consumer credit.",
    "mining-energy": "Mining, coal, gas, oil, resources projects and energy markets.",
    "climate-environment": "Climate change, emissions targets, renewables, conservation, water and environmental protection.",
    "property-construction": "Property development, construction industry, planning and building regulation.",
    "housing": "Housing affordability, home ownership, rents, social and public housing.",
    "health": "Hospitals, Medicare, aged care, mental health, pharmaceuticals and private health insurance.",
    "media-communications": "Media ownership, broadcasting, journalism, telecommunications and digital platforms.",
    "hospitality-alcohol": "Hotels, clubs, alcohol, liquor licensing and tourism.",
    "defence-security": "Defence, national security, veterans, intelligence and policing.",
    "agriculture": "Farming, live exports, drought, biosecurity and regional industries.",
    "unions-workplace": "Industrial relations, unions, wages, workplace safety and employment conditions.",
    "immigration": "Immigration, asylum seekers, detention, citizenship and multicultural affairs.",
    "indigenous-affairs": "First Nations peoples, reconciliation, native title, Closing the Gap and the Voice.",
    "tax-budget": "Taxation, the budget, GST, deficits and fiscal policy.",
    "education": "Schools, universities, TAFE, childcare and research funding.",
    "welfare-social": "Social security, pensions, disability support, NDIS and community services.",
    "integrity-democracy": "Political integrity, corruption, donations, lobbying, elections and accountability.",
    "infrastructure-transport": "Roads, rail, ports, public transport and infrastructure investment.",
    "justice-law": "Courts, criminal law, civil liberties, consumer law and legal system.",
    "foreign-affairs": "Foreign policy, trade agreements, aid, defence alliances and international relations.",
    "configs": "running",
    "title": "?",
    "usermetadata": "computedmetadata"
})[slug] || '';
}

// --- encyclopedia indexes (directories) -------------------------------------
// Parliamentarians, Parties and Donors each get a full list at
// /subject/<kind>: instant search, filters, a sort, and every control
// mirrored into the URL (replaceRoute) so a filtered view is a link
// that survives sharing and the back button. Each directory supplies its
// rows, filters and sorts. Match the server's 50-entry pages (seo-content.ts).

const DIRECTORY_KINDS = {
  person: "Parliamentarians", party: "Parties and independents", donor: "Receipt sources", supplier: "Suppliers", agency: "Agencies",
  campaigner: "Campaigners & third parties", electorate: "Electorates",
};
let electorateModulePromise;
function loadElectorateModule() {
  return electorateModulePromise ??= import("./electorates.js?v=1f7e34f84c").catch((e) => { electorateModulePromise = null; throw e; });
}
const DIR_CHUNK = 50;

// Chamber codes as parli.db records them, in the order the filter lists them.
const DIR_CHAMBERS = {
  representatives: "House of Representatives", senate: "Senate", senate_committee: "Senate committees",
  house_committee: "House committees", joint_committee: "Joint committees",
  nsw_la: "NSW Legislative Assembly", nsw_lc: "NSW Legislative Council",
  vic_la: "Victorian Legislative Assembly", vic_lc: "Victorian Legislative Council",
  sa_ha: "SA House of Assembly", sa_lc: "SA Legislative Council",
  qld_la: "Queensland Legislative Assembly", act_la: "ACT Legislative Assembly",
};

// The money map's cluster hues are the chart.industry tokens (tokens.css,
// generated from docs/design/design-tokens.json): donor nodes carry a `group`
// but no colour of their own. "mining & energy" is --chart-industry-mining-energy.
const INDUSTRY_GROUPS = new Set(["parties", "unions", "finance", "individuals", "property", "mining & energy",
  "hospitality", "media & tech", "health & pharma", "gambling", "legal & lobbying", "defence & security",
  "agriculture", "retail", "tobacco & alcohol", "other"]);
const donorGroupColour = (group) => {
  const key = String(group || "").toLowerCase();
  return `var(--chart-industry-${(INDUSTRY_GROUPS.has(key) ? key : "other").replace(/\s*&\s*/g, "-").replace(/\s+/g, "-")})`;
};

/** Search key: lowercase, accents and apostrophes stripped, punctuation to spaces. */
function foldText(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function directoryHash(kind, state) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) if (v) p.set(k, v);
  const q = p.toString();
  // Bills are not an encyclopedia kind: their index is /bills, not /subject/bill.
  const base = kind === "bill" ? "/bills" : `/subject/${kind}`;
  return `${base}${q ? `?${q}` : ""}`;
}

/** A year span for a row: "1998–2019", or the one year. */
function yearSpan(first, last) {
  if (!first && !last) return "";
  return first === last || !last ? String(first || last) : `${first}–${last}`;
}
/** A party's receipts in its latest financial year on the money map, every receipt type
 *  summed as the map's "All receipt types" measure sums them: { label: "2024–25", total }. */
function partyLatestYear(node) {
  const years = Object.keys(node?.by_type_year || {}).filter((fy) => /^\d{4}-\d{2}$/.test(fy)).sort();
  const fy = years[years.length - 1];
  if (!fy) return null;
  const total = Object.values(node.by_type_year[fy]).reduce((sum, cell) => sum + (Number(cell?.[0]) || 0), 0);
  return total > 0 ? { label: fy.replace("-", "–"), total } : null;
}
/** The person row keeps the party's selected-receipt figure until the return-total call is made;
 *  its scope names the file it came from (the uncapped receipts, or a capped map file). */
function personPartyFigure(node, meta) {
  const latest = partyLatestYear(node);
  return latest ? {...latest, scope: moneyScope(meta?.uncapped ? 'receipts' : 'map', {year: latest.label})} : null;
}
/** The years a name's disclosure returns cover, as a meta line says them: "Returns 1998 to 2024". */
function returnsSpan(first, last) {
  if (!first && !last) return "";
  const year = value => fy(`${value}-${String((Number(value) + 1) % 100).padStart(2, '0')}`);
  return first === last || !last || !first ? `Returns in ${year(first || last)}` : `Returns ${year(first)} to ${year(last)}`;
}

/** Party dot for a label the party map may not know (state-only parties): the money file's colour stands in. */
function anyPartyDotHTML(label, colours) {
  const cls = partyClass(label);
  if (cls) return `<span class="party party-${cls} party-dot-only"><i aria-hidden="true"></i></span>`;
  const c = colours?.get(label);
  return `<span class="party party-oth party-dot-only"${c ? ` style="--pc:${esc(c)}"` : ""}><i aria-hidden="true"></i></span>`;
}

let heldBackTranscriptsPromise = null;
function loadHeldBackTranscripts() {
  heldBackTranscriptsPromise ??= fetch('/data/held-back-transcripts.json', { cache: 'no-cache' })
    .then(response => {
      if (!response.ok) throw new Error('Held-back transcript counts unavailable');
      return response.json();
    }).catch(() => { heldBackTranscriptsPromise = null; return null; });
  return heldBackTranscriptsPromise;
}
let chairRoleTranscriptsPromise = null;
function loadChairRoleTranscripts() {
  chairRoleTranscriptsPromise ??= fetch('/data/chair-role-transcripts.json', { cache: 'no-cache' })
    .then(response => {
      if (!response.ok) throw new Error('Chair-role transcript counts unavailable');
      return response.json();
    }).catch(() => { chairRoleTranscriptsPromise = null; return null; });
  return chairRoleTranscriptsPromise;
}
let parliamentariansPromise = null;
function loadParliamentarians() {
  parliamentariansPromise ??= fetch("/parliamentarians.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).then(async (data) => {
      try {
        const module = await loadElectorateModule();
        const reference = await module.loadPeople();
        await personUrlsReady;
        const nameKey = personUrls.personNameKey;
        data ||= { people: [] };
        const names = new Set(data.people.flatMap((p) => [p.name, ...splitSpeakers(p)]).map(nameKey));
        for (const p of reference.people) {
          if ([p.name, ...(p.aliases || [])].some((n) => names.has(nameKey(n)))) continue;
          const current = p.electorates.filter((e) => e.current);
          if (!current.length) continue;
          data.people.push({ name: p.name, pid: p.legacy_person_id || p.person_id, speeches: 0,
            states: [...new Set(current.map((e) => e.jurisdiction))], chambers: [...new Set(current.map((e) => e.chamber))],
            party: current[0].party, party_now: current[0].party, current: true, first: null, last: null,
            representation_as_of: current[0].as_of, roster_only: true, seat_only: true });
          names.add(nameKey(p.name));
        }
        // Someone who held a seat until the last election and has no speech row (a Speaker Hansard prints only by
        // office): the same people the server's pages add (src/index.ts loadPeople).
        for (const { person: p, seats } of module.formerReferencePeople?.(data.people, reference.people) || [])
          data.people.push({ name: p.name, pid: p.legacy_person_id || p.person_id, speeches: 0, states: [...new Set(seats.map((e) => e.jurisdiction))],
            chambers: [...new Set(seats.map((e) => e.chamber))], party: null, current: false, first: null, last: null,
            representation: seats.map((e) => ({ electorate: e.name, jurisdiction: e.jurisdiction, chamber: e.chamber })), roster_only: true, seat_only: true });
      } catch { /* A missing foundation release does not remove the speech directory. */ }
      return data;
    }).catch(() => null)
    // A failed load is not kept, so a retry fetches again.
    .then((data) => { if (!data) parliamentariansPromise = null; return data; });
  return parliamentariansPromise;
}
function loadAccess() {
  accessPromise ??= fetch("/access.json",{cache:"no-cache"}).then((r) => (r.ok ? r.json() : null)).then((d) => (accessData = d)).catch(() => null);
  return accessPromise;
}

/** fits.json: Foreign Influence Transparency Scheme registrations, keyed by normName()
 *  of the donor label (`by_entity`) or the person page name (`people`). */
let fitsPromise = null;
function loadFits() {
  fitsPromise ??= fetch("/fits.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return fitsPromise;
}

/** Quick-facts row for an entry on the FITS register; null when nothing matches.
 *  Registration is a disclosure the scheme requires, so the row states the fact,
 *  names the principals and leaves it there. Current relationships are shown
 *  first (up to three) and ceased ones are only counted, so the tense is never
 *  wrong: a registrant with nothing current reads "was registered". */
function fitsInfoRow(fits, bucket, name) {
  const list = fits?.[bucket]?.[normName(name)];
  if (!list?.length) return null;
  const current = list.filter((r) => r.status === "current");
  // One line per principal, newest relationship first: a registrant that renews for the same
  // principal has one row per term ("Home Office UK" twice for Alexander Downer), and naming
  // it twice reads as two principals. Two at most — the register link carries the rest.
  const pool = current.length ? current : list;
  const seenPrincipal = new Set();
  const byPrincipal = pool.filter((r) => {
    const p = r.principal || r.url;
    return seenPrincipal.has(p) ? false : (seenPrincipal.add(p), true); // keep the newest term
  });
  const shown = byPrincipal.slice(0, 2);
  const more = byPrincipal.length - shown.length;
  const ceased = current.length ? list.length - current.length : 0;
  const url = safeUrl(shown[0].url);
  const year = (d) => String(d || "").slice(0, 4);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const who = shown.map((r) => {
    const principal = `<b>${esc(r.principal || "an unnamed principal")}</b>${r.country ? ` (${esc(r.country)})` : ""}`;
    if (r.from && r.to && r.from > r.to) {
      return `${principal} (registered retrospectively in ${esc(year(r.from))}, ceased in ${esc(year(r.to))})`;
    }
    return principal + (r.from ? (r.status === "current" ? `, since ${esc(year(r.from))}` : `, ${esc(year(r.from))}–${esc(year(r.to) || "ceased")}`) : "");
  });
  const sentence = current.length
    ? `Registered under the Foreign Influence Transparency Scheme for ${who.join("; ")}${
        more > 0 ? ` and ${plural(more, "other current principal", "other current principals")}` : ""}.${
        ceased > 0 ? ` ${plural(ceased, "earlier relationship has", "earlier relationships have")} ceased.` : ""}`
    : `Was registered under the Foreign Influence Transparency Scheme for ${who.join("; ")}${
        more > 0 ? ` and ${plural(more, "other principal", "other principals")}` : ""}; every relationship has ceased.`;
  // The label stays as short as the longest existing one ("Receipts counted"):
  // the infobox's label column is `auto`, so a longer term squeezes every value.
  return ["Foreign influence",
    `${sentence}${url ? ` <a href="${esc(url)}" rel="noopener" target="_blank">Register entry&nbsp;↗︎</a>` : ""}`];
}

// The live directory, so a second visit to the same index with other hash
// params (a menu link while filtered) re-applies them instead of rebuilding.
let activeDirectory = null;

/**
 * Render one directory into #subject-body.
 *   spec.kind      person | party | donor (the route and hash base)
 *   spec.title     serif heading; spec.lede: one sentence with the counts (HTML, optional)
 *   spec.items     rows; spec.text(item) is what the search box matches
 *   spec.filters   [{ key, label, options: [[value, label]], test(item, value) }]
 *                  or { key, label, check: true, test(item) } for a checkbox
 *   spec.sorts     [[value, label, cmp]]; the first is the default
 *   spec.row(item) one <li>; spec.fineprint: HTML for the list's source sheet,
 *                  spec.source and spec.updated: its source line ("Updated 4 Oct 2026 · AEC")
 *   spec.params    URLSearchParams from the hash
 *   spec.mount     element id to render into (default the subject panel's body)
 * No kicker: the breadcrumb says where the reader is (principle 3). A filter's
 * label is spoken, not drawn, where its first option already names it
 * ("All parliaments" needs no "Parliament" above it).
 */
function renderDirectory(spec) {
  const directoryPath=new URL(directoryHash(spec.kind,{}),SITE_ORIGIN).pathname;
  directoryPageCounts.set(directoryPath, Math.max(1, Math.ceil(spec.items.length / DIR_CHUNK)));
  const body = $(spec.mount || "subject-body");
  const state = { q: "", sort: spec.sorts[0][0] };
  for (const f of spec.filters) state[f.key] = "";
  const readParams = (params) => {
    state.q = params.get("q") || "";
    state.page = params.get("page") || "";
    const sort = params.get("sort");
    state.sort = spec.sorts.some(([v]) => v === sort) ? sort : spec.sorts[0][0];
    for (const f of spec.filters) {
      const v = params.get(f.key) || "";
      state[f.key] = f.check ? (v ? "1" : "") : (f.options.some(([o]) => o === v) ? v : "");
    }
  };
  readParams(spec.params);
  for (const it of spec.items) it._text = foldText(spec.text(it));

  const lede = () => typeof spec.lede === "function" ? spec.lede(state) : spec.lede;
  const filterHTML = (f) => f.check
    ? `<label class="dir-check ui-filter-toggle"><input type="checkbox" data-filter="${esc(f.key)}"${state[f.key] ? " checked" : ""}>${esc(f.label)}</label>`
    : `<label class="dir-field ui-filter-field"><span class="ui-filter-key">${esc(f.pill || f.label)}</span>
        <select data-filter="${esc(f.key)}" class="ui-input"${f.pill ? ` aria-label="${esc(f.label)}"` : ""}>
          <option value="">All</option>
          ${f.options.map(([v, l]) => `<option value="${esc(v)}"${state[f.key] === v ? " selected" : ""}>${esc(l)}</option>`).join("")}
        </select></label>`;
  body.innerHTML = `
    <div class="subject-head dir-head">
      <h1 id="subject-title" tabindex="-1">${esc(spec.title)}</h1>
      ${spec.lede ? `<p class="subject-tag"><span>${lede()}</span></p>` : ""}
    </div>
    <form class="dir-controls ui-filter-bar" id="dir-controls" role="search" aria-label="Filter the list">
      <label class="visually-hidden" for="dir-q">Search ${esc(spec.title.toLowerCase())} by name</label>
      <span class="dir-q-wrap ui-filter-search">
        <input id="dir-q" type="search" autocomplete="off" spellcheck="false"
               placeholder="Search by name…" value="${esc(state.q)}"
               role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="dir-sugg" class="ui-input">
        <div class="dir-sugg" id="dir-sugg" role="listbox" aria-label="Matching names" hidden></div>
      </span>
      ${spec.filters.filter((f) => !f.check).map(filterHTML).join("")}
      <label class="dir-field ui-filter-field"><span class="visually-hidden">Sort</span>
        <select id="dir-sort" class="ui-input">${spec.sorts.map(([v, l]) => `<option value="${esc(v)}"${state.sort === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      ${spec.filters.filter((f) => f.check).map(filterHTML).join("")}
    </form>
    <div class="ui-section-head dir-more-row">
      <p class="dir-count ui-page-meta" id="dir-count" role="status" aria-live="polite"></p>
      <nav class="pager-pages" id="dir-pages" aria-label="Directory pages" hidden></nav>
    </div>
    ${spec.aggregateHTML ? `<div class="dir-individuals">${spec.aggregateHTML}</div>` : ""}
    <ul class="subject-list dir-list" id="dir-list" role="list"></ul>
    <div class="dir-empty" id="dir-empty" hidden>
      <span>Nothing in the ${esc(spec.title.toLowerCase())} directory matches that.</span>
      <button type="button" class="ui-button" id="dir-clear">Clear filters</button>
    </div>
    <nav class="dir-more-row pager-pages" id="dir-pages-bottom" aria-label="Directory pages" hidden></nav>
    ${fineprintSourceHTML(spec.fineprint, { source: spec.source || "Sources and coverage", updated: spec.updated || "" })}`;

  const list = $("dir-list"), count = $("dir-count"), empty = $("dir-empty");
  const form = $("dir-controls"), input = $("dir-q"), sortSel = $("dir-sort");
  const matches = (it, terms) => terms.every(t => it._text.includes(t)) &&
    spec.filters.every(f => !state[f.key] || f.test(it, state[f.key]));
  // Typing a name also offers the entries themselves: the eight best name
  // matches drop beneath the box (names that start with the words first) and
  // open the entry directly; Enter with nothing chosen just filters the list.
  const suggestions = attachQuickSearch(input, $("dir-sugg"), {
    idPrefix: "dq", enterFallback: null, clearOnGo: false,
    source: (q) => {
      const terms = foldText(q).split(" ").filter(Boolean);
      if (!terms.length) return [];
      const starts = [], within = [];
      for (const it of spec.items) {
        if (!matches(it, terms)) continue;
        const nm = foldText(spec.name(it));
        if (!terms.every((t) => nm.includes(t))) continue; // the name itself, not the row's other words
        (nm.startsWith(terms[0]) ? starts : within).push(it);
        if (starts.length >= 8) break;
      }
      return [...starts, ...within].slice(0, 8)
        .map((it) => ({ label: spec.name(it), type: spec.hint?.(it) || "", href: spec.href(it) }));
    },
  });
  const sortMap = new Map(spec.sorts.map(([v, , cmp]) => [v, cmp]));
  const noun = spec.title.toLowerCase();
  const clearPageLinks = () => {
    for (const link of document.head.querySelectorAll('link[rel="prev"], link[rel="next"]')) link.remove();
  };

  const dynamicLede = typeof spec.lede === "function" && body.querySelector(".dir-head .subject-tag span");
  const apply = () => {
    if (dynamicLede && dynamicLede.innerHTML !== lede()) dynamicLede.innerHTML = lede();
    const terms = foldText(state.q).split(" ").filter(Boolean);
    const matched = spec.items.filter(it => matches(it, terms));
    const cmp = sortMap.get(state.sort) || spec.sorts[0][2];
    matched.sort((a, b) => cmp(a, b, state)); // comparators may read the filters (a jurisdiction's own figure)
    const pages = Math.max(1, Math.ceil(matched.length / DIR_CHUNK));
    const requested = Number(state.page);
    const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages) : 1;
    state.page = page > 1 ? page : "";
    list.innerHTML = matched.slice((page - 1) * DIR_CHUNK, page * DIR_CHUNK).map(spec.row).join("");
    const filtered = matched.length !== spec.items.length;
    count.textContent = filtered
      ? `${matched.length.toLocaleString()} of ${spec.items.length.toLocaleString()} ${noun}`
      : `${spec.items.length.toLocaleString()} ${noun}`;
    empty.hidden = matched.length > 0;
    const hashState = { ...state, sort: state.sort === spec.sorts[0][0] ? "" : state.sort };
    // Ordinary links keep copied URLs, new tabs and the browser's Back button working.
    const href = n => esc(directoryHash(spec.kind, { ...hashState, page: n > 1 ? n : "" }));
    const pager = pages === 1 ? "" : `
      ${page > 1 ? `<a class="ui-button" rel="prev" href="${href(page - 1)}" aria-label="Previous page">← <span class="pager-btn-label">Previous</span></a>` : ""}
      <span class="ui-page-meta" aria-current="page">Page ${page} of ${pages}</span>
      ${page < pages ? `<a class="ui-button" rel="next" href="${href(page + 1)}" aria-label="Next page"><span class="pager-btn-label">Next</span> →</a>` : ""}`;
    for (const nav of [$("dir-pages"), $("dir-pages-bottom")]) {
      nav.hidden = pages === 1;
      nav.innerHTML = pager;
    }
    clearPageLinks();
    for (const a of $("dir-pages").querySelectorAll("a[rel]")) {
      const link = document.createElement("link");
      link.rel = a.rel;
      link.href = a.getAttribute("href");
      document.head.append(link);
    }
    replaceRoute(directoryHash(spec.kind, hashState));
    syncPathMeta();
  };
  let timer = 0;
  const syncControls = () => {
    clearTimeout(timer);
    input.value = state.q;
    sortSel.value = state.sort;
    for (const el of form.querySelectorAll("[data-filter]")) {
      if (el.type === "checkbox") el.checked = Boolean(state[el.dataset.filter]);
      else el.value = state[el.dataset.filter];
    }
    suggestions.invalidate();
  };

  const applyQuery = () => {
    clearTimeout(timer);
    const query = input.value.trim();
    if (query !== state.q) state.page = "";
    state.q = query;
    apply();
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(applyQuery, 120);
  });
  form.addEventListener("submit", (e) => { e.preventDefault(); applyQuery(); });
  form.addEventListener("change", (e) => {
    const el = e.target;
    if (el === sortSel) state.sort = el.value;
    else if (el.dataset.filter) {
      state[el.dataset.filter] = el.type === "checkbox" ? (el.checked ? "1" : "") : el.value;
      suggestions.invalidate();
    } else return;
    state.page = "";
    applyQuery();
  });
  $("dir-clear").addEventListener("click", () => {
    readParams(new URLSearchParams());
    syncControls();
    apply();
    input.focus();
  });
  apply();
  activeDirectory = {
    key: `dir:${spec.kind}`,
    path: directoryPath,
    destroy() {
      clearTimeout(timer);
      suggestions.destroy();
      clearPageLinks();
      body.replaceChildren();
    },
    setParams(params) { readParams(params); syncControls(); apply(); },
  };
}

async function openDirectory(kind, params, manageFocus) {
  const key = `dir:${kind}`;
  if (currentSubjectKey === key) {
    activeDirectory?.setParams(params);
    if (manageFocus) $("subject-title")?.focus();
    return;
  }
  currentSubjectKey = key;
  activeDirectory = null;
  destroySubjectMap();
  const body = $("subject-body");
  body.classList.remove("subject-person", "subject-party");
  body.innerHTML = `
    <div class="subject-head">
      <h1 id="subject-title" tabindex="-1">${esc(DIRECTORY_KINDS[kind])}</h1>
      <p class="subject-tag"><span id="subject-loader" class="subject-loader"></span></p>
    </div>`;
  if (manageFocus) $("subject-title")?.focus();
  showPageLoader("subject-loader", "Opening the directory.");
  await growthModulesReady;
  if (currentSubjectKey !== key) return;
  const build = {
    person: buildPeopleDirectory, party: buildPartiesDirectory,
    donor: buildDonorsDirectory, campaigner: buildCampaignersDirectory,
    electorate: async () => { const [module] = await Promise.all([loadElectorateModule(), loadPhotoMap()]); return module.directorySpec({ photoUrlFor, partyChipHTML }); },
  }[kind];
  let spec = null;
  try { spec = await build(); } catch (err) { console.error("[directory]", kind, err); }
  if (currentSubjectKey !== key) return;
  clearPageLoader("subject-loader");
  if (!spec) {
    subjectTag(body).innerHTML = `<span>The directory could not be loaded. Try again shortly.</span>`;
    return;
  }
  spec.kind = kind;
  spec.params = params;
  renderDirectory(spec);
}

const byNumDesc = (get) => (a, b, state) => (get(b, state) || 0) - (get(a, state) || 0) || a._sortName.localeCompare(b._sortName);
/** Disclosed money for a row: the filtered commission's own figure when one is chosen, else the headline. */
const moneyFor = (row, state) => (state?.jur && row.money[state.jur]) ? row.money[state.jur].total : row._total;
const byName = (a, b) => a._sortName.localeCompare(b._sortName);
/** A select option carrying its count: ["Labor", "Labor (383)"]. */
const countOpt = (value, label, n) => [value, `${label} (${Number(n || 0).toLocaleString()})`];

/** The people directory's party filter: who each party lists, and how many, from one rule, so an
 *  option's count is the length of its list.
 *  A person is listed under the party their speeches carry (`party`) and any other they are recorded
 *  under (`parties`). A party that no speech row carries yet, and is only someone's party now
 *  (`party_now`), is offered too and lists those people: a new party's page links here. `party_now`
 *  never adds a person to a party that speech rows already carry. */
function directoryParties(items) {
  const spoken = new Set(items.map((p) => p.party).filter(Boolean));
  const nowOnly = new Set(items.map((p) => p.party_now).filter((party) => party && !spoken.has(party)));
  const member = (p, party) => p.party === party || (p.parties || []).includes(party) || (nowOnly.has(party) && p.party_now === party);
  const counts = new Map();
  for (const party of [...spoken, ...nowOnly]) counts.set(party, items.filter((p) => member(p, party)).length);
  return { counts, member };
}

/** Parliamentarians: parliamentarians.json joined to portraits and votes by lowercased name. */
async function buildPeopleDirectory() {
  const [data] = await Promise.all([loadParliamentarians(), loadPhotoMap(), loadVotes()]);
  if (!data?.people?.length) return null;
  const items = data.people;
  for (const p of items) {
    const lname = p.name.toLowerCase();
    p._photo = photoUrlFor(p.name);
    const keys = [...new Set([p.pid, ...(votesData?._names?.[lname] || [])].filter(Boolean))];
    p._divisions = keys.reduce((a, k) => a + (Number(votesData?.[k]?.divisions_total) || 0), 0);
    p._sortName = `${lname.split(" ").pop()} ${lname}`;
  }
  const chamberCounts = new Map();
  const stateCounts = new Map();
  for (const p of items) {
    for (const c of p.chambers || []) chamberCounts.set(c, (chamberCounts.get(c) || 0) + 1);
    for (const s of p.states || []) stateCounts.set(s, (stateCounts.get(s) || 0) + 1);
  }
  // The parties to filter by, each with the number of people its filter lists (directoryParties).
  const parties = directoryParties(items);
  const partyOptions = [...parties.counts.entries()].sort((a, b) => b[1] - a[1])
    .map(([party, n]) => countOpt(party, party, n));
  partyOptions.push(countOpt("none", "No party recorded", items.filter((p) => !p.party).length));
  const speeches = items.reduce((a, p) => a + (p.speeches || 0), 0);
  const meta = data.meta || {};
  const num = (n) => Number(n || 0).toLocaleString();

  const row = (p) => {
    const portrait = p._photo
      ? `<span class="dir-portrait"><img src="${esc(p._photo)}" alt="" width="64" height="64" loading="lazy"></span>`
      : `<span class="dir-mono" aria-hidden="true"></span>`;
    const where = (p.states || []).map((s) => STATE_NAMES[s] || s).join(", ");
    const metaLine = [
      p.party ? partyChipHTML(p.party) : `<span class="dir-muted">No party recorded</span>`,
      (p.parties || []).length > 1 ? `<span class="dir-muted">also ${esc(p.parties.slice(1).join(", "))}</span>` : "",
      where ? esc(where) : "",
      !p.speech_scope && yearSpan(p.first, p.last) ? `${p.roster_only ? 'Recorded service: ' : p.speech_count_basis ? 'Transcript years: ' : ''}${esc(yearSpan(p.first, p.last))}` : "",
    ].filter(Boolean).join(" · ");
    return `<li class="dir-row">
      ${portrait}
      <div class="dir-main">
        <a class="source-title dir-name" ${entityHrefAttr(subjectHash("person", p.name))}>${esc(p.name)}</a>${p.full ? `<span class="dir-alt">${esc(p.full)}</span>` : ""}
        <span class="result-meta">${metaLine}</span>
      </div>
      <div class="dir-figs">
        ${p.roster_only ? '<span class="dir-fig">From the member roster<br>No speech total yet</span>' : p.speech_count_basis ? '<span class="dir-fig">No exact count yet<br>Own-house, in-service speeches</span>' : `<span class="dir-fig"><b>${num(p.speeches)}</b>speech${p.speeches === 1 ? "" : "es"}</span>`}
        ${p._divisions ? `<span class="dir-fig"><b>${num(p._divisions)}</b>division${p._divisions === 1 ? "" : "s"}</span>` : ""}
      </div>
    </li>`;
  };

  return {
    title: "Parliamentarians",
    name: (p) => p.name, href: (p) => subjectHash("person", p.name), hint: (p) => p.party || "",
    lede: "",
    items,
    text: (p) => `${p.name} ${p.full || ""} ${p.party || ""} ${(p.states || []).map((s) => STATE_NAMES[s] || s).join(" ")}`,
    filters: [
      { key: "party", label: "Party", options: partyOptions,
        test: (p, v) => v === "none" ? !p.party : parties.member(p, v) },
      { key: "state", label: "Parliament",
        options: Object.keys(STATE_NAMES).filter((s) => stateCounts.has(s)).map((s) => countOpt(s, STATE_NAMES[s], stateCounts.get(s))),
        test: (p, v) => (p.states || []).includes(v) },
      { key: "chamber", label: "Chamber",
        options: Object.keys(DIR_CHAMBERS).filter((c) => chamberCounts.has(c)).map((c) => countOpt(c, DIR_CHAMBERS[c], chamberCounts.get(c))),
        test: (p, v) => (p.chambers || []).includes(v) },
    ],
    sorts: [
      ["speeches", "Most speeches", byNumDesc((p) => p.speeches)],
      ["name", "Name A-Z", byName],
      ["recent", "Most recent", (a, b) => (b.last || 0) - (a.last || 0) || (b.speeches || 0) - (a.speeches || 0)],
      ["divisions", "Most divisions", byNumDesc((p) => p._divisions)],
    ],
    row,
    fineprint: `Names appear as Hansard prints them. A surname-only print is folded into the member it certainly is (same
      surname, party, parliament and years, and no one else it could be); any other keeps its own entry, with the
      members register's full name beside it where the record knows it. Speech counts follow the site's speech rule
      (speeches since the 1993 election, 200+ characters, procedural rows removed) and count the whole record,
      so they can be higher than what search returns for now. Where a member's speeches are shared with others, the row has no exact count until only the MP's own-house, in-service speeches are counted. Speakers with fewer than
      ${num(meta.floor || 5)} speeches${meta.witnesses_excluded ? ` and ${num(meta.witnesses_excluded)} people who appear only as committee witnesses` : ""}
      are not listed. Verified representatives are listed whatever their speech count; where their speech total is missing, the row says so. Party is the label the person's speeches carry, or the members register's where they carry none;
      many state Hansard rows record neither. Portraits are official APH and OpenAustralia photos; divisions come from
      They Vote For You and the NSW, Victorian and Queensland Hansard.`,
  };
}

/** Parties use the same canonical page inventory as server HTML and the sitemap.
 * The live facet enriches those pages with speech counts. */
async function buildPartiesDirectory() {
  const [fed, qld, vic, tas, live, dir, catalogue, divisions] = await Promise.all([
    loadMoneyFile("federal"), loadMoneyFile("qld"), loadMoneyFile("vic"), loadMoneyFile("tas"),
    aggregateApi("/api/parties").catch(() => null), loadParliamentarians(), loadPartyPage(), loadPartyMembers(),
  ]);
  const counted = Boolean(live?.parties?.length);
  const files = [["federal", fed], ["qld", qld], ["vic", vic], ["tas", tas]].filter(([, d]) => d?.nodes);
  const pages = await catalogue.readPartyPages(async (path) => {
    const jur = Object.keys(MONEY_JURISDICTIONS).find(j => MONEY_JURISDICTIONS[j].file === path);
    if (jur) return loadMoneyFile(jur);
    if (path === '/parliamentarians.json') return dir;
    if (path === '/graph/party-members.json') return divisions;
    const response = await fetch(path);
    if (!response.ok) throw new Error('Party records unavailable');
    return response.json();
  });
  const parties = new Map(pages.map(page => {
    const members = catalogue.partyMembers(page.label, {roster: dir, divisions});
    return [page.label, { label: page.label, name: page.name, colour: null, speeches: 0, members: members.current.length + members.former.length,
      money: {}, _coverage: catalogue.partyPageCoverage(page), _sortName: page.name.toLowerCase() }];
  }));
  const lookup = new Map();
  const get = label => {
    if (!lookup.has(label)) lookup.set(label, parties.get(catalogue.resolvePartyPage(label, pages)?.label));
    return lookup.get(label);
  };
  for (const [jur, data] of files) {
    for (const n of data.nodes) if (n.kind === "party") {
      const p = get(n.label);
      if (!p) continue;
      p.colour ??= n.colour || null;
      p.money[jur] = { total: n.total || 0, count: n.count || 0, first: n.firstYear, last: n.lastYear, donors: 0 };
    }
    for (const e of data.edges || []) {
      const p = get(String(e.target).replace(/^party:/, ""));
      if (p?.money[jur]) p.money[jur].donors += 1;
    }
  }
  for (const r of live?.parties || []) { const p = get(r.label); if (p) p.speeches += r.count || 0; }
  const items = [...parties.values()];
  const colours = new Map(items.filter((p) => p.colour).map((p) => [p.label, p.colour]));
  const sourceShort = { federal: "AEC returns", qld: (qld?.meta?.sourceShort) || "ECQ", vic: (vic?.meta?.sourceShort) || "VEC", tas:(tas?.meta?.sourceShort)||"TEC" };
  for (const p of items) {
    const jurs = Object.keys(p.money);
    // Headline receipts: the AEC figure where there is one (it already
    // includes state branches); a state-only party shows its largest file.
    p._total = p.money.federal ? p.money.federal.total : Math.max(0, ...jurs.map((j) => p.money[j].total));
    p._first = Math.min(...jurs.map((j) => p.money[j].first || 9999));
    p._last = Math.max(...jurs.map((j) => p.money[j].last || 0));
  }
  const num = (n) => Number(n || 0).toLocaleString();
  const aecTotal = items.reduce((a, p) => a + (p.money.federal?.total || 0), 0);
  const members = items.reduce((a, p) => a + p.members, 0);

  const row = (p) => {
    const jurs = Object.keys(p.money);
    const meta = [
      jurs.length ? esc(`Disclosures: ${jurs.map((j) => MONEY_JURISDICTIONS[j]?.label || j).join(", ")}`) : esc(p._coverage),
      jurs.length && p._first < 9999 ? esc(yearSpan(p._first, p._last)) : "",
    ].filter(Boolean).join(" · ");
    const figs = [
      counted ? `<span class="dir-fig"><b>${num(p.speeches)}</b>speech${p.speeches === 1 ? "" : "es"}</span>` : "",
      `<span class="dir-fig"><b>${num(p.members)}</b>parliamentarian${p.members === 1 ? '' : 's'} in the record</span>`,
      ...jurs.map((j) => `<span class="dir-fig"><b>${esc(fmtMoney(p.money[j].total))}</b>${esc(sourceShort[j] || j)}</span>`),
    ].join("");
    return `<li class="dir-row dir-row-plain">
      <div class="dir-main">
        <a class="source-title dir-name" ${entityHrefAttr(subjectHash("party", p.label))}>${anyPartyDotHTML(p.label, colours)}${esc(p.name)}</a>
        <span class="result-meta">${meta}</span>
      </div>
      <div class="dir-figs">${figs}</div>
    </li>`;
  };

  return {
    title: "Parties and independents",
    name: (p) => p.name, href: (p) => subjectHash("party", p.label), hint: () => "",
    lede: counted ? "" : "Speech counts are updating.",
    items,
    text: (p) => `${p.name} ${p.label}`,
    filters: [
      { key: "jur", label: "Disclosures",
        options: [["federal", "Federal (AEC)"], ["qld", "Queensland (ECQ)"], ["vic", "Victoria (VEC)"], ["tas", "Tasmania (TEC)"]],
        test: (p, v) => Boolean(p.money[v]) },
      { key: "show", label: "Show",
        options: [...(counted ? [["speeches", "With speeches in the record"]] : []), ["members", "With parliamentarians in the record"], ["money", "With disclosed receipts"]],
        test: (p, v) => v === "speeches" ? p.speeches > 0 : v === "members" ? p.members > 0 : Object.keys(p.money).length > 0 },
    ],
    sorts: [
      ...(counted ? [["speeches", "Most speeches", byNumDesc((p) => p.speeches)]] : []),
      ["donations", "Most disclosed receipts", byNumDesc(moneyFor)],
      ["members", "Most parliamentarians", byNumDesc((p) => p.members)],
      ["name", "Name A-Z", byName],
    ],
    row,
    fineprint: `Speech counts use each speech's party label; a speech with no party label (many state Hansard
      rows) is not counted. Affiliations with speeches but no disclosure file still appear.
      ${esc(catalogue.PARTY_MEMBER_SCOPE)} Receipts are per commission and are not summed: ${esc(STATE_NOT_SUMMED)}
      ${esc(AEC_NOTE)}`,
  };
}

const receiptDirectoryReady = lazyReady(() => import("/receipt-directory.js?v=a97935f691"));

/** Donors: donor nodes across the four money files, merged by normalised name, with access.json markers. */
async function buildDonorsDirectory() {
  const [fed, qld, vic, tas, acc, fits, directory] = await Promise.all([
    loadMoneyData(), loadMoneyFile("qld"), loadMoneyFile("vic"), loadMoneyFile("tas"), loadAccess(), loadFits(),
    receiptDirectoryReady, donorViewReady,
  ]);
  // Each donor and flow read through its typed cells (receiptGraph), as on the
  // donor page; the state files have none and keep their record figures.
  const files = [["federal", fed], ["qld", qld], ["vic", vic], ["tas", tas]].filter(([, d]) => d?.nodes)
    .map(([jur, d]) => [jur, receiptGraph(d)]);
  if (!files.length) return null;
  const fedScope = receiptGraphScope(files.find(([jur]) => jur === "federal")?.[1]);
  const { items, colours } = directory.receiptDirectoryRows(files, donorViewIndex, normName);
  const sourceShort = { federal: "AEC returns", qld: (qld?.meta?.sourceShort) || "ECQ", vic: (vic?.meta?.sourceShort) || "VEC", tas:(tas?.meta?.sourceShort)||"TEC" };
  // The two federal lines that are not the map's measure, each on its own row (receiptScopeLabel words).
  const recordScope = receiptScopeLabel({ typed: false });
  const declaredLine = (line) => line ? `${sourceShort.federal}: ${line}` : "";
  for (const d of items) {
    const access = [...d.labels].map((l) => acc?.donors?.[l]).find(Boolean) || null;
    d._lobbyists = Number(access?.lobbyists_total) || (access?.lobbyists?.length || 0);
    d._meetings = Number(access?.meetings_total) || (access?.meetings?.length || 0);
    d._fits = [...d.labels].map((l) => fits?.by_entity?.[normName(l)]).find((x) => x?.length) || null;
  }
  const groupCounts = new Map();
  const partyCounts = new Map();
  for (const d of items) {
    const g = d.group || "other";
    groupCounts.set(g, (groupCounts.get(g) || 0) + 1);
    for (const p of d._partyList) partyCounts.set(p, (partyCounts.get(p) || 0) + 1);
  }
  const num = (n) => Number(n || 0).toLocaleString();
  const withAccess = items.filter((d) => d._lobbyists || d._meetings).length;

  const row = (d) => {
    if(d.referenceOnly)return `<li class="dir-row dir-row-plain"><div class="dir-main"><span class="source-title dir-name">${donorNameHTML(d.label,d.disclosure)}</span><span class="result-meta">Source reference; electoral donation not established.</span></div></li>`;
    const colour = donorGroupColour(d.group);
    const shownParties = d._partyList.slice(0, 3);
    const more = d._partyList.length - shownParties.length;
    const partiesHTML = shownParties.length
      ? `<span class="dir-parties"><span>to</span>${shownParties.map((p) => `<a class="dir-party-link" ${entityHrefAttr(subjectHash("party", p))}>${anyPartyDotHTML(p, colours)}${esc(p)}</a>`).join("")}${more > 0 ? `<span>and ${more} more</span>` : ""}</span>`
      : "";
    const marks = [
      d._lobbyists ? `<span class="dir-mark" title="${esc(`${d._lobbyists} lobbying record${d._lobbyists === 1 ? "" : "s"}`)}">Lobbying</span>` : "",
      d._meetings ? `<span class="dir-mark" title="${esc(`${d._meetings} disclosed ministerial meeting${d._meetings === 1 ? "" : "s"}`)}">Meetings</span>` : "",
      d._fits ? `<span class="dir-mark" title="${esc(`On the Foreign Influence Transparency Scheme register for ${[...new Set(d._fits.map((r) => r.principal).filter(Boolean))].slice(0, 3).join(", ") || "a foreign principal"}`)}">FITS</span>` : "",
    ].filter(Boolean).join(" ");
    const meta = [
      `<span class="ui-dot-label" style="--pc:${esc(colour)}"><i aria-hidden="true"></i>${esc(industryLabel(d.industry || d.group || "other"))}</span>`,
      d.first < 9999 ? esc(yearSpan(d.first, d.last)) : "",
      partiesHTML,
      d.declaredOnly ? esc(declaredLine(d.declaredOnly)) : "",
      d.recordMeasure && d.money.federal && recordScope ? esc(recordScope) : "",
      marks,
    ].filter(Boolean).join(" · ");
    const jurs = Object.keys(d.money);
    const figs = jurs.length ? [
      ...jurs.map((j) => `<span class="dir-fig"><b>${esc(fmtMoney(d.money[j].total))}</b>${esc(j === "federal" && d.recordMeasure ? "AEC records" : sourceShort[j] || j)}</span>`),
      `<span class="dir-fig"><b>${num(d._count)}</b>${d.recordMeasure ? "record" : "receipt"}${d._count === 1 ? "" : "s"}</span>`,
    ].join("") : "";
    return `<li class="dir-row dir-row-plain">
      <div class="dir-main">
        <span class="source-title dir-name">${donorNameHTML(d.label,d.disclosure)}</span>
        <span class="result-meta">${meta}</span>
      </div>
      <div class="dir-figs">${figs}</div>
    </li>`;
  };

  const commissions = files.map(([j, d]) => d.meta?.commission || (j === "federal" ? "Australian Electoral Commission" : j));
  return {
    title: "Receipt sources",
    name: (d) => d.label, href: (d) => subjectHash("donor", d.label), hint: (d) => industryLabel?.(d.industry) || d.industry || '',
    // What the AEC figures count, the line the donor and party pages carry.
    lede: fedScope ? esc(`AEC returns: ${fedScope}`) : "",
    items,
    text: (d) => `${[...d.labels].join(" ")} ${d.industry || ""} ${d.group || ""} ${d._partyList.join(" ")}`,
    filters: [
      { key: "industry", label: "Industry",
        options: [...groupCounts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([g, n]) => [g, `${g} (${n.toLocaleString()})`]),
        test: (d, v) => (d.group || "other") === v },
      { key: "jur", label: "Disclosed to",
        options: [["federal", "Federal (AEC)"], ["qld", "Queensland (ECQ)"], ["vic", "Victoria (VEC)"]],
        test: (d, v) => Boolean(d.money[v]) || (v === "federal" && Boolean(d.declaredOnly)) },
      { key: "party", label: "Recipient party",
        options: [...partyCounts.entries()].sort((a, b) => b[1] - a[1]).map(([p, n]) => [p, `${p} (${n.toLocaleString()})`]),
        test: (d, v) => d._partyList.includes(v) },
      { key: "access", label: "Lobbying or meetings", check: true, test: (d) => d._lobbyists > 0 || d._meetings > 0 },
      { key: "fits", label: "Foreign influence register", check: true, test: (d) => Boolean(d._fits) },
    ],
    sorts: [
      ["total", "Largest disclosed total", byNumDesc(moneyFor)],
      ["count", "Most receipts", byNumDesc((d, s) => (s?.jur && d.money[s.jur]) ? d.money[s.jur].count : d._count)],
      ["recent", "Most recent", (a, b, s) => (b.last || 0) - (a.last || 0) || moneyFor(b, s) - moneyFor(a, s)],
      ["name", "Name A-Z", byName],
    ],
    row,
    fineprint: `Federal figures use the uncapped selected party receipts. State figures use each state money map’s selection. The directory also retains names referenced elsewhere in the source records. Unconfirmed electoral matches have no profile link or receipt amount.
      ${esc(AEC_NOTE)} The same goes for gifts under each state's disclosure threshold.
      ${esc(STATE_NOT_SUMMED)} Source: ${esc(commissions.join("; "))}. Lobbyist and meeting markers
      come from the six lobbyist registers and the NSW and QLD ministerial diaries; names must match
      exactly, so a company using several trading names may be under-counted. The FITS marker means the
      donor is on the Attorney-General's Foreign Influence Transparency Scheme register; registration is a
      disclosure the scheme requires by law, not a finding of wrongdoing.`,
  };
}

// --- campaigners and third parties -------------------------------------------
// The organisations that spend on politics without donating: associated
// entities, third parties, significant third parties and political campaigners,
// each of which lodges an annual return of its own with the AEC. The money map
// only knows donors, so without this wing some of the largest political
// spenders in the country have no page anywhere on the site.
// The AEC annual-returns export writes /graph/campaigners.json; it is about
// half a megabyte, so only this index and its entry pages fetch it, never the
// front page.

const CAMPAIGNER_KINDS = {
  associated_entity: "Associated entity",
  third_party: "Third party",
  significant_third_party: "Significant third party",
  political_campaigner: "Political campaigner",
};

// The `years` rows in file order: [year, receipts, payments, debts,
// electoral_expenditure, gifts_received]. Each column carries how it reads
// inside a sentence and what its own chart is called.
const CAMPAIGNER_COLUMNS = [
  ["receipts", "Receipts, year by year"],
  ["payments", "Payments, year by year"],
  ["debts", "Owed at each 30 June"],
  ["electoral expenditure", "Electoral expenditure, year by year"],
  ["gifts received", "Gifts received, year by year"],
];

// Flows before the year-end balance: what an organisation raised and spent
// says more about its politics than what it happened to owe on 30 June.
const CAMPAIGNER_CHART_ORDER = [0, 1, 3, 4, 2];

let campaignersPromise = null;
function loadCampaigners() {
  campaignersPromise ??= fetch("/graph/campaigners.json")
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return campaignersPromise;
}

const campaignerKindLabel = (kind) => CAMPAIGNER_KINDS[kind] || "Registered organisation";

/** The register chip a campaigner wears wherever it is listed. The four kinds
 *  share one hue on purpose: the words tell them apart, never the colour. */
const campaignerKindChip = (kind) =>
  `<span class="ui-dot-label" style="--pc:var(--bronze)"><i aria-hidden="true"></i>${esc(campaignerKindLabel(kind))}</span>`;

/** The years an organisation's returns run over, as the AEC writes them. */
function campaignerSpan(e) {
  const years = (e.years || []).map((r) => r[0]).filter(Boolean);
  if (!years.length) return "";
  const first = years[0], last = years[years.length - 1];
  return first === last ? String(first) : `${first} to ${last}`;
}

// The three lines `peak` is drawn from, as [column, noun]. Payments and debts
// are not among them, which is why nothing on these pages calls peak the
// largest figure on a return: for 169 of the roster a payments or debts figure
// is larger, and the Nursing and Midwifery Federation's $130.0M peak sits
// beside $139.6M of payments. What peak measures is the money an organisation
// took in or put into politics, and the labels say exactly that.
const CAMPAIGNER_PEAK_COLUMNS = [[0, "receipts"], [3, "electoral expenditure"], [4, "gifts received"]];

/** How the peak figure is described wherever it appears: the index tiles, the
 *  index rows, the sort and the entry page all use this one phrase, so a reader
 *  moving between them is never comparing two definitions. */
const CAMPAIGNER_PEAK_LABEL = "largest received or spent on politics";
/* The sort control caps at 230px, where the full phrase clips to "Largest
   received or spen" and reads as a broken control rather than a considered one.
   The tile above states the phrase whole, so the sort only has to be unambiguous
   in that company: "raised or spent" matches the lede and cannot be mistaken for
   the payments column the way a bare "spent" could. */
const CAMPAIGNER_SORT_LABEL = "Most raised or spent";
const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A party filter's count, with its unit spelled out so the number cannot be
 *  taken for an amount of money. */
const orgCount = (n) => `${Number(n || 0).toLocaleString()} organisation${n === 1 ? "" : "s"}`;

/** Which line `peak` came off, and in which year. The file gives the largest
 *  figure but not where on the form it sat, and "receipts" reads very
 *  differently from "gifts received". Matched against the rows rather than
 *  assumed, columns before years so a figure two lines happen to tie on is
 *  reported as the receipts it almost always is. A peak these columns cannot
 *  account for goes unlabelled, never mislabelled. */
function campaignerPeakSource(e) {
  const peak = Number(e.peak) || 0;
  if (!peak) return null;
  for (const [col, noun] of CAMPAIGNER_PEAK_COLUMNS) {
    for (const row of e.years || []) if (row[col + 1] === peak) return { noun, year: String(row[0] || "") };
  }
  return null;
}

/** One year-by-year money series. Six returns or more make a column chart worth
 *  reading; two make one fat block, so a short series takes the bar list. */
function campaignerSeries(e, col, heading) {
  // A null is a line the return left empty, not a nil figure, and the two must
  // not be drawn the same way: charting the CFMEU's unreported 2006-07 receipts
  // as a zero bar tells a reader it took in nothing that year, which the return
  // does not say. Empty lines are left out of the series; a real zero stays.
  const pairs = (e.years || [])
    .filter((r) => r[col + 1] !== null && r[col + 1] !== undefined && r[col + 1] !== "")
    .map((r) => [String(r[0] || ""), Number(r[col + 1]) || 0]);
  if (!pairs.some(([, v]) => v > 0)) return "";
  return pairs.length >= 6
    ? columnChart(pairs, { fmt: fmtMoney, heading })
    : barList(pairs, { fmt: fmtMoney, heading });
}

/** Campaigners and third parties: one row per organisation on the register,
 *  sorted by the largest figure it ever lodged. */
async function buildCampaignersDirectory() {
  const data = await loadCampaigners();
  const items = data?.entities;
  if (!items?.length) return null;
  const meta = data.meta || {};
  const num = (n) => Number(n || 0).toLocaleString();
  const kindCounts = new Map();
  const partyCounts = new Map();
  let first = "", last = "", largest = 0, returns = 0;
  for (const e of items) {
    e._sortName = String(e.name || "").toLowerCase();
    e._parties = e.associated_parties || [];
    e._span = campaignerSpan(e);
    e._returns = (e.years || []).length;
    e._last = String(e.latest_year || e.years?.[e._returns - 1]?.[0] || "");
    e._peakFrom = campaignerPeakSource(e);
    const start = String(e.years?.[0]?.[0] || "");
    kindCounts.set(e.kind, (kindCounts.get(e.kind) || 0) + 1);
    for (const p of e._parties) partyCounts.set(p, (partyCounts.get(p) || 0) + 1);
    if (start && (!first || start < first)) first = start;
    if (e._last && e._last > last) last = e._last;
    largest = Math.max(largest, Number(e.peak) || 0);
    returns += e._returns;
  }
  const withParty = items.filter((e) => e._parties.length).length;
  const floor = Number(meta.floor) || 0;
  const register = safeUrl(meta.register_url);

  const row = (e) => {
    const shown = e._parties.slice(0, 3);
    const more = e._parties.length - shown.length;
    // "names" rather than "associated with": the return names a party, which
    // is all the register says and all this row may imply.
    const partiesHTML = shown.length
      ? `<span class="dir-parties">names ${shown.map((p) => `${anyPartyDotHTML(p)}${esc(p)}`).join(", ")}${more > 0 ? ` and ${more} more` : ""}</span>`
      : "";
    const metaLine = [campaignerKindChip(e.kind), e._span ? esc(e._span) : "", partiesHTML].filter(Boolean).join(" · ");
    return `<li class="dir-row dir-row-plain">
      <div class="dir-main">
        <a class="source-title dir-name" ${entityHrefAttr(subjectHash("campaigner", e.name))}>${esc(e.name)}</a>
        <span class="result-meta">${metaLine}</span>
      </div>
      <div class="dir-figs">
        <span class="dir-fig"><b>${esc(fmtMoney(Number(e.peak) || 0))}</b>${
          // The tile and the sort name the measure once; each row then names
          // the line and year its own figure came off, which is shorter than
          // the definition, true of that row alone, and the same words the
          // entry page puts beside the same number. The full phrase stands in
          // only when the columns cannot account for the figure.
          esc(e._peakFrom ? `${e._peakFrom.noun}, ${e._peakFrom.year}` : CAMPAIGNER_PEAK_LABEL)}</span>
        <span class="dir-fig"><b>${num(e._returns)}</b>${e._returns === 1 ? "return" : "returns"}</span>
      </div>
    </li>`;
  };

  return {
    title: DIRECTORY_KINDS.campaigner,
    name: (e) => e.name, href: (e) => subjectHash("campaigner", e.name), hint: () => "",
    // No lede: the tiles carry the counts and the span of years.
    lede: "",
    // The fourth tile counts the organisations naming NO party, not the ones
    // naming one. Most of the roster names none, and leading with that is what
    // keeps the party filter from reading as a map of who spends.
    items,
    text: (e) => `${e.name} ${campaignerKindLabel(e.kind)} ${(e.return_types || []).join(" ")} ${e._parties.join(" ")}`,
    filters: [
      { key: "kind", label: "Register category", pill: "Category",
        options: Object.keys(CAMPAIGNER_KINDS).filter((k) => kindCounts.has(k))
          .map((k) => countOpt(k, CAMPAIGNER_KINDS[k], kindCounts.get(k))),
        test: (e, v) => e.kind === v },
      // Every count here is spelled "organisations", never left as a bare
      // number: one side of politics registers far more associated entities
      // than the other, and a bare "Labor (153)" beside "Liberal (36)" invites
      // a reader to take it for four times the money, which it is not.
      { key: "party", label: "Party named on the return", pill: "Party",
        options: [...partyCounts.entries()].sort((a, b) => b[1] - a[1])
          .map(([p, n]) => [p, `${p} (${orgCount(n)})`])
          .concat([["none", `No party named (${orgCount(items.length - withParty)})`]]),
        test: (e, v) => v === "none" ? !e._parties.length : e._parties.includes(v) },
    ],
    sorts: [
      // Sentence case of the same phrase, not a shorter one. The select caps at
      // 230px so the closed control clips it, which is the lesser cost: the open
      // dropdown shows the phrase whole, and dropping "on politics" to make it
      // fit would leave "spent" free to be read as the payments column.
      ["peak", CAMPAIGNER_SORT_LABEL, byNumDesc((e) => e.peak)],
      ["name", "Name A-Z", byName],
      ["recent", "Most recent return", (a, b) => b._last.localeCompare(a._last) || (b.peak || 0) - (a.peak || 0)],
    ],
    row,
    // The file's own caveats first, then the three things the page itself can
    // be misread as saying: that the ranking figure is everything on a return,
    // that these totals are donations, and that the party counts measure money.
    fineprint: `${(meta.notes || []).map((n) => esc(String(n))).join(" ")}
      ${floor ? `Smaller filers are left out by a $${esc(floor.toLocaleString())} floor.` : ""}
      The figure each organisation is ranked and listed by is the largest it ever reported receiving or spending on
      politics in one year, taken from its receipts, its electoral expenditure and the gifts it received. It is not
      the largest number on its returns: payments and debts are its own outgoings and balance sheet, they are often
      larger, and they are not counted here.
      Every figure is a headline total the organisation itself put on its own return: receipts are its income and
      payments its spending, and neither is a donation to or from a party. Amounts under the AEC's disclosure
      threshold are never itemised, so each figure is a floor rather than a ceiling.
      Most of these organisations name no party at all, and where a return does name one that is a registration
      fact and nothing more: the party named neither gave nor received the figures shown. The counts beside each
      party in the filter count registered organisations, never money. More returns name Labor than any other
      party because the associated-entity class fits that side of politics' organisational shape, its clubs and
      its union-linked bodies, so a larger count there says nothing about which side spends more.
      Source: ${esc(meta.source || "AEC Transparency Register annual returns")}${meta.licence ? `, ${esc(meta.licence)}` : ""}.${
      register ? ` <a href="${esc(register)}" rel="noopener" target="_blank">Open the register ↗︎</a>` : ""}`,
  };
}

/** One campaigner or third party: the facts off its own returns, the money year
 *  by year, and the two ways into the record. Nothing on this page is a
 *  donation, and the copy never lets it read as one. */
async function renderCampaignerEntry(name, key) {
  const body = $("subject-body");
  const data = await loadCampaigners();
  if (currentSubjectKey !== key) return;
  const box = $("subject-infobox");
  const sections = $("subject-sections");
  const list = data?.entities || [];
  const nn = normName(name);
  // Exact spelling first: normName drops company suffixes, so it would fold
  // two entities that differ only by "Pty Ltd" into whichever came first.
  const e = list.find((x) => x.name === name) || list.find((x) => normName(x.name) === nn) || null;
  if (!e) {
    subjectTag(body).innerHTML = data
      ? `<span>No annual return is held under this name on the register roster. The record may still mention them.</span>`
      : `<span>The register file could not be loaded. The record may still mention them.</span>`;
    box.innerHTML = infoboxHTML([["Type", "Organisation"]], "", [
      actionBtn("search", searchHash(`"${name}"`, {}), "Search the record for them", { primary: true }),
      actionBtn("entry", "/subject/campaigner", "All campaigners and third parties"),
    ]);
    await subjectMentions(name, sections, "In parliament");
    return;
  }
  // The register's own spelling is the entry's, so a link that arrived under an
  // older one never leaves the totals attributed to a name the AEC does not use.
  if (e.name !== name) {
    const h = $("subject-title");
    if (h) h.textContent = e.name;
    replaceRoute(subjectHash("campaigner", e.name));
    currentSubjectKey = `campaigner:${e.name}`;
    key = currentSubjectKey;
    setCrumbs(crumbsFor("/subject/campaigner", e.name));
  }
  const kicker = body.querySelector(".kicker");
  if (kicker) kicker.textContent = campaignerKindLabel(e.kind);

  const parties = e.associated_parties || [];
  const span = campaignerSpan(e);
  const count = (e.years || []).length;
  const peak = Number(e.peak) || 0;
  const peakFrom = campaignerPeakSource(e);
  // The kicker above the name already says the AEC category, so the tag line
  // carries what it does not: how far back the returns run, and who the
  // organisation names.
  subjectTag(body).innerHTML = [
    span
      ? `<span class="subject-active"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.8 1.8"/></svg>Returns ${esc(span)}</span>`
      : campaignerKindChip(e.kind),
    parties.length
      ? `<span>names ${parties.map((p) => `${anyPartyDotHTML(p)}${esc(p)}`).join(", ")} on its returns</span>`
      : "",
  ].filter(Boolean).join(" · ");

  box.innerHTML = infoboxHTML([
    ["Register category", esc(campaignerKindLabel(e.kind))],
    // "None" and not "independent": a return with no party on it records an
    // absence on a form, not a political stance.
    ["Party named on the return", parties.length
      ? parties.map((p) => `${anyPartyDotHTML(p)}<a ${entityHrefAttr(subjectHash("party", p))}>${esc(p)}</a>`).join(", ")
      : `<span class="dir-muted">None</span>`],
    e.abn && ["ABN", esc(String(e.abn))],
    // An organisation can change category between returns, and which forms it
    // has lodged over the years is part of the record. "Return" comes off each
    // one: the label above it already says these are returns.
    (e.return_types || []).length
      && ["Return types", esc(e.return_types.map((t) => String(t).replace(/\s+Return$/i, "")).join(", "))],
    span && ["Years covered", `${esc(span)} (${count} ${count === 1 ? "return" : "returns"})`],
    // Same phrase as the index tile, row and sort, so a reader arriving from
    // the list is not handed a second definition of the same number.
    peak && [capFirst(CAMPAIGNER_PEAK_LABEL),
      `<b>${esc(fmtMoney(peak))}</b>${peakFrom ? ` <span class="dir-muted">(${esc(peakFrom.noun)}, ${esc(peakFrom.year)})</span>` : ""}`],
  ], "", [
    actionBtn("ask", askHash(`What has parliament said about ${e.name}?`),
      "Ask what parliament said about them", { primary: true }),
    actionBtn("search", searchHash(`"${e.name}"`, {}), "Search mentions in the record"),
    actionBtn("download", "/graph/campaigners.json", "Download the data"),
  ]);

  const charts = CAMPAIGNER_CHART_ORDER
    .map((i) => campaignerSeries(e, i, CAMPAIGNER_COLUMNS[i][1])).filter(Boolean).join("");
  // Newest return first: a reader coming to a name for the first time wants
  // what it filed last, not what it filed in 1998.
  const yearRows = (e.years || []).slice().reverse().map((r) => {
    const figs = CAMPAIGNER_COLUMNS
      .map(([noun], i) => (r[i + 1] == null ? "" : `${noun} ${fmtMoney(Number(r[i + 1]))}`))
      .filter(Boolean).join(" · ");
    return `<li><b>${esc(fy(r[0] || ""))}</b>
      <span class="result-meta">${esc(figs || "nothing itemised on the return")}</span></li>`;
  }).join("");
  const register = safeUrl(data?.meta?.register_url);
  sections.insertAdjacentHTML("beforeend", `
    <p class="kicker">The money on the returns</p>
    ${charts || `<p class="status" style="margin-top:0.4rem">Every money column on this organisation's returns is blank or nil.</p>`}
    <details class="chat-sources" style="margin-top:1rem">
      <summary>Every year on the return</summary>
      <ul class="subject-list" role="list">${yearRows}</ul>
    </details>
    <p class="fineprint">These are the totals ${esc(e.name)} put on its own annual returns to the AEC. Receipts are
      what it took in and payments what it spent; neither is a donation to or from a party, and a party named on a
      return neither gave nor received this money. A blank column is a line the return left empty, not a nil figure,
      and amounts under the disclosure threshold are never itemised, so every number is a floor.
      Debts are balances owed at 30 June, not new borrowing. The quick fact above counts only what was received or
      spent on politics, so a payments or debts figure on one of these returns can be larger than it.
      Source: AEC Transparency Register, CC BY 4.0.${register
        ? ` <a href="${esc(register)}" rel="noopener" target="_blank">Open the register ↗︎</a>` : ""}</p>`);
  await subjectMentions(e.name, sections, "In parliament");
}

/* --- bills ------------------------------------------------------------------
   Two static files behind every touchpoint (docs/BILLS-CONTRACT.md):
   /bills/index.json is the whole list, small enough to hold in memory and
   search in the page; /bills/<key>.json is one bill's dates, summary,
   divisions, speeches and Acts, fetched only when a reader asks for that bill.

   The lookup rule is the registry's own: full normalised title, numbers and
   bill year intact, no fuzzy fallback. A bill the index does not name is not
   guessed at, and — the rule that outranks every feature here — a failed
   lookup never removes anything the page was already showing. */

let billsIndexPromise = null;
let billsTitleIndex = null;
const billFiles = new Map();
let proceduralTitlesPromise = null;
function loadProceduralTitles() {
  proceduralTitlesPromise ??= fetch('/procedural-division-titles.json', {cache:'no-cache'})
    .then(r => {if (!r.ok) throw new Error('division titles unavailable'); return r.json();});
  proceduralTitlesPromise.catch(() => {proceduralTitlesPromise = null;});
  return proceduralTitlesPromise;
}
// "bill:<key>" or "index": what #bill-body is currently holding.
let billView = null;
let billTextHandle = null;
let billTextGeneration = 0;
function destroyBillText() {
  billTextGeneration++;
  billTextHandle?.destroy(); billTextHandle = null;
}
async function openBillText(bill) {
  const generation = billTextGeneration;
  const slot = $('bill-text-slot');
  try {
    const module = await import('/bill-text.js?v=561654ba97');
    if (generation !== billTextGeneration || billView !== `bill:${bill.key}` || !slot?.isConnected) return;
    const handle = billTextHandle = module.mountBillText(slot, { bill,
      // The error notice under the model's overview of a version, in the shared wording (labels.js).
      machineNotice: uiLabels.machineNoticeText(),
      requestedVersion: new URLSearchParams(location.search).get('text-version'),
      open: location.hash === '#bill-full-text',
      onVersion(id) {
        if (generation !== billTextGeneration) return;
        const url = new URL(location.href); url.searchParams.set('text-version', id);
        history.replaceState(null, '', url.pathname + url.search + url.hash); syncPathMeta();
      },
    });
    await handle.ready;
  } catch {
    if (generation === billTextGeneration && slot?.isConnected) slot.hidden = true;
  }
}

function loadBillsIndex() {
  billsIndexPromise ??= fetch("/bills/index.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => { if (!d) billsIndexPromise = null; return d; });
  return billsIndexPromise;
}
/** The bill fields profiles and speech pages read (key, titles, aliases, jurisdiction, status,
 *  summary flag) from /growth/bill-titles.json (public/bill-titles.js), under half the size of
 *  /bills/index.json. The whole index when it is already loaded, or when the titles file is unreadable. */
let billTitlesPromise = null;
function loadBillTitles() {
  if (billsIndexPromise) return billsIndexPromise;
  billTitlesPromise ??= fetch("/growth/bill-titles.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => (Array.isArray(d?.bills) ? d : loadBillsIndex()))
    .then((d) => { if (!d) billTitlesPromise = null; return d; });
  return billTitlesPromise;
}

/** The bills with divisions, with the fields a party page sorts them by, from
 *  /growth/division-bills.json (public/bill-titles.js), not the 1.8 MB index. The whole
 *  index when it is already loaded, or when the file is unreadable. */
let divisionBillsPromise = null;
function loadDivisionBills() {
  if (billsIndexPromise) return billsIndexPromise;
  divisionBillsPromise ??= fetch("/growth/division-bills.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => (Array.isArray(d?.bills) ? d : loadBillsIndex()))
    .then((d) => { if (!d) divisionBillsPromise = null; return d; });
  return divisionBillsPromise;
}
/** The bill export's date (the index's generated_at) from /growth/bills-date.json
 *  (public/bill-titles.js), not the 1.8 MB index. The index's own date when it is already
 *  loaded, or when the date file is unreadable. */
let billsDatePromise = null;
function loadBillsDate() {
  if (billsIndexPromise) return billsIndexPromise.then((d) => d?.generated_at || "");
  billsDatePromise ??= fetch("/growth/bills-date.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => (typeof d?.generated_at === "string" ? d.generated_at : loadBillsIndex().then((i) => i?.generated_at || "")))
    .then((date) => { if (!date) billsDatePromise = null; return date; });
  return billsDatePromise;
}

/** One bill's full record; null when the projection has no such file (404). Any other
 *  failure rejects and is not kept, so the bill page can say so and a retry fetches again. */
function fetchBill(key) {
  if (!billFiles.has(key)) {
    const request = Promise.all([
      fetch(`/bills/${encodeURIComponent(key)}.json`, { cache: "no-cache" })
        .then((r) => { if (r.ok) return r.json(); if (r.status === 404) return null; throw new Error(`bill ${r.status}`); }),
      loadProceduralTitles().catch(() => ({})),
    ]).then(([bill, titles]) => bill && (bill.divisions || []).length ? {...bill, division_titles:titles} : bill);
    request.catch(() => { if (billFiles.get(key) === request) billFiles.delete(key); });
    billFiles.set(key, request);
  }
  return billFiles.get(key);
}
/** The same record for the lists and blocks that read a missing bill and a failed one alike. */
function loadBill(key) {
  return fetchBill(key).catch(() => null);
}

/** Index entries keyed by exact normalised title (and any alias the projection carries). */
async function billTitleIndex() {
  if (billsTitleIndex) return billsTitleIndex;
  const idx = await loadBillTitles();
  const map = new Map();
  for (const b of idx?.bills || []) {
    if (b?.title) map.set(titleKey(b.title), b);
    for (const alias of b?.aliases || []) map.set(titleKey(alias), b);
  }
  billsTitleIndex = map;
  return map;
}

/** The one bill a title names, or null. Exact match only, by design. */
async function billForTitle(title) {
  if (!title) return null;
  const map = await billTitleIndex();
  return map.get(titleKey(title)) || null;
}

const billHash = (key) => hasEntityId(key) ? `/bill/${encodeURIComponent(key)}` : null;

/* The projection writes the registry's own vocabulary: chambers as codes,
   stages and statuses as the register's lowercase tokens, an outcome as the
   division's recorded result. These four turn that into English without
   changing what it says, and pass anything unrecognised through untouched
   rather than dropping a fact the register did record. */
// A stage's house is a chamber code, or a word the record writes out ("Assent").
const billHouse = (code) => chamberLabel(code) || (/^[a-z_]+$/.test(String(code || "")) ? "" : String(code || ""));
const sentenceCase = (s) => {
  const t = String(s || "").replace(/_/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "";
};
/** A stage as the register wrote it; a parsed-out compound title is clipped, not shown whole. */
function billStage(stage) {
  const t = sentenceCase(stage);
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
}
/* A division's question is the record's, but TheyVoteForYou writes its
   editorial notes in Markdown, so a raw question can arrive as
   "…available [here](https://…)" or "_[For privatising…]_". The link text is
   what the note says; the URL and the emphasis marks are formatting for a
   page this is not. Nothing is dropped but punctuation. */
function billQuestion(text) {
  return divisionMarkdown.divisionPlain(text);
}

/** 41st, 42nd, 43rd, 44th — a parliament is a number a reader says out loud. */
function ordinal(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return String(n ?? "");
  const rem100 = v % 100, rem10 = v % 10;
  const suffix = rem100 >= 11 && rem100 <= 13 ? "th"
    : rem10 === 1 ? "st" : rem10 === 2 ? "nd" : rem10 === 3 ? "rd" : "th";
  return `${v}${suffix}`;
}
/* One outcome vocabulary across bill, division and party pages: the words the division tables use. */
const BILL_OUTCOMES = { affirmative: "Agreed", negative: "Not agreed" };
const billOutcome = (o) => BILL_OUTCOMES[String(o || "").toLowerCase()] || sentenceCase(o);
/** The short title when the register carries one, else the title itself. */
const billName = (b) => b?.short_title || b?.title || b?.key || "";

/* The register writes a private member's bill's sponsor into the portfolio
   field, in its own notation: "(s) WILKIE, Andrew, MP". That is a person, not
   a department, and printing it as a portfolio invents a department called
   "(s) BANDT, Adam, MP". Read back, it is the sponsor — which is otherwise
   null on every bill in this projection. Anything that does not fit the
   notation is left exactly as the register wrote it. */
/** MCGOWAN → McGowan, O'BRIEN → O'Brien, HANSON-YOUNG → Hanson-Young. */
function titleCaseName(surname) {
  return String(surname || "").toLocaleLowerCase("en-AU")
    .replace(/(^|[\s'’-])(\p{Ll})/gu, (_, sep, c) => sep + c.toLocaleUpperCase("en-AU"))
    .replace(/\bMc(\p{Ll})/gu, (_, c) => `Mc${c.toLocaleUpperCase("en-AU")}`);
}

// The register runs co-sponsors together with no separator at all:
// "(s) PHELPS, Kerryn, MPWILKIE, Andrew, MPBANDT, Adam, MP" is three members.
const BILL_MEMBER = /([\p{Lu}][\p{Lu}'’\- ]*[\p{Lu}]),\s*([^,]+?),\s*(MP|Senator|Sen\.?)(?=\p{Lu}|$)/gu;

function billSponsorFromPortfolio(portfolio) {
  const raw = String(portfolio || "").trim();
  if (!/^\(s\)\s*/i.test(raw)) return null;
  const rest = raw.replace(/^\(s\)\s*/i, "").trim();
  const found = [...rest.matchAll(BILL_MEMBER)]
    .map((m) => ({ name: `${m[2].trim()} ${titleCaseName(m[1])}`, suffix: m[3].trim() }));
  if (found.length) return found;
  // Not the notation this expects: hand back the register's own words untouched.
  return [{ name: rest, suffix: "" }];
}
/** What the portfolio slot should say: nothing when the field is really a sponsor. */
const billPortfolio = (b) => (billSponsorFromPortfolio(b?.portfolio) ? "" : String(b?.portfolio || ""));
/** "Kerryn Phelps MP", or "Andrew Wilkie MP and 2 others" — the rest are on the bill page. */
function billMembersLabel(members, max = 1) {
  if (!members?.length) return "";
  const head = members.slice(0, max)
    .map((m) => `${m.name}${m.suffix ? ` ${m.suffix}` : ""}`).join(", ");
  const more = members.length - Math.min(max, members.length);
  return more > 0 ? `${head} and ${more} other${more === 1 ? "" : "s"}` : head;
}

/** A bill's status as a StatusLabel tone: passed is done, before parliament is
 *  active, an exposure draft is a draft, and lapsed and the rest have ended. */
function billStatusTone(status) {
  const s = String(status || "").toLowerCase();
  if (/exposure/.test(s)) return "draft";
  if (/passed|assent/.test(s)) return "done";
  if (/before|introduced|current/.test(s)) return "active";
  return "ended";
}
/** A division's outcome as a StatusLabel: agreed is done, not agreed has ended. */
function billOutcomeLabelHTML(outcome) {
  const word = billOutcome(outcome) || "Outcome not recorded";
  return statusLabelHTML(word, String(outcome || "").toLowerCase() === "affirmative" ? "done" : "ended");
}

/** The status word a reader meets: a dead bill's exact ending when the export
 *  names one ("Removed from the Notice Paper", `ended_label`), else the status. */
const billStatusWord = (b) => String(b?.ended_label || "").trim() || sentenceCase(b?.status);

/** "Passed, as at 12 Feb 2022" — the status is never shown undated. */
function billStatusLine(b) {
  const status = billStatusWord(b) || "Status not recorded";
  const as = b?.status_as_of ? `, status as at ${fmtDate(b.status_as_of)}` : "";
  return `${status}${as}`;
}

const BILL_SOURCE_NAMES = {
  billhome: "Bill home", text: "Bill text", em: "Explanatory memorandum",
  exposure_draft: "Exposure draft", consultation: "Consultation page",
  em_revised: "Revised explanatory memorandum", em_supp: "Supplementary explanatory memorandum",
  digest: "Bills Digest", speech: "Second reading speech", frl_act: "The Act on the Federal Register",
};

function billSourcesHTML(sources) {
  const links = (sources || []).map((s) => {
    const url = safeUrl(s?.url);
    if (!url) return "";
    const name = BILL_SOURCE_NAMES[s.kind] || s.kind || "Source";
    return `<a href="${esc(url)}" rel="noopener" target="_blank">${esc(name)} ↗︎</a>`;
  }).filter(Boolean);
  return links.length ? links.join(" · ") : "";
}
/** The licence the register's documents carry, as the source sheet's last line. */
function billLicence(bill) {
  const licence = (bill?.sources || []).find((s) => s.kind === "billhome")?.licence;
  return licence ? `Parliament of Australia documents, ${esc(licence)}.` : "";
}
/** The bill's official sources as a source sheet's originals. */
const billOriginals = (sources) => (sources || []).filter((s) => safeUrl(s?.url))
  .map((s) => ({ label: BILL_SOURCE_NAMES[s.kind] || s.kind || "Source", href: s.url }));

/** The head of every bill list row: the name, then what it is and where it got to. */
function billRowHTML(b) {
  const year = String(b.introduced || "").slice(0, 4);
  // A private member's bill: the sponsor, with a count of the co-sponsors the
  // bill page names (bills-006/007). Older files carry them in the portfolio.
  const members = billSponsorFromPortfolio(b.portfolio);
  const others = Math.max(0, Number(b.sponsor_count || 1) - 1);
  const sponsorLabel = members ? billMembersLabel(members)
    : b.sponsor && !b.portfolio
      ? `${billSponsorName(b.sponsor)}${others ? ` and ${others} other${others === 1 ? "" : "s"}` : ""}` : "";
  const figures = [
    // The index counts the register's division records. Each is one division of
    // the house (they are keyed by chamber, day and division number), and the
    // bill page shows every one, so this count matches the bill page's table.
    Number(b.divisions) ? `${b.divisions} division record${b.divisions === 1 ? "" : "s"}` : "",
    Number(b.speeches) ? `${b.speeches} speech${b.speeches === 1 ? "" : "es"}` : "",
    Number(b.acts) ? "became law" : "",
  ].filter(Boolean);
  return `<li>
    <a class="source-title bill-row-title" ${entityHrefAttr(billHash(b.key))}>${esc(billName(b))}</a>
    <span class="result-meta bill-row-meta">${[
      b.status ? statusLabelHTML(billStatusWord(b), billStatusTone(b.status)) : "",
      year ? esc(year) : "",
      b.sponsor_party ? partyChipHTML(billParty(b.sponsor_party)) : "",
      sponsorLabel ? esc(sponsorLabel) : esc(billPortfolio(b)),
    ].filter(Boolean).join("&nbsp;· ")}</span>
    ${b.short_title && b.short_title !== b.title ? `<p class="bill-row-long">${esc(b.title)}</p>` : ""}
    ${figures.length ? `<p class="bill-row-figures">${figures.join(" · ")}</p>` : ""}
  </li>`;
}

const BILLS_FINEPRINT =
  `Bills, their dates and their divisions come from the parliamentary record; each bill page links the
   official source it was read from. Each machine-written summary identifies its source, such as the bill text, an
   explanatory memorandum or a Bills Digest. Check the original for the parliamentary record. A bill missing from
   this list is not evidence it does not exist: the register is still being built. Each division record
   counted here is one division of the house, and the bill's page shows every one of them.`;

/** /bills — the whole list, searchable by name, filtered by parliament, status and year. */
/** APH writes a sponsor as "SMITH, Sen Dean" or "BURKE, the Hon Tony, MP"; readers want "Dean Smith". */
function billSponsorName(raw) {
  const s = String(raw || "").replace(/&#39;/g, "'").replace(/&#34;|&quot;/g, '"').trim();
  const m = s.match(/^([A-Za-z][A-Za-z'\- ]+),\s*(.+)$/); // the surname is upper case, bar the Mc and Mac prefixes
  if (!m) return s;
  const surname = m[1].toLowerCase().replace(/(^|[\s'\-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
    .replace(/^Mc([a-z])/, (_, c) => "Mc" + c.toUpperCase());
  const given = m[2].replace(/\b(the Hon|Hon|Sen|Senator|Dr|Mr|Mrs|Ms|Miss|MP|AM|AO|OAM|QC|SC)\b\.?/g, "").replace(/[,\s]+/g, " ").trim();
  return given ? `${given} ${surname}` : surname;
}
/** The registry's party strings, in the form the party chip and the party pages know. */
function billPartyName(raw) {
  const s = String(raw || "").replace(/&#39;/g, "'").replace(/&#34;|&quot;/g, "").trim();
  const k = s.toLowerCase();
  if (!k || /independent/.test(k)) return k ? "Independent" : "";
  if (/liberal national party/.test(k)) return "LNP";
  if (/country liberal/.test(k)) return "Country Liberal Party";
  if (/liberal democrat/.test(k)) return "Liberal Democrats";
  if (/^liberal|liberal party/.test(k)) return "Liberal";
  if (/labor|^alp$/.test(k)) return "Labor";
  if (/national/.test(k)) return "Nationals";
  if (/green/.test(k)) return "Greens";
  if (/one nation/.test(k)) return "One Nation";
  if (/centre alliance|nick xenophon/.test(k)) return "Centre Alliance";
  if (/katter/.test(k)) return "Katter's Australian Party";
  if (/united australia|palmer/.test(k)) return "United Australia Party";
  if (/lambie/.test(k)) return "JLN";
  if (/family first/.test(k)) return "Family First";
  if (/democrats/.test(k)) return "Australian Democrats";
  return s;
}

async function openBillsIndex(params, manageFocus) {
  if (billView === "index") {
    activeDirectory?.setParams(params);
    if (manageFocus) $("subject-title")?.focus();
    return;
  }
  destroyBillText();
  billView = "index";
  const body = $("bill-body");
  body.innerHTML = `
    <div class="subject-head">
      <h1 id="subject-title" tabindex="-1">Bills</h1>
      <p class="subject-tag"><span id="bill-loader" class="subject-loader"></span></p>
    </div>`;
  if (manageFocus) $("subject-title")?.focus();
  showPageLoader("bill-loader", "Opening the bill list.");
  await growthModulesReady;
  if (billView !== "index") return;
  const idx = await loadBillsIndex();
  if (billView !== "index") return;
  clearPageLoader("bill-loader");
  if (!idx?.bills?.length) {
    subjectTag(body).innerHTML =
      `<span>The bill list could not be loaded. The record's speeches, divisions and people are unaffected.</span>`;
    return;
  }
  const items = idx.bills.slice();
  for (const b of items) {
    b._year = String(b.introduced || "").slice(0, 4);
    b._sortName = foldText(billName(b));
  }
  const years = [...new Set(items.map((b) => b._year).filter(Boolean))].sort().reverse();
  const statuses = [...new Set(items.map((b) => b.status).filter(Boolean))].sort();
  const parliaments = [...new Set(items.map((b) => b.parliament).filter((p) => p != null))]
    .sort((a, b) => b - a);
  const countBy = (get, value) => items.filter((b) => get(b) === value).length;

  renderDirectory({
    kind: "bill", mount: "bill-body", params,
    title: "Bills",
    lede: "Bills from the federal record, each with its dates, its divisions and what was said about it.",
    source: "Parliament of Australia", updated: idx.generated_at || "",
    items,
    name: billName,
    text: (b) => [b.title, b.short_title, b.sponsor, b.portfolio, b.status, b._year].filter(Boolean).join(" "),
    href: (b) => billHash(b.key),
    hint: (b) => sentenceCase(b.status),
    filters: [
      { key: "parliament", label: "Parliament",
        options: parliaments.map((p) => countOpt(String(p), `${ordinal(p)} parliament`, countBy((b) => b.parliament, p))),
        test: (b, v) => String(b.parliament) === v },
      { key: "status", label: "Status",
        options: statuses.map((s) => countOpt(s, sentenceCase(s), countBy((b) => b.status, s))),
        test: (b, v) => b.status === v },
      { key: "year", label: "Year",
        options: years.map((y) => countOpt(y, y, countBy((b) => b._year, y))),
        test: (b, v) => b._year === v },
      { key: "divided", label: "Divided on", check: true, test: (b) => Number(b.divisions) > 0 },
    ],
    sorts: [
      ["newest", "Newest first", (a, b) => String(b.introduced || "").localeCompare(String(a.introduced || ""))],
      ["oldest", "Oldest first", (a, b) => String(a.introduced || "").localeCompare(String(b.introduced || ""))],
      ["title", "By name", byName],
      ["divisions", "Most division records", byNumDesc((b) => Number(b.divisions) || 0)],
    ],
    row: billRowHTML,
    fineprint: BILLS_FINEPRINT,
  });
  const [hubs, helper] = await Promise.all([
    fetch('/hubs/index.json').then(r => r.ok ? r.json() : null).catch(() => null),
    import('/hubs-data.js?v=20261226'),
  ]);
  if (billView === 'index' && hubs && !body.querySelector('[data-sitting-week]')) {
    const entry = document.createElement('p');
    const link = document.createElement('a');
    link.dataset.sittingWeek = '';
    const week = helper.sittingWeekLink(hubs.weeks, helper.sydneyDay());
    link.href = week.href;
    link.textContent = week.label;
    entry.append(link);
    body.querySelector('.subject-head')?.append(entry);
  }
}

/* The timeline. A bill's dates sit inside months, not decades, so the ruler is
   drawn to the bill's own span rather than the record's: a hairline with one
   notch per recorded stage, the two ends named, and the dates themselves read
   as a list underneath. The ruler shows the shape of the passage; the list is
   what a reader actually reads. */
function billRulerHTML(dates) {
  const points = dates.map((d) => Date.parse(`${String(d.date).slice(0, 10)}T00:00:00Z`))
    .filter(Number.isFinite);
  if (points.length < 2) return "";
  const first = Math.min(...points), last = Math.max(...points);
  const span = last - first || 1;
  // Percentages of the ruler's width, not a viewBox: the ruler takes the
  // section's width and its dates keep their 11px at every width.
  const x = (t) => `${(1 + ((t - first) / span) * 98).toFixed(2)}%`;
  const ticks = points.map((t) =>
    `<line class="bill-ruler-tick" x1="${x(t)}" x2="${x(t)}" y1="10" y2="30"/>`).join("");
  const day = (t) => esc(fmtDate(new Date(t).toISOString().slice(0, 10)));
  const label = (t, anchor) =>
    `<text class="bill-ruler-label" x="${x(t)}" y="45" text-anchor="${anchor}">${day(t)}</text>`;
  // A bill whose every stage fell on one day has no span: both ends land on the
  // left edge, and the end label, anchored to finish there, ran off the ruler and
  // left its last digit printed over the first label (":617 Sep 2026"). One day
  // is one notch with one date.
  const oneDay = last === first;
  return `<svg class="bill-ruler" width="100%" height="52" role="img"
    aria-label="The recorded stages of this bill, ${oneDay ? `all on ${day(first)}` : `from ${day(first)} to ${day(last)}`}">
    <line class="bill-ruler-axis" x1="1%" x2="99%" y1="30" y2="30"/>
    ${ticks}${label(first, "start")}${oneDay ? "" : label(last, "end")}
  </svg>`;
}

/* The register records a stage on every day it was before the house, so a
   second reading debated across seven sitting days arrives as seven rows. Set
   one under another they read as seven second readings — the same mistake the
   duplicated divisions made, the source's bookkeeping printed as parliament's
   actions. A run of one stage in one chamber is one entry carrying its span.
   The ruler above still draws every recorded date as its own tick, so nothing
   is hidden: the density moves to where density belongs. */
function billStageRuns(dates) {
  const runs = [];
  for (const d of dates) {
    // The register's own words where the export kept them (bills-005), and a
    // defeated question said to be one (bills-004).
    let stage = billStage(d.event_raw || d.stage) || "Stage not named";
    // The register's "negatived" is the site's "not agreed" (one outcome vocabulary).
    stage = stage.replace(/\bnegatived\b/gi, (w) => w[0] === "N" ? "Not agreed" : "not agreed");
    if (d.negatived && !/not agreed/i.test(stage)) stage += " (not agreed)";
    const house = billHouse(d.house);
    const last = runs[runs.length - 1];
    if (last && last.stage === stage && last.house === house) {
      // The same stage recorded twice on one day is one day, not two.
      if (!last.dates.some((x) => x.date === d.date)) last.dates.push(d);
      continue;
    }
    runs.push({ stage, house, dates: [d] });
  }
  return runs;
}

/* A span in a column six characters wide breaks wherever it runs out, so
   "25 Nov 2009 – 1 Dec 2009" came apart as "25 Nov 2009 –" and "1 Dec 2009"
   with the dash orphaned. The two dates take a line each, the second saying
   what it is, and the row reads the same at every width. */
function billDateSpanHTML(dates) {
  const first = dates[0]?.date, last = dates[dates.length - 1]?.date;
  if (!last || first === last) return esc(fmtDate(first));
  return `${esc(fmtDate(first))}<span class="bill-date-to">to ${esc(fmtDate(last))}</span>`;
}

/* The register's notes that hold for every bill page: where the bills, dates
   and divisions come from, and what a missing bill does not mean. They were the
   page's closing paragraph; they are now the notes behind How it moved's source
   line, the block that is the register's own record. */
const BILL_REGISTER_NOTE =
  `Bills, their dates and their divisions come from the parliamentary record. A bill missing from the
   list is not evidence it does not exist: the register is still being built.`;

function billTimelineHTML(bill) {
  const dates = (bill.key_dates || []).filter((d) => d?.date)
    .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sponsorMissing = !bill.sponsor && !billSponsorFromPortfolio(bill.portfolio) && bill.status !== "exposure_draft";
  const home = billOriginals((bill.sources || []).filter((s) => s.kind === "billhome"));
  const source = (folded) => sourceLineHTML({
    updated: bill.exportedAt || "", source: "Parliament of Australia",
    originals: home,
    notes: [
      folded ? `The register records a stage on each day it was before the house. These ${
        folded.runs} entries carry ${folded.dates} such dates: a stage that ran across sitting days is one
        entry with its span. Every date is a tick on the ruler.` : "",
      sponsorMissing ? "The register records no sponsor for this bill." : "",
      BILL_REGISTER_NOTE,
    ],
    licence: billLicence(bill),
  });
  if (!dates.length) {
    return `<section class="ui-section bill-section" data-accent="bills"><h2 class="ui-section-title">How it moved</h2>
      <p class="ui-empty">No dates recorded.</p>${source(null)}</section>`;
  }
  const runs = billStageRuns(dates);
  const folded = dates.length - runs.length;
  const rows = runs.map((run) => {
    // The bill home is the sheet's original: a stage that only leads there is
    // plain text, and a stage with a page of its own is a link without a "↗".
    const url = safeUrl(run.dates[0].url);
    const own = url && !home.some((o) => o.href === url);
    // "Royal assent · Assent": with no chamber to name, the register writes the
    // stage into the house field, and the row says the same word twice.
    const house = run.house && !run.stage.toLowerCase().includes(run.house.toLowerCase())
      ? run.house : "";
    const days = run.dates.length;
    return `<li class="bill-date">
      <span class="bill-date-when">${billDateSpanHTML(run.dates)}</span>
      <span class="bill-date-what">${own
        ? `<a href="${esc(url)}" rel="noopener" target="_blank">${esc(run.stage)}</a>` : esc(run.stage)}${
        house ? `<span class="bill-date-house">${esc(house)}</span>` : ""}${
        days > 1 ? `<span class="bill-date-days">on ${days} recorded days</span>` : ""}</span>
    </li>`;
  }).join("");
  const list = `<ol class="ui-list bill-dates" role="list">${rows}</ol>`;
  // The ruler carries the shape; the stages sit behind one disclosure, links kept inside.
  const stages = runs.length > 3
    ? `<details class="ui-disclosure bill-stages"><summary>All ${runs.length} stages</summary><div class="ui-disclosure-body">${list}</div></details>`
    : list;
  return `<section class="ui-section bill-section" data-accent="bills">
    <h2 class="ui-section-title">How it moved</h2>
    ${billRulerHTML(dates)}
    ${stages}
    ${source(folded ? { runs: runs.length, dates: dates.length } : null)}
  </section>`;
}

/* A division's party split, drawn as one pair of bars per party: ayes above,
   noes below, both measured against the largest party in that division so the
   party sizes read as well as the split inside each one. Party colour is a dot
   and a name, never a bar — the bar says aye or no, nothing else. */
/* The three largest parties are drawn (concept 3): they decide almost every
   division, and three pairs of bars read at a glance. The rest of the parties
   wait behind the division's one disclosure with the question, named in full,
   so nothing disappears; only the bars a reader cannot take in anyway. */
const BILL_SPLIT_DRAWN = 3;
/* What the two bars in a party's pair are: one key per block, above the list.
   The figures beside each party say the same to a screen reader. */
const BILL_SPLIT_LEGEND = `<p class="ui-legend bill-legend" aria-hidden="true"><span><i class="bill-key-aye"></i>Ayes</span><span><i class="bill-key-no"></i>Noes</span></p>`;

/** The split's pieces: the drawn rows, the rest as one line, and the clauses
 *  that say what the attribution rests on. */
function billSplitParts(division) {
  const splits = Object.entries(division.party_splits || {})
    .map(([party, v]) => ({ party, ayes: Number(v?.ayes) || 0, noes: Number(v?.noes) || 0 }))
    .filter((s) => s.ayes || s.noes)
    .sort((a, b) => (b.ayes + b.noes) - (a.ayes + a.noes) || a.party.localeCompare(b.party));
  if (!splits.length) return { drawn: `<p class="ui-row-meta bill-split-none">Party split not recorded for this division.</p>`, rest: "", restCount: 0, notes: "" };
  let drawn = splits.slice(0, BILL_SPLIT_DRAWN);
  let folded = splits.slice(drawn.length);
  if (folded.length === 1) { drawn = splits; folded = []; } // one line saved is no saving
  const max = Math.max(...splits.map((s) => Math.max(s.ayes, s.noes)), 1);
  /* Name and figures on one line, the bars beneath them. The grid always said
     so; the source order did not, and the grid places what it is given in the
     order it is given, so "0–22" landed a row below its own bars and directly
     above the next party's name — nearer the party it does not describe. */
  const row = (s) => `
    <li class="bill-split">
      <span class="bill-split-party">${partyDotHTML(s.party)}${esc(billParty(s.party))}</span>
      <span class="bill-split-n">${s.ayes}<span aria-hidden="true">–</span>${s.noes}<span class="visually-hidden"> ayes to noes</span></span>
      <span class="bill-split-bars" aria-hidden="true">
        <span class="ui-bar bill-bar-aye"><i style="width:${((s.ayes / max) * 100).toFixed(1)}%"></i></span>
        <span class="ui-bar bill-bar-no"><i style="width:${((s.noes / max) * 100).toFixed(1)}%"></i></span>
      </span>
    </li>`;
  // What the attribution rests on, as a clause rather than a paragraph:
  // party_coverage counts the votes carried by a party observed on or before
  // the day against those falling back to a member's earliest or current one.
  const named = splits.reduce((a, s) => a + s.ayes + s.noes, 0);
  const total = (Number(division.ayes) || 0) + (Number(division.noes) || 0);
  const cov = division.party_coverage || {};
  const weak = (Number(cov.member) || 0) + (Number(cov.earliest) || 0) + (Number(cov.unknown) || 0);
  const dated = Number(cov.dated) || 0;
  const notes = [
    total && named && named < total ? `${total - named} not placed with a party` : "",
    weak > 0 && dated + weak > 0 ? `${weak} of ${dated + weak} inferred, not observed on the day` : "",
    Number(division.paired) > 0 ? `${division.paired} paired` : "",
  ].filter(Boolean);
  return {
    drawn: `<ul class="bill-splits" role="list">${drawn.map(row).join("")}</ul>`,
    rest: folded.length ? `<ul class="bill-splits bill-splits-rest" role="list">${folded.map(row).join("")}</ul>` : "",
    restCount: folded.length,
    notes: notes.length ? `<p class="bill-split-partial">${esc(notes.join(" · "))}</p>` : "",
  };
}

/** A division's own page in the record: the registry's key is the resource slug without its kind. */
function billDivisionHref(d) {
  const key = String(d?.key || "");
  if (!hasEntityId(key)) return null;
  return `/doc/${encodeURIComponent(key.startsWith("division-") ? key : `division-${key}`)}`;
}

/* A division's question field carries the motion put — but TheyVoteForYou
   writes its editorial notes into the same field, so it can also hold a
   700-character explanation or "This is a duplicate of an earlier division
   available here." Set at heading size in the serif, a note reads as the
   motion the House divided on. The first sentence stands as the heading;
   whatever follows is a note and is set as one. Nothing is dropped. */
/** Prose about a division rather than the motion put: it must not be set as a heading. */
const BILL_DESCRIPTION = /^(this (is|division|motion|amendment)\b|the (majority|motion) )/i;
/** The source's own placeholder where the motion text should be. */
const BILL_PLACEHOLDER = /^(long debate text truncated|text truncated|no text recorded)\.?$/i;

/** Plain words for sentence/length checks and short previews. */
const billFlat = (t) => divisionMarkdown.divisionPlain(t);

/* The source writes a quote straight onto its next bracket — '"the
   guillotine"(Read more' — and leaves a space inside the closing one. Repaired
   before anything is split, and never at "](", which would break a link. */
function billNoteRepair(text) {
  return divisionMarkdown.billNoteRepair(text);
}

/** A note as safe blocks, shared with the server-rendered record. */
function billNoteHTML(text) {
  return divisionMarkdown.renderDivisionMarkdown(text);
}

/* The record writes "<Bill> - <Stage> - <Question>", and 164 of the fixture's
   209 title-prefixed questions carry the division's own stage in that middle
   segment. With the title gone the heading read "Second Reading - Read a
   second time" directly above a meta line reading "Second reading · Senate ·
   4 Dec 2006". The stage is the meta's job; the heading keeps the question. */
function billStripStage(text, stage) {
  return divisionMarkdown.billStripStage(text, stage);
}

function billQuestionParts(division, bill) {
  const raw = billStripStage(
    billStripTitle(billNoteRepair(division?.question), bill), division?.stage);
  const plain = billFlat(raw);
  // "Long debate text truncated." is the source saying it has nothing, not a
  // motion: a row carrying only that placeholder is named by its stage and date.
  if (!plain || BILL_PLACEHOLDER.test(plain)) return { head: "", note: "" };
  if (BILL_DESCRIPTION.test(plain)) return { head: "", note: raw };
  if (plain.length <= 110) return /(^|\n)\s*(?:#{1,3}\s|>\s?|[-*]\s|\d+[.)]\s)/.test(raw)
    ? { head: "", note: raw } : { head: plain, note: "" };
  // The first sentence stands as the heading, measured in words a reader sees
  // rather than in a URL's characters; the rest is the note it is.
  for (const m of raw.matchAll(/[.?!](\s|$)/g)) {
    const head = billFlat(raw.slice(0, m.index + 1));
    if (head.length < 20) continue;
    if (head.length > 160) break;
    return { head, note: raw.slice(m.index + 1).trim() };
  }
  return { head: `${plain.slice(0, 105).trimEnd()}…`, note: raw };
}

/* A division can reach a bill's file more than once. Records of one division
   share its chamber, day and division number (vote-tables.js divisionIdentity)
   and are one row; the one that carries the motion is kept and the section says
   this is happening. Two divisions with the same day, stage and counts are two
   divisions: two amendments can both go 11 to 24 on one day. */
function billDedupeDivisions(divisions, bill) {
  const groups = new Map();
  for (const d of divisions || []) {
    const k = voteTables.divisionIdentity(d) || `row:${groups.size}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  const kept = [];
  let collapsed = 0;
  for (const group of groups.values()) {
    // Prefer a row whose question is the motion; then one that has a question at all.
    const best = group.find((d) => billQuestionParts(d, bill).head)
      || group.find((d) => d.question) || group[0];
    kept.push(best);
    collapsed += group.length - 1;
  }
  kept.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return { divisions: kept, collapsed };
}

/* The record writes its questions as "<Bill> - <Stage> - <Question>", so on a
   party page — where the bill's name is already the row's link — and on the
   bill's own page — where the name is the headline — the leading title spends
   the width saying it twice. It comes off in both places; on the bill page it
   was costing a three-line heading whose first line and a half were the H1. */
function billStripTitle(text, bill) {
  return divisionMarkdown.billStripTitle(text, bill);
}

/** The register's own codes for who is not a party. */
const BILL_PARTY_LABELS = { PRES: "Presiding officer", SPK: "Speaker", "": "Not recorded" };
const billParty = (p) => BILL_PARTY_LABELS[String(p || "").trim()] || billPartyName(p);

/* A division is titled by its recorded stage (D5): the export's `title`, read
   from the stage alone, never from what the presiding officer said. Until the
   nightly has written it, the title is the recorded stage and the date. The
   question's own words open with whoever was speaking (and TheyVoteForYou's
   notes and bill titles say "amendment" of anything), so they never title the
   row, nor guess its kind: they sit behind "The question". The outcome leads
   as a status label, so ayes and noes read at a glance; the question and the
   smaller parties sit behind one disclosure. */
function billDivisionHTML(d, bill) {
  // Keep the dated counts when descriptive text cannot be approved.
  d = {...d, title: d.title, question: d.question,
    party_splits: Object.fromEntries(Object.entries(d.party_splits || {}))};
  const ayes = Number(d.ayes) || 0, noes = Number(d.noes) || 0;
  const target = billDivisionHref(d);
  const recorded = String(d.title || "").trim();
  const { head, note } = billQuestionParts(d, bill);
  const official = safeUrl(d.url);
  const stage = billStage(d.stage);
  const title = recorded || [stage || "Division", d.date ? fmtDate(d.date) : ""].filter(Boolean).join(", ");
  // The fallback title carries the date; a recorded title leaves it to the meta.
  // The row's title opens the division's own page, which links its count; a
  // division without one keeps the count as its only way to the record.
  const meta = [
    billHouse(d.house) ? esc(billHouse(d.house)) : "",
    recorded && d.date ? esc(fmtDate(d.date)) : "",
    official && !target ? `<a class="bill-division-src" href="${esc(official)}" rel="noopener" target="_blank">The count</a>` : "",
  ].filter(Boolean).join(" · ");
  // Keep the source limit with the question inside its disclosure.
  const question = head ? [head, note].filter(Boolean).join(" ") : note;
  const split = billSplitParts(d);
  const more = [
    question ? "The question" : "",
    split.restCount ? `${split.restCount} more ${split.restCount === 1 ? "party" : "parties"}` : "",
  ].filter(Boolean).join(" · ");
  const inside = [
    question ? `<div class="bill-division-note division-markdown">${billNoteHTML(question)}${divisionMarkdown.divisionLimitHTML(d)}</div>` : "",
    split.rest, split.notes,
  ].join("");
  return `<li class="bill-division">
    <p class="bill-division-out">${billOutcomeLabelHTML(d.outcome)}
      <span class="bill-division-count">${ayes.toLocaleString()} ayes, ${noes.toLocaleString()} noes</span></p>
    <p class="ui-row-title bill-division-q">${target ? `<a href="${esc(target)}">${esc(title)}</a>` : esc(title)}</p>
    ${meta ? `<p class="ui-row-meta">${meta}</p>` : ""}
    ${split.drawn}
    ${more ? `<details class="ui-disclosure bill-division-more"><summary>${esc(more)}</summary><div class="ui-disclosure-body">${inside}</div></details>`
      : split.notes}
  </li>`;
}

function billDivisionsHTML(bill) {
  const { divisions: divs, collapsed } = billDedupeDivisions(bill.divisions, bill);
  if (!divs.length) {
    // One line under the heading; why that matters is the sheet's to say.
    const heading = growthModules.noDivisionsHeading(bill);
    const line = heading === "Not yet voted" ? "No formal division recorded. Most questions are decided on the voices."
      : "Most questions are decided on the voices.";
    return `<section class="ui-section bill-section" data-accent="votes" ${growthModules.moduleAttrs("party_votes", "bill", 2)}><h2 class="ui-section-title">${esc(heading)}</h2>
      <p class="ui-empty">${line}</p>${sourceLineHTML({updated: bill.exportedAt || "", source: "Parliamentary division records", notes: [
        "A bill with no division here was not necessarily unopposed. This register does not establish whether a vote on the voices has occurred.",
        "No per-member or per-party vote is available without a formal division."]})}</section>`;
  }
  const rows = voteTables.divisionRows(divs, true, bill.division_titles);
  return `<section class="ui-section bill-section" data-accent="votes" ${growthModules.moduleAttrs("party_votes", "bill", 2)}>
    ${voteTables.billDivisionTablesHTML(divs, bill.division_titles)}
    ${sourceLineHTML({
      updated: bill.exportedAt || "", source: "They Vote For You",
      notes: [
        `Ayes and noes are each division's own totals. Party is each member's recorded affiliation, not a
          reconstruction of who they sat with on the day, and a member the record does not name is counted but
          not attributed. Only formal divisions leave a per-member record.`,
        collapsed ? `The source records some divisions more than once; ${collapsed} repeated record${collapsed === 1 ? "" : "s"}
          of the same division ${collapsed === 1 ? "is" : "are"} shown here once.` : "",
        "A division's title is its recorded stage. Open a division for its count on They Vote For You and the question put, in the record's words.",
        rows.some((r) => r.kind !== "bill" || r.procedural) ? "Votes under limitation of debate and votes on procedure retain their recorded stage. Procedural motions are listed under Procedural votes, including those recorded at another stage. A vote under limitation of debate can be on an amendment or a reading, put when the time set for the debate ran out." : "",
      ],
      licence: "Division records: They Vote For You, OpenAustralia Foundation, ODbL.",
    })}
  </section>`;
}

const BILL_SPEECH_BRIEF_NOTE = "Each brief under a name was written by a model from that speech. It is not part of the record: open the speech to read what was said.";

function billSpeechesHTML(bill) {
  const speeches = (bill.speeches || []).filter(s=>s?.slug)
    .map(s => ({...s, brief: s.brief}));
  // Nothing linked yet: the block is left out (an empty optional block collapses).
  if (!speeches.length) return "";
  // A speech the record leaves unattributed has one fact — its date — so the
  // date is what opens it, rather than nine rows all reading the same absence.
  const rows = speeches.slice(0, 24).map((s) => `<li>
    <p class="ui-row-name"><a ${entityHrefAttr(`/doc/${encodeURIComponent(s.slug)}`)}>${
      isMultiSpeaker(s) ? `${groupAvatarHTML()} ${esc(speakerLabel(s))} · ${esc(titleSubject(s))}` : s.speaker ? esc(s.speaker) : `Speech${s.date ? ` on ${esc(fmtDate(s.date))}` : ", speaker not named"}`}</a></p>
    ${participantLinksHTML(s)}
    <p class="ui-row-meta">${[
      s.party && !isUnattributed(s) ? partyChipHTML(s.party) : "",
      s.state && s.state !== "federal" ? esc(STATE_NAMES[s.state] || s.state) : "",
      s.stage_hint ? esc(billStage(s.stage_hint)) : "",
      s.speaker && s.date ? esc(fmtDate(s.date)) : "",
    ].filter(Boolean).join(" · ")}</p>
    ${s.brief ? `<p class="ui-row-text bill-speech-brief"><span class="visually-hidden">Machine-written brief: </span>${esc(s.brief)}</p>` : ""}
  </li>`).join("");
  const briefs = speeches.filter((s) => s.brief).length;
  // One machine label for the list, at its head (pass 3: one label per list).
  return `<section class="ui-section bill-section">
    <div class="ui-section-head bill-section-head"><h2 class="ui-section-title">What was said</h2>${
      briefs ? machineLabelHTML({ note: BILL_SPEECH_BRIEF_NOTE }) : ""}</div>
    <ul class="ui-list bill-speeches" role="list">${rows}</ul>${briefs ? machineNoticeHTML() : ""}
    ${sourceLineHTML({
      updated: bill.exportedAt || "", source: "Parliamentary Hansard",
      notes: [`Speeches the record attaches to this bill${speeches.length > 24 ? `, the first 24 of ${speeches.length}` : ""}.
        Open a speech to read it in full.`],
    })}
  </section>`;
}

function billActsHTML(bill) {
  const acts = (bill.acts || []).filter((a) => a?.title);
  const passed = /passed|assent/i.test(String(bill.status || ""));
  if (!acts.length) {
    return passed
      ? `<section class="ui-section bill-section"><h2 class="ui-section-title">What became law</h2>
         <p class="ui-empty">No Act recorded for this bill yet.</p></section>`
      : "";
  }
  const rows = acts.map((a) => {
    const url = safeUrl(a.frl_uri);
    return `<li>
      <p class="ui-row-title">${url ? `<a href="${esc(url)}" rel="noopener" target="_blank">${esc(a.title)}</a>` : esc(a.title)}</p>
      <p class="ui-row-meta">${a.assent_date ? `Assented ${esc(fmtDate(a.assent_date))}` : "Assent date not recorded"}</p>
    </li>`;
  }).join("");
  return `<section class="ui-section bill-section">
    <h2 class="ui-section-title">What became law</h2>
    <ul class="ui-list bill-acts" role="list">${rows}</ul>
    ${sourceLineHTML({
      updated: bill.exportedAt || "", source: "Federal Register of Legislation",
      notes: ["The Act as made, linked to its page on the Federal Register of Legislation."],
      licence: "Act text: Federal Register of Legislation, CC BY 4.0.",
    })}
  </section>`;
}

/* In short: the model's summary, its machine label once at the top (the pill
   opens what wrote it, from what), and one source line with the official
   documents it was written from. No card around it (principle 2). */
function billSummaryHTML(bill) {
  const s = growthModules.approvedBillSummary(bill.summary);
  // No summary yet: the block is left out; the record's own blocks follow.
  if (!s) return "";
  // Keep all matching documents together. A version label alone cannot
  // distinguish two supplementary memoranda for the same bill.
  let kind = s.basis;
  if (kind === "em" && s.describes_version === "revised") kind = "em_revised";
  if (kind === "em" && s.describes_version === "supplementary") kind = "em_supp";
  if (kind === "text" && bill.status === "exposure_draft") kind = "exposure_draft";
  const originals = billOriginals([...(bill.sources || [])].sort((a, b) => Number(b.kind === kind) - Number(a.kind === kind)));
  const sentences = (s.sentences || []).filter(Boolean);
  const changes = (s.changes || []).filter(Boolean);
  const attribution = `${s.attribution || "Written by a model from the explanatory memorandum; not the record"}.`;
  const note = `${attribution}${s.describes_version ? ` Describes the bill ${s.describes_version}.` : ""}`;
  const basis = kind === "text" && s.describes_version
    ? `Bill text ${s.describes_version}`
    : BILL_SOURCE_NAMES[kind] || "Summary sources";
  return `<section class="ui-section bill-section bill-summary" data-accent="bills" aria-labelledby="bill-summary-head">
    <div class="ui-section-head bill-section-head">
      <h2 class="ui-section-title" id="bill-summary-head">In short</h2>
      ${machineLabelHTML({ note, notRecord: true })}
    </div>
    <div class="bill-sentences">${sentences.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
    ${changes.length ? `<h3 class="bill-sub">What it changes</h3>
      <ul class="bill-changes">${changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
    ${s.affected ? `<h3 class="bill-sub">Who is affected</h3><p class="bill-affected">${esc(s.affected)}</p>` : ""}
    ${machineNoticeHTML()}
    ${sourceLineHTML({
      // The day the summary was written; the material's own date is in the sheet.
      updated: String(s.generated_at || "").slice(0, 10), dateLabel: "Summary written", source: basis, originals,
      asAt: s.as_of ? `Source material dated ${fmtDate(s.as_of)}.` : "",
      notes: [esc(note)],
      licence: billLicence(bill),
    })}
  </section>`;
}

/** An exposure draft's predecessor bill, and the bill it became once introduced. */
function billRelatedHTML(bill) {
  const lines = [];
  for (const r of bill?.related || []) {
    if (!r?.key || !r?.title) continue;
    const rel = r.relation === "predecessor" ? "Builds on" : sentenceCase(r.relation || "Related");
    lines.push(`${esc(rel)} <a ${entityHrefAttr(`/bill/${encodeURIComponent(r.key)}`)}>${esc(r.title)}</a>${r.note ? ` — ${esc(r.note)}` : ""}`);
  }
  if (bill?.became) lines.push(`Introduced to Parliament as <a ${entityHrefAttr(`/bill/${encodeURIComponent(bill.became)}`)}>this bill</a>.`);
  const c = bill?.consultation;
  if (bill?.status === "exposure_draft") {
    if (safeUrl(c?.url)) {
      const when = c.closes ? ` · Closing date ${esc(fmtDate(c.closes))}` : " · No closing date recorded";
      lines.push(`<a href="${esc(c.url)}" rel="noopener" target="_blank">Consultation details ↗︎</a>${when}`);
    }
    // A matching title is a search lead, not evidence of succession.
    if (!bill.became && bill.title) lines.push(`<a ${entityHrefAttr(directoryHash("bill", { q: bill.title }))}>Search bills by this title</a>`);
  }
  return lines.length ? `<p class="ui-page-meta bill-related">${lines.join("<br>")}</p>` : "";
}

/** /bill/<key> — one bill, whole. */
async function openBill(key, manageFocus) {
  const view = `bill:${key}`;
  if (billView === view) {
    const requestedVersion = new URLSearchParams(location.search).get('text-version');
    billTextHandle?.selectVersion(requestedVersion, { open: Boolean(requestedVersion) || location.hash === '#bill-full-text' });
    if (manageFocus) $("bill-title")?.focus(); return;
  }
  destroyBillText();
  const generation = billTextGeneration;
  billView = view;
  activeDirectory = null;
  const body = $("bill-body");
  body.innerHTML = `
    <div class="subject-head">
      <h1 id="bill-title" tabindex="-1"><span class="visually-hidden">Opening the bill</span><span class="answer-skeleton subject-skel title-skel" aria-hidden="true"><i></i></span></h1>
      <p class="subject-tag"><span id="bill-loader" class="subject-loader"></span></p>
    </div>${skelHTML('section-skel', [100, 92, 78])}`;
  if (manageFocus) $("bill-title")?.focus();
  showPageLoader("bill-loader", "Opening the bill.");
  // The bills export's date dates every block it supplies (principle 4). The
  // index carries it; the release build copies it to a small file (loadBillsDate),
  // fetched alongside the bill itself.
  // The ask block's privacy file is keyed by the bill, so it is read with it, not after it.
  await Promise.all([growthModulesReady,voteTablesReady,nextStepsReady]);
  if (generation !== billTextGeneration) return;
  let bill, billsDate;
  try {
    [bill, billsDate] = await Promise.all([fetchBill(key),loadBillsDate().catch(()=>"")]);
  } catch {
    if (billView !== view || generation !== billTextGeneration) return;
    clearPageLoader("bill-loader");
    // A failed request is not a missing bill: say so, and let the link open it again.
    billView = null;
    body.innerHTML = `
      <div class="subject-head">
        <h1 id="bill-title" tabindex="-1">Bill</h1>
        <p class="subject-tag" role="alert"><span>This bill could not load just now. <a href="${esc(location.pathname + location.search)}">Try again</a></span></p>
      </div>`;
    if (manageFocus) $("bill-title")?.focus();
    return;
  }
  if (billView !== view || generation !== billTextGeneration) return;
  clearPageLoader("bill-loader");
  if (!bill) {
    // The register names no bill here: the not-found block, never the raw key.
    await showNotFound(body, "bill", key, { headingId: "bill-title", manageFocus, crumbs: crumbsFor("/bills", "Not found"),
      isActive: () => billView === view && generation === billTextGeneration });
    return;
  }
  bill.exportedAt = billsDate || "";
  if (billView !== view || generation !== billTextGeneration) return;
  const title = bill.title || bill.short_title || key;
  // Landed here from outside: keep the Worker's search title (see BOOT_META).
  // Otherwise the same rule as seo-titles.ts billTitle(): the full official
  // name, never cut, with the masthead only when both fit in 70 characters.
  const fullName = String(billName(bill) || "").replace(/\s+/g, " ").trim();
  document.title = bootTitleHere() || (`${fullName} · OPAX`.length <= 70 ? `${fullName} · OPAX` : fullName);
  setCrumbs(crumbsFor("/bills", billName(bill)));
  const members = billSponsorFromPortfolio(bill.portfolio);
  // Each co-sponsor is a person with an entry of their own, so each is a link.
  // The export lists every sponsor in the register's order (bills-006); the
  // first is `sponsor`, linked once its roster row is known.
  const coSponsors = (bill.sponsors || []).slice(1).map((s) => billSponsorName(s.name)).filter(Boolean);
  const sponsorLinks = bill.sponsor
    ? [`<span data-sponsor="${esc(billSponsorName(bill.sponsor))}">${esc(billSponsorName(bill.sponsor))}</span>`,
      ...coSponsors.map((name) => `<a ${entityHrefAttr(subjectHash("person", name))}>${esc(name)}</a>`)]
    : (members || []).map((m) => `<a data-sponsor="${esc(m.name)}" ${entityHrefAttr(subjectHash("person", m.name))}>${esc(m.name)}</a>${
      m.suffix ? ` ${esc(m.suffix)}` : ""}`);
  const draft = bill.status === "exposure_draft";
  const house = billHouse(bill.originating_house);
  // One meta line: when and where it began and who brought it. "Sponsor not
  // recorded" is not drawn as a party; it is said once, in How it moved's sheet.
  const began = [
    bill.introduced ? `${draft ? "Released for consultation" : "Introduced"} ${esc(fmtDate(bill.introduced))}` : draft ? "Government exposure draft" : "",
    sponsorLinks.length ? `by ${sponsorLinks.slice(0, 3).join(", ")}${sponsorLinks.length > 3 ? ` and ${sponsorLinks.length - 3} others` : ""}` : "",
    house && !draft ? `in the ${esc(house)}` : "",
  ].filter(Boolean).join(" ");
  const metaBits = [
    began,
    billParty(bill.sponsor_party) && billParty(bill.sponsor_party) !== "Not recorded" ? partyChipHTML(billParty(bill.sponsor_party)) : "",
    billPortfolio(bill) ? esc(billPortfolio(bill)) : "",
  ].filter(Boolean);
  const billhome = safeUrl((bill.sources || []).find((s) => s.kind === "billhome")?.url);
  const statusWord = billStatusWord(bill) || "Status not recorded";
  // Two drawn actions (principle 5): Ask, and ⋯ for the rest. The foot's
  // repeat of the same three buttons is gone.
  const actions = `<div class="page-actions bill-actions">
      ${moreMenuHTML([
        { href: searchHash(`"${title}"`, {}), label: "Search the record for this bill" },
        billhome && { href: billhome, label: "Official bill home" },
        { href: "/bills", label: "All bills" },
      ], "More for this bill")}
    </div>`;
  body.innerHTML = `
    <div class="ui-page-head bill-head">
      <p class="bill-status">${statusLabelHTML(statusWord, billStatusTone(bill.status))}${
        bill.status_as_of ? `<span class="bill-status-as">Status as at ${esc(fmtDate(bill.status_as_of))}</span>` : ""}</p>
      <h1 id="bill-title" class="bill-title" tabindex="-1">${esc(title)}</h1>
      ${bill.short_title && bill.short_title !== title
        ? `<p class="ui-page-meta bill-short">Known as the ${esc(bill.short_title)}</p>` : ""}
      ${metaBits.length ? `<p class="ui-page-meta bill-tag">${metaBits.join(" · ")}</p>` : ""}
      ${billRelatedHTML(bill)}
      ${actions}
    </div>
    ${billSummaryHTML(bill)}
    <div id="bill-text-slot"><div class="answer-skeleton bill-text-skeleton" aria-hidden="true"><i style="width:65%"></i><i style="width:95%"></i><i style="width:78%"></i></div><p class="visually-hidden" role="status">Checking published bill text</p></div>
    ${growthModules.askBlockHTML({bill, pageType: "bill", questions: growthModules.billQuestions(bill,[]),})}
    ${nextSteps?.nextStepsHTML(nextSteps.billNextSteps(bill, {
      divisions: voteTables.divisionRows(bill.divisions || [], true).filter((d) => !d.procedural),
      sponsor: !bill.sponsor && members?.length === 1 ? { name: members[0].name, href: subjectHash("person", members[0].name) || "" } : null,
    }), { pageType: "bill", id: "bill-next" }) || ""}
    ${billTimelineHTML(bill)}
    ${billDivisionsHTML(bill)}
    ${billSpeechesHTML(bill)}
    ${billActsHTML(bill)}
    <div id="bill-sponsor-others"></div>
    ${growthModules.correctionHTML()}`;
  wireGrowthAsk(body);
  renderOtherSponsorBills(bill, body, view, generation);
  linkBillSponsors(body, bill);
  openBillText(bill);
  if (manageFocus) $("bill-title")?.focus();
  voteTables.mountVoteTables(body);
}

function renderOtherSponsorBills(bill, body, view, generation) {
  const slot = body.querySelector("#bill-sponsor-others");
  if (!slot) return;
  if (!bill.sponsor) { slot.remove(); return; }
  slot.innerHTML = `<section class="ui-section bill-section growth-records" ${growthModules.moduleAttrs("sponsor_bills", "bill", 3)}>
    <h2 class="ui-section-title">Other bills from this sponsor</h2><p class="ui-status-line" role="status">Opening the sponsor’s records…</p></section>`;
  const load = async () => {
    const summary = await loadSponsorSummary(bill);
    if (billView !== view || generation !== billTextGeneration || !slot.isConnected) return;
    const rows = (summary?.bills || []).filter(b=>b.key!==bill.key && b.jurisdiction===bill.jurisdiction).slice(0,5);
    if (!summary?.person || !rows.length) { slot.remove(); return; }
    slot.innerHTML = `<section class="ui-section bill-section growth-records" data-records-ready="true" ${growthModules.moduleAttrs("sponsor_bills", "bill", 3)}>
      <h2 class="ui-section-title">Other bills from this sponsor</h2>
      <ul class="ui-list bill-sponsor-list" role="list">${rows.map(b => `<li><p class="ui-row-title"><a href="${esc(billHash(b.key))}">${esc(billName(b))}</a></p><p class="ui-row-meta">${esc(fmtDate(b.introduced))} · ${esc(billStatusWord(b))}</p></li>`).join("")}</ul>
      ${sourceLineHTML({source: "Parliamentary bill register", updated: summary.generated || "", notes: ["Bills in the same jurisdiction, matched to the same roster person using the sponsor identity rules."]})}
    </section>`;
  };
  if (typeof IntersectionObserver === "undefined") { load(); return; }
  const observer = new IntersectionObserver(entries=>{
    if (entries.some(e=>e.isIntersecting)) { observer.disconnect(); load(); }
  }, {rootMargin: "200px"});
  observer.observe(slot);
  const cleanup = () => { if (!slot.isConnected) { observer.disconnect(); removeEventListener("opax:route",cleanup); } };
  addEventListener("opax:route",cleanup);
}

/* --- bills on the person page ----------------------------------------------
   renderPersonVotes has already drawn the voting record by the time the index
   arrives. This walks the rows it drew and, only where a bill name is an exact
   match, turns the row into a disclosure: three sentences and a way to the
   bill page, or — with no summary written — the bill's dated status instead.
   A row that matches nothing is left exactly as it was, a search of the record,
   which is what makes a missing or broken index harmless here. */
async function decoratePersonVoteBills(slot) {
  const rows = [...slot.querySelectorAll("[data-bill-name]")];
  if (!rows.length) return;
  let map;
  try { map = await billTitleIndex(); } catch { return; }
  if (!map?.size || !slot.isConnected) return;
  for (const row of rows) {
    const entry = map.get(titleKey(row.dataset.billName));
    if (!entry || row.dataset.billJur && entry.jurisdiction !== row.dataset.billJur) continue;
    const meta = row.querySelector(".result-meta")?.innerHTML || "";
    const id = `bill-peek-${entry.key}-${Math.random().toString(36).slice(2, 7)}`;
    const voteMeta = meta;
    row.innerHTML = `<a class="source-title" href="${esc(billHash(entry.key))}">${esc(billName(entry))}</a><span class="result-meta">${voteMeta}</span>
      <details class="bill-peek" data-bill-key="${esc(entry.key)}">
        <summary class="bill-peek-summary" aria-describedby="${esc(id)}">
          <span class="bill-peek-name">Read the summary and status</span>
        </summary>
        <div class="bill-peek-body" id="${esc(id)}">
          <p class="status bill-peek-status">Opening the summary…</p>
        </div>
      </details>`;
    const details = row.querySelector("details");
    details.addEventListener("toggle", () => {
      if (!details.open || details.dataset.filled) return;
      details.dataset.filled = "1";
      fillBillPeek(details, entry);
    }, { once: false });
  }
}

async function fillBillPeek(details, entry) {
  const box = details.querySelector(".bill-peek-body");
  const foot = `<p class="bill-peek-link"><a class="ui-button" ${entityHrefAttr(billHash(entry.key))}>${
    iconSvg("entry")}<span>Bill page</span></a></p>`;
  // No summary written: the dated status is the honest thing to show instead.
  if (!entry.has_summary) {
    box.innerHTML = `<p class="bill-peek-line">${esc(billStatusLine(entry))}. No summary yet.</p>${foot}`;
    return;
  }
  const bill = await loadBill(entry.key);
  if (!box.isConnected) return;
  if (!box.isConnected) return;
  const summary = growthModules.approvedBillSummary(bill?.summary);
  const sentences = summary?.sentences || [];
  if (!sentences.length) {
    box.innerHTML = `<p class="bill-peek-line">${esc(billStatusLine(entry))}. No summary yet.</p>${foot}`;
    return;
  }
  box.innerHTML = `
    <div class="bill-peek-head">${machineLabelHTML({ notRecord: true, note: `${summary.attribution
      || "Written by a model from the explanatory memorandum; not the record"}.` })}</div>
    ${growthModules.summaryWrittenHTML(summary)}
    <div class="bill-sentences">${sentences.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
    ${machineNoticeHTML()}
    <p class="fineprint">${esc(billStatusLine(entry))}.</p>
    ${foot}`;
}

/* --- bills on the party page ------------------------------------------------
   The party's own side of every bill division the projection holds. The index
   names which bills carry divisions but not what the splits were, so the bill
   files are read — newest first and capped, because this is a page, not a
   report. The cap is stated in the note rather than hidden. */
const PARTY_BILLS_SCAN = 96;   // most candidates ever asked for
const PARTY_BILLS_ENOUGH = 32; // stop as soon as this many bill files have arrived
const PARTY_BILLS_SHOW = 10;

async function renderPartyBillDivisions(label, sections, key) {
  // The section takes its place in the column before anything is fetched:
  // where a reader finds it should not depend on how fast a file returns.
  const slot = document.createElement("section");
  slot.className = "party-bills";
  slot.id = "party-bills";
  slot.dataset.accent = "votes";
  slot.innerHTML = `<h2 class="subject-section-title">Votes on bills</h2>
    <p class="status">Reading the divisions…</p>`;
  sections.appendChild(slot);
  await voteTablesReady;
  if (currentSubjectKey !== key || !slot.isConnected) return;
  const idx = await loadDivisionBills();
  if (currentSubjectKey !== key || !slot.isConnected) return;
  if (!idx?.bills?.length) { slot.remove(); return; }
  const candidates = idx.bills.filter((b) => Number(b.divisions) > 0)
    .sort((a, b) => String(b.status_as_of || b.introduced || "").localeCompare(
      String(a.status_as_of || a.introduced || ""))).slice(0, PARTY_BILLS_SCAN);
  if (!candidates.length) { slot.remove(); return; }
  // Read in small batches and stop as soon as enough bills have answered: a
  // register entry need not have a file yet, and a page should not keep asking.
  const files = [];
  for (let i = 0; i < candidates.length && files.length < PARTY_BILLS_ENOUGH; i += 8) {
    const batch = await Promise.all(candidates.slice(i, i + 8).map((b) => loadBill(b.key)));
    if (currentSubjectKey !== key || !slot.isConnected) return;
    files.push(...batch.filter(Boolean));
  }
  const rows = [];
  for (const bill of files) {
    // Same collapse as the bill page: a division the source recorded twice is
    // one division, and listing it twice here would count it twice.
    for (const d of billDedupeDivisions(bill.divisions, bill).divisions) {
      const hit = Object.entries(d.party_splits || {})
        .find(([party]) => samePartyLabel(party, label));
      if (!hit) continue;
      const [party, split] = hit;
      const ayes = Number(split?.ayes) || 0, noes = Number(split?.noes) || 0;
      if (!ayes && !noes) continue;
      rows.push({ bill, d, ayes, noes, party });
    }
  }
  if (!rows.length) { slot.remove(); return; }
  const partyPage = await loadPartyPage().catch(() => null);
  if (currentSubjectKey !== key || !slot.isConnected) return;
  rows.sort((a, b) => String(b.d.date || "").localeCompare(String(a.d.date || "")));
  const max = Math.max(...rows.map((r) => Math.max(r.ayes, r.noes)), 1);
  // A bill can return to the chamber after votes on other bills. The first
  // match keeps its newest-vote position, with every later match under it.
  const byBill = new Map();
  for (const row of rows) {
    const { bill } = row;
    if (!byBill.has(bill.key)) byBill.set(bill.key, { bill, rows: [] });
    byBill.get(bill.key).rows.push(row);
  }
  const groups = [...byBill.values()];
  // Each division is titled by its recorded stage (D5): the raw question,
  // which opens with the presiding officer's words, stays on the bill page.
  const divHTML = (r) => `<li class="party-bill-div">
    <span class="result-meta">${[
      r.d.title ? esc(r.d.title) : r.d.stage ? esc(billStage(r.d.stage)) : "", r.d.date ? esc(fmtDate(r.d.date)) : "",
      r.d.outcome ? `<b>${esc(billOutcome(r.d.outcome))}</b>` : "",
      voteTables.isProceduralDivision(r.d.title || r.d.name || r.bill.division_titles?.[r.d.key]) ? voteTables.proceduralTagHTML() : "",
      // A renamed party's division keeps the name it voted under (party-page.js recordedAsText).
      partyPage?.recordedAsText(label, [r.party]) ? esc(partyPage.recordedAsText(label, [r.party])) : "",
    ].filter(Boolean).join("&nbsp;· ")}</span>
    <span class="bill-split-n party-bill-n">${r.ayes} for, ${r.noes} against</span>
    <span class="bill-split-bars party-bill-bars" aria-hidden="true">
      <span class="bill-split-bar-track"><i class="bill-bar-aye" style="width:${((r.ayes / max) * 100).toFixed(1)}%"></i></span>
      <span class="bill-split-bar-track"><i class="bill-bar-no" style="width:${((r.noes / max) * 100).toFixed(1)}%"></i></span>
    </span>
  </li>`;
  /* Five limitation-of-debate divisions on one day are one line, not five
     identical rows: the count, the day, how they went, and which way the
     party voted in them. */
  const stageOf = (r) => r.d.title || (r.d.stage ? billStage(r.d.stage) : "");
  const foldedHTML = (runs) => {
    const first = runs[0];
    const tally = (pick) => {
      const n = new Map();
      for (const r of runs) { const k = pick(r); if (k) n.set(k, (n.get(k) || 0) + 1); }
      return [...n].map(([k, c]) => `${c} ${k}`).join(", ");
    };
    const outcomes = tally((r) => r.d.outcome ? billOutcome(r.d.outcome).toLowerCase() : "");
    const sides = tally((r) => r.ayes > r.noes ? "for" : r.noes > r.ayes ? "against" : "split");
    const stage = stageOf(first);
    return `<li class="party-bill-div party-bill-folded">
    <span class="result-meta">${[
      esc(`${runs.length} ${stage ? `${stage.toLowerCase()} ` : ""}divisions`),
      first.d.date ? esc(fmtDate(first.d.date)) : "", outcomes ? `<b>${esc(outcomes)}</b>` : "",
      esc(`${label} ${sides}`),
      voteTables.isProceduralDivision(first.d.title || first.d.name || first.bill.division_titles?.[first.d.key]) ? voteTables.proceduralTagHTML() : "",
    ].filter(Boolean).join("&nbsp;· ")}</span>
  </li>`;
  };
  const runsOf = (rows) => {
    const runs = new Map();
    for (const r of rows) {
      const k = `${stageOf(r)}|${r.d.date || ""}|${voteTables.isProceduralDivision(r.d.title || r.d.name || r.bill.division_titles?.[r.d.key])}`;
      if (!runs.has(k)) runs.set(k, []);
      runs.get(k).push(r);
    }
    return [...runs.values()];
  };
  // A bill whose divisions fold into one line says their count on that line.
  const rowHTML = (g) => {
    const runs = runsOf(g.rows);
    return `<li class="party-bill">
    <a class="source-title" ${entityHrefAttr(billHash(g.bill.key))}>${esc(billName(g.bill))}</a>
    ${g.rows.length > 1 && runs.length > 1
      ? `<span class="party-bill-count">${g.rows.length} divisions</span>` : ""}
    <ul class="party-bill-divs" role="list">${runs.map((run) => run.length > 1 ? foldedHTML(run) : divHTML(run[0])).join("")}</ul>
  </li>`;
  };
  const head = groups.slice(0, PARTY_BILLS_SHOW), rest = groups.slice(PARTY_BILLS_SHOW);
  slot.dataset.railFigure = `${groups.length} ${groups.length === 1 ? "bill" : "bills"}`;
  slot.innerHTML = `
    <h2 class="subject-section-title">Votes on bills</h2>
    <p class="entry-scope">Recent recorded votes, grouped by bill. A vote can be on an amendment or a procedural question as well as the bill itself.</p>
    <ul class="subject-list party-bill-list" role="list" id="party-bill-list">${head.map(rowHTML).join("")}</ul>
    ${rest.length ? `<p class="dir-more-row"><button type="button" class="ui-button" id="party-bills-more">Show more (${rest.length} more)</button></p>` : ""}
    ${sourceLineHTML({
      updated: idx.generated_at || "", source: "Parliament of Australia and They Vote For You",
      originals: [{ label: "Bills on this site", href: "/bills?divided=1" }],
      notes: [`OPAX checked ${files.length} recent bills with recorded votes. This list shows the bills where these parliamentarians voted, starting with the most recent vote. It covers only part of their voting history.`,
        "OPAX uses the party recorded in speeches on or before the vote. Where that is missing, it uses the earliest recorded party or the members register. Votes without a known party are left out of the party totals."],
    })}`;
  const more = $("party-bills-more");
  if (more) {
    more.addEventListener("click", () => {
      const list = $("party-bill-list");
      const first = list.children.length;
      list.insertAdjacentHTML("beforeend", rest.map(rowHTML).join(""));
      more.remove();
      list.children[first]?.querySelector("a")?.focus();
    });
  }
}

/* --- the bill behind a speech ----------------------------------------------
   Only when the debate a speech sat in IS a bill the register names, matched
   in full and exactly. Anything less would attach the wrong bill to the right
   speech, which is worse than attaching none. */
async function renderDocBillPanel(doc, slug) {
  const box = $("doc-bill");
  if (!box) return;
  box.hidden = true;
  box.replaceChildren();
  const subject = doc.metadata?.bill_ref || doc.metadata?.topic || doc.metadata?.debate || titleSubject(doc);
  const entry = await billForTitle(subject);
  if (!entry || currentDocSlug !== slug) return;
  // The speech's own header is often the bill's title; printing it again
  // directly beneath says nothing twice. Under a named speaker the headline is
  // the speaker and the bill's title is the subject line under it, so the
  // guard has to read both — checking the headline alone caught nothing on
  // exactly the pages where the repetition happens.
  const above = [$("doc-title")?.textContent, $("doc-topic")?.textContent]
    .map((t) => titleKey(t || "")).filter(Boolean);
  const repeats = above.some((h) => h === titleKey(entry.title) || h === titleKey(billName(entry)));
  const line = `<p class="doc-bill-status">${esc(billStatusLine(entry))}</p>`;
  const link = `<p class="doc-bill-link"><a ${entityHrefAttr(billHash(entry.key))}>Bill page</a></p>`;
  const head = `<div class="doc-brief-head">
      <h2 class="subject-section-title" id="doc-bill-head">The bill</h2>
      <span class="doc-brief-tag">Register</span>
    </div>
    ${repeats ? "" : `<p class="doc-bill-title">${esc(billName(entry))}</p>`}`;
  box.innerHTML = `${head}${line}<p class="status doc-bill-sentence">Reading the summary…</p>${link}`;
  box.hidden = false;
  if (!entry.has_summary) {
    box.querySelector(".doc-bill-sentence").outerHTML =
      `<p class="fineprint doc-bill-none">No summary written for this bill yet.</p>`;
    return;
  }
  const bill = await loadBill(entry.key);
  if (currentDocSlug !== slug || !box.isConnected) return;
  const first = (bill?.summary?.sentences || []).filter(Boolean)[0];
  const el = box.querySelector(".doc-bill-sentence");
  if (!el) return;
  el.outerHTML = first
    ? `<div class="doc-bill-machine">${machineLabelHTML({ notRecord: true, note: `${bill.summary.attribution
         || "Written by a model from the explanatory memorandum; not the record"}.` })}</div>
       <p class="doc-bill-sentence">${esc(first)}</p>
       ${machineNoticeHTML()}
       ${growthModules.summaryWrittenHTML(bill.summary)}`
    : `<p class="fineprint doc-bill-none">No summary written for this bill yet.</p>`;
}

// About's index moves to a section without touching the address: the router
// owns the URL, and a fragment would be dropped on the next render anyway.
document.querySelector(".about-index")?.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a[href^='#']") : null;
  const target = link && document.getElementById(link.getAttribute("href").slice(1));
  if (!target) return;
  event.preventDefault();
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  settleOn(target, { smooth: true, ms: 4000 });
});

// --- explore (time machine + quiz) ------------------------------------------
// Both are standalone lazy modules with a mount/destroy contract; the page
// only owns the toggle. Modules are mounted once and kept alive per session.

const explore = { tm: null, tide: null, quiz: null, ledger: null, grants: null, matrix: null, wd: null, tvn: null };


async function openExplain(detail) {
  if (!detail || !["industry", "donor", "party"].includes(detail.kind)) return;
  const jur = MONEY_JURISDICTIONS[detail.jurisdiction] ? detail.jurisdiction : "federal";
  try {
    const [mod, graph] = await Promise.all([import("/money-explain.js?v=8408dcee4f"), loadMoneyFile(jur)]);
    const { loadDonorViewIndex } = await import("/donor-views.js?v=890db601f8");
    goRoute(mod.explainHrefFor({ ...detail, jurisdiction: jur }, graph, await loadDonorViewIndex()) || "/money/explain");
  } catch { goRoute("/money/explain"); }
}

// All page hook points carry plain JSON and converge here; the map sends the
// same detail as a bubbling event so its bundle has no dependency on app.js.
document.addEventListener("click", (e) => {
  const button = e.target instanceof Element ? e.target.closest("[data-explain]") : null;
  if (!button) return;
  try { openExplain(JSON.parse(button.dataset.explain)); } catch { /* malformed markup is inert */ }
});
document.addEventListener("opax:explain", (e) => openExplain(e.detail));

const GAMES = {
  tm: { name: "Time machine", dialog: "dialog-tm", body: "explore-tm", module: "/timemachine.js?v=bf3678b42e", mount: "mountTimeMachine" },
  tide: { name: "The tide", dialog: "dialog-tide", body: "explore-tide", module: "/tide.js?v=35f66db5b2", mount: "mountTide" },
  quiz: { name: "The record quiz", dialog: "dialog-quiz", body: "explore-quiz", module: "/quiz.js?v=360271a5be", mount: "mountQuiz" },
  ledger: { name: "The ledger", dialog: "dialog-ledger", body: "explore-ledger", module: "/ledger.js?v=9af614a2e0", mount: "mountLedger" },
  grants: { name: "Who gets the grants", dialog: "dialog-grants", body: "explore-grants", module: "/grants.js?v=4b1f088079", mount: "mountGrants" },
  matrix: { name: "Who owns which debate", dialog: "dialog-matrix", body: "explore-matrix", module: "/matrix.js?v=752dd66741", mount: "mountMatrix" },
  wd: { name: "Money and debate", dialog: "dialog-wd", body: "explore-wd", module: "/wordsdollars.js?v=116f509843", mount: "mountWordsDollars" },
  tvn: { name: "Then vs now", dialog: "dialog-tvn", body: "explore-tvn", module: "/thenvsnow.js?v=b73b0a35a8", mount: "mountThenVsNow" },
};

async function openGame(which, params = null) {
  const game = GAMES[which];
  if (!game) return;
  if (which === 'ledger' || which === 'grants') { const q = params?.toString(); goRoute(`/money/${which === 'ledger' ? 'receipts' : 'grants'}${q ? '?'+q : ''}`); return; }
  // Only card clicks add an entry. Links, refresh and Forward already have one.
  if (!params) {
    const url = new URL(location.href);
    url.searchParams.set("game", which);
    history.pushState({ exploreCard: which }, "", url);
  }
  if (!$(game.dialog).open) $(game.dialog).showModal();
  pauseSubjectMap("dialog", true);
  // The module is a page in its own right while it is up; the trail says so
  // and returns to plain Explore when it closes (see the close listener below).
  setCrumbs(crumbsFor("/explore", game.name));
  try {
    if (!explore[which]) {
      const mod = await import(game.module);
      // The modules stay standalone (they carry their own fallbacks), but a
      // speech reads the same in here as it does in search because the shell
      // hands them its own title helper rather than each keeping a copy.
      explore[which] = mod[game.mount]($(game.body), {
        displayTitle, topics: TOPICS, topicPhrase, searchHash, subjectHash, coverageRuleHTML,
      });
      if (which === "tm") {
        const {mountYearSnapshots} = await import('/year-snapshots.js');
        const snapshots = mountYearSnapshots($(game.body));
        const destroy = explore[which].destroy;
        explore[which].destroy = () => { snapshots.destroy(); destroy(); };
      }
    }
    // Every Explore dialog carries its hero into the sticky head once it
    // scrolls past: the Time Machine's big year, the others' own title.
    wireDialogHeadYear($(game.dialog), which === "tm" ? ".tm-year" : ".game-dialog-body h1, .game-dialog-body h2");
    // The grants explorer can open straight onto one program's or one recipient's file.
    if (which === "grants" && params?.get("program") && typeof explore.grants?.openProgram === "function") {
      explore.grants.openProgram(params.get("program"), params.get("jur") || undefined);
    } else if (which === "grants" && params?.get("open") && typeof explore.grants?.open === "function") {
      explore.grants.open(params.get("open"), params.get("jur") || undefined);
    } else if (which === "grants" && params?.get("jur") && typeof explore.grants?.open === "function") {
      explore.grants.open(null, params.get("jur"));
    }
  } catch (err) {
    $(game.body).innerHTML =
      `<p class="status">This could not load just now. Close it and try again.</p>`;
  }
}

$("explore-tm-btn").addEventListener("click", () => openGame("tm"));
$("explore-tide-btn").addEventListener("click", () => openGame("tide"));
$("explore-quiz-btn").addEventListener("click", () => openGame("quiz"));
$("explore-ledger-btn").addEventListener("click", () => openGame("ledger"));
$("explore-grants-btn").addEventListener("click", () => openGame("grants"));
$("explore-matrix-btn").addEventListener("click", () => openGame("matrix"));
$("explore-wd-btn").addEventListener("click", () => openGame("wd"));
$("explore-tvn-btn").addEventListener("click", () => openGame("tvn"));
// A long dialog scrolls under its sticky head: once its hero figure (the
// Time Machine's big year) has scrolled past, the head shows that figure,
// rising in, and a fade beneath the head softens what slides under it.
const dialogHeadWired = new WeakSet();
function wireDialogHeadYear(dialog, heroSelector) {
  if (!dialog || dialogHeadWired.has(dialog)) return;
  const head = dialog.querySelector(".game-dialog-head");
  if (!head) return;
  dialogHeadWired.add(dialog);
  const label = document.createElement("span");
  label.className = "game-head-year";
  label.setAttribute("aria-hidden", "true");
  head.insertBefore(label, head.firstChild);
  let hero = null;
  let raf = 0;
  const sync = () => {
    hero = hero?.isConnected ? hero : dialog.querySelector(heroSelector);
    const scrolled = dialog.scrollTop > 6;
    if (head.classList.contains("is-scrolled") !== scrolled) head.classList.toggle("is-scrolled", scrolled);
    if (!hero) { head.classList.remove("is-past"); return; }
    const past = hero.getBoundingClientRect().bottom < head.getBoundingClientRect().bottom + 8;
    // Write only on change: the label lives inside the dialog, and a write
    // that re-triggers an observer would spin the page until the browser
    // gave up (it did, on iOS).
    const text = past ? hero.textContent.trim() : label.textContent;
    if (label.textContent !== text) label.textContent = text;
    if (head.classList.contains("is-past") !== past) head.classList.toggle("is-past", past);
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; sync(); }); };
  dialog.addEventListener("scroll", schedule, { passive: true });
  // Watch the module's body only (never the head this writes into), and
  // only for the hero being replaced, which is when the year changes.
  const body = dialog.querySelector(".game-dialog-body") || dialog;
  new MutationObserver(() => { hero = null; schedule(); }).observe(body, { childList: true, subtree: true });
  schedule();
}

// Closing a game: the dialog settles out (see .game-dialog.is-closing) and
// the cross on the close control turns away with it; then the real close.
const GAME_CLOSE_ICON = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>';
function closeGame(dialog) {
  if (!dialog?.open || dialog.classList.contains("is-closing")) return;
  const btn = dialog.querySelector(".game-close");
  const finish = () => {
    dialog.classList.remove("is-closing");
    btn?.classList.remove("is-pressed");
    if (!dialog.open) return;
    const { segs, params } = parseHash();
    const which = params.get("game");
    const onTool = segs[0] === "explore" && GAMES[which]?.dialog === dialog.id;
    if (onTool && history.state?.exploreCard === which) {
      history.back(); // popstate closes the dialog, just like the browser Back button
      return;
    }
    dialog.close();
    if (onTool) {
      // A shared link has no guaranteed Explore entry behind it.
      params.delete("game");
      replaceRoute("/explore" + (params.size ? "?" + params : ""));
      $("explore-" + which + "-btn")?.focus();
    }
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { finish(); return; }
  dialog.classList.add("is-closing");
  let done = false;
  const once = (e) => { if (e && e.target !== dialog) return; if (done) return; done = true; dialog.removeEventListener("animationend", once); finish(); };
  dialog.addEventListener("animationend", once);
  setTimeout(once, 320);
}
for (const btn of document.querySelectorAll(".game-close")) {
  btn.innerHTML = GAME_CLOSE_ICON;
  btn.addEventListener("click", () => { btn.classList.add("is-pressed"); closeGame($(btn.dataset.close)); });
}
// A click on the backdrop (outside the dialog's box) closes the game.
for (const dialog of document.querySelectorAll(".game-dialog")) {
  // Closed by any route (button, backdrop, Esc): the trail is Explore's again,
  // unless the page underneath has already moved on.
  dialog.addEventListener("close", () => {
    if (parseHash().segs[0] === "explore" && !document.querySelector("#panel-explore .game-dialog[open]")) setCrumbs(crumbsFor("/explore"));
  });
  dialog.addEventListener("click", (e) => {
    // Only the dialog itself is the backdrop; a click on anything inside it
    // is never a dismissal. Without this guard a keyboard-activated button
    // (Enter, or the quiz's 1/2/3 shortcuts calling click()) reports
    // coordinates of 0,0 and reads as a click outside the box.
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right &&
                   e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) closeGame(dialog);
  });
  // Esc: the same settle-out as the button, not the platform's instant close.
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeGame(dialog); });
}


// --- relative times ----------------------------------------------------------

function relTime(iso) {
  if (!iso) return "";
  // KB catalog timestamps carry no timezone suffix but are UTC.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z");
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 2) return "moments ago";
  if (mins < 60) return mins === 1 ? "1 minute ago" : `${mins} minutes ago`;
  if (mins < 60 * 36) {
    const h = Math.round(mins / 60);
    return h === 1 ? "1 hour ago" : `${h} hours ago`;
  }
  return fmtDate(iso.slice(0, 10));
}



// --- the wombat (loading companion) -----------------------------------------

let wombat = null;
let wombatLoading = false;

async function showWombat(label) {
  const slot = $("ask-wombat");
  slot.hidden = false;
  if (!wombat && !wombatLoading) {
    wombatLoading = true;
    try {
      const mod = await import("/wombat.js?v=1336d3c6d2");
      if (!$("ask-wombat").hidden) {
        wombat = mod.mountWombat(slot, { label });
      } else {
        wombat = mod.mountWombat(slot, { label });
        slot.hidden = true;
      }
    } catch { /* the text status still carries the state */ }
    wombatLoading = false;
  } else if (wombat) {
    wombat.setLabel(label);
  }
}

function hideWombat() {
  $("ask-wombat").hidden = true;
}
function endAskSteps() {
  askSteps?.destroy();
  askSteps = null;
  $("ask-steps-live").hidden = true;
}

/* Some questions are answered by a short run of record lookups (who speaks
   most about a topic, how it has moved over the years). The Worker reports
   each lookup as status events with phase "step", and ask-steps.js lists
   them under the waiting animal as they happen. Ordinary answers send no
   steps, so nothing here mounts and their waiting state is as it was. */
const ASK_STEPS_JS = "/ask-steps.js?v=4a81c674dc";

/** The live list: events that land before the module are kept and replayed. */
function liveAskSteps(container, alive, options) {
  const seen = new Map();
  let wrote = false;
  let run = null;
  let gone = false;
  import(ASK_STEPS_JS)
    .then((mod) => {
      if (gone || !alive()) return;
      run = mod.mountSteps(container, options);
      for (const step of seen.values()) run.step(step);
      if (wrote) run.writing();
    })
    .catch(() => { /* the status line and the animal carry the wait */ });
  return {
    step(step) {
      const id = Number(step?.id);
      if (!Number.isFinite(id)) return;
      seen.set(id, { ...seen.get(id), ...step });
      run?.step(step);
    },
    writing() { wrote = true; run?.writing(); },
    steps() { return [...seen.values()].sort((a, b) => a.id - b.id); },
    destroy() { gone = true; run?.destroy(); run = null; },
  };
}

/** The finished run as one line ("6 steps · 11 s") that opens the list.
 *  Its height is held before the module lands so the answer never moves. */
const askStepsRenderOwners = new WeakMap();
async function renderAskStepsLine(slot, agentic, alive = () => true) {
  if (!slot) return;
  const owner = {};
  askStepsRenderOwners.set(slot, owner);
  if (!agentic?.steps?.length) { slot.replaceChildren(); slot.hidden = true; return; }
  slot.hidden = false;
  slot.style.minHeight = "calc(var(--size-target) + var(--space-tight))";
  try {
    const mod = await import(ASK_STEPS_JS);
    if (askStepsRenderOwners.get(slot) !== owner || !alive()) return;
    mod.renderStepsLine(slot, agentic);
  } catch {
    if (askStepsRenderOwners.get(slot) === owner && alive()) slot.hidden = true;
  }
}

/* "How this was researched", under the answer: done.research's trail,
   folded (ask-steps.js renderResearchTrail). Its line's height is held
   while the module lands, as the steps line's is. */
const askResearchRenderOwners = new WeakMap();
async function renderAskResearch(slot, research, ms, alive = () => true) {
  if (!slot) return;
  const owner = {};
  askResearchRenderOwners.set(slot, owner);
  if (!research?.trail?.length) { slot.replaceChildren(); slot.hidden = true; return; }
  slot.hidden = false;
  slot.style.minHeight = "var(--size-target)";
  try {
    const mod = await import(ASK_STEPS_JS);
    if (askResearchRenderOwners.get(slot) !== owner || !alive()) return;
    mod.renderResearchTrail(slot, research, { ms });
    slot.style.minHeight = "";
  } catch {
    if (askResearchRenderOwners.get(slot) === owner && alive()) slot.hidden = true;
  }
}

/* done.research as the page keeps it: the trail rows take their round from
   the live step events by id when the payload's rows do not carry one, so
   a saved answer groups its rounds as the live list did. */
function researchOf(data, liveSteps = []) {
  const research = data?.research;
  if (!research || !Array.isArray(research.trail) || !research.trail.length) return undefined;
  const rounds = new Map(liveSteps.filter((s) => Number(s?.round) > 0).map((s) => [Number(s.id), Number(s.round)]));
  if (!rounds.size) return research;
  return { ...research, trail: research.trail.map((t) => (t?.round || !rounds.has(Number(t?.id)) ? t : { ...t, round: rounds.get(Number(t.id)) })) };
}

// The same menagerie for any other waiting slot (search results, the
// answer rail). One mount per slot, kept across shows; a hidden slot that
// finishes loading late stays hidden.
const loaders = new Map();
async function showLoader(slotId, label, opts) {
  const slot = $(slotId);
  if (!slot) return;
  slot.hidden = false;
  const have = loaders.get(slotId);
  if (have) { have.setLabel(label); return; }
  try {
    const mod = await import("/wombat.js?v=1336d3c6d2");
    if (loaders.get(slotId)) return;
    loaders.set(slotId, mod.mountWombat(slot, { label, ...(opts || {}) }));
  } catch { /* the status text still carries the state */ }
}
function hideLoader(slotId) {
  const slot = $(slotId);
  if (slot) slot.hidden = true;
}
// Loaders in slots a page rebuilds on every render: the controller cached
// for the last visit points at a removed element, so it is dropped first.
/* Page loaders wait a second or two, not a minute: the animal starts on stage
   (see wombat.js `phase`) rather than walking on after the page has opened. */
const PAGE_LOADER = { phase: -5.5 };
function showPageLoader(slotId, label) {
  clearPageLoader(slotId);
  return showLoader(slotId, label, PAGE_LOADER);
}
function clearPageLoader(slotId) {
  loaders.get(slotId)?.destroy?.();
  loaders.delete(slotId);
}
/** Inline markdown (bold, italics, code) as safe HTML, for one-paragraph texts. */
function inlineHTML(text) {
  const el = document.createElement("span");
  appendInline(el, String(text || ""));
  return el.innerHTML;
}

/** Show the ask result once: a gentle rise, and the page glides to meet it. */
function revealAskResult() {
  const result = $("ask-result");
  if (!result.hidden) return;
  result.hidden = false;
  result.classList.remove("ask-reveal");
  void result.offsetWidth;
  result.classList.add("ask-reveal");
  // The page is about to glide on its own; that is not the reader scrolling.
  holdPeopleRail(1000);
  result.scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: no-preference)").matches ? "smooth" : "auto",
    block: "start",
  });
}

let heroFoldTimer = 0;
/* When the hero will have finished folding: a 900ms beat before it starts, then
   the 520ms the max-height transition takes. The people rail waits for this so
   the two moves do not overlap. A cached answer returns almost at once, which
   is when they used to collide. */
const HERO_FOLD_MS = 900 + 520;
let heroSettledAt = 0;
/** The hero line folds away a beat after a question is asked, or comes back. */
function foldHero(folded) {
  clearTimeout(heroFoldTimer);
  const hero = $("hero-intro");
  if (!hero) return;
  if (!folded) { hero.classList.remove("hero-folded"); heroSettledAt = 0; return; }
  heroSettledAt = Date.now() + HERO_FOLD_MS;
  heroFoldTimer = setTimeout(() => hero.classList.add("hero-folded"), 900);
}

// "How many donors have an OAM?" is a register question: the speeches cannot
// count donors, and once read "donor" as blood donor. The registers can, so
// the note under the answer says where.
const REGISTER_COUNT_RE = /\b(how many|how much|count|number of|total|sum of|largest|biggest|top \d+|most)\b/i;
const REGISTER_SUBJECT_RE = /\b(donor|donors|donation|donations|donated|gave|giving|contributor|contribution|grant|grants|contract|contracts|tender|tenders|supplier|suppliers)\b/i;
function renderRegisterNote(question) {
  const el = $("ask-register-note");
  if (!el) return;
  const q = String(question || "");
  const on = REGISTER_COUNT_RE.test(q) && REGISTER_SUBJECT_RE.test(q);
  el.hidden = !on;
  if (!on) return;
  const contracts = /\b(grant|grants|contract|contracts|tender|tenders|supplier|suppliers)\b/i.test(q);
  el.innerHTML = contracts
    ? `Counts and totals of public money are not in the speeches. The registers on this site hold them: <a href="/explore?game=grants">who gets the grants</a>, the <a href="/money/contracts">contracts</a>, and the <a href="/money">money map</a>.`
    : `Counts and totals of donors are not in the speeches. The registers on this site hold them: <a href="/subject/donor">the donors directory</a> (searchable by name), <a href="/explore?game=ledger">the ledger</a> of every disclosed flow, and the <a href="/money">money map</a>.`;
}

// Automatic name recognition is a speech request; explicit filter choices
// keep their selected record type (for example a person's financial records).
function askRequestBody(question, kind, filters, automaticSpeaker) {
  const body = { question, kind };
  for (const [key, value] of Object.entries(filters)) if (value) body[key] = value;
  if (!body.speaker && automaticSpeaker) {
    body.speaker = automaticSpeaker;
    body.kind = "speech";
  }
  return body;
}

/** The question on its way to an answer, as the heading the answer sits under.
 *  It is read out, not drawn: the box above already shows the words. */
function setAskQuestion(question) {
  const heading = $("ask-question");
  if (!heading) return;
  heading.textContent = question || "";
  heading.hidden = !question;
}

/**
 * A new question asked from lower on the page (a suggestion under an answer,
 * a next-step link, the builder): the old answer has just left, so the page
 * would otherwise sit at its foot while the new one arrives out of sight.
 * Bring the question box and the waiting state into view at once, and put
 * focus on the question's heading so a screen reader says what was asked.
 * Call it after runAsk, which names the heading and clears the old answer.
 */
function bringAskIntoView() {
  const heading = $("ask-question"), form = $("ask-form");
  if (!heading || heading.hidden || !form) return;
  // The hero folds a beat after a question is asked. Left to that, it would
  // fold after this scroll has landed and carry the box up under the header,
  // so it folds now, in one step: the reader is below it and on the way past.
  const hero = $("hero-intro");
  if (hero && !hero.classList.contains("hero-folded")) {
    clearTimeout(heroFoldTimer);
    hero.style.transition = "none";
    hero.classList.add("hero-folded");
    void hero.offsetHeight;
    hero.style.transition = "";
    heroSettledAt = Date.now();
  }
  // The page is about to move on its own; that is not the reader scrolling.
  holdPeopleRail(1000);
  form.scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: no-preference)").matches ? "smooth" : "auto",
    block: "start",
  });
  heading.focus({ preventScroll: true });
}

/** Every way of asking (the box, the builder, a suggested question, a changed
 * filter, a question in the address, Try again) comes through runAsk, which
 * says so: "start" before anything is written and "end" when the answer is
 * complete, has failed or was cancelled. The app banner leaves on "start". */
const announceAsk = (state) => dispatchEvent(new CustomEvent("opax:ask", { detail: { state } }));

/**
 * A question from a cold /ask?q= address: it is in the box, and nothing is
 * asked (no request, no check) until the reader presses Ask. Said once to a
 * screen reader; nothing is drawn, so nothing on the page moves.
 */
function holdDirectAsk(q) {
  if (askDirectWaiting === q) return;
  askDirectWaiting = q;
  trackOutcome("opax_ask_direct_shown", { from_section: "ask", interacted: pageInteracted });
  setStatus($("ask-status"), "Your question is ready. Press Ask the record to run it.");
  $("ask-status").classList.add("visually-hidden");
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) $("ask-submit").focus({ preventScroll: true });
}

async function runAsk(question, trigger = "submit") {
  announceAsk("start");
  askDirectWaiting = null;
  renderRegisterNote(question);
  setAskQuestion(question);
  if (askAbort) askAbort.abort();
  const myAbort = new AbortController();
  askAbort = myAbort;
  foldHero(true);
  $("ask-followups").hidden = true;
  $("ask-followups").replaceChildren();
  $("ask-keep").hidden = true;
  $("ask-again").hidden = true;
  renderAnswerOverview($("ask-overview"), "");
  $("ask-machine").replaceChildren(); $("ask-machine").hidden = true;
  renderAnswerNotice($("ask-notice"), "");
  loadMachineNotice();
  $("ask-answer").askEvidence = [];
  const btn = $("ask-submit");
  $("ask-money").hidden = true;
  let speakerFilter = parseSpeakerIntent(question);
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  $("ask-result").hidden = true;
  endAskSteps();
  renderAskStepsLine($("ask-steps"), null);
  renderAskResearch($("ask-research"), null);
  import(ASK_STEPS_JS).catch(() => {}); // warmed, so a finished run's line draws at once
  $("ask-date-ruler").hidden = true;
  $("ask-date-ruler").replaceChildren();
  $("ask-chips").hidden = true;
  setAskBuilderHidden(true);
  setQuoteRail([]);
  resetPeopleRail();
  const started = Date.now();
  setStatus($("ask-status"), "Checking the record. Long questions can take up to two minutes.");
  $("ask-status").classList.add("visually-hidden");
  showWombat("Checking the record. Long questions can take up to two minutes.");
  clearInterval(askTimer);
  askTimer = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    if (s >= 10) {
      $("ask-status").textContent = `Checking the record (${s}s). Long questions can take up to two minutes.`;
      if (wombat && !$("ask-wombat").hidden) wombat.setLabel(`Still digging (${s}s). Long questions can take up to two minutes.`);
    }
  }, 5000);
  try {
    // Canonicalize the speaker before the filter leaves the UI. The popover
    // input gets the resolved name written back so the user sees what was
    // actually filtered (askFilters() re-reads it below and in the stamp).
    const aSpeaker = $("a-speaker");
    if (aSpeaker?.value.trim()) {
      const canon = await resolveSpeaker(aSpeaker.value);
      if (canon) { aSpeaker.value = canon; renderAskFilterChips(); }
    } else if (speakerFilter) {
      // Automatic filters require a resolved corpus name. Unresolved names
      // remain in the question for the server to handle without a guessed filter.
      speakerFilter = await resolveSpeaker(speakerFilter);
    }
    const askBody = JSON.stringify(askRequestBody(question, askKind(), askFilters(), speakerFilter));
    // The answer streams into the page as it is written; the wombat leaves
    // on the first words. Sources, stamp and rail wait for the final payload.
    const live = streamRenderer($("ask-answer"), () => askAbort === myAbort);
    let streamed = false;
    // The steps the live list showed, kept for the trail's rounds once the
    // list has folded away.
    let liveSteps = [];
    const data = await askRecord(askBody, myAbort.signal, {
      status(payload) {
        if (askAbort !== myAbort) return;
        if (payload?.phase === "step" && payload.step) {
          if (!askSteps) {
            $("ask-steps-live").hidden = false;
            askSteps = liveAskSteps($("ask-steps-live"), () => askAbort === myAbort, { centred: true });
          }
          askSteps.step(payload.step);
        } else if (payload?.phase === "writing") askSteps?.writing();
      },
      delta(text) {
        if (askAbort !== myAbort) return;
        if (!streamed) {
          streamed = true;
          hideWombat();
          // The run folds away as the words begin. What it did is drawn from
          // the final payload: under the answer as "How this was researched"
          // (done.research, loop or planner), or as the older line above it
          // when a payload has no research. Nothing is drawn above the words
          // while they arrive only to be taken away again.
          if (askSteps) {
            liveSteps = askSteps.steps();
            endAskSteps();
          }
          // The result block still holds the previous answer and its
          // trimmings; the first paint is a timer tick away.
          $("ask-answer").replaceChildren();
          $("ask-result").querySelector(".kicker").textContent = "Answer";
          // Only a model's words stream, so they are labelled from the first of them.
          $("ask-machine").innerHTML = machineLabelHTML(); $("ask-machine").hidden = false;
          // Their notice holds its line from the first words, so nothing moves when the answer completes.
          renderAnswerNotice($("ask-notice"), machineNoticeHelpers?.MACHINE_NOTICE);
          $("ask-stamp").textContent = "";
          $("ask-sources").hidden = true;
          $("ask-result").querySelector(".action-row").hidden = true;
          revealAskResult();
        }
        live.push(text);
      },
      retry() {
        if (askAbort !== myAbort) return;
        // Attempt one is being withdrawn: back to the wombat, a clean page.
        streamed = false;
        live.reset();
        $("ask-result").hidden = true;
        showWombat("Reading the record again.");
      },
    }, trigger);
    live.stop();
    if (askAbort !== myAbort) return; // superseded by a newer question
    // Trim before every use: a whitespace-only answer is truthy and would
    // otherwise slip past the "(no answer)" fallback and render nothing.
    const answerText = (data.answer || "").trim();
    const noAnswer = data.answered === false;
    const needsClarification = ["needs_scope", "needs_period"].includes(data.answer_status);
    const sources = (data.sources || []).map((source) => ({
      ...source,
      cited: source.cited ?? Object.keys(data.citations || {}).some((key) => key.split("/")[0] === source.resource),
      answerRanges: Object.entries(data.citations || {})
        .filter(([key]) => key.split("/")[0] === source.resource)
        .flatMap(([, ranges]) => Array.isArray(ranges) ? ranges : []),
    }));
    // The Worker flags cited sources (it owns the platform's citation-key
    // format); fall back to the raw citations map for older responses.
    const fallbackIds = new Set(
      Object.keys(data.citations || {}).map((k) => k.split("/")[0]),
    );
    const isCited = (s) => s.cited ?? fallbackIds.has(s.resource);
    const cited = sources.filter(isCited);
    const retrieved = sources.filter((s) => !isCited(s));
    // Never fake the split: with no citation data, everything is "retrieved for this answer".
    const citedList = cited.length ? cited : sources;
    const alsoList = cited.length ? retrieved : [];
    $("ask-answer").askEvidence = citedList;
    // The speaker this answer was actually filtered to (chosen in Options or
    // read out of the question), so "Continue in a conversation" keeps it.
    if (askSteps) liveSteps = askSteps.steps();
    const research = researchOf(data, liveSteps);
    const researchExtras = researchSourceExtras(research, sources);
    lastAsk = { question, answer: answerText, sources, agentic: data.agentic, research, answered: data.answered, reason: data.reason, next_step: data.next_step, is_overview_intent: data.is_overview_intent, next: data.followups, subject_context: data.subject_context, kind: askKind(), speaker: askFilters().speaker || speakerFilter || data.scope?.speaker || data.subject_context?.name || "", answer_status: data.answer_status, evidence_excerpts: data.evidence_excerpts, money_question: data.money_question, money_ranking: data.money_ranking, money_context: data.money_context, money_overview: data.money_overview, pay_answer: data.pay_answer, pay_next: data.pay_next, pay_reported: data.pay_reported, machine_written: data.machine_written, machine_notice: data.machine_notice, suggested_question: data.suggested_question };
    // A calculated answer carries its own fixed next steps, not generated ones.
    const calculated = !!(data.money_ranking || data.pay_answer);
    if (!calculated && !noAnswer) prefetchAskFollowups(lastAsk);

    if (calculated) { $("ask-money").hidden = true; $("ask-register-note").hidden = true; }
    hideWombat();
    // A stepped answer keeps its run as one line above the answer, drawn from
    // the payload so a cached answer carries it too. A researched answer
    // carries it under the answer instead, as "How this was researched".
    endAskSteps();
    await renderAskStepsLine($("ask-steps"), research ? null : data.agentic, () => askAbort === myAbort);
    if (askAbort !== myAbort) return;
    renderAskResearch($("ask-research"), research, data.agentic?.ms ?? (liveSteps.length ? Date.now() - started : undefined), () => askAbort === myAbort);
    setStatus($("ask-status"), noAnswer ? "No clear answer found. Retrieved sources are ready." : needsClarification ? "Please clarify the question before I calculate the answer." : data.answer_status === "evidence_only" ? "Source passages ready. A summary could not be verified." : `Answer ready: ${sources.length} sources.`);
    $("ask-status").classList.add("visually-hidden"); // announced, not displayed
    revealAskResult();
    $("ask-result").querySelector(".action-row").hidden = needsClarification || noAnswer;
    $("ask-stamp").hidden = needsClarification || noAnswer;
    $("ask-result").querySelector(".kicker").textContent = noAnswer ? "Records found" : needsClarification ? "Choose the scope" : data.answer_status === "calculated" ? (data.pay_answer ? (data.pay_reported ? "From annual reports and the pay determinations" : "From the pay determinations") : "From disclosed receipts") : data.answer_status === "evidence_only" ? "From the record" : data.answer_status === "uncited" ? "Answer, without citations" : "Answer";
    renderAnswerOverview($("ask-overview"), data.money_overview);
    // Every answer a language model wrote carries the label on a line of its own, above any overview paragraph it
    // also wrote. The sunken panel is that paragraph's alone: with no paragraph it stays hidden, never an empty bar.
    const askWritten = modelWrittenAnswer(data, answerText);
    $("ask-machine").innerHTML = askWritten ? machineLabelHTML() : "";
    $("ask-machine").hidden = !askWritten;
    renderAnswerNotice($("ask-notice"), noAnswer ? "" : answerNoticeText(data, answerText));
    if (noAnswer) {
      $("ask-overview").hidden = true;
      $("ask-machine").hidden = true;
      renderNoAnswer($("ask-answer"), data);
    } else if (answerText) {
      // Final rendering uses the complete citation ranges, including cache hits.
      renderAnswer($("ask-answer"), answerText, { ...data, onRetry: () => runAsk(question, "retry") });
      // A calculated money answer gets no generated follow-ups, so it carries
      // two fixed next steps instead of dead-ending under its table.
      if (data.money_ranking && data.answer_status === "calculated") renderMoneyNextSteps($("ask-answer"), answerText);
      if (data.pay_answer) renderPayNextSteps($("ask-answer"), data.pay_next);
    } else {
      // Both attempts came back blank (it happens under model load). Own it
      // plainly and hand the reader a retry, rather than a bare sources list.
      const p = document.createElement("p");
      p.textContent = "The record was searched and the sources below were retrieved, but no written answer came back this time.";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "ui-button"; retry.dataset.variant = "primary";
      retry.textContent = "Ask again";
      retry.addEventListener("click", () => runAsk(question, "retry"));
      $("ask-answer").replaceChildren(p, retry);
    }
    const inferredScope = [data.scope?.speaker, data.scope?.party,
      STATE_NAMES[data.scope?.state] || data.scope?.state,
      data.scope?.chamber === "senate" ? "Senate" : data.scope?.chamber,
      data.scope?.from || data.scope?.to ? `${data.scope.from || "…"}–${data.scope.to || "…"}` : "",
    ].filter(Boolean).join(" · ");
    $("ask-stamp").textContent =
      `Viewed ${fmtDate(localISODate())}` +
      (inferredScope && !data.money_context ? ` · Records filed under ${inferredScope}` : "") +
      (corpusVersion() !== "unversioned" ? ` · corpus v${corpusVersion()}` : "") +
      (!data.money_context && (askFilterSummary(askFilters()) || (speakerFilter ? speakerFilter : ""))
        ? ` · filtered: ${askFilterSummary(askFilters()) || `${speakerFilter}'s speeches`}` : "");
    renderAskDateRuler(sources, isCited);
    $("ask-cited-list").replaceChildren(...citedList.map((s, i) => sourceItem(s, i + 1, true)));
    renderResearchSources($("ask-research-sources"), researchExtras, { alone: !sources.length });
    $("ask-retrieved").open = false;
    $("ask-retrieved").hidden = !alsoList.length;
    $("ask-retrieved-list").replaceChildren(...alsoList.map((s) => sourceItem(s, null, true)));
    $("ask-sources-sum").textContent = `Sources (${sources.length + researchExtras.length})`;
    // The field to keep asking is there as soon as there is an answer to
    // follow; the suggested questions join it when the Worker has written them.
    $("ask-keep").hidden = needsClarification;
    $("ask-calculation-note").hidden = !calculated;
    $("ask-calculation-note").textContent = data.pay_answer ? (data.pay_reported ? PAY_REPORTED_NOTE : PAY_CALCULATION_NOTE) : MONEY_CALCULATION_NOTE;
    $("ask-retrieval-note").hidden = calculated;
    $("ask-sources").open = noAnswer; // Sources are the reading path when no answer was supported.
    $("ask-sources").hidden = !sources.length && !researchExtras.length;
    // The finished answer replaces the streamed one: let that settle before a
    // shift in the page counts as the reader deciding to move on. People first,
    // so the rail opens on them rather than flashing a quote on the way.
    holdPeopleRail(600);
    setPeopleRail(citedList);
    setQuoteRail(citedList);
    renderAskAgainChips();
    $("ask-answer").focus({ preventScroll: true });
  } catch (err) {
    if (askAbort !== myAbort) return; // a newer request owns the UI now
    hideWombat();
    endAskSteps();
    if (err.name === "AbortError") setStatus($("ask-status"), "Cancelled.");
    else {
      setStatus($("ask-status"),
        `${askErrorSentence(err)} The record is still there.`, true);
      // The way back is a button, not a sentence.
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "ui-button ask-retry";
      retry.dataset.uiSize = "compact";
      retry.textContent = "Try again";
      retry.addEventListener("click", () => runAsk(question, "retry"));
      $("ask-status").append(" ", retry);
      // A failed ask leaves the page empty; the suggested starts return.
      // (A stream that broke after its first words leaves them standing.)
      if ($("ask-result").hidden) {
        if (suggestions.length) $("ask-chips").hidden = false;
        setAskBuilderHidden(false);
      }
    }
  } finally {
    if (askAbort === myAbort) {
      clearInterval(askTimer);
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      btn.textContent = "Ask the record";
      announceAsk("end");
    }
  }
}

$("ask-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("ask-input").value.trim();
  if (!q) return;
  replaceRoute(askHash(q, askKind()));
  setCrumbs(crumbsFor("/ask")); // replaceState fires no hashchange, so the router will not
  // The question a cold address left waiting, asked as it stood, is "direct".
  runAsk(q, askDirectWaiting !== null && q === askDirectWaiting.trim() ? "direct" : "submit");
});

// --- the question builder ---------------------------------------------------
// Five shapes a reader can ask in, each a sentence with blanks. A blank is a
// text slot with a datalist (a person from speakers.json, a topic from
// TOPICS, a bill from the two latest parliaments) or a select (a party, a
// donor industry). Submitting writes the sentence the free box would take and
// asks it the same way, so the address, the cache and the answer are shared.
const ASK_PARTIES = ["Labor", "Liberal", "Nationals", "Greens", "One Nation", "Independent"];
const ASK_SHAPES = {
  person: { label: "a person", variants: [
    ["What did ", { slot: "person" }, " say about ", { slot: "topic" }, "?"],
    ["What would ", { slot: "person" }, " say about ", { slot: "topic" }, "?"],
  ] },
  party: { label: "a party", variants: [
    ["What have ", { slot: "party" }, " MPs said about ", { slot: "topic" }, "?"],
    ["Who funds ", { slot: "party" }, "?"],
  ] },
  money: { label: "money", variants: [
    ["Who takes the most money from ", { slot: "industry" }, " donors?"],
    ["Who are the biggest donors to ", { slot: "party" }, "?"],
    ["Who gets more money from ", { slot: "industry" }, " donors, Labor or Liberal?"],
  ] },
  pay: { label: "pay", variants: [
    ["How much is ", { slot: "person" }, " paid?"],
    ["Who is the highest paid ", { slot: "party" }, " politician?"],
    ["Who is the highest paid politician?"],
  ] },
  bill: { label: "a bill", variants: [
    ["What does the ", { slot: "bill", size: "wide" }, " change?"],
    ["Who spoke for and against the ", { slot: "bill", size: "wide" }, "?"],
  ] },
};
const askBuilder = { shape: "person", variant: 0, values: {} };

function askSlotEl(slot, size) {
  let el;
  if (slot === "party" || slot === "industry") {
    el = document.createElement("select");
    const options = slot === "party" ? ASK_PARTIES.map((p) => [p, p])
      : Object.keys(INDUSTRY_ALIASES).map((ind) => [industryLabel(ind), industryLabel(ind)]);
    for (const [value, label] of options) el.appendChild(Object.assign(document.createElement("option"), { value, textContent: label }));
    el.setAttribute("aria-label", slot === "party" ? "Party" : "Source industry");
  } else {
    el = document.createElement("input");
    el.type = "text"; el.autocomplete = "off"; el.required = true; el.spellcheck = false;
    el.placeholder = { person: "a politician", topic: "a topic", bill: "a bill" }[slot];
    el.setAttribute("aria-label", el.placeholder);
    el.setAttribute("list", { person: "speakers-list", topic: "ask-topics-list", bill: "ask-bills-list" }[slot]);
    if (slot === "person") el.addEventListener("focus", ensureSpeakersDatalist, { once: true });
    if (slot === "bill") el.addEventListener("focus", ensureBillsDatalist, { once: true });
  }
  el.className = "ask-slot"; el.dataset.slot = slot;
  if (size) el.dataset.size = size;
  if (askBuilder.values[slot]) el.value = askBuilder.values[slot];
  el.addEventListener("input", () => { askBuilder.values[slot] = el.value; });
  return el;
}

/** The sentence for the current shape and variant, its blanks live. */
function renderAskBuilder() {
  const shapeRow = document.querySelector("#ask-builder .ask-builder-shapes");
  const modeSelect = $("ask-builder-mode");
  const sentence = $("ask-builder-sentence");
  if (!shapeRow || !modeSelect || !sentence) return;
  // Keep the mode controls mounted so selection does not discard keyboard focus.
  if (!shapeRow.childElementCount) {
    const selectShape = (key) => {
      askBuilder.shape = key; askBuilder.variant = 0;
      rememberAskShape(); renderAskBuilder();
    };
    for (const [key, shape] of Object.entries(ASK_SHAPES)) {
      const label = shape.label;
      const button = document.createElement("button");
      button.type = "button"; button.className = "ui-button";
      button.dataset.shape = key; button.textContent = label;
      button.addEventListener("click", () => selectShape(key));
      shapeRow.appendChild(button);
      modeSelect.appendChild(Object.assign(document.createElement("option"), { value: key, textContent: label }));
    }
    modeSelect.addEventListener("change", () => selectShape(modeSelect.value));
  }
  for (const button of shapeRow.children) button.setAttribute("aria-pressed", String(button.dataset.shape === askBuilder.shape));
  modeSelect.value = askBuilder.shape;
  const shape = ASK_SHAPES[askBuilder.shape];
  const parts = shape.variants[askBuilder.variant] || shape.variants[0];
  sentence.replaceChildren();
  // A shape with several ways in leads with a select of their opening words.
  if (shape.variants.length > 1) {
    const pick = document.createElement("select");
    pick.className = "ask-slot ask-slot-variant"; pick.setAttribute("aria-label", "Question");
    shape.variants.forEach((variant, i) => pick.appendChild(Object.assign(document.createElement("option"), { value: String(i), textContent: String(variant[0]).trim() })));
    pick.value = String(askBuilder.variant);
    pick.addEventListener("change", () => { askBuilder.variant = Number(pick.value); renderAskBuilder(); });
    sentence.append(pick, " ");
    parts.slice(1).forEach((part) => sentence.append(askSentencePart(part)));
  } else {
    parts.forEach((part) => sentence.append(askSentencePart(part)));
  }
}
/** A run of words, or a blank; bare punctuation ("?") is marked so it can stay with its blank. */
function askSentencePart(part) {
  if (typeof part !== "string") return askSlotEl(part.slot, part.size);
  if (!/^[\s?.!,]+$/.test(part)) return document.createTextNode(part);
  const tail = document.createElement("span");
  tail.className = "ask-tail"; tail.textContent = part;
  return tail;
}

/** The question the sentence reads as, or null while a blank is empty. */
function askBuilderQuestion() {
  const sentence = $("ask-builder-sentence");
  let text = "";
  for (const node of sentence.childNodes) {
    // Words, and the marked punctuation (the "?" span), read as they are.
    if (node.nodeType === 3 || !("value" in node)) { text += node.textContent; continue; }
    if (node.classList.contains("ask-slot-variant")) { text += node.options[node.selectedIndex].textContent; continue; }
    const value = node.value.trim();
    if (!value) { node.focus(); return null; }
    text += value;
  }
  return text.replace(/\s+/g, " ").trim();
}

function rememberAskShape() {
  try { localStorage.setItem("opax-ask-shape", askBuilder.shape); } catch { /* per-viewer convenience only */ }
}

let billsDatalistStarted = false;
/** Bills of the two latest parliaments, by short title, fetched only when the bill shape is chosen. */
function ensureBillsDatalist() {
  if (billsDatalistStarted) return;
  billsDatalistStarted = true;
  fetch("/bills/index.json").then((r) => (r.ok ? r.json() : null)).then((data) => {
    const rows = (data?.bills || []).filter((b) => b.jurisdiction === "federal" && Number(b.parliament) >= 47);
    const dl = $("ask-bills-list");
    if (!dl) return;
    for (const b of rows) dl.appendChild(Object.assign(document.createElement("option"), { value: b.short_title || b.title }));
  }).catch(() => { /* the slot still takes a typed title */ });
}

/** The builder sits closed behind "Build a question" and leaves with the
 *  samples once a question is asked. */
function setAskBuilderHidden(hidden) {
  const box = $("ask-guided") || $("ask-builder");
  if (box) box.hidden = hidden;
}

function initAskBuilder() {
  if (!$("ask-builder")) return;
  try { const saved = localStorage.getItem("opax-ask-shape"); if (saved && ASK_SHAPES[saved]) askBuilder.shape = saved; } catch { /* default shape */ }
  const topics = $("ask-topics-list");
  for (const name of Object.values(TOPICS)) topics.appendChild(Object.assign(document.createElement("option"), { value: name }));
  renderAskBuilder();
  // On a phone the builder starts open: with the free box, the starters and
  // the builder, the idle page has something to do on its first screen.
  if (matchMedia("(width < 700px)").matches && $("ask-guided")) $("ask-guided").open = true;
  $("ask-builder-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = askBuilderQuestion();
    if (!q) return;
    $("ask-input").value = q;
    $("ask-input").dispatchEvent(new Event("input", { bubbles: true }));
    replaceRoute(askHash(q, askKind()));
    setCrumbs(crumbsFor("/ask"));
    runAsk(q, "builder");
    bringAskIntoView();
  });
}

$("ask-copylink").addEventListener("click", (e) => {
  const q = lastAsk.question || $("ask-input").value.trim();
  if (!q) return;
  copyText(siteUrl(askHash(q, askKind())), e.currentTarget.querySelector("span") || e.currentTarget);
});

mountExportMenu($("ask-export-picker"), (format) => {
  exportSources(format, lastAsk.sources,
    [`# question: ${lastAsk.question}`, `# note: sources retrieved for a generated answer`],
    "opax-ask-sources");
});

/** The answer on the page becomes the first exchange of a conversation, and
 *  the reader's next question is asked there. What the "Continue in a
 *  conversation" button did, now what any follow-up on the page does.
 *  route() is async, so the question cannot be sent here: it would land in
 *  the thread before initChat seeds it, and the seed would replace it (one
 *  tap opened the conversation, a second asked). It waits for initChat. */
let chatAskOnArrival = null; // {question, carry}: asked once the seeded thread is drawn
function openConversationFrom(ask, question, carry) {
  if (!ask?.question || !ask?.answer) return false;
  try { sessionStorage.setItem("opax-chat-seed", JSON.stringify(ask)); } catch { /* still usable unseeded */ }
  chatAskOnArrival = question ? { question, carry } : null;
  goRoute("/chat");
  return true;
}
function takeChatArrival() {
  const arriving = chatAskOnArrival;
  chatAskOnArrival = null;
  return arriving;
}
/** A follow-up chosen under the answer on the Ask page. */
function askFollowupHandler(ask) {
  return (item) => openConversationFrom(ask, item.question, item);
}
$("ask-keep-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("ask-keep-input").value.trim();
  if (!q) return;
  if (openConversationFrom(lastAsk, q)) $("ask-keep-input").value = "";
});

/** A suggested question, chosen: into the box, into the URL, and asked. */
function askSuggestion(q) {
  setQueryValue("ask-input", q);
  replaceRoute(askHash(q));
  setCrumbs(crumbsFor("/ask"));
  runAsk(q, "chip");
  bringAskIntoView();
}

/** A sample question: a plain link (concept 5), which asks it in place. */
function suggestionChip(q) {
  const a = document.createElement("a");
  a.className = "ask-sample";
  a.href = askHash(q);
  a.textContent = q;
  a.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    trackOutcome("opax_chip", { chip_kind: "ask" });
    askSuggestion(q);
  });
  return a;
}

/** Keep reviewed starting questions available after an answer, without repeats. */
// When two questions ask the same thing: a copy of src/question-key.ts, kept
// identical by test/ask-money-readings.test.mjs.
// question-key:begin
// Whitespace is collapsed first, so every pattern matches single spaces.
const QUESTION_YEAR = '(?:19|20)\\d{2}(?: ?[/–—‑-] ?(?:(?:19|20)\\d{2}|\\d{2}))?'
const QUESTION_PREFIX = '(?:fy ?|financial years? )?'
const QUESTION_PERIODS = [
  new RegExp('\\b(?:(?:in|during|for|since|from|after|before|until|through|over|across|between|starting|beginning) )?(?:the )?' + QUESTION_PREFIX + QUESTION_YEAR + '(?: (?:to|and|through|until|or) (?:the )?' + QUESTION_PREFIX + QUESTION_YEAR + ')?(?: (?:onwards?|and later|to date|to now))?', 'gi'),
  /\b(?:(?:in|over|during|for|across) )?(?:the )?(?:last|past|previous|recent) (?:(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|few|several|couple of|couple|number of) )?(?:(?:financial|disclosure) )?(?:years?|decade|months?|weeks?|days?)\b/gi,
  /\b(?:(?:in|during|for|over) )?(?:the )?(?:this|current|latest|most recent) (?:financial )?(?:year|decade)\b/gi,
  /\b(?:(?:in|over|across|for) )?(?:all years|all time|recent years|recently|lately|these days|nowadays)\b/gi,
]
function questionKey(question, withoutPeriod = false) {
  let text = String(question || '').normalize('NFKC').toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/\s+/g, ' ')
  if (withoutPeriod) for (const period of QUESTION_PERIODS) text = text.replace(period, ' ')
  return text.replace(/^ ?(?:and|so|ok|okay|please) /, '').replace(/[^a-z0-9']+/g, ' ').trim()
}
/** True when `candidate` repeats `asked`, or is `asked` without its period phrase. */
function sameQuestion(candidate, asked) {
  const key = questionKey(candidate)
  return !!key && (key === questionKey(asked) || key === questionKey(asked, true))
}
// question-key:end

function suggestedQuestions(asked = "", limit = 4) {
  // "Ask something else" offers different questions: never the one just asked,
  // a rewording of it in case or punctuation, or it without its period phrase.
  const seen = new Set();
  return [...featuredSuggestions, ...suggestions].filter((question) => {
    if (typeof question !== "string") return false;
    const key = questionKey(question);
    if (!key || seen.has(key) || (asked && sameQuestion(question, asked))) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
}

/**
 * Suggested questions as home-page cards. They exist to start a first journey,
 * so they leave the moment a question is asked (runAsk hides the block); under
 * the answer, renderAskAgainChips brings a fresh four back.
 */
function renderChips() {
  // An ask already underway (status set synchronously at runAsk start) or
  // answered: the chips and the front page stay out of the way.
  if (askInPlay()) return;
  if (!suggestions.length) return;
  const row = $("chip-row");
  for (const el of row.querySelectorAll(".ask-sample")) el.remove();
  const picks = suggestedQuestions();
  for (const q of picks) row.appendChild(suggestionChip(q));
  $("ask-chips").hidden = false;
  setAskBuilderHidden(false);
}

/** "Ask something else" under an answer: four examples, never the one just answered. */
function renderAskAgainChips() {
  const box = $("ask-again"), row = $("ask-again-row");
  if (!box || !row || !suggestions.length) return;
  row.replaceChildren();
  const picks = suggestedQuestions(lastAsk.question);
  for (const q of picks) row.appendChild(suggestionChip(q));
  box.hidden = !picks.length;
}

/**
 * Next steps under a calculated money answer ("From disclosed receipts"). The
 * answer's own "Explore these records" link carries the map's filters, and
 * its table names the leading donor; both are read from the answer text the
 * Worker wrote (src/ask-money.ts), so nothing is invented here.
 */
function moneyNextSteps(answer) {
  const text = String(answer || "");
  const explore = /\[Explore these records\]\(([^\s()]+)\)/.exec(text);
  const href = explore && safeAnswerLink(explore[1]);
  let map = null;
  if (href) {
    const url = new URL(href, "https://opax.com.au");
    // The map applies these exact donor, party, jurisdiction and year filters.
    // Keep the validated relative URL so a next step also stays in a preview.
    if (url.pathname === "/money") map = href;
  }
  const table = /\|\s*(Source → party|Source|Donor → party|Donor|Recipient party)\s*\|[^\n]*\n\|[^\n]*\n\|\s*([^|\n]+?)\s*\|/.exec(text);
  let donor = "";
  if (table?.[1] === "Source" || table?.[1] === "Donor") donor = table[2];
  else if (table?.[1] === "Source → party" || table?.[1] === "Donor → party") donor = table[2].split(" → ")[0].trim();
  // A table cell can be a markdown link to the donor's page: the step names the donor, never the markup.
  donor = donor.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*/g, "").trim();
  let receipts = null;
  if (map) {
    const url = new URL(map, "https://opax.com.au");
    const supported = new Set(['jur', 'type', 'party', 'industry', 'focus', 'from', 'to', 'q', 'min']);
    // A receipt list must represent the entire selection, never discard a
    // graph-only condition (such as inflation or a journey) to make it fit.
    if (!url.hash && [...url.searchParams.keys()].every(key => supported.has(key)) &&
        (!url.searchParams.has('type') || url.searchParams.get('type') === 'receipts')) {
      receipts = '/money/receipts' + url.search;
    }
  }
  return { map, receipts, donor };
}

const MONEY_CALCULATION_NOTE = "Opax calculated these totals from selected public disclosure records. Open a source to explore the supporting funding records. Receipts include more than gifts, and this selection does not cover every donor.";
const PAY_CALCULATION_NOTE = "Opax worked these salaries out from the Remuneration Tribunal’s determinations and the Parliamentary Handbook’s record of who held each post. They are entitlements, not payslips, and leave out allowances, expenses and superannuation.";
const PAY_REPORTED_NOTE = "Opax ranked these from the total remuneration each body published in its annual report on the Transparency Portal, and from the rates the Remuneration Tribunal sets. A reported figure covers the time the person held the role that year; a set rate is per year.";

/** The fixed next steps under a pay answer: links the Worker chose (src/ask-pay.ts). */
function renderPayNextSteps(container, steps) {
  const links = (Array.isArray(steps) ? steps : []).flatMap((step) => {
    if (typeof step?.href !== "string" || !step.href.startsWith("/") || /[\u0000-\u0020]/.test(step.href) || !step.label) return [];
    try {
      const url = new URL(step.href, location.origin);
      if (url.origin !== location.origin || url.username || url.password) return [];
      // Keep the origin when serialising: a normalised path can start with //.
      return [{href:url.href, label:step.label}];
    } catch { return []; }
  });
  if (!links.length) return;
  const nav = document.createElement("nav");
  nav.className = "answer-money-next";
  nav.setAttribute("aria-label", "Next steps");
  for (const step of links.slice(0, 3)) {
    const a = document.createElement("a");
    a.className = "ui-button";
    a.href = step.href;
    a.textContent = step.label;
    nav.appendChild(a);
  }
  container.appendChild(nav);
}

function renderMoneyNextSteps(container, answer) {
  const { map, receipts, donor } = moneyNextSteps(answer);
  if (!map && !donor) return;
  const nav = document.createElement("nav");
  nav.className = "answer-money-next";
  nav.setAttribute("aria-label", "Next steps");
  if (receipts) {
    const a = document.createElement("a");
    a.className = "ui-button";
    a.href = receipts;
    a.textContent = "See matching receipts";
    nav.appendChild(a);
  }
  if (map) {
    const a = document.createElement("a");
    a.className = "ui-button";
    a.href = map;
    a.textContent = "Explore this funding on the money map";
    nav.appendChild(a);
  }
  if (donor) {
    const a = document.createElement("a");
    a.className = "ui-button";
    a.href = askHash(`What has parliament said about ${donor}?`);
    a.textContent = `Ask what parliament said about ${donor}`;
    nav.appendChild(a);
  }
  container.appendChild(nav);
}

// --- chat (keep asking) -----------------------------------------------------
// Follow-up questions for the answer on the Ask page are generated as soon as
// the answer lands, not when the reader chooses "Continue in a conversation": by
// then the chips are usually ready and the chat opens with them in place. The
// result rides on lastAsk (so the seed carries it); an unfinished fetch is
// registered so the chat view can await it instead of asking again.
let askFollowupsInflight = null; // {question, answer, promise}
function followupPassages(sources) {
  return (sources || [])
    .map((s) => ({ title: s.title || s.slug || "", text: (s.snippet || "").trim(),
      date: s.date, cited: s.cited === true,
      ...Object.fromEntries(['slug','kind','source','state','chamber','source_url','remuneration'].filter(key => s[key]).map(key => [key,s[key]])) }))
    .filter((p) => p.text)
    .slice(0, 8);
}
function normaliseFollowups(data) {
  return (data?.questions || [])
    .map((item) => (typeof item === "string" ? { question: item } : item))
    .filter((item) => item && typeof item.question === "string" && item.question.trim());
}
function prefetchAskFollowups(ask) {
  if (!ask?.question || !ask?.answer || ask.answered === false) return;
  if (ask.next?.length) {
    renderFollowups(ask.next, $("ask-followups"), askFollowupHandler(ask));
    return;
  }
  const passages = followupPassages(ask.sources);
  if (!passages.length) return;
  const promise = api("/api/followups", {
    method: "POST",
    headers: askHeaders({ "content-type": "application/json" }),
    body: JSON.stringify({ question: ask.question, answer: ask.answer, passages, person: ask.speaker || ask.subject_context?.name }),
  }).then((data) => {
    const questions = normaliseFollowups(data);
    if (questions.length && lastAsk === ask) {
      ask.next = questions;
      renderFollowups(questions, $("ask-followups"), askFollowupHandler(ask));
    }
    return questions;
  }).catch(() => []);
  askFollowupsInflight = { question: ask.question, answer: ask.answer, promise };
}

// The ask page's "Continue in a conversation" button seeds a conversation with the
// original question and answer; every later turn goes back to /api/ask with
// the prior turns as context, and each answer offers follow-up questions the
// Worker generated from the passages retrieved for that answer (a candidate it
// cannot ground in those passages is discarded, so a chip is never a question
// the record would refuse).
//
// Conversations are kept: every one in this browser's localStorage (twenty,
// newest first, inside a byte budget), and a signed-in reader's in their
// account as well, so the same threads open on another device. corpuskit's
// model without its anonymous server mirror - an account is the only thing
// that leaves the browser. The browser and the account reconcile on each
// conversation's `updated` clock: the newer write wins.

let chatThread = []; // {role: 'user'|'answer', text, sources?, next?, askedAs?}
let chatRestoreRequest = 0;
let chatKind = "all";
// A conversation may be held with ONE speaker's record rather than the whole
// corpus: a person page's "Ask about their speeches" opens one, and the name
// then travels as an explicit filter on every turn, so a follow-up that never
// names them again ("and on housing?") is still answered from their speeches.
// The Worker lets an explicit speaker win over anything it would infer from
// the wording (resolveAskScope), so the scope cannot drift mid-conversation.
let chatSpeaker = "";
let chatAbort = null;
let chatFollowAbort = null;
let chatTimer = null;
let chatBusy = false; // a question is in flight: the active thread is not replaced under it

const CHAT_STORE_KEY = "opax-chats";
const CHAT_STORE_MAX = 20;
const CHAT_STORE_BYTES = 1500000; // well inside localStorage's ~5 MB, with room for the rest of the site
let chatStore = null; // { v: 1, active: id|null, chats: [{ id, title, kind, created, updated, thread }] }
let chatMember; // undefined until /api/community/status answers; null when signed out
let chatSyncTimer = 0;
const chatSyncPending = new Set();

function isSavedChat(c) {
  return !!c && typeof c.id === "string" && /^[\w-]{8,64}$/.test(c.id) && Array.isArray(c.thread) &&
    c.thread.every((m) => m && (m.role === "user" || m.role === "answer") && typeof m.text === "string");
}

function chatTitleFor(thread) {
  const first = (thread.find((m) => m.role === "user")?.text || "").replace(/\s+/g, " ").trim();
  return first.length > 90 ? `${first.slice(0, 89).trimEnd()}…` : first || "Conversation";
}

function newSavedChat(kind, thread, speaker = "") {
  const t = Math.floor(Date.now() / 1000);
  return { id: crypto.randomUUID(), title: chatTitleFor(thread), kind, speaker, created: t, updated: t, thread };
}

function chatStoreRead() {
  if (chatStore) return chatStore;
  let data = null;
  try { data = JSON.parse(localStorage.getItem(CHAT_STORE_KEY) || "null"); } catch { /* unreadable or blocked: start empty */ }
  const chats = Array.isArray(data?.chats) ? data.chats.filter(isSavedChat).slice(0, CHAT_STORE_MAX) : [];
  chatStore = { v: 1, active: typeof data?.active === "string" && chats.some((c) => c.id === data.active) ? data.active : null, chats };
  // The one thread the tab kept before conversations were saved: carried over once.
  try {
    const legacy = JSON.parse(sessionStorage.getItem("opax-chat") || "null");
    if (!chats.length && Array.isArray(legacy?.thread) && legacy.thread.length) {
      const chat = newSavedChat(legacy.kind === "speech" ? "speech" : "all", legacy.thread.filter((m) => m && typeof m.text === "string"));
      if (isSavedChat(chat)) { chatStore.chats.unshift(chat); chatStore.active = chat.id; chatStoreWrite(); }
    }
    sessionStorage.removeItem("opax-chat");
  } catch { /* nothing carried over */ }
  return chatStore;
}

// What a saved answer keeps: everything the history renders, with the
// retrieval's long passages cut short and the list capped, so twenty
// conversations stay inside the budget. The thread in memory keeps it all.
function trimTurn(m) {
  if (m.role !== "answer") return m;
  const sources = Array.isArray(m.sources) ? m.sources : [];
  const kept = [...sources.filter((s) => s?.cited), ...sources.filter((s) => !s?.cited)].slice(0, 30).map((s) => {
    const out = {};
    for (const [k, v] of Object.entries(s || {})) out[k] = typeof v === "string" && v.length > 240 && k !== "href" && k !== "url" && k !== "source_url" && k !== "sourceUrl" ? `${v.slice(0, 239)}…` : v;
    return out;
  });
  return { ...m, sources: kept };
}

function chatStoreWrite() {
  const store = chatStoreRead();
  store.chats.sort((a, b) => b.updated - a.updated);
  store.chats = store.chats.slice(0, CHAT_STORE_MAX);
  const serialise = () => JSON.stringify({ v: 1, active: store.active, chats: store.chats.map((c) => ({ ...c, thread: c.thread.map(trimTurn) })) });
  let text = serialise();
  while (text.length > CHAT_STORE_BYTES && store.chats.length > 1) { store.chats.pop(); text = serialise(); }
  for (let attempt = 0; attempt < 3; attempt++) {
    try { localStorage.setItem(CHAT_STORE_KEY, text); return; }
    catch { if (store.chats.length <= 1) return; store.chats.pop(); text = serialise(); } // quota: the oldest goes first
  }
}

function activeChat(create) {
  const store = chatStoreRead();
  let chat = store.chats.find((c) => c.id === store.active) || null;
  if (!chat && create) { chat = newSavedChat(chatKind, []); store.chats.unshift(chat); store.active = chat.id; }
  return chat;
}

function saveChatSession() {
  if (!chatThread.length) return;
  const chat = activeChat(true);
  chat.kind = chatKind;
  chat.speaker = chatSpeaker;
  chat.thread = chatThread;
  chat.title = chatTitleFor(chatThread);
  chat.updated = Math.floor(Date.now() / 1000);
  chatStoreWrite();
  renderChatHistory();
  // Only a thread with an answer in it is worth an account write.
  if (chatThread.some((m) => m.role === "answer")) chatSyncLater(chat.id);
}

// A question the reader left before its answer came (navigated away, closed
// the tab) would sit at the end of the thread unanswered; it goes, so the
// conversation reopens on its last answer and the question can be put again.
function trimUnanswered(chat) {
  if (chat.thread.length && chat.thread[chat.thread.length - 1].role === "user") chat.thread.pop();
  return chat;
}

function loadChatSession() {
  const chat = activeChat(false);
  if (!chat) return;
  trimUnanswered(chat);
  chatThread = chat.thread;
  chatKind = chat.kind === "speech" ? "speech" : "all";
  chatSpeaker = savedSpeaker(chat);
}

/** A saved conversation's speaker scope, however old the record is. */
function savedSpeaker(chat) {
  return typeof chat?.speaker === "string" ? chat.speaker.trim() : "";
}

// A pending policy load must not restore a departed page or a closed dock.
function chatRestoreCurrent() {
  const route = routeRequest, surface = document.documentElement.dataset.chat;
  return () => route === routeRequest && surface === document.documentElement.dataset.chat && !$("panel-chat").hidden;
}
// An unavailable policy module must still leave a readable answer. Without its
// source classification, conservatively bound all prose, including source views.
function cappedChatPayload(value) {
  if (typeof value === 'string') {
    const words = value.match(/\S+/gu) || [];
    return words.length > 120 ? words.slice(0, 120).join(' ') + '…' : value;
  }
  if (Array.isArray(value)) return value.map(cappedChatPayload);
  if (!value || typeof value !== 'object') return value;
  const prose = ['answer', 'text', 'text_clean', 'body', 'snippet', 'passage', 'quote', 'quotes', 'evidence'];
  const passage = prose.map(key => value[key]).find(v => typeof v === 'string' || Array.isArray(v) && v.every(item => typeof item === 'string'));
  // Parallel fields and quote arrays are views of one bounded passage.
  const excerpt = cappedChatPayload(Array.isArray(passage) ? passage.join(' ') : passage || '');
  return Object.fromEntries(Object.entries(value).map(([key, val]) => [key,
    key === 'citations' ? {} : ['answer_ranges', 'answerRanges'].includes(key) ? [] :
    key === 'full_text_available' ? false :
    prose.includes(key) && (typeof val === 'string' || Array.isArray(val) && val.every(item => typeof item === 'string'))
      ? Array.isArray(val) ? [excerpt].filter(Boolean) : excerpt : cappedChatPayload(val)]));
}
async function chatPolicyReady(current = chatRestoreCurrent()) {
  try { await saDisplayReady; } catch {
    saFullTextFlag = 'false';
    saDisplayHelpers = { saDisplayPayload: cappedChatPayload };
  }
  return current();
}

async function openSavedChat(id) {
  const requested = ++chatRestoreRequest;
  if (!await chatPolicyReady() || requested !== chatRestoreRequest) return;
  const store = chatStoreRead();
  const chat = store.chats.find((c) => c.id === id);
  if (!chat || chatBusy) return;
  chatAbort?.abort();
  chatFollowAbort?.abort();
  store.active = id;
  trimUnanswered(chat);
  chatThread = chat.thread;
  chatKind = chat.kind === "speech" ? "speech" : "all";
  chatSpeaker = savedSpeaker(chat);
  chatStoreWrite();
  renderChatThread();
  renderChatHistory();
  requestChatFollowups();
  requestAnimationFrame(() => scrollChatToEnd());
}

function deleteSavedChat(id) {
  const store = chatStoreRead();
  if (chatBusy && store.active === id) return;
  store.chats = store.chats.filter((c) => c.id !== id);
  if (store.active === id) { store.active = null; chatThread = []; renderChatThread(); }
  chatStoreWrite();
  renderChatHistory();
  chatSyncPending.delete(id);
  if (chatMember) api(`/api/community/chats/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => { /* the browser copy is gone either way */ });
}

// The list under the head: every saved conversation, the open one marked,
// each a way back in and a way out. Hidden while there is only the one.
function renderChatHistory() {
  const box = $("chat-history");
  if (!box) return;
  const store = chatStoreRead();
  const chats = store.chats.filter((c) => c.thread.some((m) => m.role === "answer"));
  const wasOpen = !!box.querySelector("details[open]");
  box.replaceChildren();
  if (chats.length < 2 && !(chats.length === 1 && chats[0].id !== store.active)) { box.hidden = true; return; }
  box.hidden = false;
  const det = document.createElement("details");
  det.className = "chat-history-list";
  det.open = wasOpen;
  const sum = document.createElement("summary");
  sum.textContent = `Your conversations (${chats.length})`;
  det.appendChild(sum);
  const ul = document.createElement("ul");
  for (const c of chats) {
    const li = document.createElement("li");
    if (c.id === store.active) li.setAttribute("aria-current", "true");
    const open = document.createElement("button");
    open.type = "button";
    open.className = "chat-history-open";
    const title = document.createElement("span");
    title.textContent = c.title;
    const meta = document.createElement("span");
    meta.className = "chat-history-meta";
    const n = c.thread.filter((m) => m.role === "user").length;
    const updated = new Date(c.updated * 1000);
    meta.textContent = `${n} ${n === 1 ? "question" : "questions"} · ${updated.getDate()} ${MONTHS[updated.getMonth()]}`;
    open.append(title, meta);
    open.addEventListener("click", () => openSavedChat(c.id));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "chat-history-delete";
    del.setAttribute("aria-label", `Delete conversation: ${c.title}`);
    del.textContent = "Delete";
    del.addEventListener("click", () => deleteSavedChat(c.id));
    li.append(open, del);
    ul.appendChild(li);
  }
  det.appendChild(ul);
  const note = document.createElement("p");
  note.className = "fineprint";
  note.textContent = chatMember
    ? "Saved to your account and in this browser. "
    : "Saved in this browser. Sign in to keep them across devices. ";
  // Where conversations are kept is a privacy matter: the policy is one tap away.
  const policy = document.createElement("a");
  policy.href = "/privacy#privacy-questions";
  policy.textContent = "Privacy";
  note.appendChild(policy);
  det.appendChild(note);
  box.appendChild(det);
}

// --- the account mirror --------------------------------------------------------

async function chatAccount() {
  if (chatMember !== undefined) return chatMember;
  try { chatMember = (await api("/api/community/status"))?.member || null; }
  catch { chatMember = null; }
  return chatMember;
}

// Writes are debounced and fire-and-forget: a conversation is saved here
// first, and the account catches up a moment later.
function chatSyncLater(id) {
  chatSyncPending.add(id);
  clearTimeout(chatSyncTimer);
  chatSyncTimer = setTimeout(chatSyncPush, 1500);
}

async function chatSyncPush() {
  if (!(await chatAccount())) { chatSyncPending.clear(); return; }
  const store = chatStoreRead();
  for (const id of [...chatSyncPending]) {
    chatSyncPending.delete(id);
    const chat = store.chats.find((c) => c.id === id);
    if (!chat) continue;
    api(`/api/community/chats/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: chat.title, kind: chat.kind, speaker: chat.speaker || "", updated: chat.updated, thread: chat.thread.map(trimTurn) }),
    }).catch(() => { /* the browser has it; the next save tries again */ });
  }
}

// On opening the chat: pull the account's conversations and push any this
// browser has that the account lacks or holds older. Last write wins.
async function chatSyncPull() {
  const current = chatRestoreCurrent();
  if (!(await chatAccount())) { renderChatHistory(); return; }
  let remote;
  try { remote = (await api("/api/community/chats")).chats || []; } catch { return; }
  const store = chatStoreRead();
  let changed = false;
  for (const r of remote) {
    const local = store.chats.find((c) => c.id === r.id);
    if (local && local.updated >= r.updated_at) continue;
    if (chatBusy && r.id === store.active) continue;
    try {
      const { chat } = await api(`/api/community/chats/${encodeURIComponent(r.id)}`);
      const thread = Array.isArray(chat?.data?.thread) ? chat.data.thread : null;
      if (!thread || !isSavedChat({ id: chat.id, thread })) continue;
      const next = { id: chat.id, title: chat.title || chatTitleFor(thread), kind: chat.kind === "speech" ? "speech" : "all", speaker: savedSpeaker(chat.data), created: chat.created_at, updated: chat.updated_at, thread };
      if (local) Object.assign(local, next); else store.chats.push(next);
      changed = true;
    } catch { /* that one stays as it was */ }
  }
  for (const c of store.chats) {
    const r = remote.find((x) => x.id === c.id);
    if (c.thread.some((m) => m.role === "answer") && (!r || c.updated > r.updated_at)) chatSyncLater(c.id);
  }
  if (changed) {
    chatStoreWrite();
    if (await chatPolicyReady(current)) {
      const active = activeChat(false);
      if (active && active.thread !== chatThread && !chatBusy) { chatThread = active.thread; chatKind = active.kind; chatSpeaker = savedSpeaker(active); renderChatThread(); requestChatFollowups(); }
    }
  }
  renderChatHistory();
}

// "Start a new conversation": the open one stays in the list; the next
// question begins another. Docked, the assistant empties in place - the page
// underneath is what the reader was doing, and taking them off it to start a
// conversation would be taking away the thing the dock exists to avoid. On
// /chat the empty Ask box IS the fresh start, so that view still goes there.
function startNewConversation() {
  chatRestoreRequest++;
  chatAbort?.abort();
  chatFollowAbort?.abort();
  const store = chatStoreRead();
  store.active = null;
  chatStoreWrite();
  chatThread = [];
  chatSpeaker = ""; // a new conversation is with the whole record again
  chatAskOnArrival = null;
  try { sessionStorage.removeItem("opax-chat-seed"); } catch { /* nothing stored to forget */ }
  if (dockOpen) {
    chatFollower.stop();
    renderChatThread(); // the opening lede and its questions, back in the panel
    renderChatHistory(); // nothing is the open conversation now
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) $("chat-input").focus({ preventScroll: true });
    return;
  }
  resetAsk();
  goRoute("/ask");
}
// Two ways in, one behaviour: the line above the thread, and the dock bar's
// own "+", which stays put while the conversation scrolls past it.
$("chat-new")?.addEventListener("click", startNewConversation);
$("dock-new")?.addEventListener("click", startNewConversation);

async function initChat(manageFocus) {
  const requested = ++chatRestoreRequest;
  const current = chatRestoreCurrent();
  if (!await chatPolicyReady(current) || requested !== chatRestoreRequest) return;
  if (!chatThread.length) loadChatSession();
  // The waiting state's pieces, warmed now so a question's first frame does
  // not wait on a module fetch.
  import("/stages.js?v=5a008f79bb").catch(() => {});
  import("/wombat.js?v=1336d3c6d2").catch(() => {});
  try {
    const raw = sessionStorage.getItem("opax-chat-seed");
    if (raw) {
      sessionStorage.removeItem("opax-chat-seed");
      const seed = JSON.parse(raw);
      if (seed?.question && seed?.answer) {
        const store = chatStoreRead();
        // The same ask again re-opens its conversation (and its later turns);
        // a different ask begins a fresh one.
        const same = store.chats.find((c) => c.thread[0]?.text === seed.question && c.thread[1]?.text === seed.answer);
        if (same) {
          store.active = same.id;
          chatThread = same.thread;
          chatKind = same.kind === "speech" ? "speech" : "all";
          chatSpeaker = savedSpeaker(same);
          chatStoreWrite();
        } else {
          store.active = null;
          chatThread = [
            { role: "user", text: seed.question, fundingQuestion: seed.money_question },
            { role: "answer", text: seed.answer, sources: seed.sources || [], agentic: seed.agentic, research: seed.research, answered: seed.answered, reason: seed.reason, next_step: seed.next_step, is_overview_intent: seed.is_overview_intent, next: seed.next || undefined, subject_context: seed.subject_context, answer_status: seed.answer_status, evidence_excerpts: seed.evidence_excerpts, money_ranking: seed.money_ranking, money_context: seed.money_context, money_overview: seed.money_overview, pay_answer: seed.pay_answer, pay_next: seed.pay_next, pay_reported: seed.pay_reported, machine_written: seed.machine_written, machine_notice: seed.machine_notice, suggested_question: seed.suggested_question },
          ];
          chatKind = seed.kind === "speech" ? "speech" : "all";
          // An ask that was filtered to one speaker hands that filter on: the
          // conversation it opens is held with the same person, not the record
          // at large.
          chatSpeaker = typeof seed.speaker === "string" ? seed.speaker.trim() : "";
          saveChatSession();
        }
      }
    }
  } catch { /* a bad seed leaves the existing thread standing */ }
  renderChatThread();
  renderChatHistory();
  // A follow-up chosen on the Ask page is asked now, into the seeded thread.
  const arriving = takeChatArrival();
  if (arriving) sendChat(arriving.question, arriving.carry, "followup");
  else requestChatFollowups();
  chatSyncPull();
  // Land at the end of the thread: the history above is context, the last
  // answer, its chips and the input are the point of this view. The composer
  // is sticky at the viewport's foot, so scrolling IT into view moves nothing;
  // scroll the document to its end instead. Double-rAF so route()'s
  // scroll-to-top settles first.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!current() || requested !== chatRestoreRequest) return;
    // An empty thread opens with instructions above the suggested questions.
    // Scrolling to the end would hide those instructions under the phone header.
    if (chatThread.length) scrollChatToEnd();
    if (manageFocus) $("chat-input").focus({ preventScroll: true });
  }));
}

// The same thread renders in two places, and they scroll differently: on
// /chat the window carries it, docked it is the panel's own body. Everything
// that follows an answer down asks here which one is underneath it.
function chatViewport() {
  const box = document.documentElement.dataset.chat === "docked" ? $("chat-scroll") : null;
  if (box) return {
    target: box,
    top: () => box.scrollTop,
    end: () => Math.max(0, box.scrollHeight - box.clientHeight),
    to: (y, smooth) => box.scrollTo({ top: y, behavior: smooth ? "smooth" : "auto" }),
  };
  return {
    target: window,
    top: () => window.scrollY,
    end: () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    to: (y, smooth) => window.scrollTo({ top: y, behavior: smooth ? "smooth" : "auto" }),
  };
}

// --- following the answer down the page ---------------------------------------
// While a question is in flight the page keeps pace with what arrives - the
// steps, the passages being read, a word on a long wait, then the words of
// the answer - easing towards the end of the thread a little each frame
// rather than jumping, so each new line lands in view and the motion reads as
// one continuous movement down. A reader who scrolls up takes over: following
// pauses until they bring the view back to the end. Readers who ask for less
// motion get the end brought into view without the easing.
const chatFollower = (() => {
  let active = false, paused = false, raf = 0, observer = null, lastTop = 0, lastEnd = 0, view = null, moved = false;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nearEnd = () => { const v = active && view ? view : chatViewport(); return v.end() - v.top() < 120; };
  const tick = () => {
    raf = 0;
    if (!active || paused || !view) return;
    const target = view.end();
    const y = view.top();
    const gap = target - y;
    if (gap <= 0.5) return;
    moved = true;
    if (reduce()) { lastTop = Math.round(target); lastEnd = target; view.to(target); return; }
    const next = gap < 1.5 ? target : y + Math.max(1, gap * 0.16);
    lastTop = Math.round(next);
    lastEnd = target;
    view.to(next);
    raf = requestAnimationFrame(tick);
  };
  const nudge = () => { if (active && !paused && !raf) raf = requestAnimationFrame(tick); };
  const resume = () => { if (paused && nearEnd()) { paused = false; nudge(); } };
  const onWheel = (e) => { if (e.deltaY < 0) paused = true; };
  const onKey = (e) => { if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home") paused = true; };
  const onTouchStart = () => { paused = true; };
  const onScroll = () => {
    if (!view) return;
    // A viewport that grew (the docked panel opening to its full height as the
    // first answer arrives) shortens what there is to scroll and the browser
    // clamps the position for us. That is not the reader, so re-baseline
    // rather than hand them the wheel.
    const end = view.end();
    if (end < lastEnd) { lastEnd = end; lastTop = Math.min(lastTop, end); resume(); return; }
    lastEnd = end;
    // Our own frames land where we put them; a view that moved up is the reader's.
    if (view.top() < lastTop - 2) paused = true;
    resume();
  };
  return {
    start() {
      if (active) return;
      view = chatViewport();
      active = true;
      paused = false;
      moved = false;
      lastTop = Math.round(view.top());
      lastEnd = view.end();
      observer = new ResizeObserver(nudge);
      observer.observe($("chat-thread"));
      view.target.addEventListener("wheel", onWheel, { passive: true });
      view.target.addEventListener("touchstart", onTouchStart, { passive: true });
      view.target.addEventListener("touchend", resume, { passive: true });
      view.target.addEventListener("scroll", onScroll, { passive: true });
      addEventListener("keydown", onKey);
      nudge();
    },
    stop() {
      if (!active) return;
      active = false;
      observer?.disconnect();
      observer = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      view.target.removeEventListener("wheel", onWheel);
      view.target.removeEventListener("touchstart", onTouchStart);
      view.target.removeEventListener("touchend", resume);
      view.target.removeEventListener("scroll", onScroll);
      removeEventListener("keydown", onKey);
    },
    nudge,
    nearEnd,
    // Whether this run actually carried the view anywhere. An answer that came
    // back in one frame (the generation cache) streams without ever moving it.
    moved: () => moved,
  };
})();

function scrollChatToEnd() {
  const view = chatViewport();
  view.to(view.end(), matchMedia("(prefers-reduced-motion: no-preference)").matches);
}
// `landed`: the last answer has just arrived, so what sits under it (its
// sources, a carried-passage note) fades up after it in reading order. With
// `rise` the answer itself rises into the place the waiting state left, which
// a streamed answer already did as its first words came.
/**
 * Open a conversation about ONE person's record and ask the first question.
 * The name is canonicalised against the speaker directory first, because the
 * filter matches the corpus's own collaborator values exactly; a name the
 * corpus does not carry opens an ordinary unscoped conversation rather than a
 * scope that would silently retrieve nothing. Docked, the reader keeps the
 * page they are on - which on a person page is the person they are asking
 * about; on /chat the panel is already the page.
 */
async function askSpeakerInConversation(name, question) {
  if (chatBusy) return;
  chatAbort?.abort();
  chatFollowAbort?.abort();
  const store = chatStoreRead();
  store.active = null;
  chatStoreWrite();
  chatThread = [];
  chatSpeaker = "";
  chatKind = "speech";
  if (!chatIsPage()) openDock(); else renderChatThread();
  chatSpeaker = (await resolveSpeaker(name)) || "";
  chatKind = chatSpeaker ? "speech" : "all";
  renderChatScope();
  sendChat(question, undefined, "page");
}

/* A conversation held with one speaker says so, above the thread and for as
   long as it lasts: the reader can see what every answer is drawn from, and
   leave the scope in one click without losing the conversation. */
function renderChatScope() {
  const line = $("chat-scope");
  if (!line) return;
  line.hidden = !chatSpeaker;
  if (!chatSpeaker) { line.replaceChildren(); return; }
  const who = chatSpeaker;
  line.replaceChildren();
  const face = document.createElement("span");
  face.className = "chat-scope-face";
  const label = document.createElement("span");
  label.className = "chat-scope-label";
  label.append(`Asking `, Object.assign(document.createElement("strong"), { textContent: who }), `'s speeches`);
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "chat-scope-clear";
  clear.textContent = "Whole record";
  clear.title = "Ask the whole record instead";
  clear.setAttribute("aria-label", `Stop asking only ${who}'s speeches and ask the whole record`);
  clear.addEventListener("click", () => {
    chatSpeaker = "";
    // "Whole record" means the whole record: the speech-only kind the scope
    // forced goes with it, or the next answer would still be speeches alone.
    chatKind = "all";
    saveChatSession();
    renderChatScope();
    $("chat-input").focus({ preventScroll: true });
  });
  line.append(face, label, clear);
  loadPhotoMap().then(() => {
    const url = photoUrlFor(who);
    if (url && chatSpeaker === who) face.innerHTML = `<img src="${esc(url)}" alt="" width="26" height="26">`;
  });
}

function renderChatThread({ landed = false, rise = false } = {}) {
  // Recheck saved conversations against today's display policy on every restore.
  if (saDisplayHelpers) chatThread = chatThread.map(msg => {
    if (msg.role === 'user') return msg;
    const safe = saDisplayHelpers.saDisplayPayload({...msg, answer:msg.text}, saFullTextFlag);
    return {...msg, ...safe, text:safe.answer};
  });
  if (transcriptNoteHelpers) chatThread = chatThread.map(msg => {
    if (msg.role !== 'answer') return msg;
    const text = transcriptNoteHelpers.withTranscriptNote({answer:msg.text, sources:msg.sources, answered:msg.answered}, true).answer;
    return text === msg.text ? msg : {...msg, text};
  });
  syncAskChatViewport();
  renderChatScope();
  renderChatContext();
  const thread = $("chat-thread");
  thread.replaceChildren();
  $("chat-input").placeholder = chatThread.length ? "Ask a follow-up question…"
    : chatSpeaker ? `Ask about ${chatSpeaker}'s speeches…` : "Ask about politics, money or the record…";
  $("chat-new").hidden = !chatThread.length; // nothing to start anew from
  if ($("dock-new")) $("dock-new").hidden = !chatThread.length;
  if (!chatThread.length) {
    renderChatOpening(thread);
    return;
  }
  for (const msg of chatThread) {
    if (msg.role === "user") {
      const wrap = document.createElement("div");
      wrap.className = "chat-turn chat-turn-user";
      const p = document.createElement("p");
      p.textContent = msg.text;
      wrap.appendChild(p);
      thread.appendChild(wrap);
      // A follow-up the Worker rewrote before searching ("no he has been in
      // tons of grants" → "What grants has Barnaby Joyce been involved in?")
      // says so, so the reader can see what the record was asked.
      if (typeof msg.askedAs === "string" && msg.askedAs.trim()) {
        const note = document.createElement("p");
        note.className = "chat-asked-as";
        note.textContent = `Understood as: ${msg.askedAs.trim()}`;
        thread.appendChild(note);
      }
    } else {
      thread.appendChild(chatAnswerEl(msg));
    }
  }
  if (landed) {
    const answers = thread.querySelectorAll(".chat-turn-answer");
    const last = answers[answers.length - 1];
    if (last) {
      if (rise) last.classList.add("answer-in");
      let i = 0;
      for (const el of last.children) {
        if (el.classList.contains("answer")) continue;
        el.classList.add("answer-tail");
        el.style.setProperty("--i", String(i++));
      }
    }
  }
  const next = document.createElement("div");
  next.id = "chat-next";
  thread.appendChild(next);
}

/* An empty conversation is not a blank box. It says what this is and offers
   reviewed questions that start one, in the same card idiom the follow-ups
   under an answer use, so the first move and every later one read alike. */
function renderChatOpening(thread) {
  const hint = document.createElement("p");
  hint.className = "chat-hint";
  hint.textContent = "Ask about Australian politics, spending and the public record. Every answer is cited to the documents it was drawn from.";
  thread.appendChild(hint);
  const picks = suggestedQuestions("", 3);
  if (!picks.length) return;
  const row = document.createElement("div");
  row.className = "chat-next-btns chat-openers";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Questions to start with");
  for (const question of picks) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chat-next-btn";
    const text = document.createElement("span");
    text.textContent = question;
    const arrow = document.createElement("span");
    arrow.className = "next-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "→";
    b.append(text, arrow);
    b.addEventListener("click", () => sendChat(question, undefined, "chip"));
    row.appendChild(b);
  }
  thread.appendChild(row);
}

function syncAskChatViewport() {
  const form = $("chat-form");
  const viewport = window.visualViewport;
  if (!viewport || form.askViewportBound) return;
  form.askViewportBound = true;
  const update = () => {
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    form.style.setProperty("--ask-keyboard-bottom", `${covered}px`);
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  new ResizeObserver(update).observe(form);
  update();
}

function chatAnswerEl(msg) {
  const wrap = document.createElement("div");
  wrap.className = "chat-turn chat-turn-answer";
  // A researched answer carries its run under the answer (below); an older
  // stepped one keeps its line above.
  if (msg.agentic?.steps?.length && !msg.research?.trail?.length) {
    const line = document.createElement("div");
    wrap.appendChild(line);
    renderAskStepsLine(line, msg.agentic);
  }
  if (modelWrittenAnswer(msg, msg.text)) wrap.insertAdjacentHTML('beforeend', machineLabelHTML());
  if (msg.money_overview) {
    const overview = document.createElement("div");
    overview.className = "answer-overview";
    renderAnswerOverview(overview, msg.money_overview);
    wrap.appendChild(overview);
  }
  const body = document.createElement("div");
  body.className = "answer";
  const citedSources = (msg.sources || []).filter((s) => s.cited);
  body.askEvidence = citedSources.length ? citedSources : (msg.sources || []);
  // A blank answer is kept as the fixed words "(no answer)", which no model wrote.
  if (msg.text === "(no answer)" && !msg.money_overview) wrap.querySelector(".ui-machine")?.remove();
  renderAnswer(body, msg.text || "(no answer)", msg);
  if (msg.pay_answer) renderPayNextSteps(body, msg.pay_next);
  wrap.appendChild(body);
  // The error notice: one line under the answer, above its sources, wherever the label is.
  const notice = wrap.querySelector(".ui-machine") ? answerNoticeText(msg, msg.text) : "";
  if (notice) {
    const line = document.createElement("p");
    line.className = "answer-notice";
    renderAnswerNotice(line, notice);
    wrap.appendChild(line);
  }
  const sources = msg.sources || [];
  const researchExtras = researchSourceExtras(msg.research, sources);
  if (sources.length || researchExtras.length) {
    // Collapsed by default: in a running conversation the sources are a
    // reference, not the reading path between an answer and the composer.
    const cited = sources.filter((s) => s.cited);
    const shown = (cited.length ? cited : sources);
    const rest = sources.filter((s) => !shown.includes(s));
    const det = document.createElement("details");
    det.className = "chat-sources";
    det.open = msg.answered === false;
    const sum = document.createElement("summary");
    sum.textContent = `Sources (${sources.length + researchExtras.length})`;
    det.appendChild(sum);
    if (msg.pay_answer || msg.money_ranking || shown.some(s => /^receipt-(?:ranking|comparison|years)-/.test(s.resource || ""))) {
      const note = document.createElement("p");
      note.className = "fineprint";
      note.textContent = msg.pay_answer ? (msg.pay_reported ? PAY_REPORTED_NOTE : PAY_CALCULATION_NOTE) : MONEY_CALCULATION_NOTE;
      det.appendChild(note);
    }
    const ol = document.createElement("ol");
    ol.className = "source-list chat-source-list";
    shown.forEach((s, i) => ol.appendChild(sourceItem(s, i + 1, true)));
    det.appendChild(ol);
    if (researchExtras.length) {
      const used = document.createElement("div");
      used.className = "ask-research-sources";
      renderResearchSources(used, researchExtras, { alone: !sources.length });
      det.appendChild(used);
    }
    if (rest.length) {
      const more = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `Also retrieved (${rest.length})`;
      more.appendChild(summary);
      det.appendChild(more);
      const ol2 = document.createElement("ol");
      ol2.className = "source-list";
      rest.forEach((s) => ol2.appendChild(sourceItem(s, null, true)));
      more.appendChild(ol2);
    }
    wrap.appendChild(det);
  }
  if (msg.research?.trail?.length) {
    const trail = document.createElement("div");
    wrap.appendChild(trail);
    renderAskResearch(trail, msg.research, msg.agentic?.ms);
  }
  if (msg.carried) {
    const p = document.createElement("p");
    p.className = "fineprint";
    p.textContent = msg.carried.source
      ? `This suggested follow-up drew on a passage from “${msg.carried.source}”, retrieved for the previous answer.`
      : "This suggested follow-up drew on a passage retrieved for the previous answer.";
    wrap.appendChild(p);
  }
  if (msg.next?.length) {
    const next = document.createElement('div');
    renderFollowups(msg.next, next, item => sendChat(item.question, item, "followup"));
    wrap.appendChild(next);
  }
  return wrap;
}

async function renderChatContext() {
  const slot = $("chat-person-context");
  if (!slot) return;
  const last = [...chatThread].reverse().find(msg => msg.role === 'answer');
  const context = last?.subject_context;
  slot.hidden = true;
  $("panel-chat").classList.toggle('has-person-context', !!context);
  if (!context || (chatSpeaker && chatSpeaker !== context.name)) return;
  await Promise.allSettled([askPersonReady, loadPhotoMap()]);
  if (chatThread.includes(last) && [...chatThread].reverse().find(msg => msg.role === 'answer') === last) {
    const dot = document.createElement('span');
    dot.innerHTML = partyDotHTML(context.party);
    // subject_context is a typed server projection; the model cannot supply
    // its identity fields. Saved chats retain the projection.
    askPerson?.renderPersonContext(slot, context, {portrait: photoUrlFor(context.name) || '', partyDot: dot, });
  }
}

async function requestChatFollowups() {
  if (chatFollowAbort) chatFollowAbort.abort();
  const last = chatThread[chatThread.length - 1];
  const asked = chatThread[chatThread.length - 2];
  if (!last || last.role !== "answer" || asked?.role !== "user" || last.answered === false) return;
  if (last.next?.length) { renderChatNext(last.next); return; } // generated once, kept on the message
  const passages = followupPassages(last.sources);
  if (!passages.length) return; // no passages, no follow-ups — never a spinner
  const myAbort = new AbortController();
  chatFollowAbort = myAbort;
  try {
    // The Ask page started generating these the moment its answer landed;
    // if that fetch is still running for this very turn, wait for it.
    const inflight = askFollowupsInflight;
    const reuse = inflight && inflight.question === asked.text && inflight.answer === last.text;
    const questions = reuse
      ? await inflight.promise
      : normaliseFollowups(await api("/api/followups", {
          method: "POST",
          headers: askHeaders({ "content-type": "application/json" }),
          body: JSON.stringify({ question: asked.text, answer: last.text, passages, person: chatSpeaker || last.subject_context?.name }),
          signal: myAbort.signal,
        }));
    if (chatFollowAbort !== myAbort || chatThread[chatThread.length - 1] !== last) return;
    if (!questions.length) return;
    last.next = questions;
    saveChatSession();
    // They arrive under the answer, above the sticky composer, and are brought
    // fully into view for a reader at the end of the thread. Measured before
    // they land: once rendered they are what moves the end. A reader who has
    // scrolled up to read is left where they are.
    const wasAtEnd = chatFollower.nearEnd();
    renderChatThread();
    if (wasAtEnd) requestAnimationFrame(() => scrollChatToEnd());
  } catch { /* follow-ups are an extra, never an error */ }
}

function renderChatNext(questions) {
  const last = chatThread[chatThread.length - 1];
  if (last?.role === 'answer' && last.next?.length) { renderChatThread(); return; }
  const next = $("chat-next");
  renderFollowups(questions, next, (item) => sendChat(item.question, item, "followup"));
}

function renderFollowups(questions, next, onSelect, caption) {
  if (!next || !questions.length) return;
  next.hidden = false;
  next.replaceChildren();
  next.className = "chat-next";
  if (caption) {
    const note = document.createElement("p");
    note.className = "chat-next-note";
    note.textContent = caption;
    next.appendChild(note);
  }
  const row = document.createElement("div");
  row.className = "chat-next-btns";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Suggested follow-up questions");
  for (const raw of questions.slice(0, 4)) {
    // Sessions saved before follow-ups carried evidence stored plain strings.
    const item = typeof raw === "string" ? { question: raw } : raw;
    if (!item?.question) continue;
    const b = document.createElement("button");
    b.type = "button";
    // They land together but read as a list, so they arrive as one: rise-in
    // staggers off --i, and the stylesheet drops the motion under
    // prefers-reduced-motion.
    b.className = "chat-next-btn ui-button rise-in";
    b.dataset.variant = 'quiet';
    b.style.setProperty("--i", String(row.children.length));
    const text = document.createElement("span");
    text.textContent = item.label || item.question;
    const arrow = document.createElement("span");
    arrow.className = "next-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "→";
    b.append(text, arrow);
    const position = row.children.length + 1;
    b.addEventListener("click", () => {
      trackOutcome('opax_ask_followup_click', {position, kind: item.kind || 'detail'});
      onSelect(item);
    });
    row.appendChild(b);
  }
  next.appendChild(row);
}

async function sendChat(question, carry, trigger = "submit") {
  const q = String(question || "").trim();
  if (!q) return;
  if (chatAbort) chatAbort.abort();
  if (chatFollowAbort) chatFollowAbort.abort();
  const myAbort = new AbortController();
  chatAbort = myAbort;
  chatBusy = true;
  if (!await chatPolicyReady() || chatAbort !== myAbort || myAbort.signal.aborted) {
    if (chatAbort === myAbort) chatBusy = false;
    return;
  }
  // Everything before this question travels as context for the retrieval.
  // A user turn travels as the question the record was actually asked: the
  // money path's resolved question, or the Worker's standalone rewrite of a
  // follow-up, and only otherwise the words as typed.
  const {context, prior_resources: priorResources} = (await import("/chat-context.js?v=followup-1")).chatContext(chatThread, q);
  // A chip's question was proven against a passage retrieved for the PREVIOUS
  // answer; fresh retrieval on the chip's wording alone can miss that passage,
  // so the proof travels with the click as one extra context turn (appended
  // after the slice, so it cannot be trimmed away). Typed follow-ups carry
  // the cited source hints above and re-read the original records.
  if (carry?.evidence) {
    context.push({
      author: "answer",
      text: `From the record${carry.source ? ` (${carry.source})` : ""}: "${carry.evidence}"`,
    });
  }
  const userTurn = { role: "user", text: q };
  chatThread.push(userTurn);
  saveChatSession();
  renderChatThread();
  // A chosen follow-up leaves a half-typed question in the box alone.
  if ($("chat-input").value.trim() === q) $("chat-input").value = "";
  $("chat-send").disabled = true;
  // The waiting state: the animal on its track, and beneath it the steps the
  // answer moves through (stages.js) as the Worker reports them - the stream
  // opening, searching, retrieved, writing - so the run never claims work
  // that has not happened. The status line announces each step once; the
  // run itself is not a live region.
  const STEP_LABEL = { question: "Reading your question", search: "Searching the record", write: "Writing the answer" };
  const announce = (message) => {
    setStatus($("chat-status"), message);
    $("chat-status").classList.add("visually-hidden"); // announced, not displayed
  };
  const slot = document.createElement("div");
  slot.className = "chat-pending";
  const track = document.createElement("div");
  track.className = "chat-pending-animal";
  slot.appendChild(track);
  $("chat-thread").appendChild(slot);
  chatFollower.start();
  const alive = () => chatAbort === myAbort && slot.isConnected;
  let trundler = null;
  let stages = null;
  // A stepped answer lists its lookups instead of the three fixed steps.
  let steps = null;
  // What the events have said so far, replayed onto the run when its module
  // lands: a step the events have already passed mounts done.
  let step = "question";
  let cached = false;
  let reading = [];
  let note = "";
  announce(`${STEP_LABEL.question}.`);
  import("/wombat.js?v=1336d3c6d2")
    .then((mod) => {
      if (!alive()) return;
      trundler = mod.mountWombat(track, { label: "", ...PAGE_LOADER });
    })
    .catch(() => { /* the run beneath carries the state */ });
  import("/stages.js?v=5a008f79bb")
    .then((mod) => {
      if (!alive() || steps) return;
      stages = mod.mountStages(slot);
      if (cached) stages.complete(); else stages.set(step);
      if (reading.length) stages.reading(reading);
      if (note) stages.note(note);
      chatFollower.nudge();
    })
    .catch(() => { /* the status line has it covered */ });
  const setStep = (key) => {
    if (step === key) return;
    step = key;
    stages?.set(key);
    announce(`${STEP_LABEL[key]}.`);
  };
  const setNote = (text) => { note = text; stages?.note(text); };
  const liftAway = () => (stages ? stages.exit() : Promise.resolve());
  const started = Date.now();
  clearInterval(chatTimer);
  chatTimer = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    if (s >= 10 && alive()) setNote(`Still digging (${s}s). Long questions can take up to two minutes.`);
  }, 5000);
  let live = null;
  try {
    // A scoped conversation sends its speaker on EVERY turn, not only the
    // first: the Worker gives an explicit filter precedence over anything it
    // would read out of the wording, so "and on housing?" stays with them.
    const chatBody = JSON.stringify({
      question: q,
      kind: ['vote','compare'].includes(carry?.kind) ? 'all' : chatSpeaker ? "speech" : chatKind,
      ...(chatSpeaker && !['vote','compare'].includes(carry?.kind) ? { speaker: chatSpeaker } : {}),
      context,
      prior_resources: priorResources.slice(0, 6),
    });
    // The answer streams into a provisional turn beneath the waiting state;
    // the finished thread re-renders from chatThread as before.
    let liveWrap = null;
    let streamed = false;
    let handoff = Promise.resolve();
    const data = await askRecord(chatBody, myAbort.signal, {
      open() { if (alive()) setStep("search"); },
      status(payload) {
        if (!alive()) return;
        const phase = payload?.phase;
        if (phase === "step" && payload.step) {
          // The first lookup takes the fixed steps' place; each one after
          // adds its own row.
          if (!steps) {
            stages?.destroy();
            stages = null;
            steps = liveAskSteps(slot, alive);
          }
          steps.step(payload.step);
          chatFollower.nudge();
          return;
        }
        if (phase === "writing" && steps) { steps.writing(); chatFollower.nudge(); return; }
        if (phase === "cached") { cached = true; stages?.complete(); }
        else if (phase === "searching") setStep("search");
        else if (phase === "retrieved") {
          reading = (payload.sources || []).map((s) => s?.title).filter(Boolean).slice(0, 3);
          stages?.reading(reading);
          setStep("write");
        }
        else if (phase === "writing" || phase === "reading") setStep("write");
      },
      delta(text) {
        if (!alive()) return;
        // Without the policy helper, show only the bounded complete answer.
        if (saDisplayHelpers?.saDisplayPayload === cappedChatPayload) return;
        if (!live) {
          liveWrap = document.createElement("div");
          liveWrap.className = "chat-turn chat-turn-answer answer-in";
          liveWrap.hidden = true;
          const body = document.createElement("div");
          body.className = "answer";
          // Three quiet dots under the text while it is still arriving.
          const dots = document.createElement("span");
          dots.className = "answer-dots";
          dots.setAttribute("aria-hidden", "true");
          dots.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
          liveWrap.append(body, dots);
          if (typeof machineNoticeHelpers?.MACHINE_NOTICE === "string") {
            const line = document.createElement("p");
            line.className = "answer-notice";
            renderAnswerNotice(line, machineNoticeHelpers.MACHINE_NOTICE);
            liveWrap.append(line);
          }
          // Only a model's words stream, so they are labelled from the first of them.
          liveWrap.insertAdjacentHTML("afterbegin", machineLabelHTML());
          slot.insertAdjacentElement("afterend", liveWrap);
          live = streamRenderer(body, alive);
        }
        live.push(text);
        if (!streamed) {
          streamed = true;
          // The first words: the run finishes and lifts away, and the answer
          // rises into the space it leaves.
          stages?.complete();
          handoff = liftAway().then(() => {
            if (!alive() || !streamed) return;
            slot.hidden = true;
            liveWrap.hidden = false;
            chatFollower.nudge();
          });
        }
      },
      retry() {
        if (!alive()) return;
        streamed = false;
        live?.reset();
        if (liveWrap) liveWrap.hidden = true;
        slot.hidden = false;
        stages?.reset();
        step = "write";
        stages?.set(step);
        setNote("Reading the record again.");
        announce("Reading the record again.");
      },
    }, trigger);
    live?.stop();
    if (chatAbort !== myAbort) return;
    if (data.money_ranking && typeof data.money_question === "string") userTurn.fundingQuestion = data.money_question;
    live?.stop();
    if (chatAbort !== myAbort) return;
    if (data.money_ranking && typeof data.money_question === "string") userTurn.fundingQuestion = data.money_question;
    if (typeof data.asked_as === "string" && data.asked_as.trim() && data.asked_as.trim() !== q) userTurn.askedAs = data.asked_as.trim();
    chatThread.push({
      role: "answer",
      text: (data.answer || "").trim() || "(no answer)",
      agentic: data.agentic,
      research: researchOf(data, steps?.steps()),
      next: data.followups,
      is_overview_intent: data.is_overview_intent,
      subject_context: data.subject_context || (chatSpeaker ? [...chatThread].reverse().find(msg => msg.subject_context?.name === chatSpeaker)?.subject_context : undefined),
      answered: data.answered,
      reason: data.reason,
      next_step: data.next_step,
      answer_status: data.answer_status,
      // Whether a model wrote this turn, kept so a reopened conversation labels it the same way.
      machine_written: data.machine_written,
      machine_notice: data.machine_notice,
      suggested_question: data.suggested_question,
      money_ranking: data.money_ranking,
      money_context: data.money_context,
      money_overview: data.money_overview,
      pay_answer: data.pay_answer,
      pay_next: data.pay_next,
      pay_reported: data.pay_reported,
      evidence_excerpts: data.evidence_excerpts,
      sources: (data.sources || []).map((source) => ({
        ...source,
        cited: source.cited ?? Object.keys(data.citations || {}).some((key) => key.split("/")[0] === source.resource),
        answerRanges: Object.entries(data.citations || {})
          .filter(([key]) => key.split("/")[0] === source.resource)
          .flatMap(([, ranges]) => Array.isArray(ranges) ? ranges : []),
      })),
      // Disclosed under the answer: the carried passage is real corpus text,
      // but this turn's retrieval did not necessarily surface it itself.
      ...(carry?.evidence ? { carried: { source: carry.source || "" } } : {}),
    });
    saveChatSession();
    if (streamed) {
      await handoff;
    } else {
      // Nothing streamed (a position answer is built whole; a money answer
      // comes back at once): the run finishes and lifts away first, then the
      // finished answer rises into its place.
      stages?.complete();
      await liftAway();
      // The whole answer lands at once: the reader starts at its top, not
      // its end, so following stops before it renders.
      chatFollower.stop();
    }
    if (chatAbort !== myAbort) return;
    // A stream the reader watched arrive has already carried them to the end
    // of it. One that came back in a single frame - the generation cache
    // answering at once - never moved the view, and would leave them at the
    // top of the whole conversation with the new answer somewhere below. That
    // reads like a whole answer, so it lands like one.
    const followed = chatFollower.moved();
    renderChatThread({ landed: true, rise: !streamed });
    announce("Answer ready.");
    requestChatFollowups();
    if (!streamed || !followed) {
      // The reader starts at the answer's top, not its end.
      const answers = $("chat-thread").querySelectorAll(".chat-turn-answer");
      answers[answers.length - 1]?.scrollIntoView({ block: "start" });
    }
  } catch (err) {
    if (chatAbort !== myAbort) return;
    renderChatThread(); // clears the wombat slot and any half-streamed turn
    const p = document.createElement("p");
    p.className = "chat-error";
    p.textContent = err.name === "AbortError"
      ? "Cancelled."
      : `${askErrorSentence(err)} The record is still there; try again.`;
    $("chat-thread").appendChild(p);
  } finally {
    live?.stop();
    trundler?.destroy?.();
    stages?.destroy?.();
    steps?.destroy();
    if (chatAbort === myAbort) {
      chatFollower.stop();
      chatBusy = false;
      clearInterval(chatTimer);
      $("chat-send").disabled = false;
    }
  }
}

$("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("chat-input").value.trim();
  if (q) sendChat(q);
});

// --- the docked assistant -----------------------------------------------------
// There is one conversation, and it renders in one place: #panel-chat. On
// /chat that panel IS the page. Everywhere else html[data-chat="docked"] lifts
// the same element into a panel in the corner, opened by the launcher. Nothing
// about the thread, the saved conversations, the streaming or the follow-ups
// differs between the two - the dock is a frame around the surface that was
// already there, not a second chat with its own state to drift.

let dockOpen = false;
// What opened the dock, for focus to return to where the header has no launcher.
let dockOpener = null;
let voiceAssistant = null;
let voiceLoading = false;

const chatIsPage = () => document.documentElement.dataset.panel === "chat";

/** Called by showPanel on every route: the dock decides what the corner holds. */
function syncAssistant(name) {
  const onChatPage = name === "chat";
  if (onChatPage) dockOpen = false;
  else if (dockOpen) $("panel-chat").hidden = false;
  document.documentElement.dataset.chat = onChatPage ? "page" : dockOpen ? "docked" : "";
  const launcher = $("chat-launcher");
  launcher.hidden = onChatPage;
  launcher.setAttribute("aria-expanded", String(dockOpen));
  // A question still in flight keeps writing into a panel nobody can see:
  // it may finish there, but nothing should be scrolled on its behalf.
  if ($("panel-chat").hidden) { chatFollower.stop(); voiceAssistant?.close(); }
  syncChatEdges();
}

/* Which edges of the docked thread have something behind them. The stylesheet
   fades those, so what is running under the bar or behind the composer looks
   like it continues, and a thread that has reached an end keeps a clean edge
   there. */
function syncChatEdges() {
  const box = $("chat-scroll");
  if (document.documentElement.dataset.chat !== "docked") { delete box.dataset.fade; return; }
  const above = box.scrollTop > 6;
  const below = box.scrollHeight - box.clientHeight - box.scrollTop > 6;
  box.dataset.fade = above && below ? "both" : above ? "top" : below ? "bottom" : "none";
}
$("chat-scroll").addEventListener("scroll", syncChatEdges, { passive: true });
// The thread grows as an answer streams and as its sources and follow-ups
// land; each of those moves an edge.
new ResizeObserver(syncChatEdges).observe($("chat-thread"));

function openDock() {
  if (chatIsPage()) return;
  dockOpen = true;
  dockOpener = document.activeElement;
  document.documentElement.dataset.chat = "docked";
  $("panel-chat").hidden = false;
  $("chat-launcher").setAttribute("aria-expanded", "true");
  // The same opening the /chat route runs: the saved thread, the conversations
  // list, the account pull and the end of the thread in view. The caret only
  // where a keyboard will not cover what just opened.
  initChat(matchMedia("(hover: hover) and (pointer: fine)").matches);
}

function closeDock({ restoreFocus = true } = {}) {
  if (!dockOpen) return;
  chatRestoreRequest++;
  dockOpen = false;
  document.documentElement.dataset.chat = "";
  if (!chatIsPage()) $("panel-chat").hidden = true;
  $("chat-launcher").setAttribute("aria-expanded", "false");
  chatFollower.stop();
  voiceAssistant?.close();
  if (!restoreFocus) return;
  const launcher = $("chat-launcher");
  const back = launcher.checkVisibility?.() !== false && launcher.getClientRects().length ? launcher
    : dockOpener?.isConnected && dockOpener !== document.body ? dockOpener : null;
  back?.focus({ preventScroll: true });
}

$("chat-launcher").addEventListener("click", () => (dockOpen ? closeDock() : openDock()));
// The launcher is the band's Ask control, right after the search box, so the
// tab order meets it where the eye does. Nothing floats over the page (design
// review §4, web chrome): nav.css draws it as a pill, an icon on phones, and
// page actions such as "Ask about their speeches" still open the dock.
$("header-search-panel").after($("chat-launcher"));
$("dock-close").addEventListener("click", () => closeDock());
// The corner is for a question and its answer; a long answer, its sources and
// the conversation behind it want the page. Same thread, more room.
$("dock-expand").addEventListener("click", () => {
  closeDock({ restoreFocus: false });
  goRoute("/chat");
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !dockOpen) return;
  // An open voice panel takes Escape first: its own handler closes it and
  // leaves the conversation standing.
  if (document.getElementById("opax-voice-panel")?.hidden === false) return;
  e.preventDefault();
  closeDock();
});

// Keep a single lazy voice session. The chat mic previews it, while explicit
// voice calls from Ask stay in the corner without replacing the written answer.
$("chat-mic").addEventListener("click", () => { void openVoice(); });
for (const id of ["ask-voice", "ask-voice-start"]) {
  $(id).addEventListener("click", event => { void openVoice(event.currentTarget); });
}

async function openVoice(opener = null) {
  if (voiceLoading) return;
  const options = opener ? { opener, host: document.body, startCall: true } : undefined;
  const route = location.href;
  if (opener && dockOpen) closeDock({ restoreFocus: false });
  if (voiceAssistant) { voiceAssistant.toggle(options); return; }
  voiceLoading = true;
  const mic = $("chat-mic");
  const control = opener || mic;
  control.classList.add("is-loading");
  try {
    const { createVoiceAssistant } = await import("/voice.js");
    if (location.href !== route || document.hidden || !opener && $("panel-chat").hidden) return;
    voiceAssistant = createVoiceAssistant({ mount: $("panel-chat"), trigger: mic });
    voiceAssistant?.open(options);
  } catch {
    setStatus($(opener ? "ask-status" : "chat-status"), "Voice could not load. You can still ask in writing.");
  } finally {
    voiceLoading = false;
    control.classList.remove("is-loading");
  }
}

// --- corpus meter -----------------------------------------------------------

function renderCorpusMeter() {
  if (!liveStats || !corpusManifest) return;
  fillMeter("corpus-meter", "corpus-meter-text", "corpus-meter-bar");
}

function fillMeter(boxId, textId, barId) {
  if (!$(boxId)) return;
  const indexed = liveStats.resources ?? 0;
  // NOTE: /api/stats counts every KB resource. corpus.json's expected_resources
  // covers the official record only — it MUST be raised when the legal push is
  // approved, or this meter will hide while speeches are still incomplete.
  const expected = corpusManifest.expected_resources || 0;
  if (!expected) return;
  const meter = $(boxId);
  if (indexed >= expected * 0.98) { meter.hidden = true; return; }
  meter.hidden = false;
  $(textId).textContent =
    `${indexed.toLocaleString()} of ${expected.toLocaleString()} documents searchable so far, with more added daily. Answers may be incomplete until the rest are in.`;
  const pct = Math.min(Math.max(Math.round((indexed / expected) * 100), 1), 100);
  const bar = $(barId);
  bar.setAttribute("aria-valuenow", String(pct));
  bar.querySelector("i").style.width = `${pct}%`;
}

// --- search / workbench -----------------------------------------------------

function mountSearchSort(root, onChange, label = "Sort matches") {
  const input = root.querySelector('input');
  const trigger = root.querySelector('[aria-haspopup]');
  const menu = root.querySelector('[role="menu"]');
  const options = [...menu.querySelectorAll('[role="menuitemradio"]')];
  function close(restoreFocus = false) {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  }
  function set(value) {
    const selected = options.find(option => option.dataset.value === value) || options[0];
    input.value = selected.dataset.value;
    trigger.querySelector('.search-sort-label').textContent = selected.querySelector('strong').textContent;
    trigger.setAttribute('aria-label', `${label}: ${selected.querySelector('strong').textContent}`);
    for (const option of options) option.setAttribute('aria-checked', String(option === selected));
    close();
  }
  function open(last = false) {
    menu.hidden = false;
    const box = trigger.getBoundingClientRect();
    const below = document.documentElement.clientHeight - box.bottom;
    const above = box.top;
    const upward = below < 300 && above > below;
    menu.classList.toggle('opens-up', upward);
    menu.style.maxHeight = `${Math.max(100, Math.min(480, (upward ? above : below) - 20))}px`;
    const alignLeft = box.right < menu.getBoundingClientRect().width + 16;
    menu.style.left = alignLeft ? '0' : '';
    menu.style.right = alignLeft ? 'auto' : '';
    trigger.setAttribute('aria-expanded', 'true');
    (last ? options.at(-1) : options.find(option => option.dataset.value === input.value) || options[0]).focus();
  }
  trigger.addEventListener('click', () => menu.hidden ? open() : close());
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); open(event.key === 'ArrowUp'); }
  });
  for (const option of options) option.addEventListener('click', () => {
    const changed = input.value !== option.dataset.value;
    set(option.dataset.value); trigger.focus();
    if (changed) onChange();
  });
  menu.addEventListener('keydown', event => {
    const index = options.indexOf(document.activeElement);
    let next;
    if (event.key === 'ArrowDown') next = (index + 1) % options.length;
    if (event.key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = options.length - 1;
    if (next !== undefined) { event.preventDefault(); options[next].focus(); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    if (event.key === 'Tab') close(true);
    if (event.key.length === 1 && /[a-z]/i.test(event.key)) {
      const ordered = [...options.slice(index + 1), ...options.slice(0, index + 1)];
      const match = ordered.find(option => option.querySelector('strong').textContent.toLowerCase().startsWith(event.key.toLowerCase()));
      if (match) { event.preventDefault(); match.focus(); }
    }
  });
  const outside = event => { if (!root.contains(event.target)) close(); };
  document.addEventListener('pointerdown', outside);
  root.addEventListener('focusout', event => { if (!root.contains(event.relatedTarget)) close(); });
  set(input.value);
  return { set, close, destroy() { close(); document.removeEventListener('pointerdown', outside); } };
}
const searchSortPicker = mountSearchSort($("search-sort-picker"), () => {
  $("search-sort").dispatchEvent(new Event("change"));
});

const DOCUMENT_SEARCH_KINDS = new Set(["all", "speech", "division", "press_release", "legal", "news", "grant_invitation", "grant_award", "election_baseline", "parliamentary_profile", "research_report"]);
// Catalogue searches always match words. That constraint isn't a choice the
// reader made for their next document search (or one restored from history).
function syncSearchDatasetControls(documentMode = $("search-mode").value) {
  const mode = $("search-mode");
  mode.disabled = !DOCUMENT_SEARCH_KINDS.has($("search-kind").value);
  mode.value = mode.disabled ? "keyword" : documentMode;
}
function selectedDocumentMode() {
  const mode = $("search-mode");
  return mode.disabled ? "hybrid" : mode.value;
}

// Exact citation scope travels through the existing search view, pagination
// and copy-link path. Year controls retain their normal behaviour.
let searchCitationScope = {};
function currentFilters() {
  // Year sliders mirror the ask popover: crossed thumbs swap, and the full
  // range means "no year filter".
  let from = $("f-from").value.trim(), to = $("f-to").value.trim();
  if (Number(from) > Number(to)) [from, to] = [to, from];
  const exactDates = searchCitationScope.since || searchCitationScope.until;
  const sameYears = from === (searchCitationScope.since?.slice(0, 4) || String(RECORD_FIRST_YEAR)) &&
    to === (searchCitationScope.until?.slice(0, 4) || String(RECORD_LAST_YEAR));
  if (from === "1993" && to === "2026") { from = ""; to = ""; }
  return {
    ...Object.fromEntries(Object.entries(searchCitationScope).filter(([key]) =>
      !["since", "until"].includes(key) || sameYears)),
    speaker: $("f-speaker").value.trim(),
    party: $("f-party").value,
    state: $("f-state").value,
    topic: $("f-topic").value,
    // Do not introduce an end-of-year cutoff into an open exact-date citation.
    from: exactDates && sameYears ? "" : from,
    to: exactDates && sameYears ? "" : to,
    kind: $("search-kind").value,
    scope: "all",
    mode: $("search-mode").value,
  };
}

function updateSearchYearsLabel() {
  const lab = $("f-years-label");
  if (!lab) return;
  let a = Number($("f-from").value), b = Number($("f-to").value);
  if (a > b) [a, b] = [b, a];
  lab.textContent = `${a}–${b}`;
}

/**
 * The search URL. `page` and `sort` are optional and omitted at their defaults,
 * so searchHash(q, f) is still the search's identity — what the answer rail and
 * the "search without filters" links key on — while searchHash(q, f, 3, sort)
 * is a shareable link to one page of it.
 */
function searchHash(q, f, page, sort) {
  const p = new URLSearchParams({ view: "search" });
  if (q) p.set("q", q);
  for (const k of ["speaker", "party", "state", "topic", "from", "to", "chamber", "since", "until", "venue"]) if (f[k]) p.set(k, f[k]);
  if (f.kind && f.kind !== "all") p.set("kind", f.kind);
  if (f.mode && f.mode !== "hybrid") p.set("mode", f.mode);
  if (sort && sort !== "relevance") p.set("sort", sort);
  if (page > 1) p.set("page", String(page));
  return `/ask?${p.toString()}`;
}

const SEARCH_PER_PAGE = 20;
// One request can take the whole retrieved window, which is what Export needs.
// Matches SEARCH_PER_MAX in the Worker.
const SEARCH_EXPORT_MAX = 200;

function searchQueryParams(q, f, page, sort) {
  const p = new URLSearchParams({
    q: q || f.speaker, kind: f.kind || "all", mode: f.mode || "hybrid",
    page: String(page || 1), per: String(SEARCH_PER_PAGE), sort: sort || "relevance",
  });
  for (const k of ["speaker", "party", "state", "topic", "from", "to", "chamber", "since", "until", "venue"]) if (f[k]) p.set(k, f[k]);
  return p;
}

// Search filters are a draft until Apply; dismissing restores the last search.
{
  const btn = $("search-options-btn");
  const pop = $("search-options-pop");
  const ids = ["f-speaker", "f-party", "f-state", "f-topic", "f-from", "f-to", "search-kind", "search-mode"];
  for (const id of ["f-from", "f-to"]) {
    const select = $(id);
    for (let year = RECORD_FIRST_YEAR; year <= RECORD_LAST_YEAR; year++) select.add(new Option(String(year), String(year)));
    select.value = String(id === "f-from" ? RECORD_FIRST_YEAR : RECORD_LAST_YEAR);
  }
  let draftBefore = null, draftCitationScope = null;
  let draftDocumentMode;
  $("search-mode").addEventListener("change", () => { draftDocumentMode = $("search-mode").value; });
  $("search-kind").addEventListener("change", () => syncSearchDatasetControls(draftDocumentMode));
  const close = (apply = false) => {
    if (!pop?.open) return;
    if (!apply && draftBefore) {
      for (const id of ids) $(id).value = draftBefore[id];
      syncSearchDatasetControls();
      searchCitationScope = draftCitationScope || {};
    }
    if (apply && Number($("f-from").value) > Number($("f-to").value)) {
      const from = $("f-from").value;
      $("f-from").value = $("f-to").value;
      $("f-to").value = from;
    }
    updateSearchYearsLabel();
    pop.close();
    pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.focus();
    if (apply) {
      searchFiltersChanged();
      if (!lastSearch.key && ($("search-input").value.trim() || currentFilters().speaker)) $("search-form").requestSubmit();
    }
  };
  btn?.addEventListener("click", () => {
    draftBefore = Object.fromEntries(ids.map((id) => [id, $(id).value]));
    draftDocumentMode = selectedDocumentMode();
    draftCitationScope = { ...searchCitationScope };
    pop.hidden = false;
    pop.showModal();
    btn.setAttribute("aria-expanded", "true");
    $("search-options-close").focus();
  });
  $("search-options-close")?.addEventListener("click", () => close());
  $("search-options-apply")?.addEventListener("click", () => close(true));
  $("search-options-reset")?.addEventListener("click", () => {
    for (const reset of Object.values(SEARCH_FILTER_RESETS)) reset();
    draftDocumentMode = "hybrid";
    syncSearchDatasetControls(draftDocumentMode);
  });
  pop?.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  pop?.addEventListener("click", (e) => {
    const r = pop.getBoundingClientRect();
    if (e.target === pop && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
  });
  pop?.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      const focusable = [...pop.querySelectorAll("button, input, select, a[href]")].filter((el) => !el.disabled && el.getClientRects().length);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
    if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); close(true); }
  });
  window.addEventListener("popstate", () => close(), { capture: true });
  $("f-from")?.addEventListener("input", updateSearchYearsLabel);
  $("f-to")?.addEventListener("input", updateSearchYearsLabel);
}

// --- active filters, shown outside the popover that set them ----------------
// Search and ask offer nearly the same filters behind nearly the same popover,
// so both say what is on with the same chips: one builder for the labels, one
// renderer, and a per-page clear function behind each cross.

const FILTER_KIND_LABELS = {
  register: "Register record", electorate: "Electorate", topic: "Topic", instrument: "Legislative instrument", sitting: "Sitting week", estimates: "Estimates", video: "Video", page: "Page",
  speech: "Speeches", division: "Divisions",
  press_release: "Government transcripts and releases", all: "All records",
  grant_invitation: "Grant invitations", grant_award: "Grant award records", election_baseline: "Election baselines", parliamentary_profile: "Recorded representation", research_report: "Research source notes",
  person: "Person", party: "Political party", donor: "Receipt source", receipt: "Political receipts",
  agency: "Government agency", supplier: "Supplier", contract: "Government contract", grant: "Grant", bill: "Bill", bill_text: "Bill text",
  interest: "Declared interest", expense: "Parliamentary expenses", pay: "Parliamentary pay", access: "Meeting or lobbying register",
  campaigner: "Campaigner or associated entity", report: "Report", 'audit report': "Audit report",
};
// A document kind narrows the search in hand: the query and filters travel
// with it, so "Speeches" on a row is the same search, speeches only, rather
// than an empty form. Dataset kinds go to their own hubs.
function recordTypeHref(kind, q = "", f = {}, href = "") {
  if (kind === "contract" && href?.startsWith("/money/state-contracts?")) return "/money/state-contracts";
  const roots = { electorate:'/subject/electorate', topic:'/subject/topic', instrument:'/instruments', sitting:'/sitting', estimates:'/estimates', video:'/video/senate', person:'/subject/person', party:'/subject/party', donor:'/subject/donor', agency:'/subject/agency', supplier:'/subject/supplier', receipt:'/money/receipts', contract:'/money/contracts', grant:'/money/grants', bill:'/bills', bill_text:'/bills', interest:'/declared', campaigner:'/subject/campaigner', 'audit report':'/audit' };
  if (roots[kind]) return roots[kind];
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  for (const k of ["speaker", "party", "state", "topic", "from", "to", "chamber", "since", "until", "venue"]) if (f[k]) p.set(k, f[k]);
  if (f.mode && f.mode !== "hybrid") p.set("mode", f.mode);
  p.set("kind", kind);
  return '/ask?view=search&' + p;
}
/* A row is one record, so it names its kind in the singular ("Speech · 19 Aug
   2026" beside "Bill · 7 Sep 2017"); a filter names the set, in the plural. */
const RECORD_KIND_LABELS = {
  speech: "Speech", division: "Division", press_release: "Government transcript or release",
  grant_invitation: "Grant invitation", grant_award: "Grant award record", election_baseline: "Election baseline",
  research_report: "Research source note", receipt: "Political receipt", expense: "Parliamentary expense record",
  pay: "Parliamentary pay record",
};
function recordTypeLink(kind, q, f, href) {
  return `<a class="search-record-kind" href="${esc(recordTypeHref(kind, q, f, href))}">${esc(RECORD_KIND_LABELS[kind] || FILTER_KIND_LABELS[kind] || kind)}</a>`;
}
const FILTER_MODE_LABELS = { hybrid: "Hybrid", semantic: "Semantic", keyword: "Keyword" };

/**
 * One entry per genuinely non-default filter, over the union of what the two
 * pages offer: each passes only the keys it has, so search's mode never earns
 * a chip on ask. Corpus and mode have defaults (speeches, hybrid) so they only
 * earn one when changed; the year slider at full extent is not a filter at all,
 * which currentFilters() and askFilters() already blank.
 */
function filterChipSpecs(f) {
  const out = [];
  if (f.speaker) out.push({ id: "speaker", k: "Speaker", v: f.speaker });
  if (f.party) out.push({ id: "party", k: "Party", v: f.party });
  if (f.state) out.push({ id: "state", k: f.scope === "all" ? "Jurisdiction" : "Parliament", v: STATE_NAMES[f.state] || f.state });
  if (f.topic) out.push({ id: "topic", k: "Topic", v: TOPICS[f.topic] || f.topic });
  if (f.chamber) out.push({ id: "chamber", k: "Chamber", v: DIR_CHAMBERS[f.chamber] || f.chamber.replace(/_/g, " ") });
  if (f.venue && f.venue !== "all") out.push({ id: "venue", k: "Speeches", v: f.venue === "committee" ? "Committee hearings" : "Chamber speeches" });
  if (f.since || f.until) {
    const a = fmtDate(f.since), b = fmtDate(f.until);
    const k = !a ? "Until" : !b ? "From" : a === b ? "Date" : "Dates";
    out.push({ id: "years", k, v: a && b && a !== b ? `${a} to ${b}` : a || b });
  } else if (f.from || f.to) {
    const a = f.from || "1993", b = f.to || "2026";
    out.push({ id: "years", k: "Years", v: a === b ? a : `${a} to ${b}` });
  }
  if (f.kind && f.kind !== (f.scope === "all" ? "all" : "speech")) {
    out.push({ id: "kind", k: "Type", v: FILTER_KIND_LABELS[f.kind] || f.kind });
  }
  // Only offer a remove button when the search actually allows another mode.
  if (f.mode && f.mode !== "hybrid" && DOCUMENT_SEARCH_KINDS.has(f.kind || "all")) {
    out.push({ id: "mode", k: "Mode", v: FILTER_MODE_LABELS[f.mode] || f.mode });
  }
  return out;
}

/**
 * Draw `f`'s chips into `row`; each chip calls `clear` with the spec's id, and
 * the link past two chips calls it with "all". An emptied row folds away in CSS
 * (`.filter-chips:empty`), so nothing here has to juggle `hidden`.
 */
function renderFilterChipsInto(row, f, clear) {
  if (!row) return;
  const specs = filterChipSpecs(f);
  row.replaceChildren();
  for (const s of specs) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "ui-filter-chip";
    chip.setAttribute("aria-label", `Remove the ${s.k.toLowerCase()} filter, ${s.v}`);
    chip.innerHTML =
      `<span class="ui-filter-chip__text"><span class="ui-filter-chip__key">${esc(s.k)}</span><span class="ui-filter-chip__value">${esc(s.v)}</span></span>` +
      `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>`;
    chip.addEventListener("click", () => clear(s.id));
    row.appendChild(chip);
  }
  if (specs.length > 1) {
    const all = document.createElement("button");
    all.type = "button";
    all.className = "fchip-clear ui-button"; all.dataset.variant = "quiet"; all.dataset.uiSize = "compact";
    all.textContent = "Clear all";
    all.addEventListener("click", () => clear("all"));
    row.appendChild(all);
  }
}

function renderFilterChips() {
  renderFilterChipsInto($("search-filter-chips"), currentFilters(), clearSearchFilter);
}

const SEARCH_FILTER_RESETS = {
  speaker: () => { $("f-speaker").value = ""; },
  party: () => { $("f-party").value = ""; },
  state: () => { $("f-state").value = ""; },
  topic: () => { $("f-topic").value = ""; },
  chamber: () => { delete searchCitationScope.chamber; },
  venue: () => { delete searchCitationScope.venue; },
  years: () => { delete searchCitationScope.since; delete searchCitationScope.until; $("f-from").value = "1993"; $("f-to").value = "2026"; updateSearchYearsLabel(); },
  kind: () => { $("search-kind").value = "all"; },
  mode: () => { $("search-mode").value = "hybrid"; },
};

function clearSearchFilter(id) {
  if (id === "all") for (const reset of Object.values(SEARCH_FILTER_RESETS)) reset();
  else SEARCH_FILTER_RESETS[id]?.();
  syncSearchDatasetControls(selectedDocumentMode());
  searchFiltersChanged();
}

/** A filter moved, from a chip's cross or from the popover. */
function searchFiltersChanged() {
  renderFilterChips();
  if (!lastSearch.key) return; // nothing searched yet: the chips are the whole feedback
  const q = $("search-input").value.trim();
  const f = currentFilters();
  if (!q && !f.speaker) {
    // Dropping the speaker chip on a speaker-only search leaves nothing to
    // search for, so go back to a blank search page rather than stale results.
    goRoute("/search");
    return;
  }
  // A wider or narrower set: page one, never page seven of two.
  goRoute(searchHash(q, f, 1, $("search-sort").value));
}

// The same three pieces for the ask page. Its all-records checkbox
// is the corpus filter under another name, so it
// arrives as `kind` and earns the same Corpus chip search shows.
function askChipFilters() {
  return { ...askFilters(), kind: askKind(), scope: "all" };
}

function renderAskFilterChips() {
  const row = $("ask-filter-chips");
  renderFilterChipsInto(row, askChipFilters(), clearAskFilter);
  // The row holds its line only once a question is in play, so a chip arriving
  // beside an answer cannot shove it down. On the front page, where nobody has
  // set a filter yet, reserving it would just be dead air above the box.
  row.classList.toggle("is-reserved", askInPlay());
}

const ASK_FILTER_RESETS = {
  speaker: () => { $("a-speaker").value = ""; },
  party: () => { $("a-party").value = ""; },
  state: () => { $("a-state").value = ""; },
  topic: () => { $("a-topic").value = ""; },
  years: () => { $("a-from").value = "1993"; $("a-to").value = "2026"; updateAskYearsLabel(); },
  kind: () => { $("ask-wide").checked = true; },
};

function clearAskFilter(id) {
  if (id === "all") for (const reset of Object.values(ASK_FILTER_RESETS)) reset();
  else ASK_FILTER_RESETS[id]?.();
  askFiltersChanged();
}

/** A question is answered, or on its way: a filter change has an ask to redo. */
function askInPlay() {
  return Boolean(lastAsk.question) || !$("ask-result").hidden ||
    Boolean($("ask-status").textContent);
}

/** A filter moved, from a chip's cross or from the popover. */
function askFiltersChanged() {
  renderAskFilterChips();
  if (!askInPlay()) return; // nothing asked yet: the chips are the whole feedback
  const q = lastAsk.question || $("ask-input").value.trim();
  if (!q) return;
  // The answer standing on the page was written under the old filters, so ask
  // again under the new ones. The URL carries the scope the way it always has,
  // so the link still re-asks what is being read.
  replaceRoute(askHash(q, askKind()));
  runAsk(q, "filter");
}

let searchApplied = null; // guards re-running the same URL state (null: nothing applied yet)

function applySearchParams(params, searchPagerFocus) {
  const key = params.toString();
  if (key === searchApplied) return;
  searchApplied = key;
  setQueryValue("search-input", params.get("q") || "");
  searchCitationScope = Object.fromEntries(["chamber", "since", "until", "venue"].filter(key => params.get(key)).map(key => [key, params.get(key)]));
  // A party link from a party page can name a party the select does not list
  // ("Gerard Rennick People First"): add it, or the filter would drop to "any".
  const party = params.get("party");
  if (party && ![...$("f-party").options].some((o) => o.value === party)) $("f-party").add(new Option(party, party));
  for (const name of ["speaker", "party", "state", "topic"]) $("f-" + name).value = params.get(name) || "";
  for (const [name, fallback] of [["from", RECORD_FIRST_YEAR], ["to", RECORD_LAST_YEAR]]) {
    const exact = params.get(name === "from" ? "since" : "until");
    const year = Number(exact?.slice(0, 4) || params.get(name)) || fallback;
    $("f-" + name).value = String(Math.min(RECORD_LAST_YEAR, Math.max(RECORD_FIRST_YEAR, Math.round(year))));
  }
  updateSearchYearsLabel();
  $("search-kind").value = params.get("kind") || "all";
  $("search-mode").value = params.get("mode") || "hybrid";
  if (!$("search-kind").value) $("search-kind").value = "all";
  if (!$("search-mode").value) $("search-mode").value = "hybrid";
  searchSortPicker.set(params.get("sort") || "relevance");
  syncSearchDatasetControls();
  renderFilterChips();
  if ($("search-input").value.trim() || $("f-speaker").value.trim()) {
    runSearch(Number(params.get("page")) || 1, searchPagerFocus);
  } else {
    // Clear pending ownership too: Back to a blank search must stay blank.
    ++searchSeq;
    searchAnswerAbort?.abort();
    hideLoader("search-wombat");
    clearSearchResults();
    $("search-results").setAttribute("aria-busy", "false");
    $("search-form").querySelector('button[type="submit"]').disabled = false;
    $("search-status").classList.remove("visually-hidden");
    const filters = activeFilterSummary(currentFilters());
    setStatus($("search-status"), filters ? `Search with ${filters}. Enter a phrase to begin.` : "");
    renderSearchChips();
  }
}

/** Back to a search page with nothing on it (a cleared filter can land here). */
function clearSearchResults() {
  lastSearch = {
    key: "", query: "", filters: {}, sort: "relevance", results: [],
    page: 1, perPage: SEARCH_PER_PAGE, pageCount: 1, total: 0, truncated: false, years: {},
    briefs: {}, briefsLoading: false,
  };
  $("search-results").replaceChildren();
  syncSearchBriefsNotice();
  $("results-bar").hidden = true;
  $("search-date-ruler").hidden = true;
  $("search-date-ruler").replaceChildren();
  $("search-readbar").hidden = true;
  $("search-pager").hidden = true;
  $("search-empty").hidden = true;
  $("search-answer").hidden = true;
  setStatus($("search-status"), "");
}

// Example searches for an empty search page. Plain phrases a reader might
// actually wonder about, not jargon; each returns real passages.
const SEARCH_EXAMPLES = [
  "Woodside", "Austal", "Qantas", "University of Tasmania", "housing", "renewable energy",
  "aged care", "childcare", "bulk billing", "student debt",
  "supermarket prices", "penalty rates", "climate change", "renewable energy",
  "housing affordability", "robodebt", "gambling advertising", "Uluru Statement",
  "submarines", "bushfires", "domestic violence", "public transport",
  "vaping", "interest rates", "aged pension", "childcare subsidy",
];

/** Six examples, fading up in turn, on a search page with nothing on it yet. */
function renderSearchChips() {
  const row = $("search-chips");
  if (!row) return;
  row.replaceChildren();
  const label = document.createElement("span");
  label.className = "chip-label";
  label.textContent = "Try:";
  row.appendChild(label);
  const picks = [...SEARCH_EXAMPLES].sort(() => Math.random() - 0.5).slice(0, 6);
  picks.forEach((q, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip rise-in ui-button";
    b.style.setProperty("--i", String(i + 1));
    b.textContent = q;
    b.addEventListener("click", () => {
      setQueryValue("search-input", q);
      $("search-form").requestSubmit();
    });
    row.appendChild(b);
  });
  row.hidden = false;
}

function activeFilterSummary(f) {
  return filterChipSpecs(f).map((s) => `${s.k.toLowerCase()}: ${s.v}`).join(", ");
}

function syncSearchReadBar() {
  const bar = $("search-readbar");
  if (!bar) return;
  bar.hidden = !lastSearch.results.some(r => !r.href);
  $("search-read-passages").setAttribute("aria-pressed", String(searchReadMode === "passages"));
  $("search-read-briefs").setAttribute("aria-pressed", String(searchReadMode === "briefs"));
  const status = $("search-brief-status");
  // Availability belongs to the summary and stays the same in either mode,
  // so switching the result text never changes the toolbar's geometry.
  if (bar.hidden) status.textContent = "";
  else if (lastSearch.briefsLoading) status.textContent = "Checking available briefs…";
  else {
    const count = lastSearch.results.filter((result) => lastSearch.briefs[result.resource]).length;
    // The toolbar's one machine label is the summary's, on the next row; the
    // briefs say what they are in words, the same in either mode.
    status.textContent = `${count} ${count === 1 ? "has a machine-written brief" : "have machine-written briefs"}; the rest show the record's own text.`;
  }
}

/** One error notice at the head of the results while any row shows machine-written text: a bill row whose text
 *  is its summary (`machine`), or, in Briefs mode, a record's brief. Gone otherwise. The Worker's words. */
function syncSearchBriefsNotice(results = []) {
  const list = $("search-results");
  if (list.previousElementSibling?.matches(".search-machine-notice")) list.previousElementSibling.remove();
  const shown = results.some((r) => Object.hasOwn(r, "href") ? r.machine === true
    : searchReadMode === "briefs" && r.kind !== "division" && !!lastSearch.briefs[r.resource]);
  if (shown) list.insertAdjacentHTML("beforebegin", machineNoticeHTML({ notice: lastSearch.machine_notice || briefNotice, className: "search-machine-notice" }));
}

function setSearchReadMode(mode) {
  if (mode !== "passages" && mode !== "briefs") return;
  searchReadMode = mode;
  try { sessionStorage.setItem("opax-search-read", mode); } catch { /* optional preference */ }
  syncSearchReadBar();
  if (lastSearch.results.length) renderResults(lastSearch.results);
}

$("search-read-passages")?.addEventListener("click", () => setSearchReadMode("passages"));
$("search-read-briefs")?.addEventListener("click", () => setSearchReadMode("briefs"));

async function loadSearchBriefs(results, mySeq) {
  const briefs = await fetchBriefMap(results);
  if (mySeq !== searchSeq || lastSearch.results !== results) return;
  lastSearch.briefs = briefs;
  lastSearch.briefsLoading = false;
  syncSearchReadBar();
  if (searchReadMode === "briefs") renderResults(results);
}

// Register snippets end with structured holder and action fields. Leave the
// declaration intact, including punctuation and an older feed without fields.
function registerPassage(row) {
  const cells = /^(.*)\.\s*(unspecified|self|spouse|children)?\.\s*(statement|addition|deletion|amendment)\.\s*$/s.exec(row.snippet);
  if (!cells) return row.snippet;
  const holder = { self: "Member", spouse: "Spouse or partner", children: "Dependent children" }[cells[2]];
  const change = { addition: "Added", deletion: "Removed", amendment: "Amended" }[cells[3]];
  return [holder, row.source !== "Register alteration" && change, cells[1]].filter(Boolean).join(" · ");
}

function reportSourceLink(row, href) {
  // The catalogue may cite a listing, a document or a particular page.
  // Use the supplied destination verbatim, including any page fragment.
  const pdf = /\.pdf(?:[?#]|$)/i.test(href);
  const page = /#page=(\d+)$/i.exec(href)?.[1];
  const detail = [pdf && "PDF", page && `page ${page}`].filter(Boolean).join(", ");
  const label = detail ? `View source (${detail})` : "View source";
  return `<div><a class="ui-source-link" href="${esc(href)}" target="_blank" rel="noopener"
    aria-label="${esc(label)} for ${esc(row.title)} (opens in a new tab)">${esc(label)} <span aria-hidden="true">↗</span></a></div>`;
}

// Sorting is the Worker's job now. It orders every retrieved match before it
// slices the page, so "newest first" means newest of the whole result set and
// not merely newest of the twenty in hand. Passages remain the default; Briefs
// swaps in the optional machine summary without changing that ranking.
function renderResults(results) {
  $("search-results").replaceChildren(
    ...results.map((r, index) => {
      const li = document.createElement("li");
      if (Object.hasOwn(r, "href")) {
        const source = r.kind === "report" || r.kind === "interest" ? publisherUrl(r) : "";
        const passage = r.kind === "interest" ? registerPassage(r) : cleanPassage(r.snippet);
        // Some report entries use the title as their entire snippet. Highlight
        // the match once in the heading and leave real extracts in place.
        const titleOnly = source && r.snippet === r.title;
        const title = titleOnly
          ? `<span>${highlightHTML(r.title, lastSearch.query)}</span>`
          : esc(r.href && isMultiSpeaker(r) ? displayTitle(r) : r.title);
        // A row whose text a model wrote (a bill's summary) says so with the
        // machine label above that text, not with a phrase in its meta line.
        li.innerHTML = `<div class="ui-row-meta">${r.source_note ? "Source reference" : recordTypeLink(r.kind, lastSearch.query, lastSearch.filters, r.href)}${r.dateLabel ? ` · ${esc(r.dateLabel)}` : r.date ? ` · ${esc(fmtDate(r.date))}` : ""}${r.source ? ` · ${esc(r.source)}` : ""}</div>
          <h3 class="ui-row-title search-result-heading">${r.href ? `<a class="result-title" href="${esc(searchResultHref(r))}">${title}</a>` : `<span class="result-title">${title}</span>`}</h3>
          ${r.kind === "speech" ? `<div class="result-byline">${speechIdentityHTML(r)}</div>` : ""}
          ${r.machine ? machineLabelHTML({ className: "search-result-machine", note: "The summary sentences in this row were written by a model from the bill's explanatory material. They are not the record: open the bill for its own documents." }) : ""}
          ${titleOnly ? "" : `<p id="search-passage-${index}" class="search-result-text snippet" data-full="catalog">${highlightHTML(passage, lastSearch.query)}</p>
          <button type="button" class="search-passage-more" hidden aria-controls="search-passage-${index}" aria-expanded="false">Read more</button>`}${excerptNoticeHTML(r)}
          ${source && source !== r.href ? reportSourceLink(r, source) : ""}`;
        return li;
      }
      const brief = lastSearch.briefs[r.resource];
      // Briefs mode: a brief is OPAX's words, in the sans, under the list's one
      // machine label; a row with no brief keeps the record's own passage in
      // the serif. Each says which it is to a screen reader.
      // A record with no passage to show (retrieval matched only its speaker
      // label) says where its words are, as the other passage lists do.
      const passageText = cleanPassage(r.snippet);
      const showBrief = r.kind !== "division" && searchReadMode === "briefs" && !!brief;
      const text = r.kind === "division"
        ? `<div id="search-passage-${index}" class="search-result-text snippet division-markdown">${billNoteHTML(r.snippet)}</div>`
        : showBrief
        ? `<p id="search-passage-${index}" class="search-result-text search-result-brief"><span class="visually-hidden">Machine-written brief: </span>${esc(brief)}</p>`
        : `<p id="search-passage-${index}" class="search-result-text snippet">${searchReadMode === "briefs" && passageText ? `<span class="visually-hidden">From the record: </span>` : ""}${passageText ? highlightHTML(passageText, lastSearch.query) : esc(r.kind === "speech" ? "Open the speech to read the passage." : "Open the record to read the passage.")}</p>`;
      const title = r.speaker && r.title === `${r.speaker} — ${r.date}` ? `Speech by ${r.speaker}`
        : isCommitteeChamber(r.chamber) ? committeeResultTitle(displayTitle(r)) : displayTitle(r);
      // RecordRow (§5.2): kind · date · place above the title, then who spoke.
      const where = [
        isCommitteeChamber(r.chamber) ? `${esc(committeeHouse(r.chamber))} committee evidence` : "",
        r.state ? esc(STATE_NAMES[r.state] || r.state) : "",
      ].filter(Boolean).join(" · ");
      // One card stands for every turn of this hearing the search found.
      const passages = Number(r.hearing_passages) > 1 ? `${Number(r.hearing_passages)} passages from this hearing` : "";
      const meta = [
        recordTypeLink(r.kind, lastSearch.query, lastSearch.filters),
        r.date ? `<time datetime="${esc(r.date)}">${esc(fmtDate(r.date))}</time>` : "",
        where,
        passages,
      ].filter(Boolean).join('<span class="search-meta-separator" aria-hidden="true"> · </span>');
      const byline = [
        r.kind === "speech" ? speechIdentityHTML(r) : "",
        r.party && !isUnattributed(r) ? partyChipHTML(r.party) : "",
      ].filter(Boolean).join(" ");
      const topics = [...new Set((Array.isArray(r.topics) ? r.topics : []).filter((t) => typeof t === "string" && t.trim()))];
      // Count the retrieved words, not the lines they occupy at this screen width.
      const longer = r.kind === "speech" && r.slug && !r.excerpt && !showBrief &&
        (r.word_count > (passageText.match(/\S+/g)?.length || 0) || /^… | …$/.test(r.snippet));
      const more = showBrief ? "Read full brief" : r.excerpt ? "Read excerpt" : r.kind === "speech" ? "Read the full speech here" : "Read more";
      li.innerHTML = `<div class="ui-row-meta">${meta}</div>
        <h3 id="search-heading-${index}" class="ui-row-title search-result-heading"><a class="result-title" ${entityHrefAttr(`/doc/${encodeURIComponent(r.slug)}`)}>${esc(title)}</a></h3>
        ${byline ? `<div class="result-byline">${byline}</div>` : ""}${text}
        <button type="button" class="search-passage-more" hidden aria-controls="search-passage-${index}" aria-expanded="false" aria-describedby="search-heading-${index}"${longer ? ' data-longer="true"' : ''}${r.excerpt ? ' data-excerpt="true"' : ''}>${esc(more)}</button>${excerptNoticeHTML(r)}
        ${topics.length ? `<nav class="search-result-topics" aria-label="Topics for result ${index + 1}: ${esc(title)}">${topics.map((topic) => `<a class="ui-tag" ${entityHrefAttr(subjectHash("topic", topic))}>${esc(TOPICS[topic] || topic)}</a>`).join("")}</nav>` : ""}`;
      return li;
    }),
  );
  // Rows that carry machine-written text (a bill's summary, or a brief in Briefs mode): one error notice at the
  // head of the list, never one per row.
  syncSearchBriefsNotice(results);
  decorateMetaPortraits($("search-results"));
  requestAnimationFrame(refreshSearchPassageFolds);
}

// A short match can fit on screen even when the speech runs to thousands of words.
function refreshSearchPassageFolds() {
  for (const btn of $("search-results").querySelectorAll(".search-passage-more")) {
    const text = btn.previousElementSibling;
    const expanded = () => btn.getAttribute("aria-expanded") === "true";
    if (expanded()) continue;
    const measure = () => {
      text.classList.add("is-collapsed");
      const clipped = text.scrollHeight > text.clientHeight + 2;
      if (!clipped) text.classList.remove("is-collapsed");
      btn.hidden = !clipped && !btn.dataset.longer;
    };
    measure();
    // Resize and font changes remeasure the passage without losing an in-flight
    // request or the record already loaded for this row.
    if (btn.onclick) continue;
    const label = btn.textContent;
    const original = [...text.childNodes];
    const href = btn.closest("li").querySelector(".result-title")?.getAttribute("href");
    const fetchRecord = href?.startsWith("/doc/") && !btn.dataset.excerpt &&
      !text.dataset.full && !text.classList.contains("search-result-brief");
    let record, status, loading = false;
    const collapse = () => {
      btn.setAttribute("aria-expanded", "false");
      btn.textContent = label;
      if (record) text.replaceChildren(...original);
      if (status) status.textContent = "";
      measure();
    };
    btn.onclick = async () => {
      if (expanded()) {
        collapse();
        // WebKit can keep the old scroll offset after thousands of words disappear.
        if (text.getBoundingClientRect().top < 0) text.scrollIntoView({ block: "center", behavior: "instant" });
        return;
      }
      btn.setAttribute("aria-expanded", "true");
      btn.textContent = "Show less";
      text.classList.remove("is-collapsed");
      if (!fetchRecord) return;
      if (record) {
        text.replaceChildren(...record);
        return;
      }
      if (!status) {
        status = document.createElement("span");
        status.className = "fineprint";
        status.setAttribute("role", "status");
        btn.after(status);
      }
      status.textContent = " Loading record…";
      if (loading) return;
      loading = true;
      text.setAttribute("aria-busy", "true");
      try {
        const doc = await api(href.replace(/^\/doc\//, "/api/resource/"));
        if (!btn.isConnected) return;
        const full = String(doc?.text || "").trim();
        if (!full || doc.excerpt) throw new Error("Full record unavailable");
        // Some records already show their complete text once unclamped.
        if (!btn.dataset.longer && full.length <= text.textContent.length) {
          record = original;
        } else {
          const body = document.createElement("template");
          body.innerHTML = (doc.labels?.kind || doc.kind) === "division"
            ? billNoteHTML(full)
            : highlightHTML(full, lastSearch.query).replace(/\n/g, "<br>");
          record = [...body.content.childNodes];
        }
        // A reader may have closed the row while the request was on the wire.
        if (expanded()) text.replaceChildren(...record);
        status.textContent = "";
      } catch {
        if (expanded()) {
          collapse();
          status.textContent = " Couldn’t load the record. Try again or open the title.";
        }
      } finally {
        loading = false;
        text.removeAttribute("aria-busy");
      }
    };
  }
}

/**
 * The count line: one line, beside the sort (concept 4). It says how many are
 * shown and how many were retrieved; at retrieval's ceiling it calls them the
 * closest records, so the ceiling never reads as the whole answer.
 * The filters are not repeated here: the chips under the search box carry them.
 */
function resultsCountLine(s) {
  const n = s.total.toLocaleString();
  // At the retrieval ceiling the line says what the records are: the closest ones.
  const of = s.truncated ? `${n} closest records` : `${n} ${s.total === 1 ? "record" : "records"}`;
  if (s.pageCount <= 1) return `${of[0].toUpperCase()}${of.slice(1)}`;
  const from = ((s.page - 1) * s.perPage + 1).toLocaleString();
  const to = Math.min(s.page * s.perPage, s.total).toLocaleString();
  return `${from}–${to} of ${of}`;
}

// How many numbered slots the pager offers. Odd, so the page you are on sits in
// the middle of its window, and fixed, so the row keeps its width from page to
// page instead of growing and shrinking under the pointer.
const PAGER_SLOTS = 7;

/**
 * The numbers to show: the first page, the last page, and a run around the one
 * you are on, with 0 standing for an elided run. Once the result has PAGER_SLOTS
 * pages or more the answer is always exactly that many entries, and an ellipsis
 * only ever replaces two pages or more, so no page is ever hidden behind one.
 */
function pagerSlots(page, pageCount) {
  const run = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  if (pageCount <= PAGER_SLOTS) return run(1, pageCount);
  const near = PAGER_SLOTS - 2; // what fits beside one ellipsis and the far end
  if (page <= near - 1) return [...run(1, near), 0, pageCount];
  if (page > pageCount - near + 1) return [1, 0, ...run(pageCount - near + 1, pageCount)];
  const half = Math.floor((PAGER_SLOTS - 4) / 2);
  return [1, 0, ...run(page - half, page + half), 0, pageCount];
}

/** The numbered buttons between Previous and Next. */
function renderPagerNumbers(s) {
  const box = $("pager-pages");
  if (!box) return;
  const frag = document.createDocumentFragment();
  for (const n of pagerSlots(s.page, s.pageCount)) {
    if (!n) {
      // The elided run is not a control and has nothing to say that the numbers
      // either side do not: heard, it would only be "horizontal ellipsis".
      const gap = document.createElement("span");
      gap.className = "pager-gap";
      gap.setAttribute("aria-hidden", "true");
      gap.textContent = "…";
      frag.append(gap);
      continue;
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pager-btn pager-num ui-button";
    b.dataset.variant = "quiet";
    b.dataset.page = String(n);
    // A bare digit is no name to hear, and the total is what tells the reader
    // how far a jump is: the same words Previous and Next use.
    b.setAttribute("aria-label", `Page ${n} of ${s.pageCount}`);
    b.textContent = String(n);
    // Marked, not disabled: the page you are on stays in the tab order, and
    // clicking it is already a no-op in goToSearchPage.
    if (n === s.page) b.setAttribute("aria-current", "page");
    frag.append(b);
  }
  box.replaceChildren(frag);
}

function renderPager(searchPagerFocus) {
  const nav = $("search-pager");
  const s = lastSearch;
  if (!nav) return;
  if (!s.results.length) { nav.hidden = true; return; }
  // Check before disabling Next/Previous or replacing a numbered button.
  // A reader who has moved on while the request was in flight keeps their place.
  const returning = searchPagerFocus === document.activeElement && !$("panel-search").hidden;
  const heldNumber = $("pager-pages").contains(document.activeElement) && document.activeElement.dataset.page;
  nav.hidden = false;
  // One page still keeps the band: the controls go invisible, not away, so
  // arriving at a short last page never lifts everything below it.
  nav.dataset.single = s.pageCount > 1 ? "0" : "1";
  const prev = $("pager-prev"), next = $("pager-next");
  prev.disabled = s.page <= 1;
  next.disabled = s.page >= s.pageCount;
  prev.setAttribute("aria-label",
    prev.disabled ? "Previous page (you are on the first page)" : `Previous page, page ${s.page - 1} of ${s.pageCount}`);
  next.setAttribute("aria-label",
    next.disabled ? "Next page (you are on the last page)" : `Next page, page ${s.page + 1} of ${s.pageCount}`);
  renderPagerNumbers(s);
  // The numbers say where you are on screen. This says it again for a reader
  // who hears the page turn instead of seeing it.
  $("pager-where").textContent = s.pageCount > 1 ? `Page ${s.page} of ${s.pageCount}` : "";
  if (!returning && heldNumber) {
    const button = nav.querySelector(`[data-page="${heldNumber}"]`) || nav.querySelector('[aria-current="page"]');
    button?.focus({ preventScroll: true });
  }
  return returning;
}

/** The list survives a delayed Briefs redraw. Tab enters the first record.
 *  Keep the range in view unless an open summary or short screen would
 *  put the focused list below the fold. */
function scrollToResults() {
  const bar = $("results-bar"), list = $("search-results");
  if (bar.hidden || !list.getClientRects().length) return;
  const gap = list.getBoundingClientRect().top - bar.getBoundingClientRect().top;
  // Leave room for the machine notice when Briefs finishes loading.
  const notice = list.previousElementSibling?.matches(".search-machine-notice") && list.previousElementSibling;
  const anchor = gap > window.innerHeight / 3 ? notice || list : bar;
  list.focus({ preventScroll: true });
  anchor.scrollIntoView({
    block: "start",
    behavior: !list.matches(":focus-visible") && matchMedia("(prefers-reduced-motion: no-preference)").matches ? "smooth" : "instant",
  });
}

function goToSearchPage(n) {
  const s = lastSearch;
  const target = Math.min(Math.max(1, n), s.pageCount);
  if (target === s.page) return;
  // A real navigation, so back and forward walk the pages and a copied link
  // opens the page the reader was on.
  goRoute(searchHash(s.query, s.filters, target, s.sort), { searchPagerFocus: document.activeElement });
}

$("pager-prev")?.addEventListener("click", () => goToSearchPage(lastSearch.page - 1));
$("pager-next")?.addEventListener("click", () => goToSearchPage(lastSearch.page + 1));
// Delegated: the numbered buttons are rebuilt on every page, the container is not.
$("pager-pages")?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-page]");
  if (btn) goToSearchPage(Number(btn.dataset.page));
});

// --- empty record ------------------------------------------------------------
// A blank record is a finding in itself, so it gets the page's own register
// rather than a grey status line: what was looked for, why Hansard may not
// hold it, and the ways out (a looser phrase or fewer filters).

function renderSearchEmpty(q, f) {
  const box = $("search-empty");
  const bare = q.replace(/["“”]/g, "").trim();
  const shown = bare || f.speaker;
  const lede = f.speaker
    ? `No speeches found for “${f.speaker}”${bare ? ` on ${bare}` : ""}. Names appear as Hansard prints them: “Anthony Albanese”, not “the PM”.`
    : "No speech in the record uses that phrase. Hansard is literal: a company, a place or a person is usually named in full, and often only once.";
  const actions = [];
  if (q && bare !== q) actions.push(`<a class="ui-button" href="${esc(searchHash(bare, f))}">Try without the quotes</a>`);
  if (q && f.mode === "keyword") actions.push(`<a class="ui-button" href="${esc(searchHash(q, { ...f, mode: "hybrid" }))}">Match by meaning too</a>`);
  if (q && activeFilterSummary(f)) actions.push(`<a class="ui-button" href="${esc(searchHash(q, { kind: f.kind, mode: f.mode }))}">Search without filters</a>`);
  box.innerHTML = `
    <span class="empty-mark" aria-hidden="true">“ ”</span>
    <h2 class="empty-title">Nothing in the record for “${esc(shown)}”.</h2>
    <p class="empty-lede">${esc(lede)}</p>
    <div class="empty-actions">${actions.join("")}</div>`;
  box.hidden = false;
}

// A new query owns its summary; paging and sorting keep the same overview.
let searchAnswerAbort = null;
let searchAnswerKey = "";
// The key the summary on the page was written for ("" until it is asked for).
let searchAnswerRan = "";

/* Summarise these records (concept 4): a collapsed row with the machine label,
   written on request. Opening the row writes it for the search in hand; a new
   search closes the row and forgets the old summary. */
function resetSearchAnswer(show) {
  const box = $("search-answer");
  searchAnswerAbort?.abort();
  searchAnswerRan = "";
  box.open = false;
  box.classList.remove("is-loading");
  $("search-answer-body").replaceChildren();
  $("search-answer-sources").replaceChildren();
  renderAnswerNotice($("search-answer-notice"), "");
  $("search-answer-fold").hidden = true;
  $("search-answer-more").textContent = "";
  $("search-answer-retry").hidden = true;
  setStatus($("search-answer-status"), "");
  box.hidden = !show;
}
$("search-answer")?.addEventListener("toggle", () => {
  const box = $("search-answer");
  if (!box.open || !lastSearch.key || searchAnswerRan === lastSearch.key) return;
  searchAnswerRan = lastSearch.key;
  void runSearchAnswer(lastSearch.query, lastSearch.filters, lastSearch.key);
});

function giveUpSearchAnswer() {
  searchAnswerAbort?.abort();
  searchAnswerAbort = null;
  $("search-answer").hidden = true;
  $("search-answer").classList.remove("is-loading");
}

function refreshSearchLayout() {
  if (!$("panel-search").hidden) refreshSearchPassageFolds();
}
window.addEventListener("resize", refreshSearchLayout);
document.fonts?.ready.then(refreshSearchLayout);

/**
 * Read a streamed search overview (docs/STREAMING.md): `point` events as each
 * validated point lands, then `done` with the synchronous payload. A plain
 * JSON reply (a cache hit, an empty result set, an error) is returned as is.
 */
async function readSummaryStream(url, signal, on) {
  // POST: the Worker never starts a model call for a GET (a crawler or a prefetch gets a cached summary or none).
  const res = await fetch(url, { method: "POST", headers: { accept: "text/event-stream" }, signal });
  if (!(res.headers.get("content-type") || "").includes("text/event-stream")) {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }
  let final = null;
  const dispatch = (block) => {
    let event = "message";
    const data = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (!data.length) return;
    let payload;
    try { payload = JSON.parse(data.join("\n")); } catch { return; }
    if (event === "point") on.point?.(payload);
    else if (event === "done") final = payload;
    else if (event === "error") throw new Error(payload.error || "Summary unavailable");
  };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let at;
    while ((at = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, at);
      buffer = buffer.slice(at + 2);
      if (block.trim()) dispatch(block);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) dispatch(buffer);
  if (!final) throw new Error("Summary unavailable");
  return final;
}

async function runSearchAnswer(q, f, key) {
  searchAnswerAbort?.abort();
  const abort = new AbortController();
  searchAnswerAbort = abort;
  searchAnswerKey = key;
  const mine = () => searchAnswerAbort === abort && !abort.signal.aborted && searchAnswerKey === key;
  const box = $("search-answer"), body = $("search-answer-body");
  box.hidden = false;
  box.classList.add("is-loading");
  body.setAttribute("aria-busy", "true");
  body.innerHTML = '<div class="answer-skeleton" aria-hidden="true"><i style="width:94%"></i><i style="width:86%"></i><i style="width:68%"></i></div>';
  $("search-answer-sources").replaceChildren();
  renderAnswerNotice($("search-answer-notice"), "");
  $("search-answer-fold").hidden = true;
  $("search-answer-fold").open = false;
  $("search-answer-more").textContent = "";
  $("search-answer-retry").hidden = true;
  $("search-answer-status").classList.remove("visually-hidden");
  setStatus($("search-answer-status"), "Reading matching records…");
  $("search-answer-retry").onclick = () => runSearchAnswer(q, f, key);
  // Points arrive one at a time over the stream and fade in as they land;
  // `done` then attaches the numbered citations and the source list.
  const shown = [];
  const showPoint = (point, animate) => {
    const skeleton = body.querySelector(".answer-skeleton");
    if (skeleton && !skeleton.classList.contains("is-tail")) {
      skeleton.replaceChildren(Object.assign(document.createElement("i"), { style: "width:62%" }));
      skeleton.classList.add("is-tail");
    }
    const p = document.createElement("p");
    p.className = "summary-point" + (animate ? " stream-in" : "");
    p.append(document.createTextNode(point.text + " "));
    if (skeleton) body.insertBefore(p, skeleton); else body.append(p);
    shown.push(p);
    return p;
  };
  try {
    const data = await readSummaryStream(`/api/search-summary?stream=1&${searchQueryParams(q, f, 1, "relevance")}`, abort.signal, {
      point: (point) => { if (mine()) showPoint(point, true); },
    });
    if (!mine()) return;
    if (data.status === "empty") { box.hidden = true; return; }
    if (!data.points?.length || !data.sources?.length) throw new Error("Summary unavailable");
    const sources = new Map(data.sources.map((s, i) => [s.id, { ...s, number: i + 1 }]));
    body.querySelector(".answer-skeleton")?.remove();
    data.points.forEach((point, i) => {
      const p = shown[i] && shown[i].textContent.trim() === point.text ? shown[i] : (shown[i]?.remove(), shown[i] = showPoint(point, true));
      for (const id of point.source_ids) {
        const s = sources.get(id);
        if (!s || !/^\/(?!\/)/.test(s.href)) continue;
        const a = document.createElement("a");
        a.className = "search-summary-citation";
        a.href = s.href;
        a.textContent = String(s.number);
        a.setAttribute("aria-label", `Source ${s.number}: ${s.title}`);
        p.append(a, document.createTextNode(" "));
      }
    });
    for (const extra of shown.slice(data.points.length)) extra.remove();
    $("search-answer-sources").replaceChildren(...[...sources.values()].map(s => {
      const li = document.createElement("li"), a = document.createElement("a");
      a.className = "source-title";
      a.href = s.href; a.textContent = s.title;
      li.append(a);
      for (const text of s.evidence || []) {
        const quote = document.createElement("blockquote");
        quote.textContent = text; li.append(quote);
      }
      return li;
    }));
    // The error notice the Worker sent with the overview: under its points, above its sources.
    renderAnswerNotice($("search-answer-notice"), data.machine_notice);
    $("search-answer-sum").textContent = `Sources (${sources.size})`;
    $("search-answer-fold").hidden = false;
    $("search-answer-more").textContent = `Drawn from ${data.reviewed_count} matching records.${data.partial ? " Some sources are temporarily unavailable." : ""}`;
    setStatus($("search-answer-status"), "Summary ready");
    $("search-answer-status").classList.add("visually-hidden");
  } catch (err) {
    if (!mine()) return;
    body.replaceChildren();
    renderAnswerNotice($("search-answer-notice"), "");
    setStatus($("search-answer-status"), "The summary could not be written. Your matching records are below.");
    $("search-answer-retry").hidden = false;
  } finally {
    if (mine()) { box.classList.remove("is-loading"); body.setAttribute("aria-busy", "false"); }
  }
}

let searchSeq = 0;
// The search (its searchHash key) whose meaning-ranked records the reader opened
// under "No records mention ..."; paging inside it keeps them open.
let searchMeaningOpen = null;

async function runSearch(page = 1, searchPagerFocus) {
  const q = $("search-input").value.trim();
  // Canonicalize the speaker box before currentFilters() reads it, writing the
  // resolved name back so the user sees what was actually filtered. Covers
  // every entry path (submit, URL params).
  const fSpeaker = $("f-speaker");
  if (fSpeaker?.value.trim()) {
    const canon = await resolveSpeaker(fSpeaker.value);
    if (canon) fSpeaker.value = canon;
  }
  const f = currentFilters();
  if (!q && !f.speaker) return;
  renderFilterChips(); // in place before the results land, so nothing shifts
  const sort = $("search-sort").value;
  const key = searchHash(q, f);
  // A different result set, or another page of the one on screen? Only the
  // first is worth a new answer: the rail asks once per search, not per page.
  const fresh = key !== lastSearch.key;
  const mySeq = ++searchSeq;
  const analyticsStarted = performance.now();
  trackOutcome("opax_search_started", { page, filter_count: Object.values(f).filter(Boolean).length });
  if (fresh) {
    searchAnswerKey = key;
    searchAnswerAbort?.abort();
    $("search-answer").hidden = true;
  }
  const btn = $("search-form").querySelector('button[type="submit"]');
  btn.disabled = true;
  $("search-results").setAttribute("aria-busy", "true");
  setStatus($("search-status"), "Searching the record…");
  $("search-status").classList.add("visually-hidden"); // announced; the loader shows it
  showLoader("search-wombat", fresh ? "Searching the record." : "Turning the page.");
  // Paging keeps the bar and the pager in place: only the list is swapped, so
  // the page does not collapse and rebuild under the reader.
  if (fresh) {
    $("results-bar").hidden = true;
    $("search-date-ruler").hidden = true;
    $("search-date-ruler").replaceChildren();
    $("search-readbar").hidden = true;
    $("search-pager").hidden = true;
  }
  $("search-results").replaceChildren();
  $("search-chips").hidden = true; // the examples step aside once a search runs
  $("search-empty").hidden = true;
  if (fresh) searchMeaningOpen = null;
  $("panel-search").classList.remove("is-meaning-closed");
  let returnToResults = false;
  try {
    // fill=1: the reader's own results page may fill a label-only card from its record (src/passage-fill.ts).
    const data = await api(`/api/search-all?${searchQueryParams(q, f, page, sort)}&fill=1`);
    if (mySeq !== searchSeq) return; // a newer search owns the results now
    const results = data.results || [];
    const suggestions = results.length ? [] : searchRecoverySuggestions(q || f.speaker, data.suggestions);
    trackOutcome("opax_search_completed", { page, result_count: results.length, total_count: data.total ?? results.length, duration_ms: Math.round(performance.now() - analyticsStarted), ...searchSuggestionProperties(suggestions) });
    lastSearch = {
      key, query: q, filters: f, sort, results,
      page: data.page || 1,
      perPage: data.per_page || SEARCH_PER_PAGE,
      pageCount: data.page_count || 1,
      total: data.total ?? results.length,
      truncated: !!data.truncated,
      years: data.years || {},
      briefs: {},
      briefsLoading: true,
      // The Worker's error notice for rows that carry a bill's machine-written summary.
      machine_notice: typeof data.machine_notice === "string" ? data.machine_notice : "",
    };
    if (!data.count) {
      hideLoader("search-wombat");
      setStatus($("search-status"), data.warnings?.join(" ") || "No results from the record.");
      $("search-status").classList.toggle("visually-hidden", !data.warnings?.length); // unavailable sources stay visible
      $("results-bar").hidden = true;
      $("search-date-ruler").hidden = true;
      $("search-readbar").hidden = true;
      $("search-pager").hidden = true;
      renderSearchRecovery(q, f, suggestions);
      giveUpSearchAnswer();
      $("search-answer").hidden = true;
    } else {
      hideLoader("search-wombat");
      $("search-status").classList.remove("visually-hidden");
      setStatus($("search-status"), data.warnings?.join(" ") || (data.matched_query ? `Showing records for “${data.matched_query}”.` : ""));
      $("results-count").innerHTML = `<span class="results-count-main">${esc(resultsCountLine(lastSearch))}</span>`;
      $("results-bar").hidden = false;
      // No record uses the query's words (the Worker's no_mention): say so first,
      // with the recovery suggestions, and keep the closest records one tap away.
      const noMention = Boolean(data.no_mention) && q !== "*";
      if (noMention) renderSearchRecovery(q, f, searchRecoverySuggestions(q || f.speaker, data.suggestions),
        { meaning: lastSearch.total, open: searchMeaningOpen === key, focus: fresh, key });
      $("panel-search").classList.toggle("is-meaning-closed", noMention && searchMeaningOpen !== key);
      // The summary waits, collapsed, until the reader opens it.
      if (fresh) resetSearchAnswer(q || f.speaker);
      renderSearchDateRuler(lastSearch.years, q, f);
      syncSearchReadBar();
      renderResults(results);
      returnToResults = renderPager(searchPagerFocus);
      loadSearchBriefs(results, mySeq);
      // A stale &page=9 past the end lands on the last real page; correct the
      // URL in place so the link the reader copies is the page they can see.
      if (lastSearch.page !== page) {
        const fixed = searchHash(q, f, lastSearch.page, sort);
        searchApplied = fixed.replace(/^#\/search\?/, "");
        history.replaceState(null, "", fixed);
      }
    }
  } catch (err) {
    if (mySeq !== searchSeq) return;
    trackOutcome("opax_search_failed", { page, duration_ms: Math.round(performance.now() - analyticsStarted) });
    hideLoader("search-wombat");
    $("search-status").classList.remove("visually-hidden");
    setStatus($("search-status"), String(err.message || err), true);
  } finally {
    if (mySeq === searchSeq) {
      btn.disabled = false;
      $("search-results").setAttribute("aria-busy", "false");
      if (returnToResults) scrollToResults();
    }
  }
}

function searchRecoverySuggestions(q, supplied) {
  // Also cover an older cached response or unavailable correction names.
  const suggestions = (Array.isArray(supplied) ? supplied : []).filter(s =>
    ["did_you_mean", "scope", "ask"].includes(s.kind) && typeof s.label === "string" && /^\/(?!\/)/.test(s.href));
  if (!suggestions.some(s => s.kind === "scope")) suggestions.push(
    { kind: "scope", label: "People", href: "/subject/person" },
    { kind: "scope", label: "Bills", href: "/bills" },
    { kind: "scope", label: "Speeches", href: "/ask?view=search&q=*&kind=speech" },
    { kind: "scope", label: "Money", href: "/money" });
  // A wildcard is a filter request, not a question to hand to Ask.
  const others = suggestions.filter(s => s.kind !== "ask");
  if (q === "*") return others;
  // Always use a draft link, including with cached responses from older servers.
  return [...others, {
    kind: "ask", label: `Ask OPAX: ${q}`, href: askHash(q, "all") + "&draft=1",
  }];
}

function searchSuggestionProperties(suggestions) {
  const kind = ["did_you_mean", "scope", "ask"].find(kind => suggestions.some(s => s.kind === kind)) || "none";
  return { had_suggestion: kind !== "none", suggestion_kind: kind };
}

function renderSearchRecovery(q, f, suggestions = searchRecoverySuggestions(q || f.speaker), { meaning = 0, open = false, focus = true, key = null } = {}) {
  const box = $("search-empty");
  const filters = activeFilterSummary(f);
  const specs = filterChipSpecs(f);
  const first = specs[0];
  const topicHref = f.topic ? subjectHash("topic", f.topic) : "/subject/topic";
  // "*" asks for everything under the filters (a party page's "Their speeches"): the filter found nothing, not the asterisk.
  const everything = q === "*";
  const title = everything ? (f.kind === "speech" ? "No speeches in the record for this filter" : "Nothing in the record for this filter")
    : meaning ? `No records mention “${esc(q || f.speaker)}”`
    : `No matches for “${esc(q || f.speaker)}”`;
  const links = (kind) => suggestions.filter(s => s.kind === kind).map(s =>
    `<a class="ui-button" href="${esc(s.href)}">${esc(s.label)}${Number.isSafeInteger(s.count) && s.count >= 0 ? ` (${s.count.toLocaleString("en-AU")})` : ""}</a>`).join("");
  const corrections = links("did_you_mean");
  box.innerHTML = `<h2 class="empty-title">${title}</h2>
    <p class="empty-lede">${filters ? `Searched with ${esc(filters)}. ` : ""}${everything ? "Remove a filter to see more of the record." : "Try a broader phrase or a different part of the record."}</p>
    <h3 id="search-suggestions-heading" tabindex="-1">Suggestions</h3>
    ${corrections ? `<p>Did you mean</p><div class="empty-actions" aria-label="Did you mean">${corrections}</div>` : ""}
    <p>Browse the record. Counts show published entries in each collection.</p>
    <div class="empty-actions" aria-label="Browse the record">${links("scope")}</div>
    <div class="empty-actions">${links("ask")}</div>
    <div class="empty-actions"><button type="button" class="ui-button" id="search-recovery-edit">${first ? `Remove ${esc(first.k.toLowerCase())} filter` : "Try fewer words"}</button>
    <a class="ui-button" href="${esc(topicHref)}">${f.topic ? `Browse ${esc(TOPICS[f.topic] || f.topic)}` : "Browse topics"}</a></div>
    ${meaning ? `<div class="search-meaning">
      <h3 class="search-meaning-title"><button type="button" class="search-meaning-toggle" id="search-meaning-toggle" aria-expanded="${open}" aria-controls="search-results">Closest by meaning <span class="search-meaning-count">${esc(meaning.toLocaleString("en-AU"))} ${meaning === 1 ? "record" : "records"}</span></button></h3>
      <p class="empty-lede">Records ranked by what they are about. None of them uses these words.</p></div>` : ""}`;
  $("search-recovery-edit").addEventListener("click", () => {
    if (first) clearSearchFilter(first.id);
    else { $("search-input").focus(); $("search-input").select(); }
  });
  $("search-meaning-toggle")?.addEventListener("click", (e) => {
    const opening = e.currentTarget.getAttribute("aria-expanded") !== "true";
    e.currentTarget.setAttribute("aria-expanded", String(opening));
    searchMeaningOpen = opening ? key : null;
    $("panel-search").classList.toggle("is-meaning-closed", !opening);
  });
  box.hidden = false;
  if (focus) $("search-suggestions-heading").focus();
}

$("search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("search-input").value.trim();
  const f = currentFilters();
  if (!q && !f.speaker) return;
  // A new query always starts at page one.
  const sort = $("search-sort").value;
  searchApplied = searchHash(q, f, 1, sort).split("?")[1] || "";
  replaceRoute(searchHash(q, f, 1, sort));
  runSearch(1);
});

// The sort is applied by the Worker across every retrieved match, so changing
// it is a new first page, not a reshuffle of the twenty on screen.
$("search-sort").addEventListener("change", () => {
  if (!lastSearch.key) return;
  goRoute(searchHash(lastSearch.query, lastSearch.filters, 1, $("search-sort").value));
});

$("search-copylink").addEventListener("click", (e) => {
  // Swap only the label span so the "Copied" feedback stays in the row.
  // The page goes with the link: what you share is what you were reading.
  copyText(siteUrl(searchHash(lastSearch.query, lastSearch.filters, lastSearch.page, lastSearch.sort)),
    e.currentTarget.querySelector("span"));
});

// Export means the whole result set, not the page in hand. The Worker keeps
// the retrieved window assembled, so `per` takes all of it in one request.
// The three formats are rows under ⋯, beside Copy link.
$("search-more")?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-format]");
  if (btn) void exportSearch(btn.dataset.format, btn);
});
async function exportSearch(format, btn) {
  const s = lastSearch;
  if (!s.results.length) return;
  const label = btn.querySelector("span");
  const wording = label.textContent;
  let rows = s.results;
  let scope = `all ${s.total} retrieved matches`;
  if (s.pageCount > 1) {
    btn.disabled = true;
    label.textContent = "Collecting every page…";
    try {
      const params = searchQueryParams(s.query, s.filters, 1, s.sort);
      params.set("per", String(SEARCH_EXPORT_MAX));
      const data = await api(`/api/search-all?${params}`);
      rows = data.results?.length ? data.results : rows;
    } catch {
      scope = `page ${s.page} of ${s.pageCount} only (collecting the rest failed)`;
    } finally {
      btn.disabled = false;
      label.textContent = wording;
    }
  }
  const f = s.filters;
  exportSources(format, rows, [
    `# query: ${s.query}`,
    `# filters: ${activeFilterSummary(f) || "none"} · type: ${f.kind || "all"} · mode: ${f.mode || "hybrid"} · sort: ${s.sort}`,
    `# scope: ${scope}`,
    s.truncated
      ? `# retrieval reaches the ${s.total} strongest matches; the record holds more`
      : `# all matches in the searched public-record snapshot and document retrieval window`,
  ], "opax-search");
  window.opaxPageMenus?.close($("search-more"));
}

// --- document page ----------------------------------------------------------

function citePanelHTML(doc, details = sourceCitation(doc), speechSource = documentSpeechSource(doc)) {
  const kind = doc.labels?.kind || doc.kind;
  // Older titles still name the first participant even where the full debate
  // has since been identified as a contribution by several speakers.
  const mixed = kind === "speech" && (doc.labels?.speaker_type === "multi_speaker" || doc.speaker_attribution === "multi_speaker");
  if (mixed) doc = { ...doc, speaker: null, title: [doc.debate || "Parliamentary debate", "Several speakers", doc.metadata?.date].filter(Boolean).join(" — ") };
  if (kind === 'bill_text') {
    const citation = [doc.title, doc.metadata?.stage, doc.metadata?.date, safeUrl(doc.url) || opaxUrl(doc.slug)].filter(Boolean).join('. ');
    return `<h3>Source citation</h3><pre>${esc(citation)}</pre><p class="fineprint">Use the original bill document for authoritative wording and page or clause references.</p><button type="button" class="ui-button" data-doc-close="doc-cite">Close citations</button>`;
  }
  const url = opaxUrl(doc.slug);
  const src = {
    slug: doc.slug, title: doc.title, speaker: doc.speaker,
    date: doc.metadata?.date || "", sourceUrl: safeUrl(doc.url), ...details?.exportFields,
  };
  const continuation = victorianContinuation(doc, speechSource);
  if (kind === 'speech' && (doc.labels?.state === 'federal' || speechSource)) {
    src.sourceUrl = speechSource?.href;
    if (speechSource) src.citationNote = `${speechSource.label}: ${speechSource.href}`;
    if (continuation) src.citationNote += `. Next turn, ${continuation.byline} ${continuation.href}`;
  }
  let citation;
  if (!details) {
    const year = src.date.slice(0, 4);
    const { family, given } = splitName(doc.speaker);
    const state = doc.labels?.state;
    const chamber = kind === 'speech' && state === 'federal' ? doc.labels.chamber : '';
    const house = chamber === 'senate' ? ', Senate' : chamber === 'representatives' ? ', House of Representatives' : '';
    const chamberBit = state && state !== "federal"
      ? `Parliament of ${STATE_NAMES[state] || state}` : "Commonwealth, Parliamentary Debates" + house;
    const aglc = `${chamberBit}, ${fmtDate(src.date)}${mixed ? " (Several speakers)" : doc.speaker ? ` (${doc.speaker})` : ""} <${url}>.`;
    const apa = mixed ? `${doc.title}. Parliamentary record, Australia. OPAX. ${url}`
      : `${family}${given ? `, ${given[0]}.` : ""} (${year || "n.d."}). ${doc.title}. Parliamentary record, Australia. OPAX. ${url}`;
    citation = `
      <h3>AGLC-style</h3><pre>${esc(aglc)}</pre>
      <p class="fineprint">Check the official record for exact wording and page numbers.${speechSource
        ? ` <a href="${esc(speechSource.href)}" rel="noopener" target="_blank">${esc(speechSource.label)}${speechSource.wholeSitting ? ' (whole sitting)' : ''} ↗︎</a>` : ""}${continuation
        ? ` <a href="${esc(continuation.href)}" rel="noopener" target="_blank">Next turn in Proof Hansard · ${esc(continuation.byline)} ↗︎</a>` : ""}</p>
      <h3>APA 7</h3><pre>${esc(apa)}</pre>`;
  } else {
    citation = `<h3>Source citation</h3><pre>${esc([doc.title || doc.slug, details.description, url].join("\n"))}</pre>
      <p class="fineprint">${esc(details.qualification)}${src.sourceUrl ? ` <a href="${esc(src.sourceUrl)}" rel="noopener" target="_blank">${esc(details.linkLabel)} ↗︎</a>` : ""}</p>`;
  }
  return `${citation}
    <h3>BibTeX</h3><pre>${esc(bibtexFor(src))}</pre>
    <h3>RIS</h3><pre>${esc(risFor(src))}</pre>
    <button type="button" class="ui-button" data-doc-close="doc-cite">Close citations</button>`;
}

// Only use the separately reviewed fragment when both bylines and the
// printed chamber note still agree with the complete reader transcript.
function victorianContinuation(doc, source) {
  const turn = doc.metadata?.hansard_continuation;
  if (!turn || !source || doc.labels?.source !== 'vic_hansard' || doc.metadata.proof !== true ||
      !/#\d+$/.test(source.href) || turn.source_url !== source.href + 'X1' || typeof doc.text !== 'string') return null;
  const parts = doc.text.split('\n\n');
  if (parts.length !== (turn.decision ? 5 : 4) || !parts.every(Boolean) ||
      parts[1] !== turn.interruption || parts[2] !== turn.byline || parts[4] !== turn.decision) return null;
  return { first: parts[0], interruption: parts[1], byline: parts[2], resumed: parts[3], decision: parts[4], href: turn.source_url };
}

function documentSpeechSource(doc) {
  if (doc.labels?.state === 'vic') return nextSteps?.victorianSpeechSource?.(doc) ?? null;
  if (doc.labels?.kind !== 'speech' || doc.labels.state !== 'federal') return null;
  if (nextSteps?.federalSpeechSource) return nextSteps.federalSpeechSource(doc.slug, doc);
  // An older cached module may only know the two reviewed comparison links.
  const comparison = nextSteps?.speechComparison?.(doc.slug, doc);
  if (comparison) return { href: comparison.sitting, label: comparison.source };
  const href = safeUrl(doc.url);
  return href ? { href, label: 'View original Hansard' } : null;
}

// A sitting date, a list snapshot and a notice publication date mean different
// things. Keep reference dates in the note, outside bibliographic year fields.
function sourceCitation(doc) {
  const meta = doc.metadata || {};
  const labels = doc.labels || {};
  const kind = labels.kind || doc.kind || doc.slug?.split("-")[0];
  if (kind === "speech" && labels.state === "federal" && /^(senate|house|joint)_committee$/.test(labels.chamber)) {
    const original = documentSpeechSource(doc);
    const type = { senate_committee: "Senate", house_committee: "House", joint_committee: "Joint" }[labels.chamber];
    const date = fmtDate(meta.date);
    const description = [type + " committee evidence", date, original?.label].filter(Boolean).join(" · ");
    return { description, date, linkLabel: original?.label || "Open Hansard", sourceUrl: original?.href,
      qualification: "Check the published transcript for corrections.", exportFields: { citationType: type + " committee evidence" } };
  }
  if (kind === "speech" || kind === "division" || kind === "bill_text") return null;
  const sourceUrl = safeUrl(doc.url) || safeUrl(meta.source_url);
  const award = kind === "grant_award";
  const release = kind === "press_release";
  const lookup = award && meta.link_scope === "award_id_lookup";
  const published = award ? meta.source_fields?.publish_date || meta.date : release ? meta.date : "";
  let type = meta.record_type || "Public record";
  let qualification = "";
  let date = fmtDate(published || meta.date);
  if (release) {
    const government = labels.state === "federal" ? "Australian Government"
      : STATE_NAMES[labels.state] ? `${STATE_NAMES[labels.state]} Government` : "Government";
    type = `${government} · ${labels.release_type || "Transcript or release"}`;
  } else if (award) {
    type = [labels.source === "grantconnect" || lookup ? "GrantConnect award notice" : "Grant award notice",
      meta.record_id && !doc.title?.includes(meta.record_id) ? meta.record_id : "", meta.source_fields?.agency].filter(Boolean).join(" · ");
    if (date) date = `Published ${date}`;
    qualification = "An award notice does not confirm payment.";
  } else if (kind === "grant_invitation") {
    type = "Grant invitation";
    if (date) date = `List as at ${date}`;
    qualification = "An invitation does not confirm an award or payment.";
  } else if (kind === "election_baseline") {
    type = meta.record_type || "Pre-election seat baseline";
  } else if (kind === "parliamentary_profile") {
    type = meta.record_type || "Recorded parliamentary representation";
  } else if (kind === "research_report") {
    type = [meta.record_type || "Research source note", meta.provenance?.publisher].filter(Boolean).join(" · ");
  }
  const linkLabel = lookup ? `Look up ${meta.record_id || "award"} on GrantConnect` : "Open source";
  const dateInTitle = release && published && doc.title?.endsWith(` — ${published}`);
  const description = [type, dateInTitle ? "" : date, meta.date_meaning].filter(Boolean).join(" · ");
  const note = [published ? "" : date, meta.date_meaning, qualification, sourceUrl ? `${lookup ? "Award lookup" : "Source"}: ${sourceUrl}` : ""]
    .filter(Boolean).join(" · ");
  return {
    description, date, linkLabel, qualification, sourceUrl,
    exportFields: {
      date: published, sourceUrl, citationType: String(type).replace(/[{}\r\n]/g, " "),
      citationNote: note.replace(/[{}\r\n]/g, " "), risType: release || award || kind === "grant_invitation" ? "GOVDOC" : "GEN",
    },
  };
}

/* ---- divisions --------------------------------------------------------------
   A division's page reads the published exports (/divisions/<slug>.json and
   its bill's file): titled by its recorded stage (D5), its bills as link rows,
   the outcome and counts, the party splits and who voted which way, the
   question behind a disclosure, and one source line. Where the export has no
   member list, the names come from the division's own record in the index,
   read exactly as this page always read it: nothing on the record is hidden
   to make the page simpler. */
async function loadDivisionDoc(slug) {
  const res = await fetch(`/divisions/${encodeURIComponent(slug)}.json`);
  if (!res.ok) return null;
  const d = await res.json();
  // Without the shared module the page still draws; only the against-party section is left out.
  await divisionAgainstReady.then(null, () => {});
  const bills = Array.isArray(d.bills) ? d.bills : [];
  let entry = null;
  for (const b of bills) {
    entry = ((await loadBill(b.key))?.divisions || []).find((x) => x.key === d.key);
    if (entry) break;
  }
  return { d, entry, bills };
}

/** The names on one division resource from the index: its per-side arrays
 *  (extra.metadata ayes / noes / paired, docs/VOTES.md), else its body text
 *  ("Ayes 4: A, B. Noes 34: C, D. Paired (recorded, not counted): E."). */
function divisionNamesFromResource(doc) {
  const m = doc?.metadata || {};
  const list = (v) => Array.isArray(v) ? v.map((n) => String(n ?? "").trim()).filter(Boolean) : null;
  const arrays = { aye: list(m.ayes), no: list(m.noes), paired: list(m.paired) };
  if (arrays.aye || arrays.no) return { aye: arrays.aye || [], no: arrays.no || [], paired: arrays.paired || [] };
  const text = String(doc?.text || "").replace(/\s+/g, " ");
  const side = (label, next) => {
    const hit = new RegExp(`\\b${label}(?: \\d+)?: (.*?)\\.(?= (?:${next})|\\s*$)`).exec(text);
    const names = hit ? hit[1].trim() : "";
    return !names || /^(none recorded|listed in another part of this record)$/i.test(names) ? [] : names.split(/,\s+/).filter(Boolean);
  };
  return {
    aye: side("Ayes", "Noes \\d+:"),
    no: side("Noes", "Paired|The question|Bill:|This part|\\d+ members? crossed"),
    paired: side("Paired \\(recorded, not counted\\)", "The question|Bill:|This part|\\d+ members? crossed"),
  };
}

/** Who voted which way, by name: the export's member list where it has one;
 *  otherwise the division's record in the index, by the same /api/resource
 *  read this page made before it drew from the exports (and so the same
 *  caching), plus any further parts a large division was stored in. Resolves
 *  { aye, no, paired, absent?, from } with names as { name, slug }, or { failed: true }. */
async function loadDivisionNames(slug, d) {
  const members = (Array.isArray(d?.members) ? d.members : []).filter((m) => m?.name);
  if (members.length) {
    const side = (vote) => members.filter((m) => m.vote === vote).map((m) => ({ name: m.name, slug: m.person_slug || "", party: m.party || "" }));
    return { aye: side("aye"), no: side("no"), paired: side("paired"), absent: side("absent"), from: "export" };
  }
  let first;
  try { first = await api(`/api/resource/${encodeURIComponent(slug)}`); } catch { return { failed: true }; }
  const others = (Array.isArray(first?.metadata?.part_slugs) ? first.metadata.part_slugs : [])
    .filter((s) => s !== slug && /^division-[a-z0-9-]+$/.test(String(s)));
  const rest = await Promise.allSettled(others.map((s) => api(`/api/resource/${encodeURIComponent(s)}`)));
  const names = { aye: [], no: [], paired: [], from: "record", missingParts: rest.filter((r) => r.status === "rejected").length, text: "" };
  for (const doc of [first, ...rest.filter((r) => r.status === "fulfilled").map((r) => r.value)]) {
    const found = divisionNamesFromResource(doc);
    for (const k of ["aye", "no", "paired"]) names[k].push(...found[k].map((name) => ({ name, slug: "" })));
  }
  // A record whose names could not be read keeps its own words on the page.
  if (!names.aye.length && !names.no.length && !names.paired.length) names.text = String(first?.text || "");
  return names;
}

/** The "Who voted which way" block for loadDivisionNames' answer. Index names
 *  carry no person id, so they print as the record prints them, unlinked.
 *  Export names carry their party on the day: a dot and the short name. */
function divisionMembersHTML(names, { ayes, noes } = {}) {
  const open = `<section class="ui-section division-block division-members" id="division-members" aria-labelledby="division-members-head">
      <h2 class="ui-section-title" id="division-members-head">Who voted which way</h2>`;
  if (!names || names.failed) {
    return `${open}<p class="ui-empty">The member list could not load just now; the counts and the party split are unaffected.</p></section>`;
  }
  if (names.text) return `${open}<div class="division-markdown">${billNoteHTML(names.text)}</div></section>`;
  const who = (list) => list.map((m) => {
    const code = uiLabels.PARTY_MAP[String(m.party || "").toLowerCase()]?.[1];
    // An export slug alone does not mean the roster identifies this person.
    const href = m.slug && personUrl(m.name);
    const name = href && href !== "/subject/person" ? `<a href="${esc(href)}">${esc(m.name)}</a>` : esc(m.name);
    return `<li${code ? ` data-party-code="${esc(code)}"` : ""}>${name}${m.party ? ` ${partyChipHTML(m.party)}` : ""}</li>`;
  }).join("");
  const sides = [["Ayes", names.aye, ayes], ["Noes", names.no, noes]];
  if (names.paired?.length) sides.push(["Paired, not counted", names.paired]);
  if (names.absent?.length) sides.push(["Recorded as absent", names.absent, null,
    "No vote counted. This label alone cannot tell you whether a member attended or had leave."]);
  return `${open}<div class="division-sides">${sides.map(([label, list, count, note]) => `<div>
        <h3 class="division-side">${label} <span>${list.length === Number(count ?? list.length) ? list.length.toLocaleString() : `${list.length.toLocaleString()} named (tally ${Number(count).toLocaleString()})`}</span></h3>
        ${note ? `<p class="ui-hint">${note}</p>` : ""}
        ${list.length ? `<ul class="division-names" role="list">${who(list)}</ul>` : `<p class="division-none">None named.</p>`}</div>`).join("")}</div>
      ${names.missingParts ? `<p class="division-none">Part of this list could not load just now.</p>` : ""}
    </section>`;
}

/** Search the names actually published for this division. Leave the count,
 * paired status, member links and partial-record warnings intact. */
function wireDivisionFinder(section) {
  const sides = section.querySelector(".division-sides");
  if (!sides || !sides.querySelector("li")) return;
  const groups = Array.from(sides.children, (group) => ({
    group,
    rows: Array.from(group.querySelectorAll("li"), (row) => ({
      row, key: foldText(row.textContent), code: row.dataset.partyCode?.toLowerCase(),
    })),
  }));
  const total = groups.reduce((sum, side) => sum + side.rows.length, 0);
  const labelled = sides.querySelectorAll("li .ui-party").length;
  const label = labelled ? "Find a member or party" : "Find a member";
  const partial = labelled > 0 && labelled < total;
  sides.id = "division-lists";
  sides.insertAdjacentHTML("beforebegin", `<div class="division-finder">
    <label class="ui-field">${label}
      <input class="ui-input" type="text" role="searchbox" inputmode="search" autocomplete="off" spellcheck="false" aria-controls="division-lists"${partial ? ' aria-describedby="division-party-coverage"' : ""}>
    </label>
    <button type="button" class="ui-button" hidden>Clear</button>
    ${partial ? `<div class="ui-hint" id="division-party-coverage">Party labels cover ${labelled} of ${total} names. Search by name to check the full list.</div>` : ""}
    <div class="ui-hint" role="status" aria-atomic="true"></div>
  </div>`);
  const finder = sides.previousElementSibling;
  const input = finder.querySelector("input");
  const clear = finder.querySelector("button");
  const status = finder.querySelector('[role="status"]');
  function filter() {
    const query = input.value.trim();
    const terms = foldText(query).split(" ").filter(Boolean);
    let shown = 0;
    for (const { group, rows } of groups) {
      const before = shown;
      for (const { row, key, code } of rows) {
        row.hidden = !!query && (!terms.length || !terms.every((term) => key.includes(term) || term === code));
        if (!row.hidden) shown++;
      }
      group.hidden = !!query && shown === before;
    }
    clear.hidden = !input.value;
    status.textContent = !query ? "" : shown
      ? `Showing ${shown} of ${total} names. Vote totals are unchanged.`
      : "No match in the recorded names. A missing name does not establish absence.";
  }
  function reset() {
    input.value = "";
    filter();
    input.focus();
  }
  input.addEventListener("input", filter);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && input.value && !event.isComposing) {
      event.preventDefault();
      reset();
    }
  });
  clear.addEventListener("click", reset);
}

/** A division page's one heading and its chamber's name. The heading is the division's
 *  recorded title or stage, else its motion's first sentence (as the Worker's h1); the
 *  chamber goes in the meta line under it, by name, never as a code ("vic_la division"). */
function divisionHeading(d, entry) {
  const recorded = String(entry?.title || "").trim();
  const stage = billStage(entry?.stage || "");
  const motion = firstSentence(billQuestion(d.name || d.question || ""));
  return { title: recorded || stage || motion || "Division", house: billHouse(d.house) || "Parliament" };
}

/** The bills a division was on, as one line: the first by name, the rest behind "and N related bills". */
function divisionBillsHTML(bills) {
  if (!bills.length) return "";
  const link = (b) => `<a ${entityHrefAttr(billHash(b.key))}>${esc(b.title)}</a>`;
  const rest = bills.slice(1);
  return `<div class="division-bills">On the ${link(bills[0])}${rest.length ? ` <details class="division-bills-more"><summary>and ${rest.length} related ${rest.length === 1 ? "bill" : "bills"}</summary><ul class="ui-list" role="list">${rest.map((b) => `<li>${link(b)}</li>`).join("")}</ul></details>` : ""}</div>`;
}

/** "Voted differently from most of their party", by the shared rule (division-against-party.js), in the
 *  Worker page's words; empty when nobody did or the module could not load. */
function divisionAgainstHTML(d) {
  const view = divisionAgainst?.votedAgainstParty(d);
  if (!view) return "";
  return `<section class="ui-section division-block division-against" aria-labelledby="division-against-head">
      <h2 class="ui-section-title" id="division-against-head">${esc(view.title)}</h2>
      ${divisionAgainst.votedAgainstPartyHTML(view, personUrl)}
    </section>`;
}

function renderDivisionDoc({ d, entry, bills }, slug, manageFocus) {
  currentDoc = { slug, kind: "division", title: d.name || d.question || "", url: d.source_url, labels: { kind: "division" } };
  setStatus($("doc-status"), "");
  const { title, house } = divisionHeading(d, entry);
  const reading = divisionMarkdown.divisionReading(d, title);
  $("doc-title").textContent = title;
  // They Vote For You counts the federal divisions; a state division is read from its Hansard.
  // A federal day They Vote For You has not published yet is read from OpenAustralia's Hansard XML.
  const federal = !d.jurisdiction || d.jurisdiction === "federal";
  const openAustralia = federal && /^https:\/\/data\.openaustralia\.org\.au\//.test(String(d.source_url || ""));
  const countSource = openAustralia ? "The division in the Hansard on OpenAustralia"
    : !federal ? "The division in the official Hansard"
    : reading.summary ? "Summary and count on They Vote For You" : "The count on They Vote For You";
  const countBy = openAustralia ? "OpenAustralia" : federal ? "They Vote For You" : "Official Hansard";
  setCrumbs(bills[0]?.key
    ? crumbsFor("/bills", { label: bills[0].title, href: `/bill/${encodeURIComponent(bills[0].key)}` }, "Division")
    : crumbsFor("/ask?view=search", "Division"));
  const ayes = Number(d.ayes) || 0, noes = Number(d.noes) || 0;
  // Each dot is bound to the part after it, and the date is one unit, so a
  // wrapped line never ends in a dot or leaves the year alone.
  $("doc-meta").innerHTML = [
    billOutcomeLabelHTML(d.result || entry?.outcome),
    esc(`${ayes.toLocaleString()} ayes, ${noes.toLocaleString()} noes`),
    esc(house), esc(reading.reference), d.date ? esc(fmtDate(d.date)).replace(/ /g, "\u00a0") : "",
    safeUrl(d.source_url) ? `<a href="${esc(d.source_url)}" rel="noopener noreferrer" target="_blank">${esc(countSource)} ↗︎</a>` : "",
  ].filter(Boolean).join(" ·\u00a0");
  const communitySource = encodeURIComponent("/doc/" + slug);
  const ask = askHash(bills[0]?.title ? `How did parliament vote on the ${bills[0].title}?` : `What was the ${house} division of ${fmtDate(d.date)} about?`);
  $("doc-bill").innerHTML = `
    <div class="division-question division-markdown">${reading.html}</div>
    ${divisionBillsHTML(bills)}
    <div class="page-actions">
      <a class="ui-button" href="${esc(ask)}">Ask the record about this</a>
      ${moreMenuHTML([
        { action: "copy-division", label: "Copy link" },
        { href: "/community?view=lists&source=" + communitySource, label: "Save to a reading list" },
        { href: "/community?view=new-thread&source=" + communitySource, label: "Discuss this record" },
        safeUrl(d.source_url) && { href: d.source_url, label: countSource },
      ], "More about this division")}
    </div>`;
  $("doc-bill").hidden = false;
  pageMenusReady.then(() => {
    if (currentDocSlug !== slug) return;
    $("doc-bill").querySelector('[data-more-action="copy-division"]')?.addEventListener("click", (e) => copyText(siteUrl(`/doc/${slug}`), e.currentTarget));
  });
  const members = (Array.isArray(d.members) ? d.members : []).filter((m) => m?.name);
  const absent = members.filter((m) => m.vote === "absent").length;
  const split = entry ? billSplitParts(entry) : null;
  const meta = d._meta || {};
  const retrieved = meta.member_retrieved_at || "";
  $("doc-text").innerHTML = `<div class="division-view">
    ${split ? `<section class="ui-section division-block" aria-labelledby="division-split-head">
      <h2 class="ui-section-title" id="division-split-head">How the parties voted</h2>
      ${BILL_SPLIT_LEGEND}${split.drawn}${split.restCount ? `<details class="ui-disclosure bill-division-more"><summary>${split.restCount} more ${split.restCount === 1 ? "party" : "parties"}</summary><div class="ui-disclosure-body">${split.rest}</div></details>` : ""}${split.notes}
    </section>` : ""}
    ${divisionAgainstHTML(d)}
    <section class="ui-section division-block division-members" id="division-members" aria-labelledby="division-members-head" aria-busy="true">
      <h2 class="ui-section-title" id="division-members-head">Who voted which way</h2>
      <p class="ui-status-line">Reading the member list…</p>
    </section>
    ${sourceLineHTML({
      updated: retrieved, dateLabel: retrieved ? "As at" : "Updated", source: countBy,
      originals: [safeUrl(d.source_url) && { label: countSource, href: d.source_url }, ...bills.map((b) => ({ label: b.title, href: `/bill/${encodeURIComponent(b.key)}` }))].filter(Boolean),
      notes: [
        members.length ? `${members.length} members named.${absent ? ` ${absent} recorded as absent.` : ""}` : "The names come from the division's own record; the tally lists only the counts.",
        federal && (d.house === "representatives" || (d.house === "senate" && !meta.party_dated))
          ? "Where dated records are unavailable, a party label from the division source may reflect a later affiliation."
          : "Party is each member's recorded affiliation on the day where it was observed.",
        "A division on an amendment is not a vote on the bill itself.",
      ],
    })}
  </div>`;
  if (manageFocus) $("doc-title").focus();
  loadDivisionNames(slug, d).then((names) => {
    if (currentDocSlug !== slug) return; // the reader has moved on
    const slot = $("division-members");
    if (slot) {
      slot.outerHTML = divisionMembersHTML(names, { ayes, noes });
      wireDivisionFinder($("division-members"));
    }
  });
}

async function openDocPage(slug, manageFocus) {
  if (currentDocSlug === slug && currentDoc) return;
  currentDocSlug = slug;
  currentDoc = null;
  $("panel-doc").classList.remove("is-missing");
  $("panel-doc").querySelector(":scope > .not-found-host")?.remove();
  $("doc-title").textContent = "Loading…";
  document.querySelector("#panel-doc .doc-portrait")?.remove();
  $("doc-meta").textContent = "";
  $("doc-topics").textContent = "";
  $("doc-topics").hidden = true;
  $("doc-topic").hidden = true;
  $("doc-speaker-links").hidden = true;
  $("doc-text").textContent = "";
  document.querySelector("#panel-doc .sa-excerpt-notice")?.remove();
  $("doc-brief").hidden = true;
  $("doc-bill").hidden = true;
  $("doc-bill").replaceChildren();
  $("doc-caveat").hidden = true;
  $("doc-cite-panel").hidden = true;
  $("doc-cite").setAttribute("aria-expanded", "false");
  $("doc-actions").hidden = true;
  $("doc-foot-actions").hidden = true;
  $("doc-similar-panel").hidden = true;
  $("doc-similar-panel").replaceChildren();
  $("doc-similar-panel").removeAttribute("aria-busy");
  $("doc-similar").setAttribute("aria-expanded", "false");
  $("doc-next").hidden = true;
  $("doc-next").replaceChildren();
  setStatus($("doc-status"), "Fetching the document…");
  // A division reads from the published exports, as the Worker's own page does.
  if (/^division-[a-z0-9-]+$/.test(slug)) {
    const division = await loadDivisionDoc(slug).catch(() => null);
    if (currentDocSlug !== slug) return;
    if (division) {
      renderDivisionDoc(division, slug, manageFocus);
      // The calendar is optional. Never hold up a roll call or attach a week to a later route.
      if (division.d.jurisdiction === "federal") {
        Promise.all([fetch("/hubs/index.json").then(r => r.ok ? r.json() : null), nextStepsReady]).then(([calendar]) => {
          const path = nextSteps?.divisionSittingPath?.(calendar?.weeks, division.d);
          if (path && currentDocSlug === slug) $("doc-meta").insertAdjacentHTML("beforeend", ` · <a href="${esc(path)}">View sitting week</a>`);
        }).catch(() => {});
      }
      return;
    }
  }
  try {
    // The next-steps module rides the document's own request: it adds no wait of its own.
    const [doc] = await Promise.all([api(`/api/resource/${encodeURIComponent(slug)}`), nextStepsReady]);
    // Older browser-cached resources can outlive the corpus text repair.
    if (typeof doc.text === "string") doc.text = doc.text.replace(/[ \t]*View the PC OA website[ \t]*$/gm, "").trimEnd();
    if (currentDocSlug !== slug) return; // user navigated away while fetching
    currentDoc = doc;
    const docKind = doc.labels?.kind || doc.kind;
    const isSpeech = docKind === 'speech';
    const isBillText = docKind === 'bill_text';
    if (isBillText) doc.speaker = null;
    const isGovernmentRelease = docKind === "press_release";
    const isResearchRecord = isBillText || ["grant_invitation", "grant_award", "election_baseline", "parliamentary_profile", "research_report"].includes(docKind);
    const mixed = isSpeech && isMultiSpeaker(doc);
    const docWitness = isSpeech && !mixed && (doc.labels?.speaker_type === "witness" || (isCommitteeChamber(doc.labels?.chamber) && doc.metadata?.person_id == null));
    const member = isSpeech && doc.speaker && !mixed && !docWitness && doc.speaker_attribution !== "unattributed";
    setStatus($("doc-status"), "");
    // A release is headed by its subject. Keep its issuer in the byline.
    const headline = docKind === "division" ? firstSentence(billQuestion(doc.title || doc.name))
      : isSpeech && !mixed && doc.speaker ? doc.speaker : displayTitle(doc);
    $("doc-title").textContent = headline;
    setCrumbs(crumbsFor("/ask?view=search", docKind === "division" ? "Division" : headline));
    // Headshot floats beside the headline; the name is already in the
    // headline, so the image is decorative (alt "").
    if (member && !isUnattributed({ ...doc.labels, person_id: doc.metadata?.person_id, speaker_attribution: doc.speaker_attribution })) {
      loadPhotoMap().then(() => {
        if (currentDocSlug !== slug) return;
        const url = photoUrlFor(doc.speaker);
        if (url && !document.querySelector("#panel-doc .doc-portrait")) {
          $("doc-title")?.insertAdjacentHTML("beforebegin",
            `<img class="doc-portrait" src="${esc(url)}" alt="" width="64" height="64">`);
        }
      });
    }
    // The debate this speech sat in. Most of the corpus carries no debate
    // field, and there the title's own subject is the only thing that names
    // what was being discussed, so it stands in rather than leaving a blank.
    // Only under a speaker headline: without one the headline is already it.
    const topic = isSpeech && !mixed ? doc.metadata?.topic || doc.metadata?.debate ||
      (doc.speaker ? titleSubject(doc) : "") : "";
    $("doc-topic").textContent = topic ? String(topic) : "";
    $("doc-topic").hidden = !topic;
    $("doc-topic").classList.toggle("doc-topic-long", String(topic || "").length > 100);
    // One byline, each fact once: party · seat · chamber · date · source.
    const chamberCode = String(doc.labels?.chamber || "").toLowerCase();
    const chamber = chamberLabel(chamberCode);
    const state = doc.labels?.state;
    const stateName = state ? (STATE_NAMES[state] || state) : null;
    const house = isBillText ? 'Bill text' : isResearchRecord ? FILTER_KIND_LABELS[docKind] : isGovernmentRelease
      ? (state === "federal" ? "Australian Government" : state ? `${stateName} Government` : "Government release")
      : chamber
      // A state house's label already names its parliament; only the bare "assembly"/"council" need it.
      ? (state && state !== "federal" && ["assembly", "council"].includes(chamberCode) ? `${chamber}, ${stateName}` : chamber)
      : (state ? (state === "federal" ? "Federal Parliament" : `Parliament of ${stateName}`) : null);
    const speechSource = documentSpeechSource(doc);
    const citation = sourceCitation(doc);
    const origin = state === 'federal' && doc.labels?.kind === 'speech'
      ? speechSource?.href : citation?.sourceUrl || safeUrl(doc.url);
    const recordDate = citation?.date || fmtDate(doc.metadata?.date);
    const sourceLabel = citation?.linkLabel || speechSource?.label || 'View original';
    const passage = isSpeech ? "Jump to the transcript" : isBillText ? "Jump to the bill text" : "Jump to the record text";
    $("doc-meta").innerHTML = [
      isGovernmentRelease ? esc(doc.speaker || doc.metadata?.role || "") : "",
      isSpeech && !mixed && doc.labels?.party ? partyChipHTML(doc.labels.party) : "",
      isSpeech && !mixed && doc.metadata?.electorate ? `${doc.labels?.chamber === "representatives" || doc.labels?.chamber === "nsw_la" ? "Member for " : ""}${esc(doc.metadata.electorate)}` : "",
      house ? esc(house) : "",
      recordDate ? esc(recordDate).replace(/ /g, "&nbsp;") : "",
      doc.text ? `<a href="#doc-text">${passage}</a>` : "",
      origin ? `<a href="${esc(origin)}" rel="noopener noreferrer" target="_blank">${esc(sourceLabel)}${speechSource?.wholeSitting ? ' (whole sitting)' : ''} ↗︎</a>` : "",
    ].filter(Boolean).join("&nbsp;· "); // a line never starts on a dot, nor splits a date
    // Machine topic labels (field-level enrichment; a speech can carry
    // several). Chips only for slugs the taxonomy knows — an unknown label
    // has no topic page to link to. Most of the corpus has none yet: the
    // labelling pass is still running, so absence renders nothing.
    const topicSlugs = (Array.isArray(doc.topics) ? doc.topics : []).filter((t) => TOPICS[t]);
    if (topicSlugs.length) {
      $("doc-topics").innerHTML = topicSlugs.map((t) =>
        `<a class="topic-chip" ${entityHrefAttr(subjectHash("topic", t))}>${esc(TOPICS[t])}</a>`).join("");
      $("doc-topics").hidden = false;
    }
    // Ways into this speaker's wider record. External links are SEARCHES, so
    // a shared name shows candidates rather than asserting the wrong person.
    const speakerLinks = $("doc-speaker-links");
    $("doc-topics").setAttribute("aria-label", "Topics for this record");
    if (docWitness && (doc.metadata?.witness_position || doc.metadata?.witness_organisation)) {
      $("doc-meta").insertAdjacentHTML("afterbegin",
        `${[doc.metadata.witness_position, doc.metadata.witness_organisation].filter(Boolean).map(esc).join(", ")}&nbsp;· `);
    }
    if (mixed) {
      speakerLinks.innerHTML = speechIdentityHTML({...doc, speaker_type: doc.labels.speaker_type});
      speakerLinks.hidden = false;
      decorateMetaPortraits(speakerLinks);
    } else if (isSpeech && doc.speaker && (docWitness || doc.speaker_attribution === 'unattributed')) {
      speakerLinks.innerHTML = `${docWitness ? 'Committee witness' : 'Unattributed speaker'}, named as the transcript names them. <a ${entityHrefAttr(hasEntityId(doc.speaker) ? subjectHash("person", doc.speaker) + "?attribution=unattributed" : null)}>Their evidence on OPAX</a>`;
      speakerLinks.hidden = false;
    } else if (member) {
      const q = encodeURIComponent(doc.speaker);
      const ext = (href, label) =>
        `<a href="${href}" rel="noopener" target="_blank">${label} ↗︎</a>`;
      speakerLinks.innerHTML = [
        ext(`https://theyvoteforyou.org.au/search?query=${q}`, "Voting record"),
        ext(`https://www.aph.gov.au/Senators_and_Members/Parliamentarian_Search_Results?q=${q}`, "Parliament"),
        ext(`https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(`${doc.speaker} Australian politician`)}`, "Wikipedia"),
      ].join(" · ");
      speakerLinks.hidden = false;
    }
    // Drawn in the same pass as the headline and byline, from the document just read.
    const nextHTML = !isSpeech && !isBillText ? "" : nextSteps?.nextStepsHTML(nextSteps.docNextSteps({ ...doc, slug }, {
      personHref: (speaker) => subjectHash("person", speaker) || "",
      searchHref: (q, filters, sort) => searchHash(q, filters, 1, sort),
      subject: doc.metadata?.topic || doc.metadata?.debate || titleSubject(doc),
      attributed: Boolean(member),
    }), { pageType: "doc", id: "doc-next-steps" }) || "";
    $("doc-next").innerHTML = nextHTML;
    $("doc-next").hidden = !nextHTML;
    // The error notice sits directly under the brief, in the Worker's words (machine_notice).
    $("doc-brief").querySelector(".answer-notice")?.remove();
    if (doc.summary) {
      $("doc-brief-text").textContent = doc.summary;
      $("doc-brief-text").insertAdjacentHTML("afterend", machineNoticeHTML({ notice: doc.machine_notice }));
      $("doc-brief").hidden = false;
    }
    // The pill says what wrote the brief; its sheet says from what.
    const briefHead = document.querySelector("#doc-brief .doc-brief-head");
    briefHead.querySelector(".ui-machine")?.remove();
    briefHead.insertAdjacentHTML("beforeend", machineLabelHTML({ notRecord: true,
      note: isBillText ? "Written from this document by a model. It is not part of the bill's text."
        : isSpeech ? "A model summarised this transcript. Check the wording in the transcript before quoting."
        : "A model summarised this record. Check the original source before quoting." }));
    if (isBillText && /^[a-z0-9][a-z0-9-]{1,160}$/.test(doc.metadata?.bill_key || '')) {
      const version = typeof doc.metadata?.version_id === 'string' ? '?text-version=' + encodeURIComponent(doc.metadata.version_id) : '';
      $('doc-bill').innerHTML = `<a class="ui-button" href="/bill/${encodeURIComponent(doc.metadata.bill_key)}${version}#bill-full-text">Bill page and text versions</a><p class="fineprint">${doc.metadata.complete === false ? 'Incomplete extracted bill text. Use the original document for the complete bill.' : 'Published bill text. Check the original document for authoritative wording and formatting.'}</p>`;
      $('doc-bill').hidden = false;
    } else if (isSpeech) renderDocBillPanel(doc, slug);
    renderDocText(doc);
    $("doc-text").insertAdjacentHTML("afterend", excerptNoticeHTML(doc));
    $("doc-ask").href = askHash(
      docAskQuestion(doc, topic, isGovernmentRelease || isResearchRecord),
      isGovernmentRelease || isResearchRecord ? "all" : undefined,
    );
    $("doc-ask-foot").href = $("doc-ask").href;
    const communitySource = encodeURIComponent(`/doc/${slug}`);
    $("doc-discuss").href = `/community?view=new-thread&source=${communitySource}`;
    $("doc-add-to-list").href = `/community?view=lists&source=${communitySource}`;
    $("doc-actions").hidden = false;
    $("doc-foot-actions").hidden = false;
    $("doc-profile").hidden = !member;
    $("doc-more").hidden = !member;
    $('doc-similar').hidden = !isSpeech;
    $('doc-similar-foot').hidden = !isSpeech;
    $("doc-cite-panel").innerHTML = citePanelHTML(doc, citation, speechSource);
    if (isSpeech && doc.labels?.source === "vic_hansard" && doc.metadata?.chamber_decision) {
      $("doc-caveat").hidden = false;
      $("doc-caveat").textContent = "Chamber record after this speech — " + doc.metadata.chamber_decision;
    }
    if (isSpeech && doc.labels?.source === "openaustralia") {
      $("doc-caveat").hidden = false;
      $("doc-caveat").textContent =
        "This text is reproduced from a third-party Hansard transcription and may contain concatenation artefacts (“toSenator”); verify wording against the official record before quoting.";
    }
    if (manageFocus) $("doc-title").focus();
  } catch (err) {
    if (currentDocSlug !== slug) return;
    // A plain sentence and a retry, never the raw message (state rules).
    if (err.message === "not found") {
      // Nothing at this address: the not-found block in place of the document's
      // shell (not-found.css hides the shell while the panel is .is-missing).
      setStatus($("doc-status"), "");
      const host = document.createElement("div");
      host.className = "not-found-host";
      $("panel-doc").classList.add("is-missing");
      $("panel-doc").prepend(host);
      showNotFound(host, slug.startsWith("division-") ? "division" : "document", slug, {
        manageFocus, crumbs: crumbsFor("/ask?view=search", "Not found"),
        isActive: () => currentDocSlug === slug && host.isConnected });
      return;
    }
    else $("doc-status").innerHTML = `<span>This record could not load just now.</span> <a href="${esc(`/doc/${encodeURIComponent(slug)}`)}">Try again</a>`;
    $("doc-title").textContent = "Document unavailable";
  }
}

/* The question the Ask button carries. A bill debate's title is the full
   name of every bill in it, which made a 130-character question about no
   speech in particular; the topic label and the speaker name it better, and
   the title stands in only when the record offers nothing shorter. */
function docAskQuestion(doc, debate, isRecord) {
  const trim = (value, max) => {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    if (text.length <= max) return text;
    const cut = text.slice(0, max).replace(/\s+\S*$/, "");
    // Cut at a dash, what is left is a whole title: "… Bill 2026", never "… Bill 2026 -…".
    const whole = cut.replace(/\s+[-–\u2014]$/, "");
    return whole === cut && !/^\s+[-–\u2014]\s/.test(text.slice(cut.length)) ? `${cut}…` : whole;
  };
  const topicSlug = (Array.isArray(doc.topics) ? doc.topics : []).find((t) => TOPICS[t]);
  // A title that is only the speaker and the date names no subject at all, and
  // a debate heading like "Bills" or "Adjournment" names a slot, not a subject.
  const generic = /^(bills?|motions?|statements?(?: by (?:members|senators))?|matters? of public importance|questions? (?:without|on) notice|adjournment|committees?|business|documents|petitions|ministerial statements?|condolences?|debate)$/i;
  const stage = /\s+[-–—]\s+(?:first|second|third) reading$|\s+[-–—]\s+(?:in committee|consideration in detail|committee of the whole)$/i;
  const named = (value) => { const text = String(value || "").replace(stage, "").trim(); return generic.test(text) ? "" : text; };
  const fallback = named(titleSubject(doc));
  const heading = named(debate);
  const subject = topicSlug ? TOPICS[topicSlug] : heading.length <= 70 ? heading : trim(heading || fallback, 70);
  let about = String(subject || trim(fallback, 70)).replace(/[.?!]+$/, "").trim();
  if (/\bbill\b/i.test(about) && !/^(the|a|an)\s/i.test(about)) about = `the ${about}`;
  if (isRecord) return `What does the record say about ${about || trim(doc.title, 70)}?`;
  if (doc.speaker && about) return `What did ${doc.speaker} say about ${about}?`;
  if (doc.speaker) return `What has ${doc.speaker} said in parliament?`;
  return `What has parliament said about ${about || trim(doc.title, 70)}?`;
}

// Preserve the source verbatim, including whitespace. Only presentation changes.
function renderDocText(doc) {
  let text = String(doc.text || "(no text)");
  if ((doc.labels?.kind || doc.kind) === 'bill_text') {
    const body = document.createElement('div'); body.className = 'bill-text-source'; body.textContent = text;
    $('doc-text').replaceChildren(body); return;
  }
  if ((doc.labels?.kind || doc.kind) === 'division') {
    const body = document.createElement('div');
    body.className = 'division-markdown';
    body.innerHTML = billNoteHTML(text);
    $('doc-text').replaceChildren(body); return;
  }
  const nodes = [];
  const paragraph = (value, className = "") => {
    const p = document.createElement("p");
    p.className = className;
    p.textContent = value;
    nodes.push(p);
  };
  const continuation = doc.metadata?.hansard_continuation && victorianContinuation(doc, documentSpeechSource(doc));
  if (continuation) {
    paragraph(continuation.first);
    paragraph(continuation.interruption, "doc-interjection");
    const byline = document.createElement("p");
    byline.className = "doc-source-byline";
    const link = document.createElement("a");
    link.href = continuation.href;
    link.rel = "noopener noreferrer";
    link.target = "_blank";
    link.textContent = continuation.byline;
    link.setAttribute("aria-label", continuation.byline + " Next turn in Victorian Parliament Proof Hansard");
    byline.append(link);
    nodes.push(byline);
    paragraph(continuation.resumed);
    if (continuation.decision) paragraph(continuation.decision, "doc-source-context");
    $("doc-text").replaceChildren(...nodes);
    return;
  }
  // Require a timestamp and an exact normalised identity match. An unrelated
  // speaker, a quoted banner or a bare time must stay in the record text.
  const banner = text.match(/^\s*([^:\r\n()]{2,100})(?:\s*\([^()\r\n]{0,180}\))*?\s*\(\s*\d[\d \t]*:[\d \t]+(?::[\d \t]+)?\s*\)\s*:[ \t]*/);
  const identity = (name) => String(name || "").toLocaleLowerCase("en-AU")
    .replace(/^(?:(?:the|hon|mr|mrs|ms|miss|dr|professor|senator)\.?\s+)+/, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
  if (banner && identity(banner[1]) && [doc.speaker, doc.metadata?.speaker_raw].some((name) => identity(name) === identity(banner[1]))) {
    paragraph(banner[0], "doc-source-byline");
    text = text.slice(banner[0].length);
  }
  // Committee records sometimes lead with the exact debate title in brackets.
  // Keep those words visible as context, outside the spoken paragraph.
  const context = text.match(/^\s*\[([^\]\r\n]+)\][ \t]*/);
  const debate = doc.metadata?.topic || doc.metadata?.debate || titleSubject(doc);
  if (context && isCommitteeChamber(doc.labels?.chamber) && context[1] === debate) {
    paragraph(context[0], "doc-source-context");
    text = text.slice(context[0].length);
  }
  for (const line of text.split(/(\r\n|[\n\r])/)) {
    if (!line.trim()) { nodes.push(document.createTextNode(line)); continue; }
    // Only explicit capitalised speaker/office calls at sentence boundaries.
    // Style one sentence; do not guess how much subsequent prose they own.
    // No lookbehind (Safari before 16.4 cannot parse one): the sentence end is
    // matched in group 1 and the call itself is group 2.
    const calls = /(^|[.!?][ \t]+)((?:(?:The )?(?:(?:ACTING |DEPUTY )?(?:PRESIDENT|SPEAKER)|CHAIR)|(?:Mr|Mrs|Ms|Dr|Senator|The Hon\.) [A-Z][A-Z’'\-]+(?: [A-Z][A-Z’'\-]+){0,4}):[ \t]+)/g;
    let offset = 0;
    for (const match of line.matchAll(calls)) {
      const start = match.index + match[0].length - match[2].length;
      if (start < offset) continue;
      if (identity(match[2].replace(/:\s*$/, "")) === identity(doc.speaker)) continue;
      const bodyStart = start + match[2].length;
      const tail = line.slice(bodyStart);
      const endings = [...tail.matchAll(/[.!?](?=\s|$)/g)];
      const endMark = endings.find((m) => !/\b(?:Mr|Mrs|Ms|Dr|Hon|Sen)\.$/.test(tail.slice(0, m.index + 1)));
      const end = endMark ? bodyStart + endMark.index + 1 : line.length;
      if (start > offset) paragraph(line.slice(offset, start));
      paragraph(line.slice(start, end), "doc-interjection");
      offset = end;
    }
    if (offset < line.length) paragraph(line.slice(offset));
  }
  $("doc-text").replaceChildren(...nodes);
}

async function renderDocSimilar(doc) {
  const panel = $("doc-similar-panel");
  panel.hidden = false;
  panel.setAttribute("aria-busy", "true");
  panel.innerHTML = '<h2 class="subject-section-title">Similar speeches</h2><p role="status">Finding related speeches…</p>';
  $("doc-similar").setAttribute("aria-expanded", "true");
  try {
    const query = titleSubject(doc) || doc.title;
    const params = new URLSearchParams({ q: query, kind: "speech", per: "6" });
    const topic = (doc.topics || []).find((slug) => TOPICS[slug]);
    if (topic) params.set("topic", topic);
    const data = await api(`/api/search?${params}`);
    const seen = new Set([doc.slug]);
    const rows = (data.results || []).filter((row) => {
      if (!row.slug || seen.has(row.slug)) return false;
      seen.add(row.slug);
      return true;
    }).slice(0, 3);
    const briefs = await fetchBriefMap(rows);
    if (currentDoc !== doc) return;
    const excerpt = (value) => value.length > 320 ? `${value.slice(0, 320).replace(/\s+\S*$/, "")}…` : value;
    panel.innerHTML = '<h2 class="subject-section-title">Similar speeches</h2>' + (rows.length
      ? `<ul class="doc-similar-list">${rows.map((row) => {
        const brief = briefs[row.resource];
        const title = displayTitle(row);
        const label = titleSubject(row) === query && row.speaker ? row.speaker
          : title.length > 110 ? `${title.slice(0, 110).replace(/\s+\S*$/, "")}…` : title;
        return `<li><a ${entityHrefAttr(`/doc/${encodeURIComponent(row.slug)}`)} title="${esc(title)}">${esc(label)}</a>
          <p class="doc-related-meta">${esc([label === row.speaker ? "" : row.speaker, fmtDate(row.date)].filter(Boolean).join(" · "))}</p>
          <p>${esc(excerpt(brief || row.snippet || "No passage available."))}</p>${excerptNoticeHTML(row)}
          <p class="doc-related-meta">${brief ? machineLabelHTML({ inline: true }) : "Passage from the record"}</p></li>`;
      }).join("")}</ul>${rows.some((row) => briefs[row.resource]) ? machineNoticeHTML({ notice: briefNotice }) : ""}` : '<p>No related speeches found for this subject.</p>') +
      `<div class="doc-related-actions"><a class="doc-search-all" href="${esc(searchHash(query, {}))}">Search this subject →</a>
        <button type="button" class="ui-button" data-doc-close="doc-similar">Close similar</button></div>`;
  } catch {
    if (currentDoc !== doc) return;
    panel.innerHTML = '<h2 class="subject-section-title">Similar speeches</h2><p role="status">Related speeches could not be loaded.</p><button type="button" class="ui-button">Try again</button>';
    panel.querySelector("button").addEventListener("click", () => renderDocSimilar(doc));
  } finally {
    if (currentDoc === doc) panel.removeAttribute("aria-busy");
  }
}

function closeDocPanel(triggerId) {
  const trigger = $(triggerId);
  $(trigger.getAttribute("aria-controls")).hidden = true;
  trigger.setAttribute("aria-expanded", "false");
  trigger.focus();
}

// Keep the reader's position when the router handles history changes.
$("doc-meta").addEventListener("click", (event) => {
  if (!event.target.closest('a[href="#doc-text"]') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const text = $("doc-text");
  text.tabIndex = -1;
  text.focus({ preventScroll: true });
  text.scrollIntoView({ block: "start" });
});

// Toolbar buttons: labels live in the markup; wrap them with the house icons.
for (const [id, icon] of [
  ["doc-profile", "map"], ["doc-cite", "cite"], ["doc-more", "speeches"],
  ["doc-similar", "search"], ["doc-copylink", "link"],
  ["doc-cite-foot", "cite"], ["doc-similar-foot", "search"], ["doc-copylink-foot", "link"],
]) {
  const btn = $(id);
  btn.innerHTML = `${iconSvg(icon)}<span>${esc(btn.textContent)}</span>`;
}
// The row at the end of the speech works the panels at the top: open them,
// then bring the reader up to them, since the page can be very long.
$("doc-cite-foot").addEventListener("click", () => {
  const panel = $("doc-cite-panel");
  if (panel.hidden) $("doc-cite").click();
  panel.scrollIntoView({ block: "start" });
  panel.setAttribute("tabindex", "-1");
  panel.focus({ preventScroll: true });
});
$("doc-similar-foot").addEventListener("click", () => {
  if (!currentDoc) return;
  const panel = $("doc-similar-panel");
  if (panel.hidden) $("doc-similar").click();
  panel.scrollIntoView({ block: "start" });
  panel.setAttribute("tabindex", "-1");
  panel.focus({ preventScroll: true });
});
$("doc-copylink-foot").addEventListener("click", () => {
  if (currentDocSlug) copyText(opaxUrl(currentDocSlug), $("doc-copylink-foot").querySelector("span"));
});
$("panel-doc").addEventListener("click", (event) => {
  const close = event.target.closest("[data-doc-close]");
  if (close) closeDocPanel(close.dataset.docClose);
});
$("panel-doc").addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const id of ["doc-cite", "doc-similar"]) {
    const trigger = $(id);
    const panel = $(trigger.getAttribute("aria-controls"));
    if (!panel.hidden && (panel.contains(event.target) || trigger === event.target)) {
      closeDocPanel(id);
      event.preventDefault();
      break;
    }
  }
});
$("doc-cite").addEventListener("click", () => {
  const panel = $("doc-cite-panel");
  panel.hidden = !panel.hidden;
  $("doc-cite").setAttribute("aria-expanded", String(!panel.hidden));
});
$("doc-copylink").addEventListener("click", () => {
  // Swap only the label span so the "Copied" feedback keeps the icon.
  if (currentDocSlug) copyText(opaxUrl(currentDocSlug), $("doc-copylink").querySelector("span"));
});
$("doc-similar").addEventListener("click", () => {
  if (!currentDoc) return;
  const panel = $("doc-similar-panel");
  if (!panel.hidden) {
    panel.hidden = true;
    $("doc-similar").setAttribute("aria-expanded", "false");
  } else if (panel.childNodes.length) {
    panel.hidden = false;
    $("doc-similar").setAttribute("aria-expanded", "true");
  } else {
    renderDocSimilar(currentDoc);
  }
});
$("doc-more").addEventListener("click", () => {
  if (!currentDoc?.speaker) return;
  goRoute(searchHash("", { speaker: currentDoc.speaker }));
});
$("doc-profile").addEventListener("click", () => {
  if (!currentDoc?.speaker) return;
  goRoute(subjectHash("person", currentDoc.speaker));
});

// --- reports ----------------------------------------------------------------

// One fetch for everyone who needs the index (reports panel, front page,
// the Reports megamenu); a failure leaves reportsIndex null so callers keep
// their own empty states.
let reportsIndexPromise = null;
function loadReportsIndex() {
  if (!reportsPublished()) return Promise.resolve(reportsIndex = []);
  reportsIndexPromise ??= api("/reports/index.json")
    .then((d) => (reportsIndex = d.reports || []))
    .catch(() => null);
  return reportsIndexPromise;
}

async function loadReportsList(manageFocus) {
  if ($('report-research')) $('report-research').hidden = true;
  const list = $("reports-list");
  currentReportSlug = null;
  $("report-view").hidden = true;
  $("reports-index").hidden = false;
  if (!reportsIndex) {
    await loadReportsIndex();
    if (!reportsIndex) {
      setStatus($("reports-status"),
        "No reports published yet.");
      return;
    }
  }
  setStatus($("reports-status"), "");
  // A report is a unit you pick up: a card whose title is the link and whose
  // whole face is its target (navigation is never a button). The set has one
  // dated line; each report carries its own date.
  list.innerHTML = reportsIndex.map((r) => `<li class="ui-card">${reportGlyph(r.slug, "card-glyph")}<h2 class="ui-card-title"><a href="/reports/${
    encodeURIComponent(r.slug)}">${esc(r.title)}</a></h2><p class="ui-card-text">${esc(r.blurb)}</p></li>`).join("");
  const newest = reportsIndex.map((r) => String(r.updated || "").slice(0, 10)).filter(Boolean).sort().pop() || "";
  $("reports-source").innerHTML = sourceLineHTML({
    updated: newest, source: "Generated from the record",
    originals: [{ label: "Methods and how to cite", href: "/methods" }],
    notes: ["Each report pairs disclosed receipts with what was said in parliament. Its sections are machine-written from the record and cite it; every report carries its own date.",
      "Receipts come from AEC annual returns, so totals are a floor; speeches come from the parliamentary record."],
  });
  // Not the first card: focusing it painted a 250px focus ring around one
  // report on arrival, as if the reader had chosen it. Nothing takes focus
  // here, so route()'s fallback puts them on <main>, the same landing every
  // other list route gets.
}

// Charts: single-hue bronze marks (CSS-owned); sr-only data table carries the values.
// `note` is escaped here; `noteHTML` is trusted markup the caller has already
// escaped piece by piece (it exists so a note can carry a link).
// `linkTo(key)` makes each column a link (the whole column height is the hit
// area, so a thin bar is as easy to reach as a tall one); the hidden table
// carries the same links for screen readers.
function columnChart(pairs, { fmt = String, heading, note, noteHTML, linkTo }) {
  const W = 640, H = 150, pad = 4, base = H - 18;
  const max = Math.max(...pairs.map(([, v]) => v), 1);
  const bw = Math.max((W - pad * 2) / pairs.length - 2, 2);
  const peakIdx = pairs.findIndex(([, v]) => v === max);
  let bars = "";
  pairs.forEach(([k, v], i) => {
    const h = v > 0 ? Math.max((v / max) * (base - 24), 1) : 0;
    const x = pad + i * ((W - pad * 2) / pairs.length);
    const y = base - h;
    const r = Math.min(2, bw / 2, h);
    if (h > 0) {
      const bar = `<path class="chart-bar" d="M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${base} Z"/>`;
      const tip = `<title>${esc(String(k))}: ${esc(fmt(v))}${linkTo ? ". Open these speeches" : ""}</title>`;
      bars += linkTo
        ? `<a class="chart-bar-link" ${entityHrefAttr(linkTo(k))} tabindex="-1">${tip}<rect class="chart-hit" x="${x}" y="0" width="${bw}" height="${base}"/>${bar}</a>`
        : bar.replace("/>", `>${tip}</path>`);
    }
    if (i === peakIdx) {
      // A peak near either edge keeps its figure inside the drawing: the label
      // hangs from the bar's outer edge instead of straddling the chart's rim.
      const cx = x + bw / 2;
      const anchor = cx < W * 0.14 ? "start" : cx > W * 0.86 ? "end" : "middle";
      const lx = anchor === "start" ? x : anchor === "end" ? x + bw : cx;
      bars += `<text x="${lx.toFixed(1)}" y="${y - 6}" class="chart-peak" text-anchor="${anchor}">${esc(fmt(v))}</text>`;
    }
  });
  const first = pairs[0]?.[0] ?? "", last = pairs[pairs.length - 1]?.[0] ?? "";
  // The hiding wrapper is a div, not the table: a table's caption box sits
  // outside the table's own clipped box, so a visually-hidden table still
  // paints its caption over whatever follows it.
  const srTable = `<div class="visually-hidden"><table><caption>${esc(heading)}</caption>
    <thead><tr><th scope="col">Year</th><th scope="col">Value</th></tr></thead>
    <tbody>${pairs.map(([k, v]) => `<tr><td>${linkTo ? `<a ${entityHrefAttr(linkTo(k))}>${esc(String(k))}</a>` : esc(String(k))}</td><td>${esc(fmt(v))}</td></tr>`).join("")}</tbody></table></div>`;
  return `<figure class="chart">
    <figcaption>${esc(heading)}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <line x1="${pad}" y1="${base}" x2="${W - pad}" y2="${base}" class="chart-axis"/>
      ${bars}
      <text x="${pad}" y="${H - 4}" class="chart-tick">${esc(String(first))}</text>
      <text x="${W - pad}" y="${H - 4}" class="chart-tick" text-anchor="end">${esc(String(last))}</text>
    </svg>
    ${srTable}
    ${noteHTML ? `<p class="chart-note">${noteHTML}</p>` : ""}
    ${note ? `<p class="chart-note">${esc(note)}</p>` : ""}
  </figure>`;
}

/** `term(name)` turns a row label into a definition popover trigger (see
 *  initTermTips); the button's text is still the label, so its accessible name
 *  reads as the category. Only used where nothing else claims the label. */
function barList(rows, {
  fmt = String, heading, linkTo, partyDots = false, term = null, detail = null,
  className = "", maxValue = null, marker = null, scope = "", sourceNames = false,
}) {
  const max = maxValue ?? Math.max(...rows.map(([, v]) => v), 1);
  const items = rows.map((row) => {
    const [name, v] = row;
    const target=linkTo?.(name,v,row);
    const canLink=Boolean(target);
    const key = canLink ? null : term?.(name);
    const label = `${partyDots ? partyDotHTML(name) : ''}${esc(sourceNames || String(target || "").startsWith("/subject/donor/") ? sourceDisplayName(name).replace(/\bLTD\b/g, "Ltd") : name)}`;
    const sub = detail?.(name, v, row);
    const marked = marker?.(name, v, row);
    const markerValue = Number(typeof marked === "object" ? marked?.value : marked);
    const markerLabel = typeof marked === "object" ? marked?.label : "";
    const markerHTML = Number.isFinite(markerValue)
      ? `<b class="barrow-marker" style="left:${Math.max(0, Math.min(100, (markerValue / max) * 100)).toFixed(2)}%"${markerLabel ? ` title="${esc(markerLabel)}"` : ""}></b>`
      : "";
    return `
    <div class="barrow">
      ${canLink
        ? `<a class="barrow-name" title="${esc(name)}" href="${esc(target)}">${label}</a>`
        : key
          ? `<button type="button" class="barrow-name barrow-term" data-term="${esc(key)}">${label}</button>`
          : `<span class="barrow-name" title="${esc(name)}">${label}</span>`}
      <span class="barrow-track" aria-hidden="true"><i style="width:${Math.max((v / max) * 100, 1)}%"></i>${markerHTML}</span>
      <span class="barrow-value">${esc(fmt(v))}${sub !== null && sub !== undefined ? `<small>${esc(sub)}</small>` : ""}${markerLabel ? `<span class="visually-hidden">; ${esc(markerLabel)}</span>` : ""}</span>
    </div>`;
  }).join("");
  // `scope` says what the figures count, on its own line under the heading.
  return `<figure class="chart${className ? ` ${esc(className)}` : ""}"><figcaption>${esc(heading)}</figcaption>${scope ? `<p class="entry-scope">${esc(scope)}</p>` : ""}${items}</figure>`;
}

const fmtIndustries = (list) => list.map(industryLabel).join(", ");


const AEC_NOTE =
  "AEC disclosure data: donations under the disclosure threshold are not reported " +
  "and cannot appear here, so totals are a floor, not a ceiling.";

function tile(value, label) {
  return `<div class="tile"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
}

/**
 * Normalise a series key to a calendar year. The two report series speak
 * different vocabularies: timeline uses "1998", donations use AEC financial
 * years ("1998-99", plotted at their END year) plus event labels
 * ("2004 Federal Election" → 2004). Returns null for keys with no year.
 */
function yearOf(key) {
  const s = String(key);
  const m = /^(\d{4})/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  return /^\d{4}-\d{2}\b/.test(s) ? y + 1 : y;
}

/** Re-key a [label,value] series onto calendar years, summing collisions. */
function toYearSeries(series) {
  const m = new Map();
  for (const [k, v] of series) {
    const y = yearOf(k);
    if (y === null) continue;
    m.set(y, (m.get(y) ?? 0) + v);
  }
  return m;
}

/** Peak entry ([year, value]) of a year→value map. */
function peakOf(series) {
  let best = null;
  for (const e of series) if (!best || e[1] > best[1]) best = e;
  return best;
}

/**
 * What the speech timeline actually says: where the peak was, how the latest
 * FULL year compares (the current year is always mid-count), and a link into
 * search filtered to the peak year when we know the topic to search for.
 * Returns trusted HTML for columnChart's noteHTML slot.
 */
function speechTrendNote(speechYears, topic) {
  const entries = [...speechYears.entries()].sort((a, b) => a[0] - b[0]);
  const [peakY, peakV] = peakOf(entries) ?? [];
  if (!peakY) return "";
  const nowY = new Date().getFullYear();
  const full = entries.filter(([y, v]) => y < nowY && v > 0);
  const [lastY, lastV] = full[full.length - 1] ?? [];
  let sentence;
  if (!lastY || peakY >= lastY) {
    sentence = `Mentions peaked in ${peakY} with ${peakV.toLocaleString()} speeches, the biggest year on record.`;
  } else {
    const drop = Math.round((1 - lastV / peakV) * 100);
    sentence = drop === 0
      ? `Mentions peaked in ${peakY} with ${peakV.toLocaleString()} speeches, and ${lastY} matched it.`
      : `Mentions peaked in ${peakY} with ${peakV.toLocaleString()} speeches; ${lastY} came in ${drop}% lower.`;
  }
  const link = topic
    ? ` <a href="${esc(searchHash(topic, { from: String(peakY), to: String(peakY) }))}">Read the ${esc(String(peakY))} speeches</a>.`
    : "";
  return esc(sentence) + link;
}

/** The paired speech/donation charts on one shared year axis (report page + homepage). */
function moneyWordsCharts(stats, { topic } = {}) {
  const don = stats.donations;
  const industries = fmtIndustries(don?.industries || []);
  const speechYears = toYearSeries(stats.timeline ?? []);
  const donYears = toYearSeries(don?.by_year ?? []);
  const paired = speechYears.size > 1 && donYears.size > 1;
  const domain = paired
    ? (() => {
        const all = [...new Set([...speechYears.keys(), ...donYears.keys()])].sort();
        const out = [];
        for (let y = all[0]; y <= all[all.length - 1]; y++) out.push(y);
        return out;
      })()
    : null;
  const seriesFor = (m) => (domain ?? [...m.keys()].sort()).map((y) => [y, m.get(y) ?? 0]);
  let out = "";
  if (speechYears.size > 1) {
    out += columnChart(seriesFor(speechYears), {
      heading: "Speeches per year", fmt: (v) => v.toLocaleString(),
      noteHTML: speechTrendNote(speechYears, topic),
      linkTo: (y) => searchHash(topic, { from: String(y), to: String(y) }), // a bar opens that year's speeches
    });
  }
  if (donYears.size > 1) {
    const [dPeakY, dPeakV] = peakOf(donYears.entries()) ?? [];
    out += columnChart(seriesFor(donYears), {
      heading: `Disclosed receipts per financial year, plotted at end year (${industries})`,
      fmt: fmtMoney,
      note: (dPeakY ? `The biggest year ended ${dPeakY}, with ${fmtMoney(dPeakV)} disclosed. ` : "") +
        (paired
          ? "Shown together for comparison. OPAX does not claim one series causes the other. "
          : "") + AEC_NOTE,
    });
  }
  return out;
}

/**
 * The money and words charts under a report. `speakers: false` drops the
 * speaker ranking: a v2 report ranks the same people in its own voices block,
 * from its own counts, and two league tables of one thing that disagree are
 * worse than either alone.
 */
function renderStats(container, stats, topic, { speakers = true } = {}) {
  if (!stats) { container.innerHTML = ""; return; }
  const don = stats.donations;
  let htmlOut = "";
  htmlOut += moneyWordsCharts(stats, { topic });
  // Ranked by each donor's record figure (scripts/build_report_sources.mjs): each
  // receipt once, from the party's own return, linked to the record the map opens.
  const sources = Array.isArray(don?.top_sources) && don.top_sources.length
    ? don.top_sources.map((s) => [s.label, s.total, s.href]) : don?.top_donors;
  if (sources?.length) htmlOut += barList(donorRows(sources,donorViewIndex), {
    heading: "Largest receipt sources", fmt: fmtMoney, scope: don.top_sources_scope || "",
    linkTo: (nm, _v, row) => row?.[2] || subjectHash("donor", nm) });
  if (speakers && stats.top_speakers?.length) htmlOut += barList(stats.top_speakers, {
    heading: "Most speeches on this topic", fmt: (v) => v.toLocaleString(),
    linkTo: (nm) => subjectHash("person", nm) });
  container.innerHTML = htmlOut;
}

let currentReportSlug = null;
let grantsResearchHandle = null;
let grantsResearchGeneration = 0;

/**
 * The evidence-brief layers of a report: prose lead, key figures traced to
 * the record, where the parties stand, and the reading list. Every value is
 * model- or corpus-derived text, so everything reaches the DOM via
 * textContent — never innerHTML.
 */
function renderReportBrief(report) {
  const kicker = (text) => {
    const p = document.createElement("p");
    p.className = "kicker";
    p.textContent = text;
    return p;
  };

  const brief = $("report-brief");
  brief.replaceChildren();
  if (report.brief?.answer) {
    const body = document.createElement("div");
    body.className = "answer";
    renderAnswer(body, report.brief.answer);
    brief.append(body);
  }

  const figures = $("report-figures");
  figures.replaceChildren();
  // The same figures and positions a v2 report draws (ui-stats, ui-list).
  if (report.key_stats?.length) {
    figures.append(kicker("Key figures: spoken on the record"), reportStatTiles(report.key_stats));
  }

  const positions = $("report-positions");
  positions.replaceChildren();
  if (report.positions?.length) {
    positions.append(kicker("Where the parties stand"), reportPositions(report.positions));
  }

  const moments = $("report-moments");
  moments.replaceChildren();
  if (report.key_moments?.length) {
    moments.append(kicker("Start reading: key speeches"),
      reportNote("Chosen from the labelled record: substantive speeches on the subject, one per speaker, across the years."),
      reportReadingList(report.key_moments));
  }
}

/* ==== reports v2 ===========================================================
   A v2 report answers two questions, in that order: what is parliament
   arguing about now, and how did the argument move to get here. Everything
   below builds that page. A report with no `version` is v1 and still renders
   through renderReportBrief() above, untouched. */

/** A report is v2 when it says so. Anything else is the v1 page. */
function reportIsV2(report) {
  return Number(report?.version) >= 2;
}

/* The decades the tide is counted in, mirroring TIDE_DECADES in the Worker.
   A v2 report carries share/count/labelled per decade but not the decade's
   own span, and the strip needs the span to open the speeches behind a bar. */
const REPORT_TIDE_DECADES = {
  "1990s": { label: "1993–99", from: 1993, to: 1999 },
  "2000s": { label: "2000s", from: 2000, to: 2009 },
  "2010s": { label: "2010s", from: 2010, to: 2019 },
  "2020s": { label: "2020–26", from: 2020, to: 2026 },
};

/**
 * The span behind a decade the report names. The generator writes the decade
 * as its label ("1993–99", "2020–26"), not as the key the Worker uses, so a
 * key lookup alone silently dropped the first and last bars — the two the
 * report's own claim about movement rests on. Match the label, then the key,
 * then the leading year, so a decade written any of those three ways lands.
 */
function reportTideSpan(decade) {
  const key = String(decade || "").trim();
  const spans = Object.values(REPORT_TIDE_DECADES);
  const year = Number(/^(\d{4})/.exec(key)?.[1]);
  return spans.find((s) => s.label === key)
    || REPORT_TIDE_DECADES[key]
    || (Number.isFinite(year) ? spans.find((s) => year >= s.from && year <= s.to) : null)
    || null;
}

/* Every block of model prose on the page carries this, in the fineprint
   voice. The report's claim is that the passages are real, not that the
   sentences joining them were written by a person. */
const REPORT_MODEL_NOTE = "The opening and every section are written by a language model from the passages it retrieved, and cite the records they draw on. They are not the record: check a claim against its source.";

/** "2024-07-01" → "July 2024". Anything unparseable comes back as written. */
const REPORT_MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
function reportMonthYear(value) {
  const m = /^(\d{4})-(\d{2})/.exec(String(value || ""));
  return m ? `${REPORT_MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(value || "");
}

/**
 * The two windows a v2 report reads over: the recent debate it calls "now",
 * and the whole run it measures movement against. The long window starts at
 * the first era when the report names one, and at the corpus floor otherwise.
 */
function reportWindow(report) {
  const since = String(report.now?.since || "");
  const fromYear = Number(since.slice(0, 4)) || null;
  const firstEra = Number(report.over_time?.eras?.[0]?.from);
  return {
    since,
    sinceLabel: reportMonthYear(since),
    fromYear,
    firstYear: Number.isFinite(firstEra) ? firstEra : RECORD_FIRST_YEAR,
  };
}

/**
 * A discovered debate's search link, with the report's window applied. The
 * generator may hand over a ready route or the phrase to search for; a phrase
 * is searched inside the window, so the chip opens what the count counted.
 */
function reportSearchLink(query, win) {
  const q = String(query || "").trim();
  if (/^[/#]/.test(q)) return q;
  return searchHash(q, win.fromYear ? { from: String(win.fromYear) } : {});
}

/**
 * Turn plain "[3]" markers into the citation token renderAnswer understands,
 * so a report written with bracket markers gets the same superscripts as one
 * written with explicit ranges. A number with no source behind it is left as
 * the model wrote it rather than linked to the wrong speech.
 */
function reportBracketCitations(text, sources) {
  return String(text || "").replace(/\s*\[(\d{1,3})\]/g, (whole, n) =>
    (Number(n) >= 1 && Number(n) <= sources.length ? ` ⟦source:${n}⟧` : whole));
}

/**
 * Model prose with its citations as true superscripts. Two shapes reach here:
 * sources carrying explicit answerRanges (what /api/ask returns) and plain
 * bracket markers written into the text. Ranges are character offsets into the
 * text, so bracket conversion only runs when there are no ranges to shift.
 */
function reportRenderProse(container, text, sources) {
  // The generator writes snake_case (answer_ranges, passage); the ask page's
  // shape is camelCase with a snippet. Fold one into the other once here.
  for (const s of sources) {
    if (!s.answerRanges && Array.isArray(s.answer_ranges)) s.answerRanges = s.answer_ranges;
    if (!s.snippet && typeof s.passage === "string") s.snippet = s.passage;
  }
  const hasRanges = sources.some((s) => s.answerRanges?.length);
  container.askEvidence = sources;
  renderAnswer(container, hasRanges ? text : reportBracketCitations(text, sources));
}

/**
 * Re-point the superscripts at this report's own sources. renderAnswer wires
 * them for the ask page, whose answer and source list share one scope; here
 * each essay carries its own folded list, so the handler is replaced (cloning
 * drops the original listener) rather than the shared helper being changed.
 */
function reportWireCitations(essay, sources) {
  for (const button of [...essay.querySelectorAll(".ask-citation")]) {
    const fresh = button.cloneNode(true);
    button.replaceWith(fresh);
    const n = Number(fresh.textContent);
    if (!sources[n - 1]) continue;
    fresh.addEventListener("click", () => reportOpenCitation(essay, fresh, n));
  }
}

/** Open the folded list, reveal the cited speech, and offer the way back. */
function reportOpenCitation(essay, button, n) {
  // The rows are built on first open, so they have to exist before the one
  // this superscript points at can be found.
  for (const det of essay.querySelectorAll("details")) det.reportFill?.();
  const row = essay.querySelector(`.report-source-row[data-cite="${n}"]`);
  if (!row) return;
  for (let el = row.parentElement; el && el !== essay; el = el.parentElement) {
    if (el.tagName === "DETAILS") el.open = true;
  }
  row.focus({ preventScroll: true });
  row.scrollIntoView({
    block: "center",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}

/** Up to two initials, for a speaker with no portrait in the map. */
function reportInitials(name) {
  return String(name || "").trim().split(/\s+/).map((w) => w[0] || "").slice(0, 2).join("");
}

/**
 * What a record actually gives a reading-list row. Corpus titles carry the
 * speaker and the date inside the string, and a report's source rows often
 * arrive with those fields null beside them, which leaves an ISO date sitting
 * in the middle of a heading. The trailing date is lifted out so it can be set
 * the way every other date on the site is set. A leading segment that merely
 * looks like a name is left where the record put it: guessing there would eat
 * a subject that is genuinely the record's own.
 */
function reportRecordParts(s) {
  const parts = String(s.title || "").trim().split(/(\s+—\s+)/);
  let date = s.date || "";
  const tail = String(parts[parts.length - 1] || "").trim();
  if (!date && /^\d{4}-\d{2}-\d{2}$/.test(tail)) {
    date = tail;
    parts.splice(-2);
  }
  const title = parts.join("").trim();
  return { date, title, subject: titleSubject({ ...s, title, date }) };
}

/**
 * A cited source title with its trailing ISO date read out loud.
 *
 * `short` keeps only the leading segment, which is the speaker: an estimates
 * record's own title runs to two hundred characters, and inside a figure tile
 * that citation becomes nine lines of link under a two-word number. The whole
 * title stays on the link's tooltip and one tap away in the record.
 */
function reportSourceLabel(raw, { short = false } = {}) {
  const parts = String(raw || "").trim().split(/(\s+—\s+)/);
  const tail = String(parts[parts.length - 1] || "").trim();
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(tail);
  if (dated) parts.splice(-2);
  const body = (short ? String(parts[0] || "").trim() : parts.join("").trim())
    || String(raw || "").trim();
  return dated ? `${body}, ${fmtDate(tail)}` : body;
}

/**
 * One speech in a sources list: portrait, the speaker and party as links, the
 * parliament and date, the retrieved passage, and a plain way into the record.
 * This is the reading-list row the report pages settled on, reused wherever a
 * v2 report shows its evidence.
 */
function reportSourceRow(s, num) {
  const li = document.createElement("li");
  li.className = "report-source-row";
  if (num) { li.dataset.cite = String(num); li.tabIndex = -1; }

  const record = reportRecordParts(s);
  const body = document.createElement("div");
  body.className = "report-source-body";

  // A record with a named speaker leads with the person (a byline); one
  // without leads with the title the record itself wrote, rather than an
  // empty portrait and a party chip attached to nobody.
  if (s.speaker) {
    li.classList.add("ui-byline");
    li.appendChild(bylinePortrait(isUnattributed(s) ? null : s.speaker));
  } else {
    li.classList.add("report-source-unnamed");
  }

  const name = document.createElement(s.speaker ? "div" : "p");
  if (s.speaker) {
    name.className = "ui-byline-who";
    const who = document.createElement("a");
    who.className = "ui-byline-name";
    if (hasEntityId(s.speaker)) who.href = subjectHash("person", s.speaker);
    who.textContent = s.speaker;
    name.appendChild(who);
    if (s.party) {
      const party = document.createElement("a");
      party.className = "meta-party";
      if (hasEntityId(s.party)) party.href = subjectHash("party", s.party);
      party.innerHTML = partyChipHTML(s.party); // fixed map lookup, not model text
      name.appendChild(party);
    }
  } else {
    name.className = "ui-row-title";
    name.textContent = record.title || s.slug || "";
  }

  const where = document.createElement("span");
  where.className = "ui-byline-meta";
  const speech = !s.kind || s.kind === "speech";
  const jurisdiction = s.state ? (speech ? PARLIAMENT_NAMES[s.state] : STATE_NAMES[s.state]) || STATE_NAMES[s.state] || s.state : "";
  const parliament = [!speech ? FILTER_KIND_LABELS[s.kind] || s.kind.replaceAll("_", " ") : "", jurisdiction].filter(Boolean).join(" · ");
  if (!s.speaker && s.party) {
    // No 24px link where a 44px one will not fit: the party is stated, and the
    // record itself is one tap away.
    const party = document.createElement("span");
    party.className = "report-source-party";
    party.innerHTML = partyChipHTML(s.party); // fixed map lookup, not model text
    if (!party.firstChild) party.textContent = s.party;
    where.append(party, document.createTextNode(" "));
  }
  where.append([parliament, fmtDate(record.date)].filter(Boolean).join(" · "));

  body.append(name, where);

  // The debate this speech sat in, when the record names one beyond the
  // speaker and the date the byline already carries.
  if (s.speaker && record.subject) {
    const debate = document.createElement("p");
    debate.className = "report-source-debate";
    debate.textContent = record.subject;
    body.appendChild(debate);
    li.dataset.debate = record.subject; // so a run of one debate says it once
  }

  const passage = String(s.snippet || s.brief || "").trim();
  if (passage) {
    const quote = document.createElement("p");
    quote.className = "report-source-passage";
    quote.textContent = passage.replace(/\s+/g, " ")
      .replace(/^(?:[….]{1,3}\s*){2,}/, "… ").replace(/(?:\s*…){2,}/g, " …");
    body.appendChild(quote);
  }

  const read = document.createElement("a");
  read.className = "ui-source-link";
  read.href = `/doc/${s.slug}`;
  read.textContent = speech ? "Read the speech" : "Read the record";
  body.appendChild(read);
  body.insertAdjacentHTML("beforeend", excerptNoticeHTML(s));

  li.appendChild(body); // the portrait, when there is one, is already in place
  return li;
}

/**
 * A byline's 44 portrait: a blank circle until the photo map answers, then the
 * photo in its place; a speaker with no photo keeps the circle (never initials).
 */
function bylinePortrait(name) {
  const blank = document.createElement("span");
  blank.className = "ui-byline-portrait";
  blank.setAttribute("aria-hidden", "true");
  if (name) loadPhotoMap().then(() => {
    const url = photoUrlFor(name);
    if (!url || !blank.parentNode) return;
    const img = document.createElement("img");
    img.className = "ui-byline-portrait";
    img.src = url;
    img.alt = "";
    img.width = img.height = 44;
    img.loading = "lazy";
    blank.replaceWith(img);
  });
  return blank;
}

/**
 * Build a fold's rows the first time it opens. A v2 report carries four
 * hundred source rows across its folds, each with a portrait to look up, and
 * building all of them before a reader has asked for any is most of what the
 * page spends on rendering.
 */
function reportFillOnOpen(det, host, build) {
  det.reportFill = () => {
    if (det.dataset.filled) return;
    det.dataset.filled = "1";
    host.replaceChildren(...reportDedupeDebates(build()));
  };
  det.addEventListener("toggle", det.reportFill);
}

/**
 * A retrieved list is usually a run of speeches from one debate, and repeating
 * its name under every speaker turns eight rows into eight copies of the same
 * long bill title. A run says it once; the next row to change debates says the
 * new one, so the reader sees where the list moves on. Anything that is not a
 * speech row (the divider) breaks the run.
 */
function reportDedupeDebates(rows) {
  let last = null;
  for (const row of rows) {
    const debate = row.dataset?.debate;
    if (!debate) { last = null; continue; }
    if (debate === last) row.querySelector(".report-source-debate")?.remove();
    last = debate;
  }
  return rows;
}

/**
 * The evidence under an essay, folded away until a reader wants it.
 *
 * What was retrieved and what the answer leans on are different things. The
 * generator marks the difference with `cited`, and a fold that offers twenty
 * speeches under an answer built from nine is claiming more evidence than the
 * answer used. The cited ones lead, and the rest are named as the rest.
 */
function reportSourcesFold(sources, label) {
  const numbered = sources.map((s, i) => ({ s, n: i + 1 }));
  const flagged = numbered.some((r) => r.s.cited === true);
  const cited = flagged ? numbered.filter((r) => r.s.cited === true) : numbered;
  const rest = flagged ? numbered.filter((r) => r.s.cited !== true) : [];
  const det = document.createElement("details");
  det.className = "ui-disclosure report-sources";
  const sum = document.createElement("summary");
  sum.textContent = flagged
    ? `${label || "Sources"}: ${cited.length} cited, ${rest.length} more retrieved`
    : `${label || "Sources"} (${numbered.length})`;
  const ol = document.createElement("ol");
  ol.className = "ui-list ui-disclosure-body report-source-list";
  det.append(sum, ol);
  reportFillOnOpen(det, ol, () => {
    const rows = cited.map((r) => reportSourceRow(r.s, r.n));
    if (rest.length) {
      const divider = document.createElement("li");
      divider.className = "report-sources-divider";
      divider.textContent =
        `Also retrieved for this question, not cited in the answer (${rest.length})`;
      rows.push(divider, ...rest.map((r) => reportSourceRow(r.s, r.n)));
    }
    return rows;
  });
  return det;
}

/**
 * One essay: its question in the serif, the model's answer with superscript
 * citations, the note saying who wrote it, the speeches behind it, and the
 * two things a reader does with a section — take its link, or ask the record.
 */
function reportEssay(item, { id, slug, number } = {}) {
  const sec = document.createElement("section");
  sec.className = "report-essay";
  if (id) sec.id = id;

  const heading = document.createElement("h3");
  heading.className = "ui-row-title report-essay-question";
  heading.textContent = item.question || item.label || "";

  const body = document.createElement("div");
  body.className = "answer report-essay-body";
  const sources = Array.isArray(item.sources) ? item.sources : [];
  reportRenderProse(body, item.answer || "", sources);

  // The question and ⋯ share a line: taking the section's link and asking the
  // record about it are kept, not drawn (principle 5).
  const top = document.createElement("div");
  top.className = "report-essay-head";
  top.append(heading);
  if (slug && number) {
    top.insertAdjacentHTML("beforeend", moreMenuHTML([
      { action: "copy-section", label: "Copy link to this section" },
      { href: askHash(item.question || item.label || ""), label: "Ask the record about this" },
    ], "More about this section"));
    pageMenusReady.then(() => {
      top.querySelector('[data-more-action="copy-section"]')?.addEventListener("click", (e) =>
        copyText(siteUrl(`/reports/${slug}/s/${number}`), e.currentTarget));
    });
  }
  sec.append(top, body);
  if (sources.length) sec.append(reportSourcesFold(sources, "Sources"));
  reportWireCitations(sec, sources);
  return sec;
}

/**
 * A debate's name without the procedural stage the record appends to it.
 * "Statewide Treaty Bill 2025 - Second reading" is one debate about one bill;
 * the stage is where in the machinery it was reached, not what was argued, and
 * on a phone it costs a line of every second chip. The whole title stays in the
 * chip's tooltip and its accessible name.
 */
const REPORT_DEBATE_STAGES =
  /\s*[-–—]\s*(?:first|second|third) reading(?: debate)?$|\s*[-–—]\s*(?:consideration in detail|in committee|committee of the whole|declaration of urgency)$/i;
function reportDebateName(title) {
  const trimmed = String(title || "").trim().replace(REPORT_DEBATE_STAGES, "").trim();
  return trimmed || String(title || "").trim();
}

/** The debates the report found in its window, each opening its own search. */
/** The debates the report found: each a Tag (a topic, in bronze) that opens
 *  its speeches, with its count beside it as text, not inside a pill. */
function reportDiscovered(discovered, win) {
  const row = document.createElement("ul");
  row.className = "report-chips";
  row.setAttribute("role", "list");
  for (const d of discovered) {
    const count = Number(d.count || 0);
    const item = document.createElement("li");
    const chip = document.createElement("a");
    chip.className = "ui-tag report-chip";
    chip.href = reportSearchLink(d.search || d.title, win);
    chip.textContent = reportDebateName(d.title);
    const span = [d.first, d.last].filter(Boolean).map((v) => fmtDate(v) || v).join(" to ");
    if (span) chip.title = `${d.title}: ${span}`;
    chip.setAttribute("aria-label",
      `${d.title}, ${count.toLocaleString()} speeches${span ? `, ${span}` : ""}`);
    const tally = document.createElement("span");
    tally.className = "report-chip-count";
    tally.setAttribute("aria-hidden", "true");
    tally.textContent = `${count.toLocaleString()} ${count === 1 ? "speech" : "speeches"}`;
    item.append(chip, tally);
    row.appendChild(item);
  }
  return row;
}

/**
 * "12,470 of 46,180 adult prisoners" — the count the headline figure is a
 * share of, and only when the denominator is a count. A denominator written as
 * a phrase ("population of Queensland") is the same thing the tile's label
 * already says, and stitching it to the number produced sentences no one would
 * write: "4.6 of population of Queensland per cent". A unit already spoken in
 * the value ("per cent", "%") is not repeated either.
 */
function reportStatCount(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const raw = String(v ?? "").trim().replace(/,/g, "");
  return /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : null;
}
function reportStatRatio(s) {
  const num = reportStatCount(s.numerator);
  const den = reportStatCount(s.denominator);
  if (num === null || den === null) return "";
  const unit = String(s.unit || "").trim();
  const tail = unit && !/^(%|per ?cent(age)?|pc)$/i.test(unit) ? ` ${unit}` : "";
  return `${num.toLocaleString()} of ${den.toLocaleString()}${tail}`;
}

/**
 * When a figure was true. A single point takes "as at"; a span the generator
 * writes as a range ("1996-97 to 2004-05") takes "over", because a figure
 * measured across nine years was never true as at any one of them.
 */
function reportStatAsOf(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/\bto\b|–|—/.test(raw)) return `over ${raw}`;
  return `as at ${fmtDate(raw) || raw}`;
}

/** The figures the report leans on, each traced to the speech that said it. */
function reportStatTiles(stats) {
  const grid = document.createElement("div");
  grid.className = "ui-stats report-stats-grid";
  for (const s of stats) {
    const t = document.createElement("div");
    t.className = "ui-stat";
    const value = document.createElement("b");
    value.className = "ui-stat-value";
    value.textContent = s.value;
    const label = document.createElement("span");
    label.className = "ui-stat-label";
    label.textContent = s.label;
    t.append(value, label);
    const ratio = reportStatRatio(s);
    const scope = [s.jurisdiction, reportStatAsOf(s.as_of)].filter(Boolean).join(" · ");
    const under = [ratio, scope].filter(Boolean).join(" · ");
    if (under) {
      const q = document.createElement("span");
      q.className = "ui-stat-label";
      q.textContent = under;
      t.appendChild(q);
    }
    if (s.detail) t.title = s.detail;
    if (s.slug) {
      // The link stands on its own line under the figure it sources.
      const src = document.createElement("span");
      src.className = "report-stat-source";
      const a = document.createElement("a");
      a.className = "ui-source-link";
      a.href = `/doc/${s.slug}`;
      a.textContent = reportSourceLabel(s.source_title, { short: true })
        || "Read the source record";
      if (s.source_title) a.title = s.source_title;
      src.appendChild(a);
      t.appendChild(src);
    }
    grid.appendChild(t);
  }
  return grid;
}

/**
 * Where the parties stand. The window says which debate the position is read
 * from, not when it was said — the citation's own date says that, and the two
 * can honestly differ when a party's clearest statement of a current position
 * is an older speech. A citation from before the window opens says so, rather
 * than leaving the reader to notice the years do not line up.
 */
function reportPositions(positions, win) {
  const list = document.createElement("ul");
  list.className = "ui-list report-position-list";
  for (const p of positions) {
    const li = document.createElement("li");
    // The party leads the line; the position is the model's sentence (sans).
    const line = document.createElement("p");
    line.className = "ui-row-text";
    const head = document.createElement("a");
    head.className = "report-position-party";
    if (hasEntityId(p.party)) head.href = subjectHash("party", p.party); // the chip opens the party's page
    head.innerHTML = partyChipHTML(p.party); // fixed map lookup, not model text
    if (!head.firstChild) head.textContent = p.party;
    line.append(head, ` ${p.position}`);
    li.appendChild(line);
    if (p.window) {
      const scope = document.createElement("p");
      scope.className = "ui-row-meta";
      scope.textContent = `Their position in the debate ${p.window}`;
      li.appendChild(scope);
    }
    // One meta line: who said it and when, the record, and whether it predates the window.
    const cite = document.createElement("p");
    cite.className = "ui-row-meta";
    const said = document.createElement("span");
    const who = [p.speaker, fmtDate(p.date || "")].filter(Boolean).join(", ");
    const read = document.createElement("a");
    read.href = `/doc/${p.slug}`;
    read.textContent = p.kind && p.kind !== "speech" ? "read the record" : "read the speech";
    said.append(who ? `${who} · ` : "", read);
    const earlier = win?.since && p.date && String(p.date) < String(win.since);
    if (earlier) said.append(" · cited from earlier in the record");
    cite.appendChild(said);
    li.appendChild(cite);
    list.appendChild(li);
  }
  return list;
}

/**
 * The tide strip the topic pages draw, on the report's own decade counts. The
 * caption says what the share is a share of, because a topic label is applied
 * by a labeller that has not reached the whole record.
 */
function reportTideHTML(tide, topic, slug) {
  const rows = (tide || [])
    .map((p) => ({ ...p, span: reportTideSpan(p.decade) }))
    .filter((p) => p.span);
  if (rows.length < 2) return "";
  const max = Math.max(...rows.map((p) => Number(p.share) || 0), Number.EPSILON);
  const bars = rows.map((p) => {
    const share = Number(p.share) || 0;
    const count = Number(p.count || 0);
    const labelled = Number(p.labelled || 0);
    const pct = `${(share * 100).toFixed(1)}%`;
    const height = Math.max(2, (share / max) * 100);
    const reading = `${p.span.label}: ${pct} of the labelled speeches, ` +
      `${count.toLocaleString()} of ${labelled.toLocaleString()} labelled so far`;
    return `<a class="topic-tide-decade" href="${esc(searchHash(topic, {
      kind: "speech", state: "federal", topic: REPORT_TOPIC[slug], from: String(p.span.from), to: String(p.span.to),
    }))}" title="${esc(reading)}" aria-label="${esc(reading)}">
      <span class="topic-tide-label">${esc(p.span.label)}</span>
      <span class="topic-tide-track" aria-hidden="true"><i style="height:${height.toFixed(2)}%"></i></span>
      <strong>${pct}</strong><small>${count.toLocaleString()}</small>
    </a>`;
  }).join("");
  return `<section class="topic-tide report-tide">
    <figure><figcaption>The share of the labelled record, decade by decade</figcaption>
      <div class="topic-tide-bars">${bars}</div></figure>
    ${sourceLineHTML({ source: "The labelled record", state: "labelled so far",
      notes: ["Each bar is this subject's share of the federal speeches carrying any topic label in that decade; the small figure is the count. Select a decade to search the labelled federal speeches from those years.",
        "Labelled so far, not the whole record: not every speech has a topic label yet, so a bar is a floor."] })}
  </section>`;
}

/** One ranked speaker: a byline (portrait, name, party), a bar, the count. */
function reportVoiceRow(v, max) {
  const row = document.createElement("li");
  row.className = "report-voice";
  const body = document.createElement("div");
  const line = document.createElement("div");
  line.className = "ui-byline-who";
  const who = document.createElement("a");
  who.className = "ui-byline-name";
  if (hasEntityId(v.speaker)) who.href = subjectHash("person", v.speaker);
  who.textContent = v.speaker;
  line.appendChild(who);
  if (v.party) {
    const party = document.createElement("span");
    party.innerHTML = partyChipHTML(v.party); // fixed map lookup, not model text
    if (!party.firstChild) party.textContent = v.party;
    line.appendChild(party);
  }
  const count = Number(v.count || 0);
  const track = document.createElement("span");
  track.className = "ui-bar";
  track.setAttribute("aria-hidden", "true");
  track.innerHTML = `<i style="width:${Math.max((count / max) * 100, 1).toFixed(2)}%"></i>`;
  body.append(line, track);
  const tally = document.createElement("span");
  tally.className = "ui-row-figure";
  tally.textContent = count.toLocaleString();
  row.append(bylinePortrait(v.speaker), body, tally);
  return row;
}

/** Who is speaking now against who has spoken across the whole record. */
function reportVoices(voices, win) {
  const wrap = document.createElement("div");
  wrap.className = "report-voices";
  const column = (rows, heading) => {
    if (!rows?.length) return;
    const col = document.createElement("div");
    const h = document.createElement("h4");
    h.className = "ui-row-name";
    h.textContent = heading;
    const max = Math.max(...rows.map((r) => Number(r.count) || 0), 1);
    const list = document.createElement("ol");
    list.className = "ui-list report-voice-list";
    list.dataset.rule = "none";
    list.replaceChildren(...rows.map((r) => reportVoiceRow(r, max)));
    col.append(h, list);
    wrap.appendChild(col);
  };
  column(voices.now, win.sinceLabel ? `Speaking since ${win.sinceLabel}` : "Speaking now");
  column(voices.all, "Across the whole record");
  return wrap;
}

/** Every speech the report cites anywhere, once each, folded at the foot. */
function reportAllSources(report) {
  const seen = new Map();
  const add = (list) => {
    for (const s of list || []) {
      if (!s?.slug || seen.has(s.slug)) continue;
      seen.set(s.slug, s);
    }
  };
  add(report.lede?.sources);
  for (const s of report.now?.sections || []) add(s.sources);
  for (const e of report.over_time?.eras || []) add(e.sources);
  add(report.over_time?.key_moments);
  // A position and a figure name their record in `source_title`; without it
  // the row would fall back to a slug and lose the debate it came from.
  const titled = (list) => (list || []).map((s) => ({ ...s, title: s.title || s.source_title }));
  add(titled(report.positions));
  add(titled(report.key_stats));
  const rows = [...seen.values()].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
  if (!rows.length) return null;
  const det = document.createElement("details");
  det.className = "ui-disclosure report-sources";
  const sum = document.createElement("summary");
  sum.textContent = `Every record behind this report (${rows.length})`;
  const ol = document.createElement("ol");
  ol.className = "ui-list ui-disclosure-body report-source-list";
  det.append(sum, ol);
  reportFillOnOpen(det, ol, () => rows.map((s) => reportSourceRow(s)));
  return det;
}

/** A part's head (its section carries the rule), and the anchor to jump to. */
function reportSectionHead(id, text) {
  const head = document.createElement("div");
  head.className = "ui-section-head";
  const h = document.createElement("h2");
  h.className = "report-part-title";
  h.id = `${id}-head`;
  h.tabIndex = -1;
  h.textContent = text;
  head.appendChild(h);
  return head;
}

/** A titled group inside a part. */
function reportSubTitle(text) {
  const h = document.createElement("h3");
  h.className = "ui-subsection-title";
  h.textContent = text;
  return h;
}

/** A part's note: OPAX saying what the block below is. */
function reportNote(text) {
  const p = document.createElement("p");
  p.className = "ui-section-note report-note";
  p.textContent = text;
  return p;
}

// --- follow the money: the money map, isolated to the report's industry ------
// The keys are the map's own cluster groups (graph/palette.ts CLUSTER_COLOURS,
// the `group` on every node in graph/money.json). A report whose subject has
// no donor industry (immigration, First Nations) has no money part.
const REPORT_MONEY = {
  gambling: { group: "gambling", topic: "gambling", label: "gambling industry", ask: "gambling" },
  housing: { group: "property", topic: "property-construction", label: "property and construction", ask: "property and construction" },
  climate: { group: "mining & energy", topic: "mining-energy", label: "mining and energy", ask: "mining and energy" },
  media: { group: "media & tech", topic: "media-communications", label: "media and technology", ask: "media ownership" },
};

let reportMapHandle = null;
let reportJumpObserver = null; // keeps the Now / Over time / Money thumb on the part in view
let reportWordsHandle = null; // the words-per-dollar panel under the map
let reportMapObserver = null;
const reportMapPauses = new Set();
function pauseReportMap(reason, on) {
  if (on) reportMapPauses.add(reason); else reportMapPauses.delete(reason);
  reportMapHandle?.setPaused?.(reportMapPauses.size > 0);
}
function destroyReportMap() {
  reportMapObserver?.disconnect();
  reportMapObserver = null;
  reportMapPauses.clear();
  if (reportMapHandle) {
    try { reportMapHandle.destroy(); } catch { /* already gone */ }
    reportMapHandle = null;
  }
  if (reportWordsHandle) {
    try { reportWordsHandle.destroy(); } catch { /* already gone */ }
    reportWordsHandle = null;
  }
}
document.addEventListener("close", (e) => {
  if (e.target instanceof HTMLDialogElement) pauseReportMap("dialog", document.querySelector("dialog[open]") !== null);
}, true);

/** Money and debate for the report's own industry: money beside the debate share, party by party. */
async function mountReportWords(el, cfg, slug) {
  try {
    const { mountWordsDollars } = await import("/wordsdollars.js?v=116f509843");
    if (currentReportSlug !== slug || !el.isConnected) return;
    reportWordsHandle = mountWordsDollars(el, { only: [cfg.topic] });
  } catch {
    el.remove();
  }
}

async function mountReportMap(el, cfg, slug) {
  try {
    const { mountMoneyMap } = await import("/money-map.js?v=522ac1e9d7");
    if (currentReportSlug !== slug || !el.isConnected) return; // moved on while loading
    const handle = await mountMoneyMap(el, "/graph/money.json", {
      chrome: "mini",
      scrub: true, // the year window: watch the industry's money move
      askUrl: (industry) => askHash(`What has parliament said about ${industry.replace(/_/g, " ")}?`),
      // No onSelect: a click opens the node's card in place (with its own
      // "Full profile" link), so the reader can explore without leaving.
    });
    if (currentReportSlug !== slug || !el.isConnected) { handle.destroy?.(); return; }
    el.classList.remove("is-waiting");
    reportMapHandle = handle;
    handle.isolate?.(cfg.group);
    // Offscreen (or the whole view hidden) pauses the render loop; a dialog too.
    reportMapObserver?.disconnect();
    if ("IntersectionObserver" in window) {
      reportMapObserver = new IntersectionObserver(
        (entries) => pauseReportMap("offscreen", !entries[entries.length - 1].isIntersecting), { threshold: 0.05 });
      reportMapObserver.observe(el);
    }
    if (document.querySelector("dialog[open]")) reportMapPauses.add("dialog");
    handle.setPaused?.(reportMapPauses.size > 0);
  } catch {
    el.classList.remove("is-waiting");
    el.innerHTML = `<p class="status" style="padding:1rem">The map could not load here. <a href="${esc(moneyHash("federal", cfg.group))}">Open the full map</a>.</p>`;
  }
}

/** The money part: the map isolated to the industry behind the subject. */
function renderReportMoney(report, slug) {
  const part = $("report-money");
  if (!part) return;
  destroyReportMap();
  part.replaceChildren();
  const cfg = REPORT_MONEY[slug];
  part.hidden = !cfg;
  if (!cfg) return;
  part.append(reportSectionHead("report-money", "Follow the money"));
  const note = reportNote(`Disclosed receipts from ${cfg.label} sources to the parties, from the AEC returns. ` +
    "Drag to orbit, click a donor or a party for its card, and drag the years to watch the money move.");
  const plate = document.createElement("div");
  plate.className = "subject-map report-map is-waiting";
  plate.id = "report-map";
  plate.setAttribute("role", "region");
  plate.setAttribute("aria-label", `Money map, ${cfg.label} donors`);
  const links = document.createElement("p");
  links.className = "entry-more report-money-links";
  links.innerHTML = `<a href="${esc(moneyHash("federal", cfg.group))}">Open the full money map with the ${esc(cfg.label)} isolated</a> · ` +
    `<a href="${esc(askHash(`What has parliament said about ${cfg.ask}?`))}">Ask what parliament said about ${esc(cfg.ask)}</a>`;
  const wordsHead = reportSubTitle("Money and debate");
  const wordsNote = reportNote("What the industry disclosed to each party, beside that party's share of the debate in the labelled record. Comparison, never causation; every number opens the disclosures or speeches behind it.");
  const words = document.createElement("div");
  words.className = "report-words";
  part.append(note, plate, links, wordsHead, wordsNote, words);
  // Mount when the plate comes near: three.js is half a megabyte and the money
  // sits at the foot of a long read.
  const mount = () => { mountReportMap(plate, cfg, slug); mountReportWords(words, cfg, slug); };
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if (reportMapObserver === io) reportMapObserver = null;
      mount();
    }, { rootMargin: "600px 0px" });
    reportMapObserver = io;
    io.observe(plate);
  } else {
    mount();
  }
}

/**
 * Build the v2 page: the head, the debate now, how it has moved, the money,
 * and every source deduplicated. Section numbers run through both essay
 * groups so /reports/<slug>/s/<n> still names one.
 */
function renderReportV2(report, slug) {
  const win = reportWindow(report);
  const topic = report.title;

  // --- head: the window it covers, then the lede -----------------------------
  // The window is stated before the lede, not after it: which two spans are
  // being compared is what the reader needs before the first sentence, and it
  // keeps the lede's own provenance beside the lede.
  const head = $("report-head2");
  head.replaceChildren();
  head.hidden = false;
  const covers = $("report-meta");
  covers.textContent = win.sinceLabel
    ? `The debate since ${win.sinceLabel}, and how it has moved since ${win.firstYear}.` : "";
  covers.hidden = !win.sinceLabel;
  // One machine label for the report, at its top: the opening and every
  // section are machine-written, so no section repeats it (§5.2 MachineLabel).
  head.insertAdjacentHTML("beforeend", machineLabelHTML({ note: REPORT_MODEL_NOTE, className: "report-machine" }));
  if (report.lede?.text) {
    const lede = document.createElement("div");
    lede.className = "answer report-lede";
    const sources = Array.isArray(report.lede.sources) ? report.lede.sources : [];
    reportRenderProse(lede, report.lede.text, sources);
    head.appendChild(lede);
    // The error notice for the whole report, directly under its opening and above the opening's sources.
    head.insertAdjacentHTML("beforeend", machineNoticeHTML({ className: "report-notice" }));
    if (sources.length) head.appendChild(reportSourcesFold(sources, "Sources for this opening"));
    reportWireCitations(head, sources);
  }

  // Now, Over time and Money: a sticky segmented control (§5.2), its thumb on
  // the part the reader is in.
  const nav = $("report-jump");
  nav.replaceChildren();
  nav.hidden = false;
  const parts = [["report-now", "Now"], ["report-overtime", "Over time"]];
  if (REPORT_MONEY[slug]) parts.push(["report-money", "Money"]);
  const track = document.createElement("div");
  track.className = "ui-segmented report-jump-track";
  track.dataset.uiSize = "compact";
  nav.appendChild(track);
  reportJumpObserver?.disconnect();
  reportJumpObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const b of track.children) b.setAttribute("aria-pressed", String(b.dataset.part === entry.target.id));
    }
  }, { rootMargin: "-30% 0px -60% 0px" });
  for (const [id, label] of parts) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ui-button report-jump-btn";
    b.dataset.part = id;
    b.setAttribute("aria-pressed", String(id === parts[0][0]));
    b.textContent = label;
    if ($(id)) reportJumpObserver.observe($(id));
    b.addEventListener("click", () => {
      const target = $(id);
      if (!target) return;
      target.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
      target.querySelector(".report-part-title")?.focus({ preventScroll: true });
    });
    track.appendChild(b);
  }

  let number = 0;

  // --- the debate now -------------------------------------------------------
  const now = $("report-now");
  now.replaceChildren();
  now.hidden = !report.now;
  if (report.now) {
    now.append(reportSectionHead("report-now", "The debate now"));
    if (report.now.discovered?.length) {
      const intro = reportNote(win.sinceLabel
        ? `What the chamber has actually been arguing about since ${win.sinceLabel}. Each opens its speeches.`
        : "What the chamber has actually been arguing about. Each opens its speeches.");
      now.append(intro, reportDiscovered(report.now.discovered, win));
    }
    for (const section of report.now.sections || []) {
      number += 1;
      now.appendChild(reportEssay(section, { id: `report-s-${number}`, slug, number }));
    }
    if (report.key_stats?.length) {
      now.append(reportSubTitle("The figures this turns on"), reportStatTiles(report.key_stats));
    }
    if (report.positions?.length) {
      now.append(reportSubTitle("Where the parties stand"), reportPositions(report.positions, win));
    }
  }

  // --- how it has moved -----------------------------------------------------
  const over = $("report-overtime");
  over.replaceChildren();
  over.hidden = !report.over_time;
  if (report.over_time) {
    over.append(reportSectionHead("report-overtime", "How it has moved"));
    const eras = report.over_time.eras || [];
    if (eras.length) {
      const line = document.createElement("div");
      line.className = "report-eras";
      for (const era of eras) {
        number += 1;
        const step = document.createElement("div");
        step.className = "report-era";
        const span = document.createElement("p");
        span.className = "ui-page-meta report-era-span";
        // The label is already the span ("1993–2009"). Restating it as ISO
        // dates beside itself — "1993–2009 · 1993-01-01–2009-12-31" — says the
        // same thing twice, the second time in machine. The years are drawn
        // only when the label does not carry them.
        const years = [era.from, era.to].map((v) => String(v || "").slice(0, 4))
          .filter(Boolean).join("–");
        span.textContent = era.label && /\d/.test(era.label) ? era.label
          : [era.label, years].filter(Boolean).join(" · ");
        step.append(span, reportEssay(era, { id: `report-s-${number}`, slug, number }));
        line.appendChild(step);
      }
      over.appendChild(line);
    }
    const tide = reportTideHTML(report.over_time.tide, topic, slug);
    if (tide) over.insertAdjacentHTML("beforeend", tide);
    if (report.over_time.key_moments?.length) {
      over.append(reportSubTitle("Start reading: the speeches that moved it"),
        reportNote("Chosen from the labelled record: substantive speeches on the subject, one per speaker, across the years."),
        reportReadingList(report.over_time.key_moments));
    }
    if (report.voices?.now?.length || report.voices?.all?.length) {
      over.append(reportSubTitle("Who does the talking"), reportVoices(report.voices, win));
    }
  }

  // --- follow the money -------------------------------------------------------
  renderReportMoney(report, slug);

  // --- every source, once ---------------------------------------------------
  const all = $("report-allsources");
  all.replaceChildren();
  const fold = reportAllSources(report);
  all.hidden = !fold;
  if (fold) all.appendChild(fold);
}

async function openReport(slug, sectionNum, manageFocus) {
  // Withheld reports (grants-allocation's explorer included) open nothing; route() never sends them here.
  if (!reportsPublished()) return;
  const grantsGeneration = grantsResearchGeneration;
  if ($('report-research')) $('report-research').hidden = true;
  if (slug === 'grants-allocation') {
    $('report-view').hidden = true;
    $('reports-index').hidden = true;
    setStatus($('reports-status'), '');
    let root = $('report-research');
    if (!root) { root = document.createElement('div'); root.id = 'report-research'; $('reports-index').after(root); }
    root.hidden = false;
    currentReportSlug = null;
    setCrumbs(crumbsFor('/reports', 'Where community funding goes'));
    const { mountGrantsResearch } = await import('/grants-research.js?v=20260911-clear-projects');
    if (grantsGeneration !== grantsResearchGeneration || !hereRoute().startsWith('/reports/grants-allocation')) return;
    grantsResearchHandle = mountGrantsResearch(root,{focus:manageFocus});
    await grantsResearchHandle.ready;
    return;
  }
  // Already rendered (e.g. Back from a cited document): just reveal it —
  // the DOM is intact under `hidden`, so scroll position and charts survive.
  if (currentReportSlug === slug) {
    $("reports-index").hidden = true;
    $("report-view").hidden = false;
    setCrumbs(crumbsFor("/reports", $("report-title").textContent.trim()));
    if (sectionNum) $(`report-s-${sectionNum}`)?.scrollIntoView();
    else if (manageFocus) $("report-title").focus();
    return;
  }
  let report;
  try {
    report = await api(`/reports/${encodeURIComponent(slug)}.json`);
  } catch {
    setStatus($("reports-status"), "That report could not be loaded. It may not exist yet.", true);
    loadReportsList(false);
    return;
  }
  // Stale-resolution guard: only render if the hash still points at this report.
  if (!hereRoute().startsWith(`/reports/${slug}`)) return;
  currentReportSlug = slug;
  setStatus($("reports-status"), "");
  $("reports-index").hidden = true;
  const view = $("report-view");
  view.hidden = false;
  $("report-title").innerHTML = `${reportGlyph(slug, "report-glyph")}${esc(report.title)}`;
  setCrumbs(crumbsFor("/reports", report.title));
  $("report-blurb").textContent = report.blurb;
  const provenance =
    `Generated ${fmtDate(report.generated_at || "")} · every claim cited to the record`;
  $("report-meta").textContent = provenance;
  // The corpus totals under the money: how much record this report read.
  const stat = (value, label) => `<div class="ui-stat"><b class="ui-stat-value">${esc(value)}</b><span class="ui-stat-label">${esc(label)}</span></div>`;
  const corpusTotalsHTML = (st) => {
    const don = st?.donations;
    if (!st) return "";
    return `${stat((st.speech_count ?? 0).toLocaleString(), st.speech_scope === "topic-labelled-corpus" ? "labelled speeches on this topic" : "speeches on the record")}
      ${stat((st.unique_speakers ?? 0).toLocaleString(), "parliamentarians spoke")}
      ${don ? stat(fmtMoney(don.total ?? 0), `receipts: ${fmtIndustries(don.industries || [])}`) : ""}`;
  };
  const v2 = reportIsV2(report);
  // A v2 report reads in its own order (now, then how it moved), so the v1
  // layers stand down rather than rendering an empty half-page beneath it.
  $("report-blurb").hidden = v2;
  $("report-lead").hidden = v2;
  // v2 states its provenance at the foot, beside the download of the data the
  // line describes, and its meta line says the window it reads over
  // (renderReportV2); v1 keeps the provenance under the title.
  $("report-meta").hidden = v2;
  $("report-head2").hidden = !v2;
  for (const id of ["report-jump", "report-now", "report-overtime", "report-money", "report-allsources"]) $(id).hidden = !v2;
  if (v2) {
    for (const id of ["report-brief", "report-figures", "report-positions", "report-moments", "report-sections"]) {
      $(id).replaceChildren();
    }
    renderReportV2(report, slug);
  } else {
    renderReportBrief(report);
  }
  renderStats($("report-stats"), report.stats, report.title,
    { speakers: !(v2 && (report.voices?.now?.length || report.voices?.all?.length)) });
  $("report-stats").classList.toggle("ui-section", Boolean(v2 && report.stats));
  if (report.stats) {
    if (v2) {
      // No figures rail on a v2 page: the money is its own closing part and
      // the corpus totals lead it under a line of their own, because a speech
      // count is not money and the part heading should not claim it is.
      $("report-stats").insertAdjacentHTML("afterbegin",
        `<div class="ui-section-head"><h2 class="report-part-title" id="report-stats-head" tabindex="-1">The money beside the words</h2></div>
         <h3 class="ui-subsection-title report-corpus-title">The parliamentary record</h3>
         <div class="ui-stats">${corpusTotalsHTML(report.stats)}</div>`);
    } else {
      const figures = $("report-figures");
      const grid = figures.querySelector(".ui-stats") || figures.appendChild(document.createElement("div"));
      grid.classList.add("ui-stats");
      grid.insertAdjacentHTML("beforeend", corpusTotalsHTML(report.stats));
    }
  }
  // The report's foot is one source line: when it was generated, from what,
  // and the data behind it (the download was a second drawn action).
  $("report-download").innerHTML = sourceLineHTML({
    updated: String(report.generated_at || "").slice(0, 10), dateLabel: "Generated", source: "The parliamentary record and AEC returns",
    originals: [{ label: "The data behind this report (JSON)", href: `/reports/${encodeURIComponent(slug)}.json` },
      { label: "Methods and how to cite", href: "/methods" }],
    notes: ["Every claim is cited to the record: open a numbered citation, or a section's sources, for the speech or return it rests on.",
      "Receipts come from AEC annual returns, so totals are a floor."],
  });

  const sectionsEl = $("report-sections");
  if (v2) {
    // v2 essays live inside their own parts, already numbered report-s-<n>.
  } else if (!report.sections?.length) {
    sectionsEl.innerHTML =
      `<p class="status">No cited analysis for this report yet.</p>`;
  } else {
    sectionsEl.replaceChildren(
      ...report.sections.map((s, i) => {
        const sec = document.createElement("section");
        sec.className = "report-section";
        sec.id = `report-s-${i + 1}`;
        const h = document.createElement("h3");
        h.textContent = s.question;
        const body = document.createElement("div");
        body.className = "answer";
        renderAnswer(body, s.answer || "");
        sec.append(h, body);
        if (s.sources?.length) {
          const det = document.createElement("details");
          det.className = "chat-sources";
          const sum = document.createElement("summary");
          sum.textContent = `Sources (${s.sources.length})`;
          const ol = document.createElement("ol");
          ol.className = "source-list";
          ol.replaceChildren(...s.sources.map((src, j) => sourceItem(src, j + 1)));
          det.append(sum, ol);
          sec.append(det);
        }
        const tools = document.createElement("p");
        tools.className = "section-tools action-row";
        const linkBtn = document.createElement("button");
        linkBtn.type = "button";
        linkBtn.className = "ui-button";
        linkBtn.innerHTML = `${iconSvg("link")}<span>Copy link to this section</span>`;
        linkBtn.addEventListener("click", (e) =>
          copyText(siteUrl(`/reports/${slug}/s/${i + 1}`), e.currentTarget.querySelector("span")));
        const askBtn = document.createElement("button");
        askBtn.type = "button";
        askBtn.className = "ui-button";
        askBtn.innerHTML = `${iconSvg("ask")}<span>Ask the record about this</span>`;
        askBtn.addEventListener("click", () => {
          goRoute(askHash(s.question));
        });
        tools.append(linkBtn, askBtn);
        sec.append(tools);
        return sec;
      }),
    );
  }
  if (sectionNum) {
    const target = $(`report-s-${sectionNum}`);
    if (target) {
      target.scrollIntoView();
      const h = target.querySelector("h3");
      if (h) { h.setAttribute("tabindex", "-1"); h.focus(); }
    }
  } else if (manageFocus) {
    $("report-title").focus();
  }
}

// --- boot -------------------------------------------------------------------

// --- counting up ------------------------------------------------------------
// A figure counts up from most of itself to its value over one beat, eased,
// in tabular digits so the tile never jitters. Reduced motion sets it at
// once. A later update counts on from the number showing, not from zero.
function countUp(el, value, { duration = 1300 } = {}) {
  const target = Math.round(Number(value) || 0);
  if (!el) return;
  const fmt = (n) => Math.round(n).toLocaleString();
  const shown = Number(String(el.textContent).replace(/[^\d]/g, ""));
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || target < 20 || shown === target) {
    el.textContent = fmt(target);
    return;
  }
  const from = shown > 0 && shown < target ? shown : Math.round(target * 0.62);
  const t0 = performance.now();
  const token = (el.dataset.countToken = String(t0));
  const step = (now) => {
    if (!el.isConnected || el.dataset.countToken !== token) return; // a newer count took over
    const p = Math.min(1, (now - t0) / duration);
    el.textContent = fmt(from + (target - from) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// The directory is part of the server HTML. Index its text once on first visit,
// including source notes inside closed disclosures.
function setupCollectionFilter() {
  const input = $("collection-query");
  if (!input || input.dataset.ready) return;
  const category = $("collection-group");
  const clear = $("collection-clear");
  const normalize = text => text.toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ");
  const groups = Array.from($("panel-stats").querySelectorAll(".collection-group"), group => ({
    group, name: group.querySelector("h3").textContent,
    entries: Array.from(group.querySelectorAll("[data-coverage]"), row => ({
      row, text: normalize(row.textContent),
    })),
  }));
  const total = groups.reduce((n, group) => n + group.entries.length, 0);
  function filter() {
    const words = normalize(input.value.trim()).split(" ");
    let shown = 0;
    for (const {group, name, entries} of groups) {
      const include = !category.value || category.value === name;
      const before = shown;
      for (const {row, text} of entries) {
        row.hidden = !include || !words.every(word => text.includes(word));
        if (!row.hidden) shown++;
      }
      group.hidden = before === shown;
    }
    clear.disabled = !input.value && !category.value;
    $("collection-results").textContent = shown
      ? `Showing ${shown} of ${total} entries`
      : "No matching collections. Try another name or clear the filters.";
  }
  input.addEventListener("input", filter);
  category.addEventListener("change", filter);
  clear.addEventListener("click", () => {
    input.value = category.value = "";
    filter();
    input.focus();
  });
  input.dataset.ready = "true";
  input.closest(".collection-controls").hidden = false;
  filter();
}

async function renderEvidenceStats() {
  const slot = $("stats-connections");
  if (!slot || slot.dataset.loaded) return;
  try {
    const [module, response] = await Promise.all([import('/evidence.js'), fetch('/evidence/stats.json')]);
    if (!response.ok) return;
    const meta = await response.json();
    const html = module.evidenceStatsHTML(meta);
    if (!html) return;
    slot.innerHTML = html;
    slot.hidden = false;
    slot.dataset.loaded = 'true';
  } catch { /* The live index figures remain usable if the optional dataset is unavailable. */ }
}

const STATS_PARLIAMENTS = [
  ["federal", "Federal Parliament"], ["nsw", "NSW Parliament"], ["vic", "Victorian Parliament"],
  ["qld", "Queensland Parliament"], ["sa", "South Australian Parliament"], ["act", "ACT Legislative Assembly"],
];
const STATS_KINDS = [["speech", "Speeches"], ["division", "Recorded divisions"], ["bill", "Bills"], ["bill_text", "Bill text versions"], ["press_release", "Government transcripts and releases"], ["legal", "Legislation"], ["grant_invitation", "Grant invitations"], ["grant_award", "Grant award records"], ["election_baseline", "Election baselines"], ["parliamentary_profile", "Recorded representation"], ["research_report", "Research source notes"]];

let liveStatsUnavailable = false;

// Keep the snapshot separate from live counts. A partial response may have
// document totals but no breakdown, or a breakdown for just one table.
function renderSearchInventory() {
  const live = liveStats || {};
  if (Number.isSafeInteger(live.resources) && Number.isSafeInteger(live.paragraphs)) {
    const intro = live.stale ? "The cached search index shows" : "Search covers";
    $("stats-intro").textContent = `${intro} ${live.resources.toLocaleString("en-AU")} documents and ${live.paragraphs.toLocaleString("en-AU")} passages.`;
  } else {
    $("stats-intro").textContent = "Explore Australia’s public records by collection, publisher and year.";
  }
  const snapshot = corpusManifest?.refresh?.resource_counts;
  const date = fmtDate(corpusManifest?.version);
  const kinds = live.kinds || snapshot;
  const stats = [
    [live.resources, "Documents"],
    [live.paragraphs, "Searchable passages"],
    [live.kinds?.speech, "Speeches"],
    [live.speeches_by_state && Object.keys(live.speeches_by_state).length, "Parliaments"],
  ];
  $("stats-hero").innerHTML = stats.filter(([value]) => Number.isSafeInteger(value))
    .map(([value, label]) => `<div class="ui-stat"><span class="ui-stat-value">${value.toLocaleString("en-AU")}</span><span class="ui-stat-label">${label}</span></div>`).join("");
  const fill = (body, labels, counts) => {
    const names = new Map(labels);
    // Never silently drop a new kind or parliament added by the nightly index.
    const rows = Object.entries(counts || {}).filter(([,n]) => Number.isSafeInteger(n))
      .sort((a, b) => b[1] - a[1]);
    body.innerHTML = rows.map(([key, n]) =>
      `<tr><th scope="row">${esc(names.get(key) || key.replaceAll("_", " "))}</th><td>${n.toLocaleString("en-AU")}</td></tr>`
    ).join("") || '<tr><td colspan="2">Breakdown unavailable.</td></tr>';
  };
  fill($("stats-parliaments"), STATS_PARLIAMENTS, live.speeches_by_state);
  fill($("stats-kinds"), STATS_KINDS, kinds);
  $("stats-kinds").closest("table").caption.textContent = live.kinds || !snapshot
    ? "Documents by type" : `Documents by type · ${date} snapshot`;
  $("stats-live").textContent = liveStatsUnavailable
    ? "Some live counts are unavailable. You can still browse the published snapshots."
    : live.stale ? "Showing cached totals while the search counts are updating."
    : liveStats ? "Search totals can differ from the dated collection snapshots above." : "Checking search totals…";
  $("stats-live-index").hidden = !kinds && !live.speeches_by_state;
}

// The footer's one coverage line, the same as the home page's (labels.js).
const paintCoverageLine = (m) => uiLabelsReady.then(() => {
  const line = $("stats");
  if (!line) return;
  line.innerHTML = uiLabels.coverageLineHTML(m);
  line.hidden = false;
}).catch(() => {});
fetch("/corpus.json").then((r) => r.json()).then((m) => {
  corpusManifest = m;
  paintCoverageLine(m);
  renderCorpusMeter();
  if (liveStatsStarted) renderSearchInventory();
  // The coverage tables are generated from all published snapshots at release.
  // Only the live index tiles and tables above them change in this session.
  const defects = $("methods-defects");
  if (defects && m.known_defects) {
    defects.innerHTML = m.known_defects.map((d) => `<li>${esc(d)}</li>`).join("");
  }
}).catch(() => {
  paintCoverageLine(null);
  if (liveStatsStarted) renderSearchInventory();
});

fetch("/suggestions.json").then((r) => r.json()).then((s) => {
  suggestions = s.questions || [];
  featuredSuggestions = Array.isArray(s.featured) ? s.featured.filter(q => suggestions.includes(q)) : [];
  renderChips();
  if (!chatThread.length) renderChatThread(); // the assistant's opening waits on these
}).catch(() => {});

// Fetch only on /stats. Keep any usable counts on screen while retrying a partial response.
let liveStatsStarted = false;
function loadLiveStats(attempt = 0) {
  if (!attempt && liveStatsStarted) return;
  liveStatsStarted = true;
  aggregateApi(attempt ? `/api/stats?retry=${attempt}` : "/api/stats")
    .then((s) => {
      liveStats = s;
      liveStatsUnavailable = false;
      renderCorpusMeter();
      renderSearchInventory();
      if ((s.stale || !s.kinds || !s.speeches_by_state) && attempt < 6) setTimeout(() => loadLiveStats(attempt + 1), 60000);
    })
    .catch(() => {
      liveStatsUnavailable = true;
      renderSearchInventory();
      if (attempt < 3) setTimeout(() => loadLiveStats(attempt + 1), 30000);
    });
}

// Legacy entry contract: /?ask=<question> (used by standalone map pages).
{
  const legacyAsk = new URLSearchParams(location.search).get("ask");
  if (legacyAsk) {
    replaceRoute(askHash(legacyAsk));
  }
}

// Path entry contract (docs/SEO.md): the Worker serves real paths such as
// /subject/person/slug, /reports/gambling and /ask?view=search&q=... for crawlers and
// shared links, and the app routes on those paths directly; the Worker's
// crawler block (#prerender) then yields to the app's own render. What the
// Worker wrote into the head names this one page ("Anthony Albanese · OPAX");
// route() would replace it with the view's generic title, so keep it for as
// long as that page is the one showing (a renderer such as Googlebot sees the
// named version, not "OPAX encyclopedia").
const BOOT_META = {
  route: hereRoute(),
  url: document.querySelector('link[rel="canonical"]')?.getAttribute("href") || "",
  title: document.title,
  description: document.querySelector('meta[name="description"]')?.getAttribute("content") || "",
};
{
  // A link from before real paths ("/#/subject/donor/Name", still live in
  // bookmarks and other people's posts) becomes its path form before the first
  // route(), so the page a reader landed on has exactly one URL.
  const frag = rawFragment();
  if (frag.startsWith("/")) history.replaceState(null, "", pathFor(frag));
  document.documentElement.classList.remove("spa-failed");
  document.documentElement.classList.add("spa-ready");
}

/** The Worker's title for this page when it is still the page the reader landed on, else "". */
function bootTitleHere() {
  return `${SITE_ORIGIN}${hereRoute()}` === BOOT_META.url ? BOOT_META.title : "";
}

// Keeps the head's canonical/og:url on the current route after each route(),
// and the title/description on the view now showing.
const VIEW_DESCRIPTIONS = {
  discover: "Explore overlaps and concentrations across recorded party receipts and government contracts, with evidence and limitations for every investigation lead.",
  search: "Search Hansard speeches, bills, votes, people, government contracts and grants. Choose a type of record to narrow your results.",
  money: "Follow the money in Australian politics: who donates to which party, by industry and year, and the contracts and grants that flow back, from federal and state records.",
  connections: "Organisations, programs and places named across speeches, official releases and grant records, each opened to its source excerpts.",
  reports: "Standing investigations pairing the money with the words, every claim cited to the record.",
  subject: "An entry in the OPAX encyclopedia of Australian parliamentarians, parties, donors and topics.",
  doc: "A document from the Australian parliamentary record, with its speaker, date and official source.",
  explore: "Play with the parliamentary record: the time machine, the record quiz, the ledger, who gets the grants and the money map.",
  chat: "Follow-up questions on an answer from the parliamentary record, each reply cited to its sources.",
  about: "What OPAX is, what you can do here, and how answers are produced.",
  methods: "How OPAX collects the record, its known limits, and how to cite an answer or a speech.",
  stats: "Collection sizes, dates, publishers and live search counts.",
  expenses: "What each category in the Independent Parliamentary Expenses Authority's quarterly reports covers.",
  privacy: "What the OPAX website and app collect, which companies receive it, how long it is kept and how to delete your account.",
  support: "How to report a wrong record or answer, and help with signing in and deleting an OPAX account.",
  terms: "The terms for using the OPAX website, the OPAX app and OPAX's research tools: what OPAX is, what you may do with it, and what it does not promise.",
  security: "How to report a security problem with the OPAX website, app or research tools, and what to expect.",
};
const directoryPageCounts = new Map();
function syncPathMeta() {
  const path = hereRoute();
  const identity = new URL(path, SITE_ORIGIN);
  const keep = identity.pathname.startsWith('/money/grants') ? identity.searchParams.has('program') || identity.searchParams.has('largest') ? ['jur','program','largest'] : identity.pathname.includes('/recipient/') ? ['award'] : ['page'] : ['/bills','/subject/person','/subject/party','/subject/electorate','/subject/supplier','/subject/agency','/subject/donor','/subject/campaigner'].includes(identity.pathname) ? ['page'] : [];
  for (const key of [...identity.searchParams.keys()]) if (!keep.includes(key)) identity.searchParams.delete(key);
  identity.hash = '';
  const maxPage = directoryPageCounts.get(identity.pathname);
  if (identity.searchParams.has('page') && maxPage) {
    const requested=Number(identity.searchParams.get('page'));
    const page=Number.isSafeInteger(requested) && requested>0 ? Math.min(requested,maxPage) : 1;
    if(page>1) identity.searchParams.set('page',String(page)); else identity.searchParams.delete('page');
  }
  const url = path===BOOT_META.route && BOOT_META.url ? BOOT_META.url : identity.href;
  // Still on the page the Worker described: its title and description name
  // this subject, so they beat anything the view would set.
  const landed = url === BOOT_META.url;
  if (landed && BOOT_META.title) document.title = BOOT_META.title;
  const routeView = path.replace(/^\//, "").split(/[/?]/)[0];
  const view = routeView === "ask" && new URLSearchParams(path.split("?")[1]).get("view") === "search" ? "search" : routeView;
  const desc = landed
    ? BOOT_META.description
    : path.startsWith('/money/grants')
      ? 'Find grants for selected recipients by agency or program. Federal awards show funding commitments. Queensland reports annual spending.'
    : path.startsWith('/money/contracts')
      ? VIEW_DESCRIPTIONS.discover
    : view && view !== "ask"
      ? (VIEW_DESCRIPTIONS[view] || VIEW_DESCRIPTIONS.subject)
      : "Ask questions of Australian parliamentary speeches and see who funds the people doing the talking. Every answer cited to the official record.";
  document.querySelector('link[rel="canonical"]')?.setAttribute("href", url);
  document.querySelector('meta[property="og:url"]')?.setAttribute("content", url);
  for (const sel of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) {
    document.querySelector(sel)?.setAttribute("content", desc);
  }
  for (const sel of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
    document.querySelector(sel)?.setAttribute("content", document.title);
  }
}

// Each navigation waits only for the helpers used by its own renderer.
// Menus mount when their import arrives; they never hold the first route.
uiLabelsReady.finally(() => {
  loadPersonSlugs();
  initAskBuilder();
  route();
});
