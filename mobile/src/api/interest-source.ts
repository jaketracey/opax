import type { InterestDetail } from './catalog-decoders';

type Entry = InterestDetail['buckets'][string]['items'][number];

/** Source pages are one-based. Keep any publisher query in the address. */
export function interestSource(register: InterestDetail, row: Entry) {
  const url = row.url || register.source_url;
  return row.page && row.page > 0
    ? `${url.split('#')[0]}#page=${row.page}`
    : url;
}

// A register without a canonical profile can point straight to this public
// document. Match the citation as well so another result cannot redirect a tap.
export function directRegister(row: {
  kind?: unknown;
  href?: unknown;
  url?: unknown;
}) {
  return row.kind === 'interest' &&
    typeof row.href === 'string' &&
    row.href === row.url &&
    /^https:\/\/documents\.parliament\.qld\.gov\.au\/Assembly\/Procedures\/MembersRegister\.pdf(?:#page=[1-9]\d*)?$/.test(
      row.href,
    )
    ? row.href
    : undefined;
}
