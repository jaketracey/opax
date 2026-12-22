// The sitting hub and search catalogue must publish the same periods.
export async function sittingCalendar(readConfig) {
  const calendars = await Promise.all([2026, 2027].map(year => readConfig(`sitting-${year}.json`)));
  return {
    updated: calendars.map(c => c.updated).sort().at(-1),
    sources: calendars.flatMap(c => c.sources.map(s => ({...s, year: c.year}))),
    periods: calendars.flatMap(c => c.periods),
  };
}
