// The release build and interactive directory must page through the same
// sources. Keep the commission-specific figures and source-only rows intact.
import { hasPartyReceipts, notListedLine } from "./donor-disclosure.js?v=2fc9bfa365";

export function receiptDirectoryRows(files, donorViewIndex, normName) {
  const donors = new Map();
  const colours = new Map();
  for (const [jur, data] of files) {
    const byId = new Map(data.nodes.map((n) => [n.id, n]));
    for (const n of data.nodes) {
      if (n.kind === "party") { if (n.colour && !colours.has(n.label)) colours.set(n.label, n.colour); continue; }
      if (n.kind !== "donor") continue;
      const k = normName(n.label) || String(n.label).toLowerCase();
      if (!donors.has(k)) {
        donors.set(k, { label: n.label, disclosure:n, labels: new Set(), industry: n.industry, group: n.group, money: {},
          parties: new Map(), first: n.firstYear || 9999, last: n.lastYear || 0 });
      }
      const d = donors.get(k);
      d.labels.add(n.label);
      if (jur === "federal") { d.label = n.label; d.industry = n.industry; d.group = n.group; }
      // A donor only its own return declares (or one listed only as public funding) has no
      // each-gift-once figure: a labelled line, never $0.
      if (!hasPartyReceipts(n)) { d.declaredOnly = notListedLine(n); continue; }
      d.money[jur] = { total: n.total || 0, count: n.count || 0, first: n.firstYear, last: n.lastYear };
      d.first = Math.min(d.first, n.firstYear || 9999);
      d.last = Math.max(d.last, n.lastYear || 0);
    }
    for (const e of data.edges || []) {
      const n = byId.get(e.source);
      const d = n && donors.get(normName(n.label) || String(n.label).toLowerCase());
      if (!d) continue;
      const party = String(e.target).replace(/^party:/, "");
      d.parties.set(party, (d.parties.get(party) || 0) + (e.total || 0));
    }
  }
  for(const n of new Set(donorViewIndex.values())){
    if(!n.id)continue;
    const k=normName(n.label) || String(n.label).toLowerCase();
    // A map donor's index entry carries no figure (its graph has it): never a $0 row if that graph failed to load.
    if(n.kind!=='reference' && !(Number(n.total) > 0))continue;
    const jur=n.jurisdiction || 'federal';
    const figure={total:n.total || 0,count:n.count || 0,first:n.firstYear,last:n.lastYear};
    const existing=donors.get(k);
    if(existing){
      for(const label of [n.label,...n.aliases || [],...n.lookup_names || []])existing.labels.add(label);
      // A row from another commission must not hide this figure. Its own
      // commission's map or first retained figure stays authoritative.
      if(n.kind==='reference' || existing.money[jur])continue;
      existing.money[jur]=figure;
      existing.referenceOnly=false;
      existing.first=Math.min(existing.first,n.firstYear || 9999);
      existing.last=Math.max(existing.last,n.lastYear || 0);
      if(jur==='federal'){
        existing.label=n.label;
        existing.industry=n.industry || existing.industry;
        existing.group=n.group || existing.group;
        existing.recordMeasure=!n.by_type;
      }
      continue;
    }
    const money=n.kind==='reference' ? {} : {[jur]:figure};
    // Retained federal figures without typed cells use source-record totals;
    // their rows say so (recordMeasure).
    donors.set(k,{label:n.label,labels:new Set([n.label,...n.aliases || [],...n.lookup_names || []]),industry:n.industry || 'other',group:'other',money,parties:new Map(),first:n.firstYear || 9999,last:n.lastYear || 0,referenceOnly:n.kind==='reference',
      recordMeasure:n.kind!=='reference' && !n.by_type && (n.jurisdiction || 'federal')==='federal'});
  }
  const items = [...donors.values()];
  for (const d of items) {
    d._sortName = d.label.toLowerCase();
    d._partyList = [...d.parties.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
    // Headline: the AEC figure where there is one; else the largest state file.
    const jurs = Object.keys(d.money);
    d._total = d.money.federal ? d.money.federal.total : Math.max(0, ...jurs.map((j) => d.money[j].total));
    d._count = d.money.federal ? d.money.federal.count : Math.max(0, ...jurs.map((j) => d.money[j].count));
  }
  return { items, colours };
}
