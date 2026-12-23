import {grantRows, supplierRows, contractRows, topicRows, rowsHTML} from './record-core-content.js';

/** Adopt the server table as the interactive list. No second list is mounted. */
export function hydrateRecordCore(kind, data, {jurisdiction = 'federal', slug, recipientIds} = {}) {
  const core = document.querySelector('#prerender[data-record-core]');
  const kinds = kind === 'agency' ? ['agency-suppliers','agency-contracts'] : [kind];
  const sections = kinds.map(name=>core?.querySelector(`[data-record-list="${name}"]`));
  if (sections.some(section=>!section || section.dataset.recordId !== String(slug || data.id))) return false;
  for (const section of sections) {
    if (section.dataset.hydrated) continue;
    const type = section.dataset.recordList;
    const input = section.querySelector('input'), sort = section.querySelector('select');
    const previous = section.querySelector('[data-record-previous]'), next = section.querySelector('[data-record-next]');
    const status = section.querySelector('[role="status"]');
    const source = type === 'agency-suppliers' ? data.suppliers
      : type === 'agency-contracts' ? data.contracts.filter(c=>!((!c.start_date || !/^\d{4}-\d{2}-\d{2}/.test(c.start_date) || Number(c.start_date.slice(0,4))<=1900) && !(Number(c.amount)>0)))
      : type === 'topic' ? data.results.filter(s=>s.slug) : data.grants || [];
    // The server has already rendered the first page. Build search text only
    // if the reader searches, indexed against the original (unsorted) rows.
    let page = 0, searchText, rows;
    const matches = () => {
      const q = input.value.trim().toLowerCase();
      let results = source;
      if (q) {
        searchText ??= source.map(row=>Object.values(row).filter(v=>typeof v === 'string').join(' ').toLowerCase());
        results = source.filter((_,i)=>searchText[i].includes(q));
      }
      if (type === 'agency-suppliers') {
        const names = new Intl.Collator('en-AU',{sensitivity:'base',numeric:true});
        const name = (a,b)=>names.compare(a.name,b.name) || a.id.localeCompare(b.id);
        const value = sort.value;
        return [...results].sort((a,b)=>(value === 'value_asc' ? a.total-b.total : value === 'count_desc' ? b.count-a.count : value === 'count_asc' ? a.count-b.count : value === 'name_desc' ? -name(a,b) : value === 'name_asc' ? name(a,b) : b.total-a.total) || name(a,b));
      } else if (type === 'topic' && sort.value === 'oldest') return [...results].sort((a,b)=>(a.date || '9999').localeCompare(b.date || '9999'));
      return results;
    };
    function controls(rows) {
      previous.disabled = page === 0;
      next.disabled = (page+1)*20 >= rows.length;
    }
    function paint() {
      rows ??= matches();
      const visible = rows.slice(page*20,page*20+20);
      const cells = type === 'agency-suppliers' ? supplierRows(visible) : type === 'agency-contracts' ? contractRows(visible) : type === 'topic' ? topicRows(visible) : grantRows(visible,data,jurisdiction,type === 'program',recipientIds);
      section.querySelector('tbody').innerHTML = rowsHTML(cells);
      status.textContent = `Showing ${rows.length ? `${page*20+1}–${Math.min((page+1)*20,rows.length)}` : '0'} of ${rows.length} listed records`;
      controls(rows);
    }
    function refresh() {
      page = 0;
      rows = undefined;
      paint();
    }
    input.disabled = false;
    if (sort) { sort.disabled = false; sort.addEventListener('change',refresh); }
    input.addEventListener('input',refresh);
    previous.addEventListener('click',()=>{page--;paint();});
    next.addEventListener('click',()=>{page++;paint();});
    if (input.value.trim() || sort?.selectedIndex > 0) refresh();
    else controls(source);
    section.dataset.hydrated = 'true';
  }
  core.dataset.recordHydrated = kind;
  return true;
}
