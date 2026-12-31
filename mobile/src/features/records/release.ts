// The archived issuer may be an office, one of several ministers or a
// title-derived attribution. A person quoted in the body is not its author.
export function isRelease(slug: string, kind?: string) {
  return kind === 'press_release' || /^(?:doc-)?press-/.test(slug);
}

const publishers = new Map([
  ['statements.qld.gov.au', 'Queensland Government'],
  ['www.premier.vic.gov.au', 'Premier of Victoria'],
  ['www.nsw.gov.au', 'NSW Government'],
  ['pmtranscripts.pmc.gov.au', 'PM Transcripts'],
  ['ministers.treasury.gov.au', 'Australian Treasury'],
]);

export function releasePublisher(url: string | null): string | undefined {
  try {
    if (!url) return undefined;
    const original = new URL(url);
    if (
      original.protocol === 'https:' &&
      !original.username &&
      !original.password
    )
      return publishers.get(original.host);
  } catch {
    // A missing or unreadable URL still leaves the archived record available.
  }
  return undefined;
}
