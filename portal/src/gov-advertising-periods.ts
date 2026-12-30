/**
 * The 2017–18 HTML report uses paragraph labels for two durations and puts
 * footnotes after tables containing nested paragraphs. Rechecked the publisher
 * on 30 December 2026 Melbourne time. All 102 table and campaign heading hashes
 * matched the approved October snapshot. Only periods and notes are amended.
 * Retire these readings on the next reviewed source refresh.
 */
interface CampaignSource {
  table_id?: string; table_sha256?: string; source_url: string; sha256?: string; snapshot?: string
  campaign_period?: string; period_note?: string; record_kind?: string
}
interface PeriodEvidence {
  period_warning?: string
  period_source_snapshot?: string
  period_source_sha256?: string
}

const corrections: Record<string, { hash: string; before: string; period?: string; note?: string }> = {
  'vic-395b3455de08c74c:t1': {
    hash: '1fbbf4ffc6b18828b4fa78feacaef0ecb8de9768863574d3f621726638293504', before: 'June 2017 – January 2018*',
    note: '* Campaign spanned the 2016–17 and 2017–18 financial years.',
  },
  'vic-395b3455de08c74c:t5': {
    hash: '8068f9e3c03c0bf87762ff86fb97b91ad637bf8facf576ced0139ad9907c7271', before: 'January – March 2017*',
    note: '* Bendigo Kangan Institute’s annual report covers the 2017 calendar year.',
  },
  'vic-395b3455de08c74c:t8': {
    hash: 'fa68c934c0fa6ad3200a2c93694166513e3bbfa845bf7ce2ecd245502fb83d81', before: 'October 2016 – February 2017*',
    note: '* Box Hill Institute’s annual report covers the 2017 calendar year.',
  },
  'vic-395b3455de08c74c:t9': {
    hash: '17a4c1a4f7c2e7d8415200e812c9a4e16616229bbbfe14dcc35a7dec89617139', before: 'Not supplied in annual report*',
    note: '* Chisholm Institute’s annual report covers the 2017 calendar year.',
  },
  'vic-395b3455de08c74c:t17': {
    hash: 'e7053f7f727cf200c574e0c007ef8553661f19bb90a67c391c1f4fbb921ee971', before: '1 July – 30 September 2017',
    period: '20 July – 30 November 2017',
  },
  'vic-395b3455de08c74c:t45': {
    hash: '3c53edc5eaee87ed12d731284a18d1b48d8d6afb98291afd364f519c18d83184', before: '20 May – 24 June 2018',
    period: '17 June – 29 July 2018',
  },
  'vic-395b3455de08c74c:t48': {
    hash: '1379e1ddd4f3d7a771cb3d88769dfedf5cafa6d81c8629a870347d21d3597d7d', before: '6 November – 31 December 2017*',
    note: '* Federation Training’s annual report covers the 2017 calendar year',
  },
  'vic-395b3455de08c74c:t49': {
    hash: '6383b759a5d68c93e83599baaa7742cbc0b7fa7f309fdaf3dec10387a0484bf4', before: '1 January – 28 February 2017*',
    note: '* GOTAFE’s annual report covers the 2017 calendar year.',
  },
  'vic-395b3455de08c74c:t50': {
    hash: 'c12416cd688db9f2e30b046ad619bdb372ce4446e9aee3c91262878dd6916f31', before: 'March – July 2017*',
    note: '*Holmesglen Institute’s annual report covers the 2017 calendar year.',
  },
  'vic-395b3455de08c74c:t54': {
    hash: 'a16ade48e8f6106e6e6d61e0802a4cd923272d1b4993e509bf8c68faa52d5fd4', before: '1 January – 28 February 2017',
    note: '*Melbourne Polytechnic’s annual report covers the 2017 calendar year.',
  },
  'vic-395b3455de08c74c:t58': {
    hash: '004b49896875cf551e3a85f9b63f6b06f0e6a7d9ebf528f7e5d796df736ec7d4', before: 'June – October 2017*',
    note: '* Campaign spanned the 2016–17 and 2017–18 financial years.',
  },
  'vic-395b3455de08c74c:t64': {
    hash: '02c90aa67f65e803e2c843b30ca482ba5e57f1e5d3e8a7afc9ad3c41e4429cc4', before: '9 June – 7 October 2018*',
    note: '* Campaign spanned the 2017–18 and 2018–19 financial years.',
  },
}

export function correctedCampaign<T extends CampaignSource>(row: T): T & PeriodEvidence {
  // Two 2018–19 exhibits cite a year that predates their start.
  // A third table immediately follows an empty Duration heading. Keep these
  // checks separate from the publisher's own dates and footnotes.
  if (row.record_kind === 'campaign cost') {
    if (row.table_id === 'vic-cb4208a9f633451e:t15' && row.campaign_period === '' &&
        row.table_sha256 === '1c899a9e020e07a8ca6f30a5b025bb42791b03b8a7990ee47a43d51e9b1114fc' &&
        row.sha256 === 'f1677e9fef87d58e4205028c90d7f88d8534a88ffab0421d9c29a514d6d07dbf')
      return { ...row, period_warning: 'The report leaves the duration blank.' }
    if (row.sha256 === 'c856f29ef99c89f5b5f33ea847273a30c7f71c9230a68badef3ef8a10c6cad48' &&
        row.period_note === '* Campaign spanned the 2017–18 and 2018–19 financial years.' &&
        ((row.table_id === 'vic-5a65d4808e4453a0:t4' &&
          row.table_sha256 === '98d5f8e483754dfaf2ffc054e1d62206137a92ed5b89137042ce5e7a96415f37' &&
          row.campaign_period === 'March 2019 - ongoing*') ||
         (row.table_id === 'vic-5a65d4808e4453a0:t8' &&
          row.table_sha256 === '1fd8fa913c7fc1dc48bfa3597ce54e166acbf8f886027ce938cdc86b52571845' &&
          row.campaign_period === '24 May 2019 – 13 October 2019*')))
      return { ...row, period_warning: '2017–18 ended before the listed start date.' }
  }
  if (row.record_kind !== 'campaign cost' || !row.table_id ||
      row.source_url !== 'https://www.vic.gov.au/victorian-government-advertising-report--2017-18-campaign-activity-summary' ||
      row.snapshot !== '2026-10-18T21:20:12.860292+00:00' ||
      row.sha256 !== 'c6aa000fcd3922e0b6f9613e3847a4d96ca0dc3a1ea4569e5871ed0f3dfd8454') return row
  const correction = corrections[row.table_id]
  if (!correction || row.table_sha256 !== correction.hash ||
      row.campaign_period !== correction.before || row.period_note !== '') return row
  return {
    ...row,
    campaign_period: correction.period ?? row.campaign_period,
    period_note: correction.note ?? row.period_note,
    period_source_snapshot: '2026-12-29T23:22:21.126576+00:00',
    period_source_sha256: 'eb571312f235e65653516c6ae3a3a6939fd802cb12303dd3b36ddc53159bbbc0',
  }
}
