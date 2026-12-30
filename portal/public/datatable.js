// Shared, dependency-free table renderer and query engine. Safe to import in a Worker.
import {shortDate} from './format.js';
import {repeatedTableKeys} from './datatable-query.js?v=ebe706f523';
import {readServerCSV} from './server-csv.js?v=183eb44e67';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const numeric = column => ['money', 'count', 'year'].includes(column.type);
const sortable = column => column.sortable ?? column.type !== 'category';
const integer = (value, fallback) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
const number = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const collator = new Intl.Collator('en-AU', {numeric:true, sensitivity:'base'});
const decimal = new Intl.NumberFormat('en-AU', {maximumFractionDigits:20});
const money = new Intl.NumberFormat('en-AU', {style:'currency', currency:'AUD', minimumFractionDigits:2, maximumFractionDigits:2});
import {displayName} from './display-name.js';
const text = value => Array.isArray(value) ? value.join('; ') : String(value ?? '');
const members = value => [...new Set((Array.isArray(value) ? value : [value]).filter(v=>v != null && v !== '').map(text))];
const pageQueries = new WeakMap();
// The table's own loader: the shared animal (wombat.js) in the table body. Held as
// a variable so the Worker's bundler leaves the browser-only import alone.
const LOADER_MODULE = '/wombat.js?v=1336d3c6d2';
let loaderModule;
const facetMembers = (row,column) => column?.facetValues ? members(column.facetValues(row)) : members(row[column.key]);
const prefix = key => key ? `${key}.` : '';
const own = (object, key) => Object.hasOwn(object, key);
const recognised = (key,config) => {
  const base=prefix(config.urlKey);
  return ['q','sort','page','pageSize'].some(name=>key === base+name) || config.columns.some(c=>c.facet && key === `${base}f.${c.key}`);
};

function compact(value, currency) {
  for (const [scale, suffix] of [[1e12,'tn'], [1e9,'bn'], [1e6,'m'], [1e3,'k']]) {
    if (Math.abs(value) >= scale) return `${value < 0 ? '−' : ''}${currency ? '$' : ''}${(Math.round(Math.abs(value) / (scale / 10)) / 10).toFixed(1).replace(/\.0$/, currency && Math.abs(value) < 100e6 ? '.0' : '')}${suffix}`;
  }
  return currency ? money.format(value) : decimal.format(value);
}

/** Plain display text; rendering escapes it, CSV always uses the underlying value. */
export function formatCell(value, column) {
  if (value == null || value === '') return '';
  if (numeric(column)) {
    const n = number(value);
    if (n == null) return '';
    if (column.type === 'year') return column.format === 'financial-year' && Number.isInteger(n)
      ? `${n}–${String(n + 1).slice(-2)}` : String(n);
    if (column.type === 'money') return column.format === 'exact' ? money.format(n) : compact(n, true);
    return column.format === 'compact' ? compact(n, false) : decimal.format(n);
  }
  if (column.type === 'date') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : shortDate(date.toISOString());
  }
  if (column.valueLabels && own(column.valueLabels, value)) return column.valueLabels[value];
  return column.sourceName ? displayName(text(value)).replace(/\bLTD\b/g, 'Ltd') : text(value);
}

const candidateRows = rows => rows.filter(row=>row && typeof row==='object' && !Array.isArray(row));
const publicRows = rows => candidateRows(rows);
const rejectedQueries = new WeakSet();
const validText = value => typeof value==='string' && value.length<=1000;
const blockedQuery = (_config, query) => rejectedQueries.has(query) || query.q!=null && !validText(query.q)
  || Object.values(query.filters || {}).some(value=>Array.isArray(value) && value.some(v=>!validText(v)));

/** SSR callers use the mutated URL for canonical and request-derived links. */
export function guardTableURL(config, input) {
  const url = input instanceof URL ? input : new URL(input,'https://local.invalid');
  const repeated=repeatedTableKeys(url.searchParams,config.urlKey || '');
  const rejected=repeated.size>0 || url.searchParams.toString().length>8192;
  const params=new URLSearchParams(url.searchParams);
  for (const key of repeated) params.delete(key);
  url.search=params.toString();
  const query=rejected ? {} : parseQuery(params,config.urlKey);
  if (rejected) rejectedQueries.add(query);
  return {url,rejected,query};
}
function cleanQuery(query = {}, config, page) {
  const out = parseQuery(new URLSearchParams(serializeQuery(query)));
  if (!config) return out;
  if (blockedQuery(config,query)) return {};
  if (out.sort && !config.columns.some(c => c.key === out.sort.key && sortable(c))) delete out.sort;
  if (out.q && !validText(out.q)) delete out.q;
  if (out.filters) for (const [key, value] of Object.entries(out.filters)) {
    const column = config.columns.find(c => c.key === key && c.facet);
    if (!column) { delete out.filters[key]; continue; }
    if (Array.isArray(value)) {
      const options = config.rows ? publicRows(config.rows,config).flatMap(row=>facetMembers(row,column))
        : Array.isArray(page?.facets?.[key]) ? page.facets[key].map(f=>f.value) : [];
      options.push(...(column.facetOptions || []).filter(validText));
      const safe = value.filter(v=>options.includes(v) && validText(v));
      if (safe.length) out.filters[key] = safe; else delete out.filters[key];
    } else if (column.facet !== 'range') delete out.filters[key];
  }
  if (out.filters && !Object.keys(out.filters).length) delete out.filters;
  return out;
}

export function parseQuery(params, urlKey) {
  const base = prefix(urlKey), query = {}, filters = Object.create(null);
  const q = params.get(`${base}q`)?.trim();
  if (q && q.length<=1000) query.q = q;
  for (const [key, value] of params) {
    if (!key.startsWith(`${base}f.`)) continue;
    const name = key.slice(base.length + 2);
    if (!name || ['__proto__','constructor','prototype'].includes(name)) continue;
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        const values = [...new Set(parsed.filter(v => validText(v) && v !== ''))];
        if (values.length) filters[name] = values;
      } else if (parsed && typeof parsed === 'object') {
        const range = {};
        for (const bound of ['min','max']) if (typeof parsed[bound] === 'number' && Number.isFinite(parsed[bound])) range[bound] = parsed[bound];
        if (Object.keys(range).length) filters[name] = range;
      }
    } catch { /* Malformed URL state is ignored. */ }
  }
  if (Object.keys(filters).length) query.filters = {...filters};
  const sort = params.get(`${base}sort`);
  if (sort) {
    const at = sort.lastIndexOf(':');
    if (at > 0 && ['asc','desc'].includes(sort.slice(at + 1))) query.sort = {key:sort.slice(0, at), dir:sort.slice(at + 1)};
  }
  const page = integer(params.get(`${base}page`), 1);
  if (page > 1) query.page = page;
  const pageSize = integer(params.get(`${base}pageSize`), null);
  if (pageSize) query.pageSize = pageSize;
  return query;
}

export function serializeQuery(query = {}, urlKey) {
  const params = new URLSearchParams(), base = prefix(urlKey);
  if (typeof query.q === 'string' && query.q.trim()) params.set(`${base}q`, query.q.trim());
  for (const key of Object.keys(query.filters || {}).sort()) {
    const value = query.filters[key];
    if (Array.isArray(value)) {
      const values = [...new Set(value.filter(v => validText(v) && v !== ''))].sort(collator.compare);
      if (values.length) params.set(`${base}f.${key}`, JSON.stringify(values));
    } else if (value && typeof value === 'object') {
      const range = {};
      for (const bound of ['min','max']) if (typeof value[bound] === 'number' && Number.isFinite(value[bound])) range[bound] = value[bound];
      if (Object.keys(range).length) params.set(`${base}f.${key}`, JSON.stringify(range));
    }
  }
  if (query.sort?.key && ['asc','desc'].includes(query.sort.dir)) params.set(`${base}sort`, `${query.sort.key}:${query.sort.dir}`);
  if (integer(query.page, 1) > 1) params.set(`${base}page`, String(query.page));
  if (integer(query.pageSize, null)) params.set(`${base}pageSize`, String(query.pageSize));
  return params.toString();
}

const engines = new WeakMap();
const queryFunctions = new WeakMap();
let nextQueryFunction = 0;
const queryFunctionId = fn => {
  if (!fn) return 0;
  if (!queryFunctions.has(fn)) queryFunctions.set(fn,++nextQueryFunction);
  return queryFunctions.get(fn);
};
function engine(rows, config) {
  let byColumns = engines.get(rows);
  if (!byColumns) engines.set(rows,byColumns = new Map());
  const key = queryFunctionId(config.searchPredicate) + ":" + JSON.stringify(config.columns.map(c=>[c.key,c.type,c.facet,c.facetOptions,c.hideWhenConstant,c.sortable,c.primary,queryFunctionId(c.facetValues)]));
  if (byColumns.has(key)) return byColumns.get(key);
  const candidates = candidateRows(rows,config);
  const result = {candidates, search:candidates.map(row=>config.columns.map(c=>text(row[c.key])).join('\n').normalize('NFKC').toLowerCase()), results:new Map()};
  byColumns.set(key,result);
  return result;
}
function resultFor(rows, config, query) {
  const data = engine(rows,config), rejected = blockedQuery(config,query);
  query = cleanQuery(query,{...config,rows:data.candidates});
  const key = serializeQuery({...query,sort:query.sort || config.defaultSort,page:1,pageSize:undefined}) + rejected;
  if (data.results.has(key)) return data.results.get(key);
  const search = text(query.q).normalize('NFKC').toLowerCase();
  const match = search && config.searchPredicate?.(search);
  const filters = Object.entries(query.filters || {}).map(([key,filter])=>[key,Array.isArray(filter) ? new Set(filter) : filter]);
  const selected = [], facets = {}, counts = new Map();
  const facetColumns = config.columns.filter(c=>c.facet || (c.hideWhenConstant ?? c.type === 'category'));
  for (const c of facetColumns) counts.set(c.key,c.facet === 'range' ? {min:Infinity,max:-Infinity} : new Map());
  if (!rejected) for (let i=0;i<data.candidates.length;i++) {
    if (search && !(match ? match(data.candidates[i]) : data.search[i].includes(search))) continue;
    const row = data.candidates[i], failed = [];
    for (const [key,filter] of filters) {
      const n = number(row[key]);
      if (filter instanceof Set ? !facetMembers(row,config.columns.find(c=>c.key===key)).some(value=>filter.has(value)) : n == null || (filter.min != null && n < filter.min) || (filter.max != null && n > filter.max)) failed.push(key);
    }
    if (!failed.length) selected.push(row);
    for (const c of facetColumns) {
      if (failed.length && (failed.length !== 1 || failed[0] !== c.key)) continue;
      const value = row[c.key], count = counts.get(c.key);
      if (c.facet === 'range') { const n=number(value); if (n != null) { count.min=Math.min(count.min,n); count.max=Math.max(count.max,n); } }
      else for (const member of facetMembers(row,c)) count.set(member,(count.get(member) || 0)+1);
    }
  }
  const sort = query.sort || config.defaultSort, column = config.columns.find(c=>c.key === sort?.key && sortable(c));
  if (column) selected.sort((a,b)=>{
    let x=a[column.key],y=b[column.key];
    if (numeric(column)) { x=number(x); y=number(y); }
    if (column.type === 'date') { x=Date.parse(x); y=Date.parse(y); if (!Number.isFinite(x)) x=null; if (!Number.isFinite(y)) y=null; }
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;
    if (y == null || y === '') return -1;
    const diff=typeof x === 'number' && typeof y === 'number' ? x-y : collator.compare(text(x),text(y));
    return sort.dir === 'desc' ? -diff : diff;
  });
  for (const c of facetColumns) {
    const count=counts.get(c.key);
    if (c.facet === 'range') { if (Number.isFinite(count.min)) facets[c.key]=count; }
    else {
      if (!rejected) for (const value of c.facetOptions || []) if (validText(value) && !count.has(value)) count.set(value,0);
      facets[c.key]=[...count].sort(([a],[b])=>collator.compare(a,b)).map(([value,count])=>({value,count}));
    }
  }
  const result={rows:selected,facets};
  // Bounded cache; inputs are immutable for a mounted table.
  if (data.results.size >= 16) data.results.delete(data.results.keys().next().value);
  data.results.set(key,result);
  return result;
}
const filteredRows = (rows,config,query) => resultFor(rows,config,query).rows;
export function applyQuery(rows, config, query = {}) {
  const result=resultFor(rows,config,query);
  if (blockedQuery(config,query)) {
    const value={rows:[],total:0,page:1,pageSize:config.pageSize || 50,facets:{}};
    pageQueries.set(value,query);
    return value;
  }
  const pageSize=integer(query.pageSize,integer(config.pageSize,50));
  const page=Math.min(integer(query.page,1),Math.max(1,Math.ceil(result.rows.length/pageSize)));
  const value={rows:result.rows.slice((page-1)*pageSize,page*pageSize),total:result.rows.length,page,pageSize,facets:result.facets};
  pageQueries.set(value,query);
  return value;
}

export function toCSV(rows, config) {
  const quote = value => {
    let s = text(value);
    // Spreadsheet formulas remain inert; numeric money/count values stay exact.
    // A standalone dash is an inert published nil code, not a formula.
    if (typeof value === 'string' && s !== '-' && /^[\s]*[=+@-]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [config.columns.map(c => quote(c.label)).join(','), ...publicRows(rows, config).map(row => config.columns.map(c => quote(row[c.key] ?? '')).join(','))].join('\r\n');
}

/** The page a table shows before its first request returns: the loader, never the empty copy. */
export const pendingPage = config => ({rows:[],total:0,page:1,pageSize:config.pageSize || 50,facets:{},pending:true});
// "Loading awards": the caption names what the table holds unless the config says it better.
const loadingText = config => config.loadingLabel || `Loading ${/^[A-Z][a-z]/.test(config.caption || '') ? config.caption[0].toLowerCase()+config.caption.slice(1) : config.caption || 'records'}`;

function safePage(page, config) {
  const rows=publicRows(page.rows),facets={};
  for (const [key,values] of Object.entries(page.facets || {})) {
    if (!config.columns.some(c=>c.key===key)) continue;
    if (Array.isArray(values)) facets[key]=values.filter(v=>v && typeof v.value==='string' && Number.isFinite(v.count) && v.count>=0).map(v=>({value:v.value,count:v.count}));
    else if(values && Number.isFinite(values.min) && Number.isFinite(values.max)) facets[key]={min:values.min,max:values.max};
  }
  return {rows,total:Number.isSafeInteger(page.total) && page.total>=0 ? page.total : rows.length,page:integer(page.page,1),pageSize:Math.min(200,integer(page.pageSize,config.pageSize || 50)),facets,...(page.pending === true && !rows.length ? {pending:true} : {})};
}

function constants(config, page, query) {
  if (!page.total) return [];
  return config.columns.filter(c => c.hideWhenConstant ?? c.type === 'category').flatMap(column => {
    const selected = query.filters?.[column.key];
    const facet = page.facets?.[column.key];
    const values = Array.isArray(facet) ? facet.map(v => v.value)
      : Array.isArray(selected) && selected.length === 1 && page.total > 0 ? selected
      : facet && facet.min === facet.max ? [text(facet.min)] : [];
    return values.length === 1 && values[0] ? [{column, value:values[0]}] : [];
  });
}

// The same 20px stroke icons used by the design-system search/disclosure controls.
// Cells wrap between words; only a single unbroken run this long (a URL, a
// hash) may break anywhere, so it cannot widen the table past its column.
const longToken = /\S{25}/;
const icon = kind => `<svg class="dt-icon dt-icon-${kind}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${kind === 'chevron' ? 'm5 7 5 5 5-5' : kind === 'asc' ? 'M10 16V4m-4 4 4-4 4 4' : kind === 'desc' ? 'M10 4v12m-4-4 4 4 4-4' : 'm6 7 4-4 4 4M10 3v14m-4-4 4 4 4-4'}"/></svg>`;
const summary = label => `<summary>${esc(label)}${icon('chevron')}</summary>`;
function menuIdentity(row, identities) {
  let hash=2166136261;
  for (const c of JSON.stringify(row)) hash=Math.imul(hash ^ c.charCodeAt(0),16777619) >>> 0;
  const key=hash.toString(36), occurrence=identities.get(key) || 0;
  identities.set(key,occurrence+1);
  return `${key}-${occurrence}`;
}
const button = (label, attrs = '') => `<button type="button" class="dt-button" ${attrs}>${label}</button>`;
const href = (value,config) => {
  if (typeof value !== 'string' || !/^(?:https?:\/\/|\/(?!\/)|#|\.\.?\/)/i.test(value.trim())) return null;
  if (!value.includes('?')) return value;
  const guarded=guardTableURL(config,value);
  if (!guarded.rejected) return value;
  const start=value.indexOf('?'), hash=value.indexOf('#',start), query=guarded.url.search;
  return value.slice(0,start)+query+(hash < 0 ? '' : value.slice(hash));
};
/* Under 700 px a row is a record, not a grid line: its title, then one line
   with what the row says (config.phone.meta, joined by dots) and, at its end,
   the figure the table is about (config.phone.figure). Without a phone list the
   figure is the first money or count column and the meta every other visible
   column; columns left out of a list stay in the grid at 700 px and up and in
   the CSV. Each part is one visible column, a pair read as "1998 to 2024"
   (`to`), a count with its unit (`unit`), a value after a word (`label`), a
   value with a second column after a word (`then`), and values to leave out
   (`omit`). */
const phoneEntries = (list, columns) => (Array.isArray(list) ? list : [])
  .map(entry => typeof entry === 'string' ? {key:entry} : entry && typeof entry === 'object' && typeof entry.key === 'string' ? entry : null)
  .filter(entry => entry && columns.some(c => c.key === entry.key));
function phoneLayout(config, columns, title, prominence) {
  const rest = columns.filter(c => c !== title);
  const figure = config.phone?.figure ? phoneEntries(config.phone.figure, rest) : prominence && prominence !== title ? [{key:prominence.key}] : [];
  const meta = config.phone?.meta ? phoneEntries(config.phone.meta, rest)
    : rest.filter(c => !figure.some(f => f.key === c.key)).map(c => ({key:c.key}));
  return {figure, meta};
}
/* One part of the phone line, as HTML. A screen reader hears the column it
   came from ("Industry: Finance"), since the grid's cells are hidden on a
   phone; a column with a link keeps it. */
function phonePart(entry, row, config) {
  const column = config.columns.find(c => c.key === entry.key), end = entry.to ? config.columns.find(c => c.key === entry.to) : null;
  const from = formatCell(row[entry.key], column), to = end ? formatCell(row[end.key], end) : '';
  // A span of years or dates that starts and ends together is one; a count of 30 to 30 is two.
  const value = from && to && (from !== to || !['year','date'].includes(column.type)) ? `${from} to ${to}` : from || to;
  // A value the reader learns nothing from on every row ("Not recorded") is left out of the line.
  if (!value || Array.isArray(entry.omit) && entry.omit.includes(value)) return '';
  const unit = Array.isArray(entry.unit) ? entry.unit[number(row[entry.key]) === 1 ? 0 : 1] : '';
  // `then`: a second column read after a word ("Passed as at 3 Mar 2026"); its absence is said, never silent.
  const next = entry.then && typeof entry.then.key === 'string' ? config.columns.find(c => c.key === entry.then.key) : null;
  const after = next ? formatCell(row[next.key], next) || `${next.label.toLowerCase()} not recorded` : '';
  const text = esc([typeof entry.label === 'string' ? entry.label : '', column.basisKey && row[column.basisKey], value, unit && !end ? unit : '', after && entry.then.word, after].filter(Boolean).join(' '));
  const target = column.href ? href(column.href(row),config) : null;
  const name = end ? `${column.label} to ${end.label}` : next ? `${column.label}, ${next.label}` : column.label;
  return `<span class="dt-sr">${esc(name)}: </span>${target ? `<a href="${esc(target)}">${text}</a>` : text}`;
}
function phoneLineHTML(layout, row, config) {
  const meta = layout.meta.map(e => phonePart(e, row, config)).filter(Boolean);
  const figure = layout.figure.map(e => phonePart(e, row, config)).filter(Boolean);
  if (!meta.length && !figure.length) return '';
  const column = config.columns.find(c => c.key === layout.figure[0]?.key), n = number(row[column?.key]);
  const exact = column?.type === 'money' && n != null ? ` title="${esc(money.format(n))}"` : '';
  // A dot binds to the item after it (no-break space), so a wrapped line never ends in one.
  return `<span class="dt-phone">${meta.length ? `<span class="dt-phone-meta">${meta.join(' ·\u00a0')}</span>` : ''}${figure.length ? `<span class="dt-phone-figure"${exact}>${figure.join(', ')}</span>` : ''}</span>`;
}

function chip(label, key, value, removable = true, title = label) {
  return removable ? button(`${esc(label)} <span aria-hidden="true">×</span>`, `data-remove="${esc(key)}" data-value="${esc(value)}" aria-label="Remove ${esc(label)}"`) : button(`${esc(label)} <span aria-hidden="true">×</span>`, `data-show-constant="${esc(key)}" title="${esc(title)}" aria-label="Show ${esc(label)} column"`);
}

// Only opted-in registers have a guide. Use the same cleaned query and result
// count as the table so searches, history and server rendering stay in sync.
function searchGuide(config, page, query, unavailable) {
  const guide = config.searchGuide;
  if (!guide) return {intro:'', fields:''};
  const params = new URLSearchParams(serializeQuery({...query, q:undefined, page:1}, config.urlKey));
  for (const [key, value] of Object.entries(guide.params || {})) params.set(key, value);
  const fields = [...params].map(([k,v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  const count = unavailable || !guide.nouns ? '' :
    `<strong><span>${decimal.format(page.total)}</span> ${esc(guide.nouns[page.total === 1 ? 0 : 1])}</strong>`;
  const choices = guide.links?.(query) || [];
  const links = choices.map(link => {
    const url = href(link.href, config);
    return url ? `<a href="${esc(url)}"${link.current == null ? '' : ` class="ui-chip" aria-current="${Boolean(link.current)}"`}>${esc(link.label)}</a>` : '';
  }).join('');
  const nav = links ? `<nav aria-label="${esc(guide.label)}">${choices[0]?.current == null ? '<span>Try</span>' : ''}${links}</nav>` : '';
  return {fields, intro:count || nav ? `<div class="dt-guide">${count}${nav}</div>` : ''};
}

function emptyResult(config, rejected) {
  const empty = !rejected && config.searchGuide?.empty;
  if (!empty) return 'No results. Try another search or clear the filters.';
  const links = (empty.links || []).map(link => {
    const url = href(link.href, config);
    return url ? `<a href="${esc(url)}">${esc(link.label)}</a>` : '';
  }).filter(Boolean);
  return [esc(empty.message), ...links].join(' ');
}

function render(config, page, query = {}, view = {}, error = '') {
  const requested = query, rejected=blockedQuery(config,query);
  if (rejected || view.rejected) { page={rows:[],total:0,page:1,pageSize:config.pageSize || 50,facets:{}}; view={...view,rejected:true}; }
  page = safePage(page, config);
  // Loading: a request is out and there are no rows to show yet. Empty is only ever a finished answer.
  const loading = !error && !view.rejected && !page.rows.length && Boolean(view.loading || page.pending);
  query = cleanQuery(query, config, page);
  const redactedSearch = Boolean(requested.q && !query.q);
  const redactedFilters = serializeQuery({filters:requested.filters}) !== serializeQuery({filters:query.filters});
  const constant = (view.rejected ? [] : constants(config, page, query)).filter(v=>!view.constantsVisible?.includes(v.column.key)), hidden = new Set(constant.map(v => v.column.key));
  const visible = view.columnsVisible ?? config.columnsVisible ?? config.columns.map(c => c.key);
  const columns = config.columns.filter(c => visible.includes(c.key) && !hidden.has(c.key));
  if (!columns.length && config.columns.length) columns.push(config.columns.find(c => c.primary) || config.columns[0]);
  const sort = query.sort || config.defaultSort;
  const active = [], controls = [];
  if (view.rejected) active.push(button('Search unavailable <span aria-hidden="true">×</span>', 'data-clear aria-label="Clear search"'));
  if (query.q) active.push(chip(`Search: ${query.q}`, 'q', ''));
  if (redactedSearch) active.push(chip('Search applied', 'q', ''));
  if (redactedFilters) active.push(button('Filters applied <span aria-hidden="true">×</span>', 'data-clear aria-label="Clear all filters"'));
  for (const [key, filter] of Object.entries(query.filters || {})) {
    const column = config.columns.find(c => c.key === key);
    if (!column) continue;
    if (Array.isArray(filter)) for (const value of filter) active.push(chip(`${column.facetLabel || column.label}: ${value}`, key, value));
    else active.push(chip(`${column.label}: ${filter.min == null ? 'Any' : formatCell(filter.min,column)} – ${filter.max == null ? 'Any' : formatCell(filter.max,column)}`, key, ''));
  }
  for (const {column,value} of constant) if (!query.filters?.[column.key]) active.push(chip(`${column.label}: ${formatCell(value,column)}`, column.key, value, false, formatCell(value,{...column,format:'exact'})));
  for (const column of config.columns.filter(c => c.facet)) {
    const facet = page.facets?.[column.key], selected = query.filters?.[column.key];
    if (column.facet === 'range') {
      controls.push(`<details class="dt-panel" data-panel="facet-${esc(column.key)}">${summary(column.facetLabel || column.label)}<fieldset><legend class="dt-sr">${esc(column.facetLabel || column.label)}</legend>${['min','max'].map(bound => `<label>${bound === 'min' ? 'From' : 'To'}<input type="number" step="any" data-range="${esc(column.key)}" data-bound="${bound}" data-focus="${esc(column.key)}-${bound}" value="${esc(selected?.[bound] ?? '')}" placeholder="${esc(facet?.[bound] ?? '')}"></label>`).join('')}</fieldset></details>`);
    } else if (Array.isArray(facet) && facet.length) {
      const choices = facet.map(({value,count}) => {
        const checked = Array.isArray(selected) && selected.includes(value);
        return column.facet === 'chips'
          ? button(`${esc(value)} <span class="dt-muted">${decimal.format(count)}</span>`, `data-facet="${esc(column.key)}" data-value="${esc(value)}" aria-pressed="${checked}"`)
          : `<label class="dt-choice"><input type="checkbox" data-facet="${esc(column.key)}" value="${esc(value)}"${checked ? ' checked' : ''}>${esc(value)} <span class="dt-muted">${decimal.format(count)}</span></label>`;
      }).join('');
      controls.push(`<details class="dt-panel" data-panel="facet-${esc(column.key)}">${summary(column.facetLabel || column.label)}<fieldset><legend class="dt-sr">${esc(column.facetLabel || column.label)}</legend>${choices}</fieldset></details>`);
    }
  }
  const prominence = columns.find(c => c.type === 'money' || c.type === 'count');
  const maxima = Object.fromEntries(columns.filter(c => c.bar).map(c => {
    const range=page.facets?.[c.key], rows=page.rows;
    return [c.key,range && !Array.isArray(range) ? Math.max(Math.abs(range.min),Math.abs(range.max)) : rows.reduce((max,r)=>Math.max(max,Math.abs(number(r[c.key]) || 0)),0)];
  }));
  const menuIdentities=new Map();
  const stack = config.phone !== false, phoneTitle = stack ? columns.find(c => c.primary) || columns[0] : null;
  const phone = stack ? phoneLayout(config, columns, phoneTitle, prominence) : null;
  const body = page.rows.map(row => `<tr role="row">${columns.map(column => {
    const value = row[column.key], display = formatCell(value,column), n = number(value);
    const exact = numeric(column) && n != null ? column.type === 'money' ? money.format(n) : decimal.format(n) : column.sourceName ? text(value) : display;
    const link = column.href ? href(column.href(row),config) : column.primary && config.primaryLink ? href(config.primaryLink(row),config) : null;
    const caption = link && column.primary && config.primaryLinkCaption?.(row, link);
    const basis = display && column.basisKey && row[column.basisKey];
    const label = (basis ? `<span class="dt-scale">${esc(basis)}</span> ` : '') + esc(display) + (caption ? ` <span class="dt-link-caption">${esc(caption)}</span>` : '');
    const bar = column.bar && n != null && maxima[column.key] ? `<span class="dt-bar-track" aria-hidden="true"><span class="dt-bar" style="--dt-bar:${Math.min(100,Math.round(Math.abs(n) / maxima[column.key] * 100))}%"></span></span>` : '';
    return `<td role="cell" data-label="${esc(column.label)}" data-align="${esc(column.align || (numeric(column) ? 'end' : 'start'))}"${column.primary ? ' data-primary' : ''}${column === prominence ? ' data-prominent' : ''}${numeric(column) ? ' class="dt-number"' : column.type === 'date' ? ' class="dt-date"' : longToken.test(display) ? ' class="dt-long"' : ''} title="${esc(exact)}"${column === phoneTitle ? ' data-phone-title' : ''}><span class="dt-value">${link ? `<a href="${esc(link)}">${label}</a>` : label || '—'}</span>${bar}${column === phoneTitle ? phoneLineHTML(phone, row, config) : ''}</td>`;
  }).join('')}${config.actions?.length ? `<td role="cell" class="dt-actions"><details class="dt-panel" data-panel="action-${menuIdentity(row,menuIdentities)}"><summary aria-label="Actions" title="Actions"><span aria-hidden="true">⋯</span></summary><div>${config.actions.map(action => {
    const target = href(action.href(row),config);
    return target ? `<a href="${esc(target)}"><span aria-hidden="true">${esc(action.icon)}</span> ${esc(action.label)}</a>` : '';
  }).join('')}</div></details></td>` : ''}</tr>`).join('');
  const guide = searchGuide(config, page, query, loading || error || view.rejected);
  const start = page.total ? (page.page - 1) * page.pageSize + 1 : 0;
  const count = `Showing ${decimal.format(start)}–${decimal.format(page.total ? start + page.rows.length - 1 : 0)} of ${decimal.format(page.total)}`;
  const data = JSON.stringify(page).replace(/</g,'\\u003c').replace(/&/g,'\\u0026');
  return `<section class="dt-root" data-datatable="${esc(config.id)}" data-density="${esc(view.density || config.density || 'comfortable')}"${stack ? ' data-phone="stack"' : ''} aria-label="${esc(config.caption)}"${loading ? ' aria-busy="true"' : ''}>
${guide.intro}<div class="dt-toolbar"><form role="search">${guide.fields}<label class="dt-sr" for="${esc(config.id)}-search">Search ${esc(config.caption)}${config.searchGuide ? ' by ' + esc(config.searchGuide.hint.toLowerCase()) : ''}</label><input id="${esc(config.id)}-search" type="search" data-search data-focus="search" placeholder="${esc(config.searchGuide?.hint || 'Search')}"${config.searchGuide ? ` name="${esc(prefix(config.urlKey))}q" maxlength="1000"` : ''} value="${esc(query.q || '')}" autocomplete="off"></form><select class="dt-phone-sort" data-sort-select aria-label="Sort">${config.columns.filter(sortable).map(c => ['asc','desc'].map(dir => `<option value="${esc(c.key)}:${dir}"${sort?.key === c.key && sort.dir === dir ? ' selected' : ''}>${esc(c.label)} ${dir === 'asc' ? 'ascending' : 'descending'}</option>`).join('')).join('')}</select><details class="dt-panel dt-filters" data-panel="filters">${summary('Filters')}<div class="dt-tools">${controls.join('')}<details class="dt-panel" data-panel="columns">${summary('Columns')}<fieldset><legend class="dt-sr">Visible columns</legend>${config.columns.map(c => `<label class="dt-choice"><input type="checkbox" data-column="${esc(c.key)}"${columns.includes(c) ? ' checked' : ''}${columns.length === 1 && columns[0] === c ? ' disabled' : ''}>${esc(c.label)}</label>`).join('')}</fieldset></details>${button('Compact', `data-density-toggle aria-pressed="${(view.density || config.density) === 'compact'}"`)}</div></details>${config.export === false ? '' : button('Export CSV', `data-export${view.rejected || loading || page.total === 0 ? ' disabled' : ''}`)}</div>
<div class="dt-chips" aria-label="Applied filters">${active.join('')}${query.q || Object.keys(query.filters || {}).length || redactedSearch || redactedFilters || view.rejected ? button('Clear all', 'data-clear') : ''}</div>
<div class="dt-scroll"><table class="dt" id="${esc(config.id)}" role="table"><caption>${esc(config.caption)}</caption><thead role="rowgroup"><tr role="row">${columns.map(column => `<th role="columnheader" scope="col" data-align="${esc(column.align || (numeric(column) ? 'end' : 'start'))}"${sortable(column) ? ` aria-sort="${sort?.key === column.key ? sort.dir === 'asc' ? 'ascending' : 'descending' : 'none'}"` : ''}>${sortable(column) ? button(`${esc(column.label)} ${icon(sort?.key === column.key ? sort.dir : 'unsorted')}`, `data-sort="${esc(column.key)}"`) : esc(column.label)}${column.bar && maxima[column.key] ? `<small class="dt-scale">0–${esc(formatCell(maxima[column.key],column))}</small>` : ''}</th>`).join('')}${config.actions?.length ? '<th scope="col"><span class="dt-sr">Actions</span></th>' : ''}</tr></thead><tbody role="rowgroup">${error ? `<tr><td colspan="${columns.length + (config.actions?.length ? 1 : 0)}"><div class="dt-empty" role="alert">${esc(error)} ${button('Try again','data-retry')}</div></td></tr>` : loading ? `<tr class="dt-loading-row"><td colspan="${columns.length + (config.actions?.length ? 1 : 0)}"><div class="dt-loading" data-dt-loader aria-hidden="true"></div></td></tr>` : body || `<tr><td colspan="${columns.length + (config.actions?.length ? 1 : 0)}"><div class="dt-empty">${emptyResult(config, view.rejected)}</div></td></tr>`}</tbody></table></div>
<div class="dt-footer"><p class="dt-count" role="status" aria-live="polite" aria-atomic="true">${error ? 'Table unavailable' : loading ? esc(loadingText(config)) : count}</p><div class="dt-paging">${button('Previous', `data-page="${page.page - 1}"${page.page <= 1 || error || loading ? ' disabled' : ''}`)}<span>Page ${page.page}</span>${button('Next', `data-page="${page.page + 1}"${page.page * page.pageSize >= page.total || error || loading ? ' disabled' : ''}`)}<label class="dt-page-size" for="${esc(config.id)}-size">Rows per page <select id="${esc(config.id)}-size" data-page-size aria-label="Rows per page">${[...new Set([10,25,50,100,page.pageSize])].sort((a,b)=>a-b).map(size => `<option${size === page.pageSize ? ' selected' : ''}>${size}</option>`).join('')}</select></label></div></div>
<script type="application/json" data-dt-page>${data}</script></section>`;
}

/** Draw the animal into each table loader under `root` (browser only; a no-op without the module). */
export function mountTableLoaders(root) {
  const slots=[...(root?.querySelectorAll?.('[data-dt-loader]') || [])].filter(slot=>!slot.firstChild);
  if (!slots.length) return;
  loaderModule ??= import(LOADER_MODULE).catch(()=>null);
  void loaderModule.then(mod=>{
    for (const slot of slots) if (mod?.mountWombat && slot.isConnected && !slot.firstChild) {
      // The table's status line announces the wait; the drawing and its label stay out of the accessibility tree.
      mod.mountWombat(slot,{label:`${slot.closest('[data-datatable]')?.querySelector('.dt-count')?.textContent || 'Loading'}.`,phase:-5.5});
    }
  });
}

export function dataTableHTML(config, page, requestURL) {
  if (!requestURL) {
    const query=pageQueries.get(page) || {sort:config.defaultSort};
    return render(config,page,query,{rejected:blockedQuery(config,query) || Boolean(config.initialRejected)});
  }
  const guarded=guardTableURL(config,requestURL),query=guarded.query,rejected=guarded.rejected || Boolean(config.initialRejected);
  if (rejected) page={rows:[],total:0,page:1,pageSize:config.pageSize || 50,facets:{}};
  return render(config,page,query,{rejected});
}

// Several mounted tables cannot undo each other's noindex state.
const robotsOwners = new WeakMap();
function setRobots(doc, root, active) {
  let state = robotsOwners.get(doc);
  if (!state) {
    const meta = doc.head.querySelector('meta[name="robots"]');
    state = {meta, original:meta?.getAttribute('content'), owners:new Set()};
    robotsOwners.set(doc,state);
  }
  if (active) state.owners.add(root); else state.owners.delete(root);
  if (state.owners.size) {
    if (!state.meta) { state.meta = doc.createElement('meta'); state.meta.name = 'robots'; doc.head.append(state.meta); }
    const original = (state.original || '').split(',').map(s=>s.trim()).filter(s=>s && !['index','all','noindex'].includes(s));
    state.meta.setAttribute('content', ['noindex', ...original].join(', '));
  } else if (state.meta) {
    if (state.original == null) { state.meta.remove(); state.meta = null; }
    else state.meta.setAttribute('content',state.original);
  }
}

// A page can host several independently filtered tables. Only a known
// namespace's own writes can advance another table's last checked address.
const tableAddresses = new WeakMap();
export function mountDataTable(el, config, {onSearch} = {}) {
  const root = el.matches?.('[data-datatable]') ? el : el.matches?.('table') ? el.closest('[data-datatable]') : el;
  if (!root) throw new Error('Mount the SSR table or its container');
  const doc = root.ownerDocument, win = doc.defaultView;
  const address = {key:config.urlKey}, peers = tableAddresses.get(doc) || new Set();
  if (address.key && !address.key.includes('.')) {
    peers.add(address);
    tableAddresses.set(doc,peers);
  }
  let query = {}, rawURL, rawPage, rawRejected = Boolean(config.initialRejected), initialRejected = rawRejected, firstQuery = config.initialQuery;
  const view = {density:config.density || 'comfortable', columnsVisible:config.columnsVisible || config.columns.map(c=>c.key), constantsVisible:[]};
  let page;
  try { page = JSON.parse(root.querySelector('[data-dt-page]')?.textContent || 'null'); } catch { /* Client rows below. */ }
  // No server page at all means the first request is still to come.
  page ||= config.source ? pendingPage(config) : {rows:[], total:0, page:1, pageSize:config.pageSize || 50};
  view.loading = Boolean(page.pending && config.source);
  // settled: a request has answered, so later requests are refetches of rows the reader has seen.
  let controller, exportController, revision = 0, destroyed = false, timer, settled = false;
  const canonical=doc.head.querySelector('link[rel="canonical"]'), canonicalURL=canonical?.href;
  const requestLinks=new Map([...doc.querySelectorAll?.('a[href]') || []].map(link=>[link,link.getAttribute('href')]));

  // Stacked under 700 px, the header row is clipped for screen readers only; its
  // sort buttons leave the tab order there (the sort select does their job), so
  // focus never lands on a control no one can see. They come back at 700 px.
  const narrow = win.matchMedia?.('(width < 700px)');
  function syncSortTabs() {
    const hide = Boolean(narrow?.matches) && root.dataset.phone === 'stack';
    for (const button of root.querySelectorAll('thead [data-sort]')) {
      if (hide) button.setAttribute('tabindex','-1'); else button.removeAttribute('tabindex');
    }
  }
  function replaceURL(url) {
    win.history.replaceState(win.history.state,'',url); address.href=String(url);
  }
  function scrubHead() {
    if (canonical) {
      const clean=guardTableURL(config,new URL(canonicalURL,win.location.href)).url;
      for (const key of [...clean.searchParams.keys()]) if (recognised(key,config)) clean.searchParams.delete(key);
      canonical.href=clean.href;
    }
    for (const [link,value] of requestLinks) {
      const clean=href(value,config);
      if (clean != null && clean !== link.getAttribute('href')) link.setAttribute('href',clean);
    }
  }
  function captureURL() {
    rawURL=new URL(win.location.href);
    rawPage ||= page;
    const guarded=guardTableURL(config,new URL(rawURL));
    replaceURL(guarded.url);
    scrubHead();
    view.rejected=guarded.rejected;
    if (view.rejected) page={rows:[],total:0,page:1,pageSize:config.pageSize || 50,facets:{}};
  }

  // A higher stacking order alone cannot escape the table's overflow clip.
  // Keep the native disclosure and its tab order, and lift only its links.
  let actionPanel = null;
  function closeActions() {
    if (!actionPanel) return;
    const { detail, menu } = actionPanel;
    actionPanel = null;
    detail.open = false;
    if (menu.isConnected && menu.hidePopover) menu.hidePopover();
    doc.removeEventListener('pointerdown', dismissActions, true);
    doc.removeEventListener('focusin', dismissActions);
    win.removeEventListener('scroll', positionActions, true);
    win.removeEventListener('resize', positionActions);
  }
  function dismissActions(event) {
    if (!actionPanel || actionPanel.detail.contains(event.target)) return;
    // WebKit can focus an enclosing main instead of the tapped link on
    // mousedown. Hiding the menu now would send the click to the row below.
    if (event.type === 'focusin' && event.target.contains(actionPanel.detail)) return;
    closeActions();
  }
  function positionActions() {
    if (!actionPanel) return;
    const { detail, menu } = actionPanel;
    const box = detail.querySelector('summary').getBoundingClientRect();
    const clip = detail.closest('.dt-scroll').getBoundingClientRect();
    if (box.right < Math.max(0, clip.left) || box.left > Math.min(win.innerWidth, clip.right)
      || box.bottom < 0 || box.top > win.innerHeight) return closeActions();
    const gap = 6, edge = 12;
    const above = box.top - gap - edge, below = win.innerHeight - box.bottom - gap - edge;
    const flip = below < menu.scrollHeight && above > below;
    menu.style.maxHeight = Math.max(0, flip ? above : below) + 'px';
    menu.style.top = (flip ? box.top - gap - menu.offsetHeight : box.bottom + gap) + 'px';
    menu.style.left = Math.max(edge, Math.min(box.right, win.innerWidth - edge) - menu.offsetWidth) + 'px';
  }
  function toggleActions(event) {
    const detail = event.target;
    if (!detail.matches('.dt-actions > details')) return;
    if (!detail.open) {
      if (actionPanel?.detail === detail) closeActions();
      return;
    }
    closeActions();
    const menu = detail.querySelector(':scope > div');
    actionPanel = { detail, menu };
    menu.showPopover?.();
    positionActions();
    doc.addEventListener('pointerdown', dismissActions, true);
    doc.addEventListener('focusin', dismissActions);
    win.addEventListener('scroll', positionActions, true);
    win.addEventListener('resize', positionActions);
  }

  function paint(error = '', paging = null) {
    if (destroyed) return;
    closeActions();
    if (win.location.href !== address.href) { captureURL(); void refresh(); return; }
    const active = doc.activeElement, inside = root.contains(active);
    // A tap need not focus its button in WebKit. Compare with focus at activation
    // and check the old pager before replacing it, in case the reader moved on.
    const pager = paging && paging.active === active && root.contains(paging.control)
      ? paging.control.getBoundingClientRect() : null;
    const focused = inside ? active?.dataset?.focus : null;
    const identity = inside && !focused && Object.keys(active.dataset || {}).length ? JSON.stringify(active.dataset) : null;
    const focusTag = active?.tagName, focusValue = active?.getAttribute?.('value');
    const panel = inside && focusTag === 'SUMMARY' ? active.parentElement?.dataset.panel : null;
    const selection = view.searchSelection || (focused ? [doc.activeElement.selectionStart, doc.activeElement.selectionEnd] : null);
    const open = [...root.querySelectorAll('details[open][data-panel]')].map(v=>v.dataset.panel).filter(value=>!value.startsWith('action-'));
    const status = root.querySelector('.dt-count');
    // Keep the live-region node attached through redraws.
    if (status) root.append(status);
    const template = doc.createElement('template');
    template.innerHTML = render(config,page,query,view,error);
    const section = template.content.firstElementChild;
    root.classList.add('dt-root'); root.dataset.datatable = config.id; root.dataset.density = view.density;
    // The phone layout travels with the redraw: a stacked table stays stacked once mounted.
    const phone = section.getAttribute('data-phone');
    if (phone) root.dataset.phone = phone; else delete root.dataset.phone;
    root.setAttribute('aria-label',config.caption);
    for (const child of [...root.childNodes]) if (child !== status) child.remove();
    let message;
    if (status) { const next = section.querySelector('.dt-count'); message = next.textContent; next.remove(); }
    root.append(...section.childNodes);
    // Keep the links hidden until the disclosure opens in the top layer.
    for (const menu of root.querySelectorAll('.dt-actions .dt-panel > div')) {
      if (menu.showPopover) menu.setAttribute('popover', 'manual');
    }
    if (status) { root.querySelector('.dt-footer').prepend(status); status.textContent = message; }
    mountTableLoaders(root);
    syncSortTabs();
    for (const detail of root.querySelectorAll('details[data-panel]')) if (open.includes(detail.dataset.panel)) detail.open = true;
    if (pager && page.rows.length) {
      if (pager.bottom < 0 || pager.top > win.innerHeight) return;
      // Start reading at the returned range. The old page button no longer
      // exists, and falling back to search can open the phone keyboard.
      const start = doc.createElement('p');
      start.className = 'dt-page-start';
      start.tabIndex = -1;
      start.textContent = `Page ${page.page} · ${root.querySelector('.dt-count').textContent}`;
      root.querySelector('.dt-scroll').before(start);
      start.focus({preventScroll:true});
      start.scrollIntoView?.({block:'start',behavior:'instant'});
      return;
    }
    if (focused) for (const field of root.querySelectorAll('[data-focus]')) if (field.dataset.focus === focused) {
      field.focus({preventScroll:true});
      if (selection && field.type === 'search') field.setSelectionRange(...selection);
    }
    if (identity || panel) {
      const next = [...root.querySelectorAll('button,input,select,summary')].find(field=>field.tagName === focusTag && (panel ? field.parentElement?.dataset.panel === panel : JSON.stringify(field.dataset) === identity && field.getAttribute('value') === focusValue));
      (next || root.querySelector('[data-search]'))?.focus({preventScroll:true});
    }
  }
  function urlState() {
    const previous=win.location.href, guarded=guardTableURL(config,new URL(previous));
    const url = guarded.url, state = cleanQuery(query,config,page);
    if (state.sort?.key === config.defaultSort?.key && state.sort?.dir === config.defaultSort?.dir) delete state.sort;
    if (state.pageSize === (config.pageSize || 50)) delete state.pageSize;
    for (const key of [...url.searchParams.keys()]) if (recognised(key,config)) url.searchParams.delete(key);
    const encoded = serializeQuery(state,config.urlKey);
    for (const [key,value] of new URLSearchParams(encoded)) url.searchParams.set(key,value);
    replaceURL(url);
    // Hydration can reorder keys even without a filter change. Never accept
    // an external history change, an invalid URL or a shared namespace here.
    if (peers.size>1 && peers.has(address) && previous!==address.href && !guarded.rejected && !guardTableURL(config,url).rejected) {
      for (const peer of peers) if (peer.key!==address.key && peer.href===previous) peer.href=address.href;
    }
    onSearch?.(state.q || '');
    const tableState=[...url.searchParams.keys()].some(key=>/^(?:.+\.)?(?:q|sort|page|pageSize|f\..+)$/.test(key));
    setRobots(doc,root,view.rejected || Boolean(encoded) || tableState);
    scrubHead();
  }
  function endpoint(csv = false, state = query) {
    const url = new URL(config.source.endpoint,win.location.href);
    for (const [key,value] of Object.entries(config.source.params || {})) url.searchParams.set(key,value);
    const request = {...state,sort:state.sort || config.defaultSort,pageSize:integer(state.pageSize,integer(config.pageSize,50))};
    for (const [key,value] of new URLSearchParams(serializeQuery(request))) url.searchParams.set(key,value);
    if (csv) { url.searchParams.set('format','csv'); url.searchParams.delete('page'); url.searchParams.delete('pageSize'); }
    return url.href;
  }
  function analytics(event) {
    win.dispatchEvent(new win.CustomEvent('opax:analytics', {detail:{event, properties:{table_id:config.id, page_type:config.pageType}}}));
  }
  async function refresh(pager = null) {
    clearTimeout(timer);
    const paging = pager ? {control:pager,active:doc.activeElement} : null;
    if (win.location.href !== address.href) captureURL();
    const version = ++revision;
    controller?.abort(); exportController?.abort();
    if (rawURL) {
      const captured=rawURL;
      root.setAttribute('aria-busy','true'); paint();
      if (destroyed || version !== revision) return;
      const guarded=guardTableURL(config,captured);
      rawURL=undefined; rawRejected=guarded.rejected || initialRejected; initialRejected=false; query=guarded.query;
      if (firstQuery) {
        if (!rawRejected) query=firstQuery;
        for (const key of config.initialQueryKeys || []) guarded.url.searchParams.delete(key);
      }
      firstQuery=undefined;
      replaceURL(guarded.url); scrubHead();
    }
    if (rawRejected) {
      page={rows:[],total:0,page:1,pageSize:config.pageSize || 50,facets:{}};
      view.rejected=true;view.loading=false;query={};rawPage=undefined;
      paint();urlState();root.removeAttribute('aria-busy');return;
    }
    const pending=structuredClone(query), previousPage=rawPage || page;
    rawPage=undefined;
    const rejected=rawRejected || blockedQuery(config,pending); view.rejected=rejected;
    query=cleanQuery(pending,config,previousPage);
    if (rejected) {
      page={rows:[],total:0,page:1,pageSize:config.pageSize || 50,facets:{}};view.loading=false;
      paint(); delete view.searchSelection; urlState(); root.removeAttribute('aria-busy'); return;
    }
    if (!config.source) {
      page=applyQuery(config.rows || [],config,query);view.loading=false;
      if (destroyed || version !== revision) return;
      query.page=page.page;
      paint('',paging); delete view.searchSelection; urlState(); root.removeAttribute('aria-busy'); return;
    }
    controller=new win.AbortController(); root.setAttribute('aria-busy','true'); urlState();
    // A refetch keeps the rows it has (dimmed under aria-busy); with none to keep, the loader
    // replaces the empty copy or the error rather than letting either stand for the new request.
    const status=root.querySelector('.dt-count');
    if (!page.rows.length && !view.loading) { view.loading=true; paint(); }
    else if (page.rows.length && settled) { root.setAttribute('data-dt-stale',''); if (status) status.textContent=loadingText(config); }
    try {
      const response=await win.fetch(endpoint(),{signal:controller.signal});
      if (!response.ok) throw new Error('Table request failed');
      const result=await response.json();
      if (!Array.isArray(result.rows) || !Number.isSafeInteger(result.total) || result.total < 0 || !integer(result.page,null) || !integer(result.pageSize,null)) throw new Error('Invalid table page');
      const candidate={rows:result.rows,total:result.total,page:result.page,pageSize:result.pageSize};
      // Validate all supplied facet text, including options outside this page.
      candidate.facets=result.facets || {};
      if (destroyed || version !== revision) return;
      page=safePage(candidate,config);view.loading=false;settled=true;
      query.page=page.page;
      paint('',paging); delete view.searchSelection; urlState();
    } catch (error) {
      if (error?.name !== 'AbortError' && !destroyed && version === revision) {
        view.loading=false;
        // Hydration re-checks rows the server already drew for this address: if only that check
        // fails, the rows stand. Any other failure replaces what is shown with the error.
        if (settled || !page.rows.length) paint('Could not load this table.');
      }
    } finally { if (!destroyed && version === revision) { root.removeAttribute('aria-busy'); root.removeAttribute('data-dt-stale'); } }
  }

  function update(event) { analytics(event); void refresh(); }
  function toggleFacet(key,value) {
    const selected = Array.isArray(query.filters?.[key]) ? query.filters[key] : [];
    const next = selected.includes(value) ? selected.filter(v=>v !== value) : [...selected,value];
    query.filters ||= {};
    if (next.length) query.filters[key] = next; else delete query.filters[key];
    query.page = 1; update('table_filter');
  }
  async function download() {
    // A caller can change history without popstate. Audit raw input again before
    // any export request, even when the mounted parsed state has not changed.
    if (win.location.href !== address.href) { captureURL(); void refresh(); return; }
    if (root.getAttribute('aria-busy') === 'true') return;
    if (view.rejected || page.total === 0) return;
    const requested=structuredClone(query), exportRevision=revision;
    const control = root.querySelector('[data-export]'); control.disabled = true;
    exportController?.abort(); exportController = new win.AbortController();
    try {
      if (destroyed || revision !== exportRevision || view.rejected) return;
      if (blockedQuery(config,requested)) { void refresh(); return; }
      const state=cleanQuery(requested,config,page);
      let csv, truncated=false;
      if (config.source) {
        const exported = await readServerCSV(endpoint(true,state),win.fetch.bind(win),exportController.signal);
        csv = exported.csv; truncated = exported.truncated;
      } else if (config.export?.endpoint) {
        // A server CSV for the whole scope carries columns the page leaves out (e.g. return references).
        const url = new URL(config.export.endpoint,win.location.href); url.searchParams.set('format','csv');
        const exported = await readServerCSV(url.href,win.fetch.bind(win),exportController.signal);
        csv = exported.csv; truncated = exported.truncated;
      } else csv = toCSV(filteredRows(config.rows || [],config,state),config);
      if (destroyed || revision !== exportRevision || view.rejected) return;
      const url = win.URL.createObjectURL(new win.Blob([csv],{type:'text/csv;charset=utf-8'}));
      const a = doc.createElement('a'); a.href = url; a.download = config.export?.filename || `${config.id}.csv`;
      doc.body.append(a); a.click(); a.remove(); win.setTimeout(()=>win.URL.revokeObjectURL(url),0); analytics('table_export');
      if (truncated) root.querySelector('.dt-count').textContent='Export limited to 50,000 rows. Narrow the filters to export more.';
    } catch (error) {
      if (!destroyed && error?.name !== 'AbortError') root.querySelector('.dt-count').textContent = 'Could not export this table. Try again.';
    } finally { if (!destroyed) control.disabled = Boolean(view.rejected || page.total === 0); }
  }
  function click(event) {
    const target = event.target.closest('button');
    if (!target || !root.contains(target) || target.disabled) return;
    const data = target.dataset;
    if (own(data,'sort')) {
      const current = query.sort || config.defaultSort;
      query.sort = {key:data.sort, dir:current?.key === data.sort && current.dir === 'asc' ? 'desc' : 'asc'};
      query.page = 1; update('table_sort');
    } else if (own(data,'facet')) toggleFacet(data.facet,data.value);
    else if (own(data,'clear')) { rawRejected=false; delete query.q; delete query.filters; query.page = 1; update('table_filter'); }
    else if (own(data,'remove')) {
      if (data.remove === 'q') delete query.q;
      else if (Array.isArray(query.filters?.[data.remove])) query.filters[data.remove] = query.filters[data.remove].filter(v=>v !== data.value);
      else if (query.filters) delete query.filters[data.remove];
      query.page = 1; update('table_filter');
    } else if (own(data,'page')) { query.page = Number(data.page); void refresh(target); }
    else if (own(data,'densityToggle')) { view.density = view.density === 'compact' ? 'comfortable' : 'compact'; paint(); }
    else if (own(data,'showConstant')) { view.constantsVisible.push(data.showConstant); if (!view.columnsVisible.includes(data.showConstant)) view.columnsVisible.push(data.showConstant); paint(); }
    else if (own(data,'export')) void download();
    else if (own(data,'retry')) { view.loading=!page.rows.length; paint(); void refresh(); }
  }
  function change(event) {
    const target = event.target, data = target.dataset;
    if (own(data,'sortSelect')) {
      const at = target.value.lastIndexOf(':');
      query.sort = {key:target.value.slice(0,at), dir:target.value.slice(at + 1)};
      query.page = 1; update('table_sort');
    } else if (own(data,'facet')) toggleFacet(data.facet,target.value);
    else if (own(data,'range')) {
      query.filters ||= {};
      const range = {...query.filters[data.range]}, n = number(target.value);
      if (n == null) delete range[data.bound]; else range[data.bound] = n;
      if (Object.keys(range).length) query.filters[data.range] = range; else delete query.filters[data.range];
      query.page = 1; update('table_filter');
    } else if (own(data,'column')) {
      const next = target.checked ? [...new Set([...view.columnsVisible,data.column])] : view.columnsVisible.filter(k=>k !== data.column);
      view.constantsVisible = target.checked ? [...new Set([...view.constantsVisible,data.column])] : view.constantsVisible.filter(k=>k !== data.column);
      if (next.length) view.columnsVisible = next;
      paint();
    } else if (own(data,'pageSize')) { query.pageSize = Number(target.value); query.page = 1; void refresh(target); }
  }
  function input(event) {
    if (!own(event.target.dataset,'search')) return;
    query.q = event.target.value.trim(); query.page = 1;
    clearTimeout(timer); timer = win.setTimeout(()=>update('table_filter'),200);
  }
  function submit(event) { if (event.target.matches('form[role="search"]')) { event.preventDefault(); update('table_filter'); } }
  function keydown(event) {
    if (event.key !== 'Escape') return;
    const detail=event.target.closest('details[open]');
    if (!detail || !root.contains(detail)) return;
    detail.open=false; detail.querySelector(':scope > summary').focus(); event.preventDefault();
  }
  function popstate() { captureURL(); void refresh(); }
  root.addEventListener('click',click); root.addEventListener('change',change); root.addEventListener('input',input); root.addEventListener('submit',submit); root.addEventListener('keydown',keydown);
  root.addEventListener('toggle', toggleActions, true);
  win.addEventListener('popstate',popstate);
  narrow?.addEventListener?.('change',syncSortTabs);
  syncSortTabs();
  captureURL();
  void refresh();
  return {destroy() {
    peers.delete(address);
    destroyed = true; revision++; clearTimeout(timer); controller?.abort(); exportController?.abort();
    root.removeAttribute('aria-busy'); root.removeAttribute('data-dt-stale');
    for (const [event,listener] of [['click',click],['change',change],['input',input],['submit',submit],['keydown',keydown]]) root.removeEventListener(event,listener);
    root.removeEventListener('toggle', toggleActions, true);
    closeActions();
    win.removeEventListener('popstate',popstate);
    narrow?.removeEventListener?.('change',syncSortTabs);
    setRobots(doc,root,false);
  }};
}
