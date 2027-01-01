/** The record's Markdown, shared by the SPA and crawlable answers.
 * Deliberately bounded: source HTML is always text; only http(s) links live. */
const NOTE_BASE = 'https://theyvoteforyou.org.au';
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function billNoteRepair(text) {
  return String(text || '').replace(/\r\n?/g, '\n')
    .replace(/([*_]{1,3})(\[[^\]]+\]\([^)\s]+\))\1/g, '$2')
    .replace(/\[[^\]\n]+\]\([^\n]*?\)(?=\s|[.,;:]|$)|([^\s(\]*_])\(/g, (match, before) => before ? before + ' (' : match)
    .replace(/[ \t]+([.,;:])/g, '$1')
    .replace(/[ \t]+\)/g, ')')
    .replace(/[ \t]+/g, ' ').trim();
}
export function billStripTitle(text, bill) {
  let out = String(text || '').trim();
  for (const t of [bill?.title, bill?.short_title]) {
    const title = String(t || '').trim();
    if (title && out.toLowerCase().startsWith(title.toLowerCase())) {
      out = out.slice(title.length).replace(/^\s*[-–—:]\s*/, '').trim();
    }
  }
  return out;
}
export function billStripStage(text, stage) {
  const s = String(stage || '').trim(), out = String(text || '').trim();
  if (!s || !out.toLowerCase().startsWith(s.toLowerCase())) return out;
  return out.slice(s.length).replace(/^\s*[-–—:]\s*/, '').trim() || out;
}

/** Some TVFY exports already collapsed the block boundaries. Recover only
 * explicit markers after sentence/colon boundaries, never ordinary a > b.
 * Their flattened question-heading ends at its question mark. */
function blockLines(text) {
  return String(text || '').replace(/\r\n?/g, '\n')
    .replace(/([.!?)][*_]?)[ \t]+(#{1,3}[ \t]+)/g, '$1\n\n$2')
    .replace(/(^#{1,3}[ \t]+[^\n>]+?)[ \t]+(?=>[ \t])/gm, '$1\n\n')
    .replace(/(^#{1,3}[ \t]+[^\n?]+\?)[ \t]+(?=\S)/gm, '$1\n\n')
    .replace(/:[ \t]+>[ \t]+/g, ':\n\n> ')
    .replace(/^[ \t]*>[^\n]*$/gm, line => line.replace(/[ \t]+>[ \t]+>[ \t]+/g, '\n>\n> '));
}

// Tokenise before escaping, so generated HTML can never be reparsed as source.
function inline(text, links = true, depth = 0) {
  if (depth > 8) return escape(text);
  const tokens = /\\\*|\[([^\]\n]+)\]\(([^\s()]+(?:\([^\s()]*\)[^\s()]*)*)(?:[ \t]+"[^"\n]*")?\)|\*\*(\S(?:[^*\n]*?\S)?)\*\*|\*([^\s\\]|\S[^*\n]*?[^\s\\])\*|\b_(\S(?:[^_\n]*?\S)?)_\b/g;
  let out = '', last = 0;
  for (const m of text.matchAll(tokens)) {
    out += escape(text.slice(last, m.index));
    // A backslash before a statutory defined term escapes a literal asterisk.
    if (m[0] === '\\*') {
      out += '*';
    } else if (m[1] !== undefined) {
      let href = null;
      try {
        const value = /^\/(?!\/)/.test(m[2]) ? NOTE_BASE + m[2] : m[2];
        if (/^https?:\/\//i.test(value) && !/[\u0000-\u0020\u007f]/.test(value)) {
          const url = new URL(value);
          if (/^https?:$/.test(url.protocol)) href = url.href;
        }
      } catch { /* invalid destinations keep their label */ }
      const label = inline(m[1], false, depth + 1);
      out += links && href ? `<a href="${escape(href)}" rel="noopener" target="_blank">${label}&nbsp;↗︎</a>` : label;
    } else {
      const bold = m[3] !== undefined;
      out += `<${bold ? 'strong' : 'em'}>${inline(m[3] ?? m[4] ?? m[5], links, depth + 1)}</${bold ? 'strong' : 'em'}>`;
    }
    last = m.index + m[0].length;
  }
  return out + escape(text.slice(last));
}

export function divisionPlain(text) {
  return blockLines(text)
    .replace(/\[([^\]]+)\]\(([^\s()]+(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/^\s*(?:#{1,3}\s+|>\s?|[-*]\s+|\d+[.)]\s+)/gm, '')
    .split('\\*').map(part => part.replace(/[*_]{1,3}(?=\S)([^*_]*?[^*_\s])[*_]{1,3}/g, '$1')).join('*')
    .replace(/\s+/g, ' ').trim();
}

// votes_ingest.read_legacy caps TVFY summaries at 2,000 Unicode code points.
// Some originals are exactly that length. Explain the limit without claiming
// there is more, and measure the source before stripping a bill title or stage.
function atDivisionLimit(division) {
  const href = division.source_url || division.url;
  const text = division.question;
  return typeof text === 'string' && text.length >= 2000 && [...text].length === 2000 &&
    /^https:\/\/theyvoteforyou\.org\.au\/divisions\/(?:senate|representatives)\/\d{4}-\d{2}-\d{2}(?:\/\d+)?$/.test(href);
}
const limitNotice = 'OPAX shows up to 2,000 characters.';
export function divisionLimitHTML(division) {
  if (!atDivisionLimit(division)) return '';
  const href = division.source_url || division.url;
  return '<aside class="fineprint">' + limitNotice + ' ' +
    '<a href="' + escape(href) + '" rel="noopener noreferrer" target="_blank">Read the source on They Vote For You&nbsp;↗︎</a></aside>';
}

// Older federal keys end in database IDs. Use the source's division number
// instead. State keys carry OPAX's own sequence within a chamber and day.
function divisionReference(d) {
  const federal = /^https:\/\/theyvoteforyou\.org\.au\/divisions\/(senate|representatives)\/(\d{4}-\d{2}-\d{2})\/(\d+)$/.exec(d.source_url || d.url)
    || /^federal-(senate|representatives)-oa-(\d{4}-\d{2}-\d{2})-(\d+)$/.exec(d.key);
  if (federal && (!d.jurisdiction || d.jurisdiction === 'federal') && federal[1] === d.house && federal[2] === d.date) return 'Division ' + federal[3];
  const state = /^(vic|nsw|qld)-(la|lc)-(\d{4}-\d{2}-\d{2})-(\d+)$/.exec(d.key);
  if (state && state[1] === d.jurisdiction && state[1] + '_' + state[2] === d.house && state[3] === d.date) return 'OPAX division ' + state[4];
  return '';
}

/** The detail page links to the original beside the tally. Keep limitations
 * there too, before a long extract or roll, in both versions of the page. */
export function divisionReading(d, title) {
  const question = String(d.question || '').trim();
  const name = String(d.name || '').trim();
  // export_division_pages falls back to the name. Some state motions are
  // themselves the title, so keep explicit questions as questions.
  const titleOnly = !question || (question === name && !/^(?:That|The question|Question)\b/i.test(question));
  const notes = [];
  // The exporter verifies a dated source link and matching named votes
  // before setting duplicate_of. Keep the publisher's own summary below.
  const original = d._meta?.duplicate_of;
  const federalKey = /^federal-(senate|representatives)-[1-9]\d*$/;
  if (typeof original === 'string' && original !== d.key && d.jurisdiction === 'federal' &&
      d.house && federalKey.exec(original)?.[1] === d.house && federalKey.exec(d.key)?.[1] === d.house) {
    notes.push('OPAX excludes this duplicate from member totals. <a href="/doc/division-' + original + '">View the counted division</a>.');
  }
  if (titleOnly) notes.push('This record has no separate wording for the question put.');
  if (atDivisionLimit(d)) notes.push(limitNotice);
  if (d._meta?.member_coverage === 'partial') notes.push('The member list is partial.');
  if (d._meta?.refresh_retained) {
    const reason = d._meta.refresh_retained_reason;
    notes.push(reason === 'named-member-count-regression'
      ? 'OPAX kept the earlier record because a later update listed fewer names.'
      : reason === 'source-facts-changed'
        ? 'OPAX kept the earlier record because source details changed.'
        : 'OPAX kept the earlier record after a later update.');
  }
  const text = question || name;
  const notice = notes.length ? '<aside class="fineprint">' + notes.join(' ') + '</aside>' : '';
  const summary = !titleOnly && /^https:\/\/theyvoteforyou\.org\.au\/divisions\//.test(d.source_url || d.url);
  return {
    reference: divisionReference(d), summary,
    heading: titleOnly ? 'Division details' : summary ? 'Summary from They Vote For You' : 'Question',
    html: notice + (titleOnly && text.replace(/\s+/g, ' ') === title ? '' : renderDivisionMarkdown(text)),
  };
}

export function renderDivisionMarkdown(text, depth = 0) {
  if (depth > 8) return `<p>${escape(text)}</p>`;
  const lines = blockLines(billNoteRepair(text)).split('\n');
  const list = line => /^\s*(?:([-*])\s+|(\d+)[.)]\s+)(.*)$/.exec(line);
  const block = line => /^\s*(?:#{1,3}\s+|>\s?)/.test(line) || list(line);
  let out = '', i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue; }
    const heading = /^\s*#{1,3}\s+(.+)$/.exec(lines[i]);
    if (heading) { out += `<p class="division-markdown-heading"><strong>${inline(heading[1])}</strong></p>`; i++; continue; }
    if (/^\s*>/.test(lines[i])) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>[ \t]?/, ''));
      out += `<blockquote>${renderDivisionMarkdown(quote.join('\n'), depth + 1)}</blockquote>`;
      continue;
    }
    const item = list(lines[i]);
    if (item) {
      const tag = item[2] ? 'ol' : 'ul';
      out += `<${tag}${item[2] && Number(item[2]) !== 1 ? ` start="${Number(item[2])}"` : ''}>`;
      while (i < lines.length) {
        const next = list(lines[i]);
        if (!next || (next[2] ? 'ol' : 'ul') !== tag) break;
        i++; const body = [next[3]];
        while (i < lines.length && lines[i].trim() && !block(lines[i])) body.push(lines[i++]);
        out += `<li>${body.map(line => inline(line)).join('<br>')}</li>`;
      }
      out += `</${tag}>`; continue;
    }
    const para = [lines[i++]];
    while (i < lines.length && lines[i].trim() && !block(lines[i])) para.push(lines[i++]);
    out += `<p>${para.map(line => inline(line)).join('<br>')}</p>`;
  }
  return out;
}
