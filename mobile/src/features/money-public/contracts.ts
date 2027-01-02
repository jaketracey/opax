import { formatDate } from '../../design/format';

export const panelNote =
  'The estimate covers travel across the panel. The notice does not break down the amount by airline.';
export const agencyAbn = (abn?: string | null) =>
  abn?.replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4') ?? '';
export const abnLabel = (abn?: string | null) =>
  abn ? `ABN ${agencyAbn(abn)}` : '';
export function searchedAbn(query: string) {
  const digits = query
    .trim()
    .replace(/^ABN\s*:?\s*/i, '')
    .replace(/[\s-]/g, '');
  return /^\d{11}$/.test(digits) ? digits : '';
}

/** Agency files often carry an order reference in the title field. */
export const contractReference = (title: string) =>
  !/\s/.test(title) && /\d/.test(title);

export function contractTerm(contract: { start: string; end: string }) {
  const start = formatDate(contract.start, 'short');
  const end = formatDate(contract.end, 'short');
  if (start && end) return `${start} to ${end}`;
  if (start) return `Starts ${start}`;
  return end ? `Ends ${end}` : '';
}

export function contractRow(contract: {
  id: string;
  title: string;
  start: string;
  end: string;
}) {
  const title =
    contract.title && !contractReference(contract.title) ? contract.title : '';
  return {
    name: title || contract.id,
    detail: [title && contract.id, contractTerm(contract)]
      .filter(Boolean)
      .join(' · '),
  };
}

/** A register search is useful when no direct notice URL was published. */
export function contractSource(contract: {
  id: string;
  sourceKind: 'record' | 'register';
  url?: string | null;
}) {
  const { id, url, sourceKind } = contract;
  if (
    sourceKind === 'record' &&
    url &&
    /^https:\/\/(?:www\.)?tenders\.gov\.au\/cn\/show\/[^/?#]+/i.test(url)
  ) {
    return { label: `AusTender notice ${id}`, url };
  }
  if (/^CN\d+(?:-[A-Z0-9]+)?$/.test(id)) {
    return {
      label: `Search AusTender for ${id}`,
      url: `https://www.tenders.gov.au/Search/KeywordSearch?keyword=${id}`,
    };
  }
  return { label: 'AusTender register', url: 'https://www.tenders.gov.au/' };
}
