import {industryName, fy} from '../public/money-scope.js'
import {ASK_EVIDENCE_RULES} from './ask-writing-rules'
import {federalPartyMoneyAnswer,federalPartyMoneyResponse} from './ask-money-routing'
import { setAppStoreProvider, withAppBanner } from './app-banner'
import {CONTRACTS_COVERAGE,contractsHubHTML} from '../public/contracts-table.js'
import {suppliersTableHTML} from '../public/suppliers-table.js'
import {partyMoneyResponse} from './party-money-table'
import {interestAssetResponse,interestRegisterResponse} from './interest-register'
import {loadDonorIndex,loadDonorRecordsIndex,donorRecordsForName} from './donor-index'
import {campaignerReturnsHTML,donorRecordsHTML,type CampaignerYear} from './subject-figures'
import {offMapDonorNote,donorDisclosure,donorLabelHTML,receiptTypeLine,hasPartyReceipts,publicFundingOnly,PUBLIC_FUNDING_ONLY,type DonorDisclosureRecord} from '../public/donor-disclosure.js'
import sourceIdentity from '../../parli/ingest/user-agent.json'
import { SA_EXCERPT_LABEL, isSaHansard, saFullText, saOfficialUrl } from '../public/sa-hansard.js'
import { saPublicResponse, saEventPayload } from './sa-hansard'
import { saEvidenceText, saEvidenceRecord, saGenerationResponse, saConversationInput } from './sa-evidence'
import { withoutSaLabel } from './ask-attribution'
import { identityAnswer, identityResponse } from './ask-identity'
import { repairQuotes } from './research-evidence'
import {ServerTiming, timed, timedSync, withTiming} from './server-timing'
import { divisionPlain } from '../public/division-markdown.js'
import { votedAgainstParty } from '../public/division-against-party.js'
import { chamberLabel, PARTY_MAP, machineNoticeHTML } from '../public/party-page.js'
import {partySpeechLabel, partyMembers, partyBills, partyDisplayName, isIndependent, INDEPENDENTS_DESCRIPTION, PARTY_MEMBER_SCOPE, PARTY_NO_MEMBERS, readPartyPages, resolvePartyPage, dayMonthYear, partyHistory, recordedAsText, type PartyPage, type PartyBill} from '../public/party-page.js'
import {guardTableURL, divisionTableConfig, voteTableConfig, billDivisionGroups, PROCEDURAL_TITLES_PATH} from '../public/vote-tables.js'
import { tableApi } from './table-api'
import { pageCacheKey, pageForStorage, pageFromStorage } from './page-cache'
import { runSocialPublication, socialStatus, socialEngagement, publicationCopy, previewPublication, operatorRunDates, todayRedirect, CHANNELS, type Channel } from './social-publication'
import { positionEvidence, positionProposalQuote, positionEligibilityQuotes, positionCostQuote, isPositionEligibilityQuestion, isPositionCostQuestion, isPositionDetailQuestion, positionPointSupported, normalizePositionDraft } from './position-evidence'
import { fundingResearchFollowUp, rankedMoneyAnswer } from './ask-money'
import { paidAnswer, mentionsPay, mentionsOfficePay } from './ask-pay'
import { payRecordPage } from './pay-record'
import { agencyHeadRanking, remunerationFollowupPassages } from './ask-remuneration'
import { rewriteFollowUp, clarifyPayload, REWRITE_SYSTEM, type FollowUpRewrite } from './ask-rewrite'
import { buildPersonOverview, isPersonOverviewCandidate, isPersonOverviewIntent, isPersonRecentCandidate, isPersonRecentIntent, OVERVIEW_INSTRUCTIONS, OVERVIEW_CAPS, OVERVIEW_RETRIEVAL_MS, OVERVIEW_FIRST_ANSWER_MS, OVERVIEW_VERIFICATION_MS, type OverviewPack, type OverviewSpeech, type PersonContext } from './ask-person-overview'
import { researchModelOverride, researchModelKey } from './research-model'
import { AskDeadline, AskPackCache } from './ask-deadline'
import { personFollowups } from '../public/ask-person.js'
import { firstSpeechTurn } from './position-evidence'
import { slugIndex, personIndex } from './person-slug'
import { missingEntitySlug } from './crawl-hygiene'
import { normalizePassage, passageWindow } from './passage-text'
import { instrumentPage, instrumentReader } from './instruments'
import { budgetPage, budgetReader } from './budget'
import { auditPage, auditReader } from './audit'
import { explainerPage, explainerPages } from './explainers'
import { officialReportsPage } from './official-reports'
import { REPORT_COLLECTIONS, reportRoot, type ReportIndex } from '../public/official-reports-model.js'
import type { ReportType } from './report-records'
import { matchedGiftGuide } from '../public/donor-annual.js'
import { divisionSittingPath, federalSpeechSource, victorianSpeechSource, speechComparison } from '../public/next-steps.js'
import { reviewedVicProof } from './vic-hansard-sources'
import { reviewedProof } from './hansard-proof'
import { readReport, reportPreview, renderReport, reportApiBody, reportTranscriptPage } from './report-records'
import { vicGiftsPage, vicGiftsReader, vicGiftsPersonBlock, vicGiftsResponse } from './vic-gifts'
import { stateBillsPage, stateBillsReader } from './state-bills'
import { governmentFinancePage, governmentFinanceReader } from './government-finance'
import { govAdvertisingPage, govAdvertisingReader, govAdvertisingReady } from './gov-advertising'
import { taxExpendituresPage, taxExpendituresReader, taxExpendituresReady } from './tax-expenditures'
import {parseQuery,serializeQuery,type Page} from '../public/datatable.js'
import {partyMoneyData,partyTableScope,partyMoneyTableConfig,partyReturnFigures,partyReturnScopeLabel,receiptFigures,registerTableHTML} from '../public/register-tables.js'
import {grantsHTML} from './grants-table'
import {saGrantsPage,saGrantsReader} from './sa-grants'
import {actInvoicesPage} from './act-invoices'
import {stateContractsPage} from './state-contracts'
import {agreementStart, qldSource, selectedExpenditure} from '../public/grant-expenditure.js'
import {GRANTS_COVERAGE} from '../public/grants-table.js'
import {resolveProgram, programKey, type GrantProgram} from '../public/facts/grant-programs.js'
import {grantCoreBody, recipientMetaLine, agencyCoreBody, firstAgencySuppliers, topicCoreBody, topicSummary, type GrantDetail, type AgencyDetail, type TopicCounts, type TopicSpeech} from './seo-record-content'
import sponsorParties from '../public/facts/sponsor-parties.json' with {type:'json'}
import { hubPage } from './hubs'
import { estimatesPage, readEstimatesRecord, type EstimatesCommittee, type EstimatesRecord, type EstimatesRound, type EstimatesRounds } from './estimates'
import { sydneyDay } from '../public/hubs-data.js'
import { askHearing } from './hearing-ask'
import { hearingCitation } from './hearing-citation'
import { estimatesVideoPage, readHearing } from './estimates-video'
import { senateVideoPage } from './video-archive'
import { VIC_DECLARATIONS, declarationFor, declarationText, declarationBody, electorateTitle, vicExpiredPhrase, vicMembersAtExpiry, vicSeatEnded, vicSeatVacantAtExpiry, vicVacantSentence } from '../public/vic-term.js'
import { vicEndedSeat } from './vic-term-role'
import { nswElectionPage } from './nsw-election'
import { politicalDonationsPage, DONATIONS_FILE, type DonationsFile } from './political-donations'
import { vicElectionPage, readVicElection, vicElectionState, type VicElection, type VicElectionState } from './vic-election'
import { vicElectionEnabled, vicElectionPublicationPath, vicElectionDiscovery, vicElectionLlms, VIC_ELECTION_ASSET, VIC_ELECTION_PATH, VIC_ELECTION_SITEMAP, VIC_ELECTION_CACHE } from '../public/vic-election.js'
import { AUDIT_ID } from '../public/audit.js'
import { runIndexNow, INDEXNOW_CRON } from './indexnow'
import { type MoneyFacts, moneyOverviewPrompt, verifiedOverview } from './ask-money-overview'
import {readGenerationCache, storeGenerationCache} from './generation-cache'
import {speechPresentation, joinMixedSpeakers, type Participant} from './mixed-speakers'
import { isWitness, isUnattributed, belongsToScope, scopeFilter, speakerHref, splitSpeakers, printSpeakers, personScope, scopedCollaborators, speakerSpellings, speakerVariantIndex, releaseByline, type SpeechScope } from '../public/speech-attribution.js'
/**
 * OPAX portal Worker — thin proxy over the Progress Data Platform knowledge box.
 *
 * The KB service-account token never reaches the browser: every platform call
 * is made here. Static assets (the whole frontend) are served by the ASSETS
 * binding; only /api/* runs this code (run_worker_first).
 *
 * Platform gotchas honoured here (from corpuskit's ARAG field notes):
 *  - never send citations:true together with answer_json_schema (backend 500s)
 *  - /find and /ask key filters as {field: ...} (legacy `filters` array is a no-op)
 *  - reranker pinned to 'predict' so a platform default change can't un-rerank us
 *  - /find scores mix scales (semantic 0-1, BM25 unbounded) — calibrate before display
 *  - exclude da-* fields from citations (enrichment output must not cite itself)
 */

import { ASK_PIPELINE_VERSION, EVIDENCE_GAP_ANSWER, isEvidenceGap, isPositionBody, FOOTNOTE_INSTRUCTIONS, legacyCitationsAsk, quoteRecoveryAsk, evidenceExcerpt, stripListingBoilerplate, FootnoteStream, normaliseFootnotes, originalContext, unsupportedQuotes, type AugmentedContext } from './ask-evidence'
import { resolveAskScope, needsAskPeople, askRetrievalQuery, isNamedPositionQuestion, POSITION_GROUNDING, type AskScope } from './ask-scope'
import { communityRoute } from './community'
import { reviewerLoginEnabled } from './community-auth'
import { operatorAuthorized } from './operator-auth'
import { deliverReplyEmails, REPLY_EMAIL_CRON } from './community-notifications'
import { partyUrl, personUrl, personNameKey } from '../public/party-page.js'
import { formerReferencePeople, referenceOnlyPeople, rosterSeatParty, rosterListParty, type RosterListObservation } from '../public/roster-party.js'
import { findPerson, rosterCountNote, type MemberRosterSource } from '../public/member-seats.js'
import { profileLead } from '../public/profile-jurisdictions.js'
import { NO_HANSARD_HELD } from '../public/held-back-transcripts.js'
import {foldDonorName} from '../public/donor-entity.js'
import { canonicalPageRedirect } from './canonical-origin'
import { pageEntry } from './page-entry'
import { htmlValidator, notModified } from './html-etag'
import { cacheKeyParams } from './cache-key'
import { collapseHearings, passageTerms, pickPassage, type ScoredPassage } from './search-passages'
import { fillPassages, recordBody, FILL_MAX, type FillRow } from './passage-fill'
import { searchFind, type SearchRetrieval } from './search-find'
import { communityMcp } from './community-mcp'
import { oauthRoute } from './community-oauth'
import { anonymousVolume, MCP_PATHS } from './mcp-access'
import { expireVoiceSessions, voiceRoute } from './voice'
import { voiceAsk } from './voice-ask'
import { ASK_HARD_WALL_MS, ASK_MAX_MODEL_USD } from './ask-budgets'
import { ASK_FALLBACK_FLOOR_MS, fallbackAllowanceMs, requestEndMs, gatheredPayload, shortenedCaller, trustedCaller, type AskCaller } from './ask-caller-budget'
import { appEdition } from './app-edition'
import { homeBriefing, renderComparisons } from './home-briefing'
import { editionArchive, editionFeed, EDITION_FEED } from './edition-archive'
import { appWidgetToday } from './app-widget'
import { appVicElection } from './app-vic-election'
import { appManifest } from './app-manifest'
import { appJson } from './app-http'
import { proxyPostHog } from './posthog'
import { networkBlock, CRAWLER_UA, GENERATION_PATHS } from './network-block'
import { openaiAppsChallenge, OPENAI_APPS_CHALLENGE_PATH } from './openai-apps-challenge'
import { appSiteAssociationResponse, APP_SITE_ASSOCIATION_PATH } from './app-site-association'
import { handleBillText } from './bill-text'
import { TOPIC_NAMES } from './topic-names.mjs'
import { melbourneDate, DAILY_POST_KINDS, type DailyPostKind } from './daily-post'
import { CATALOG_KINDS, searchCatalog, searchCatalogPaged, type CatalogRecord, type CatalogStub } from './catalog-search'
import { emptySearchSuggestions } from './search-recovery'
import { retrieveAskRecords, recordContext, recordSources, RECORD_GROUNDING, integrityQuestion, type AskRecords } from './ask-records'
import { SEARCH_SORTS, compareSearchResults } from './search-sort'
import { runAgentic, classifyAgentic, agenticCacheKey, resolveNamedScope, type NamedScope, inferPeriod, bounded, AGENTIC_BUDGET_MS, type AgenticDeps, type AgenticPayload, type Progress } from './agentic-ask'
import { agenticAskPayload } from './agentic-response'
import { linkAskSources } from './ask-source-links'
import { recordAgenticRun } from './agentic-monitor'
import { AGENTIC_TOOLS_VERSION } from './agentic-tools'
import { openRouterModel } from './openrouter'
import { createResearch, researchLimits } from './research-loop'
import { recordResearchAnswer, recordResearchComparison, recordResearchFailure } from './research-monitor'
import { cachedKbLookup } from './kb-cache'
import { ANSWER_WRITING_VERSION } from './research-writing'
import { cacheableAskAnswer, cacheableRoutedAnswer, calculatedPayAnswer, foundRecordsAnswer, withAnswerLanguage, withFallbackPeriod, withPlannerResearch, withResearchEval } from './research-response'
import { researchSentenceStream, interruptedResearchAnswer } from './research-sentence-stream'
import { groundAnswerPayload } from './research-grounding'
import { askDailyBudget, combinedDailyBudget, researchDailyBudget, researchReservationUsd, unmeteredResearchBudget } from './research-budget'
import { ASK_PASS_HEADER, askGuard, askGuardKind, askGuardOn, limitResponse, pruneAskGuard, reserveAskSpend, summaryMayGenerate } from './ask-guard'
import { ResearchError, type ResearchPayload } from './research-types'
import { researchEvalState, researchEvalUsage, captureLoopUsage, observeEvalModelResponse, researchPrices } from './research-eval'
import type { ToolDeps } from './agentic-tools'
import { tokens as catalogTokens } from './catalog-query.mjs'
import { journeyStoryContext, parseJourneyStory, journeyStoryPrompt, JOURNEY_STORY_SYSTEM, STORY_VERSION, type StoryGraph } from './journey-story'
import { shortDate, shortMoney as money } from '../public/format.js'

import { SEARCH_SUMMARY_VERSION, SEARCH_SUMMARY_SYSTEM, summarySources, summaryPrompt, parseSearchSummary, summaryModelAnswer, summaryPointValidator, SummaryPointStream, quotedInOrder, type SearchSummary } from './search-summary'

import { OG_FONT_FILES, OG_VERSION, PORTRAIT_VERSION, homeCard, ogFormat, type OgCard } from './og'
import { renderOgPng, renderOgJpeg, type OgFont } from './og-render'
// The story renderer is reached through the namespace: tests stub './og-render' with the two card renderers only.
import * as storyRender from './og-render'
import { personRole, personTitle, roleLine, billTitle } from './seo-titles'
import { navGates, pageTrail, trail } from './nav-model.mjs'
import { EMPTY_REPORTS_INDEX, REPORTS_INDEX, appUserAgent, reportDataPath, reportsAppData, reportsEnabled, reportsPath } from './reports-gate'
import { answerBlock, safeHref, associationCaveat, crumbSteps, printedTrail, headingOf, crumbsHTML, panelPrerender, SERVER_PANELS, type Crumb, renderPersonAnswer, personHeadPrerender, personBootBlocks, homeMapFallbackHTML, homeMapSpan, mapDonorsPhrase, mapSpanPhrase, renderBillAnswer, renderDivisionAnswer, renderDirectory, renderSupplierAnswer, renderMoneyAnswer, agencyTopSuppliers, type AgencyTopSuppliers, type Division, type ReadAsset } from './seo-content'
import { buildSchemaGraph, serializeSchemaGraph, type PersonSchemaIdentity } from './seo-schema'
import { panelProfile } from '../public/contract-panels.js'
import { AGENCY_TOP_SUPPLIERS_PATH, type AgencyTopRow } from '../public/agency-top-suppliers.js'
import { SUPPLIER_ID_RE, supplierRowsPath } from '../public/supplier-row-buckets.js'
import { MONEY_GRAPH_PATHS, MONEY_PARTIES_PATH } from '../public/money-parties.js'
import {renderMoneyConnectionsTable} from './money-connections-table'
import { pressHeadlineAndText, pressTitle } from './press-title'
import { correctPressResource, correctedPressTitle, pressCreatedFilter, reviewedReleaseQuotes, vicNewYearSlug } from './press-corrections'
import { pressSourceHTML } from './press-source'
import { photoFor, validStory, STORY_VERSION as STORY_SLIDES_VERSION, type PhotoCatalogue, type StoryFormat } from './story'
import { withTranscriptNote, transcriptNoteResponse } from './transcript-answer'
import { withMachineNotice, machineNoticeResponse, mapAnswerPayload, withSummaryNotice, withStoryNotice, storedNoticeResponse, MACHINE_SUMMARY_WORDS, MACHINE_SUMMARY_PREFIX } from './machine-notice'
import { notFoundHTML, NOT_FOUND_KINDS, type NotFoundKind } from '../public/not-found.js'
import { noRecordMentions } from './search-mention'
import { serveMedia } from './media'

interface FindParagraph {
  score: number
  score_type: string
  text: string
}

interface FindResource {
  title?: string
  slug?: string
  origin?: { collaborators?: string[]; url?: string }
  usermetadata?: { classifications?: { labelset: string; label: string }[] }
  extra?: { metadata?: Record<string, unknown> }
  fields?: Record<string, { paragraphs?: Record<string, FindParagraph> }>
}

const SLUG_RE = /^(speech|legal|news)-(\d+)$/
const BILL_TEXT_SLUG_RE = /^bill-text-au-federal-[a-z0-9-]{1,180}$/
const PRESS_SLUG_RE = /^press-(?:pmt|nsw|qld|vic|tre)-[a-z0-9-]+$/
const RESEARCH_SLUG_RE = /^(?:grantconnect-award-ga\d+(?:-v\d+)?|grant-site-evidence-(?:ga\d+|mlci-invitation-\d{3})|mlci-invitation-\d{3}|mlci-award-ga[a-z0-9-]+|aec-seat-2025-[a-f0-9]{16}|roster-profile-[a-f0-9]{16}|research-(?:cpi-mlci|mlci-program)-2026)$/
// Division records (parli.ingest.votes_ingest) carry composite ids:
// division-nsw-la-2025-12-22-3, division-federal-senate-10113. Public too.
const DIVISION_SLUG_RE = /^division-[a-z0-9-]+$/
const isPublicSlug = (slug: string): boolean =>
  SLUG_RE.test(slug) || DIVISION_SLUG_RE.test(slug) || PRESS_SLUG_RE.test(slug) || RESEARCH_SLUG_RE.test(slug) || BILL_TEXT_SLUG_RE.test(slug)

/**
 * Build a /find//ask filter_expression from the portal's filter vocabulary.
 * Grammar verified against the live KB (2026-09-01):
 *   speaker → {prop:'origin_collaborator', collaborator} (names normalised at sync)
 *   party/state/kind → {prop:'label', labelset, label}
 *   from/to (years) → {prop:'created', since/until} — origin.created is the speech date
 * Multiple clauses AND together under `field`.
 */
/**
 * The collaborator filter is an EXACT match against names normalised at sync
 * ("John Howard"), so a lazily-typed "john howard" finds nothing. Meet the
 * typing halfway: collapse whitespace, and when the input carries no case
 * signal at all (all lower / all upper) title-case each name part across
 * space, hyphen and apostrophe boundaries. Mixed-case input ("McEwen",
 * "D'Ambrosio") is trusted verbatim - re-casing it would break the match.
 */
function canonicalSpeaker(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name !== name.toLowerCase() && name !== name.toUpperCase()) return name
  return name.toLowerCase().replace(
    /(^|[\s\-'])(\p{L})/gu,
    (_, boundary: string, letter: string) => boundary + letter.toUpperCase(),
  )
}

// The 21-topic taxonomy applied by the enrichment pass (scripts/arag_enrich.py
// TOPICS is canonical). Unknown values are ignored, not rejected.
const TOPIC_SLUGS = new Set([
  'gambling', 'financial-services', 'mining-energy', 'climate-environment',
  'property-construction', 'housing', 'health', 'media-communications',
  'hospitality-alcohol', 'defence-security', 'agriculture', 'unions-workplace',
  'immigration', 'indigenous-affairs', 'tax-budget', 'education',
  'welfare-social', 'integrity-democracy', 'infrastructure-transport',
  'justice-law', 'foreign-affairs',
])

function filterExpression(f: {
  kind?: string | null
  speaker?: string | null
  party?: string | null
  state?: string | null
  chamber?: string | null
  topic?: string | null
  from?: string | null
  to?: string | null
  since?: string | null
  until?: string | null
  venue?: string | null
  checkReleaseDates?: boolean
}): Record<string, unknown> | null {
  const clauses: Record<string, unknown>[] = [{ not: { prop: 'label', labelset: 'kind', label: 'news' } }]
  if (f.kind && f.kind !== 'all') {
    clauses.push(f.kind === 'bill'
      ? { or: [{ prop: 'label', labelset: 'kind', label: 'bill' }, { prop: 'label', labelset: 'kind', label: 'bill_text' }] }
      : { prop: 'label', labelset: 'kind', label: f.kind })
  }
  if (f.party) clauses.push({ prop: 'label', labelset: 'party', label: f.party })
  if (f.chamber) clauses.push({ prop: 'label', labelset: 'chamber', label: f.chamber })
  if (f.venue) {
    const committee = { or: ['senate_committee', 'joint_committee', 'house_committee'].map(label => ({ prop: 'label', labelset: 'chamber', label })) }
    if (f.venue !== 'all') clauses.push(f.venue === 'committee' ? committee : { not: committee })
    clauses.push({ not: { prop: 'label', labelset: 'speaker_type', label: 'witness' } })
  }
  if (f.state) clauses.push({ prop: 'label', labelset: 'state', label: f.state })
  if (f.topic && TOPIC_SLUGS.has(f.topic)) {
    clauses.push({ prop: 'label', labelset: 'topic', label: f.topic })
  }
  if (f.speaker) {
    clauses.push({ prop: 'origin_collaborator', collaborator: canonicalSpeaker(f.speaker) })
  }
  const yr = (s: string | null | undefined) => (s && /^\d{4}$/.test(s) ? s : null)
  const from = yr(f.from)
  const to = yr(f.to)
  const since = f.since || (from ? `${from}-01-01` : null)
  const until = f.until || (to ? `${to}-12-31` : null)
  if (since || until) {
    const created = {
      prop: 'created',
      ...(since ? { since: `${since}T00:00:00Z` } : {}),
      ...(until ? { until: `${until}T23:59:59Z` } : {}),
    }
    clauses.push(f.checkReleaseDates && since ? pressCreatedFilter(created) : created)
  }
  // Title ("generic") fields hold only "Name — date". A paragraph match there
  // is retrieval noise: under a tight speaker filter the whole context can end
  // up as score-zero titles, which the model rightly answers with "not enough
  // data" while the UI shows 20 hollow "sources". Restrict matching to real
  // field text everywhere. (Verified live: the legacy `fields` param cannot
  // mix with filter_expression; this not-clause is the supported form.)
  clauses.push({ not: { prop: 'field', type: 'generic' } })
  // The machine brief is a text field of its own (da-summary-t-body): a
  // paragraph matched there is a model's paraphrase, never the record, and
  // must not surface as a passage or a source.
  clauses.push({ not: { prop: 'field', type: 'text', name: 'da-summary-t-body' } })
  return { field: clauses.length === 1 ? clauses[0] : { and: clauses } }
}

const ragBase = (env: Env) =>
  `https://${env.ARAG_ZONE}.rag.progress.cloud/api/v1/kb/${env.ARAG_KB_ID}`

/**
 * The aggregate cap on paid model calls (MODEL_LIMITER in wrangler.jsonc: one key
 * for every reader, per Cloudflare location). Every platform /ask call is a
 * generation and checks it first; cache hits never get here. Past the cap the
 * call is answered with MODEL_BUDGET_RESPONSE and each caller's fallback stands:
 * no overview, follow-ups, story or summary, and a "busy" reply for an answer.
 * A limiter error fails open, as the per-reader limiters do.
 */
async function modelBudgetSpent(env: Env): Promise<boolean> {
  if (!env.MODEL_LIMITER) return false
  try { return !(await env.MODEL_LIMITER.limit({ key: 'model-calls' })).success }
  catch (err) {
    console.log(JSON.stringify({ level: 'warn', message: `model limiter failed open: ${String(err)}` }))
    return false
  }
}
const MODEL_BUDGET_HEADER = 'x-opax-model-budget'
/** Ask fails closed when OpenRouter refuses the privacy-flagged route (hub ruling, 16 November 2026). */
const providerRefusedResponse = (research?: unknown): Response => {
  const res = json({ error: 'OPAX could not answer just now. Please try again.', ...(research ? { research } : {}) }, 503)
  res.headers.set('retry-after', '60')
  return res
}
const modelBudgetResponse = (): Response => new Response(JSON.stringify({ error: 'The model call budget for this minute is spent.' }), {
  status: 429, headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': '60', [MODEL_BUDGET_HEADER]: 'spent' },
})
/** The day's total (ASK_DAILY_USD, src/ask-guard.ts) has no room, or its ledger could not be reached: the call is not made.
 * Each caller's fallback stands as for the per-minute cap; an answer says today's limit is reached. */
const dailyBudgetResponse = (): Response => new Response(JSON.stringify({ error: 'The daily model budget is spent.' }), {
  status: 429, headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': '3600', [MODEL_BUDGET_HEADER]: 'daily' },
})
const modelBudgetBusy = (): Response => {
  const res = json({ error: 'OPAX is answering a lot of questions right now. Please try again in a minute.' }, 503)
  res.headers.set('retry-after', '60')
  res.headers.set(MODEL_BUDGET_HEADER, 'spent')
  return res
}

async function kbFetch(
  env: Env,
  path: string,
  init?: { method?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal; hedge?: boolean },
): Promise<Response> {
  if (path.startsWith('/ask') && await modelBudgetSpent(env)) return modelBudgetResponse()
  // Every generation reserves its charge from the day's total first (ASK_SPEND, set for each request by the fetch
  // handler; src/ask-guard.ts). No room, or no ledger, and the call is not made. Operator evals are never metered.
  const spend = env.ASK_SPEND && path.startsWith('/ask') && (init?.body as Record<string, unknown> | undefined)?.generate_answer !== false && !env.RESEARCH_EVAL ? await env.ASK_SPEND() : undefined
  if (spend === null) return dailyBudgetResponse()
  // An upstream refusal generated nothing, so its charge comes back; anything else keeps the ceiling.
  const settled = async (response: Response) => { if (spend && !response.ok) await spend.settle(0).catch(() => {}); return response }
  const call = async (target: string, body: unknown = init?.body, headers = init?.headers) => {
    // An MCP request counts (and, without an account, spends) each query just before it goes (mcp-access.ts).
    await env.KB_METER?.(target, init?.hedge)
    const generation = env.RESEARCH_EVAL && (target === '/predict/chat' || target === '/ask' && (body as Record<string, unknown> | undefined)?.generate_answer !== false)
    const response = await fetch(`${ragBase(env)}${target}`, {
      method: init?.method ?? (init?.body === undefined ? 'GET' : 'POST'),
      headers: {
        'content-type': 'application/json',
        'user-agent': sourceIdentity.user_agent,
        'x-nuclia-serviceaccount': `Bearer ${env.ARAG_KB_TOKEN}`,
        ...headers,
        ...(generation ? { 'x-show-consumption': 'true' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: init?.signal,
    })
    return generation ? observeEvalModelResponse(response, env.RESEARCH_EVAL!, researchPrices(env.AGENTIC_INPUT_USD_PER_MILLION, env.AGENTIC_OUTPUT_USD_PER_MILLION), headers?.accept === 'application/x-ndjson') : response
  }
  if (path === '/ask' && init?.body && typeof init.body === 'object') return saGenerationResponse(init.body as Record<string,unknown>, env.SA_HANSARD_FULL_TEXT, (target, body, stream) => {
    const headers = {...init.headers}
    if (stream) { delete headers['x-synchronous']; headers.accept = 'application/x-ndjson' }
    else { headers['x-synchronous'] = 'true'; headers.accept = 'application/json' }
    return call(target,body,headers)
  }, init.headers?.accept === 'application/x-ndjson' && init.headers?.['x-synchronous'] !== 'true').then(settled)
  return call(path).then(settled)
}

/** Protect source payloads before SSE encoding; deltas and points are untouched. */
function saSendData(event: string, data: unknown, env: Env, ctx: ExecutionContext): Promise<unknown> {
  return saEventPayload(event, data, env.SA_HANSARD_FULL_TEXT, async slug => {
    const url = new URL(`/api/resource/${slug}`, SITE_ORIGIN)
    const response = await apiResource(new Request(url), url, slug, env, ctx)
    return response.ok ? await response.json() as Record<string,unknown> : null
  })
}

// --- slow-platform guard -------------------------------------------------------
// The platform's retrieval step normally lands in 4-6 s but has stalled past
// Cloudflare's 100 s origin limit (a 524 on 2026-09-04 while a labelling task
// was loading the index). Waiting that out is the worst outcome: the reader
// sees "still digging" for two minutes and then an error. So an ask that has
// produced nothing at all within ASK_STALL_MS is abandoned and asked once more
// with lighter retrieval (no reranker, fewer passages) — a slightly plainer
// answer beats no answer. The refusal retry is bounded the same way: a
// second full ask is only worth it when the first one was quick.
const ASK_STALL_MS = 25_000
const ASK_SYNC_TIMEOUT_MS = 40_000
const ASK_RETRY_BUDGET_MS = 20_000
// The lighter retry also drops the pinned prior-record passes: if the platform
// refused them (a stale or foreign id), the question still gets answered.
const lighterAsk = (body: Record<string, unknown>): Record<string, unknown> => ({
  ...body, reranker: 'noop', top_k: 12,
  ...(Array.isArray(body.rag_strategies) ? { rag_strategies: (body.rag_strategies as { name?: string }[]).filter((s) => s?.name !== 'prequeries') } : {}),
})

/** Squash mixed-scale /find scores into 0..1 so result ranking is comparable. */
function calibrate(score: number, scoreType: string): number {
  if (scoreType === 'VECTOR' || scoreType === 'BOTH' || score <= 1) {
    return Math.min(Math.max(score, 0), 1)
  }
  return 1 / (1 + Math.exp(-(score - 8) / 4))
}

function label(resource: FindResource, labelset: string): string | null {
  for (const c of resource.usermetadata?.classifications ?? []) {
    if (c.labelset === labelset) return c.label
  }
  return null
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

// ---------------------------------------------------------------------------
// Response cache and rate limits (docs/STREAMING.md "Caching")
// ---------------------------------------------------------------------------
// Every /api/ask MISS is a paid generative call (15-40 s); the same questions
// come back all day (home chips, topic-page asks, the harness, the reports).
// Finished answers therefore live in caches.default under a synthetic URL
// keyed by a SHA-256 of the canonical ask input plus CACHE_EPOCH (wrangler
// vars; bumped whenever the corpus changes, so a stale record is never
// replayed). The edge cache is backed by shared Workers KV, so other
// locations can reuse successful generations without another model call.
//
// Only answers worth keeping are stored: not a refusal, non-empty, at least
// one cited source. Chat turns (`context`) are never cached — the answer
// depends on the conversation. `?nocache=1` or `x-opax-nocache: 1` skips the
// read (the harness measures the live model) but still writes.

const CACHE_ORIGIN = 'https://cache.opax.internal'
const ASK_CACHE_TTL = 7 * 24 * 3600
const SEARCH_CACHE_TTL = 600
/**
 * The retrieved window outlives the page responses built from it. A reader
 * working through nine pages would otherwise hit a fresh multi-second /find
 * the moment the ten minutes ran out, mid-paging. Correctness is not at stake:
 * the key carries CACHE_EPOCH, so a corpus change retires the window anyway.
 */
const SEARCH_WINDOW_CACHE_TTL = 3600
const SEARCH_FALLBACK_CACHE_TTL = 60
const RESOURCE_CACHE_TTL = 3600
// Follow-ups belong to the answer they were written from, and they are derived
// from it deterministically: the same question, answer and passages ask for the
// same follow-ups, and CACHE_EPOCH invalidates both together when the corpus
// moves. Held for a day against the answer's seven, a cached ask replayed on
// day two paid for a fresh model call every time. They expire together now.
const FOLLOWUPS_CACHE_TTL = ASK_CACHE_TTL
// A written opening belongs to the figures it introduces, and those come from
// a published export that only moves with the corpus. Keyed on the facts
// themselves (not the wording of the question), so two ways of asking for the
// same ranking share one paid call, and CACHE_EPOCH retires them together.
const MONEY_OVERVIEW_CACHE_TTL = ASK_CACHE_TTL
const MONEY_OVERVIEW_TIMEOUT_MS = 20000
const STATS_CACHE_TTL = 3600
const RECENT_CACHE_TTL = 300

type CacheStatus = 'HIT' | 'MISS' | 'BYPASS' | 'STALE'

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Bumped when the answer checks change, so stored answers made under the old checks are not served again. */
const ASK_ANSWER_CACHE_VERSION = 'ask-answers-4-bill-citations'
/** A cache key that can never collide with a real route. */
const cacheRequest = (kind: string, id: string): Request => new Request(`${CACHE_ORIGIN}/${kind}/${id}`)

/** The caller wants the live upstream answer (reads skipped, writes kept). */
function cacheBypass(request: Request, url: URL): boolean {
  return url.searchParams.get('nocache') === '1' || request.headers.get('x-opax-nocache') === '1'
}

/**
 * Stamp the cache verdict on a response. A cache.match() result carries
 * immutable headers, so the body is re-wrapped; `browserCache: false` strips
 * the storage max-age for POST answers, which no browser should hold.
 */
function withCacheStatus(res: Response, status: CacheStatus, browserCache = true): Response {
  const out = new Response(res.body, res)
  out.headers.set('x-opax-cache', status)
  if (!browserCache) out.headers.delete('cache-control')
  return out
}

/** Store `res` for `maxAge` seconds off the request path (the clone is taken first). */
function cacheStore(ctx: ExecutionContext, key: Request, res: Response, maxAge: number): void {
  res.headers.set('cache-control', `public, max-age=${maxAge}`)
  res.headers.set('x-opax-cached-at', new Date().toISOString())
  ctx.waitUntil(Promise.resolve(res.clone()).then(safe=>caches.default.put(key, safe)))
}

/**
 * The Rate Limiting binding, keyed on the client IP. HITs never reach here,
 * so a hot question replayed from cache costs no quota. Fail OPEN: a limiter
 * outage (or a build without the binding) must not take the site down.
 */
async function rateLimited(limiter: RateLimit | undefined, request: Request, key = request.headers.get('cf-connecting-ip') ?? 'unknown'): Promise<Response | null> {
  if (!limiter) return null
  try {
    const { success } = await limiter.limit({ key })
    if (success) return null
  } catch (err) {
    console.log(JSON.stringify({ level: 'warn', message: `rate limiter failed open: ${String(err)}` }))
    return null
  }
  const res = json({ error: 'Too many requests. Try again in a moment.' }, 429)
  res.headers.set('retry-after', '60')
  return res
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

/**
 * Paging, and why it looks like this. Probed against the live knowledge box
 * (2026-09-02) before it was designed:
 *
 *  - `top_k` is hard-capped at 200: 500 comes back 422 "Input should be less
 *    than or equal to 200". That is the deepest single retrieval available.
 *  - The request's `page_number` is a no-op. Sending 0, 1 and 2 returned the
 *    same 17 resources and the response echoed `page_number: 0` every time.
 *  - `search_after` IS a working forward cursor, but the batch it returns comes
 *    back with score_type BM25, not RERANKER: the reranker only runs over the
 *    first batch. Ordering and scores past the cursor are on a different scale
 *    from page one's, so paging into them would show the reader a relevance
 *    ranking that is not one. We do not chain it.
 *  - The response's `total` is the keyword index's paragraph OR-match count,
 *    not a result count: 38,845 for "Uluru Statement", 57,022 for a nonsense
 *    query, and 0 in semantic mode. It is never shown.
 *
 * So: one retrieval of the platform's maximum depth per query, deduped to
 * documents (200 paragraphs → typically 150-200 distinct documents), cached
 * whole, then sliced into pages here. `total` in our response is the size of
 * that window, and `truncated` says the window was full so the record holds
 * more. Both are true statements, which the platform's own `total` is not.
 */
const SEARCH_TOPK_MAX = 200 // /find rejects anything above this with a 422
const SEARCH_WINDOW_TOPK = 200 // retrieval depth once a caller pages
const SEARCH_PER_DEFAULT = 20
const SEARCH_PER_MAX = 200 // one request can still take the whole window (export)

interface SearchWindow extends SearchRetrieval {
  total: number
  truncated: boolean
  results: SearchResult[]
}

interface SearchResult {
  /** On /api/search-all: how many results of one committee hearing this card stands for, when more than one. */
  hearing_passages?: number
  href?: string
  source?: string
  kind: string
  id: number | null
  slug: string
  resource: string
  title: string
  speaker: string | null
  party: string | null
  state: string | null
  /** 'representatives' | 'senate' | 'senate_committee' | 'house_committee' | 'joint_committee' | a state house; lets the app tell evidence from a speech. */
  chamber: string | null
  /** The members-table id the sync linked the speaker to; null for witnesses and unlinked names. */
  // Corpus ids are text ('11009', 'vic_maryanne_thomas'); numeric ones arrive as numbers or strings.
  person_id: number | string | null
  /** 'member' | 'witness' | 'chair' | 'unknown' on committee transcripts; null elsewhere. */
  speaker_type: string | null
  participants?: Participant[]
  debate?: string
  speaker_display?: string
  /** A witness's position and organisation from the hearing's attendance list. */
  role: string | null
  organisation: string | null
  date: string | null
  url: string | null
  snippet: string
  score: number
  topics?: string[]
}

async function apiSearch(request: Request, url: URL, env: Env, ctx: ExecutionContext, options: { suggest?: boolean } = {}): Promise<Response> {
  const q = url.searchParams.get('q')?.trim()
  if (!q) return json({ error: 'q is required' }, 400)
  const paging = url.searchParams.has('page') || url.searchParams.has('per')
  const page = Math.max(1, Math.floor(Number(url.searchParams.get('page') ?? 1)) || 1)
  const per = Math.min(
    Math.max(1, Math.floor(Number(url.searchParams.get('per') ?? SEARCH_PER_DEFAULT)) || SEARCH_PER_DEFAULT),
    SEARCH_PER_MAX,
  )
  const sort = url.searchParams.get('sort') || 'relevance'
  // Legacy callers (the person page, the time machine) pin their own depth and
  // never page; a pager asks for the full window so the count it prints is real.
  const topK = Math.min(
    Number(url.searchParams.get('top_k') ?? (paging ? SEARCH_WINDOW_TOPK : 20)) ||
      (paging ? SEARCH_WINDOW_TOPK : 20),
    SEARCH_TOPK_MAX,
  )
  // Two keys. The page key carries page/per/sort so page 2 can never be served
  // from page 1's entry; the window key drops them so paging and re-sorting
  // inside one result set costs no upstream call and no rate-limit quota.
  const keyParams = (drop: string[]) => cacheKeyParams(url.searchParams, drop)
  // Retire older snippets, windows without retrieval-mode metadata, and rows without recorded source URLs or word_count.
  const pageKey = cacheRequest('search', await sha256Hex(`${env.CACHE_EPOCH}\n${options.suggest ? 'suggest-noop-v1' : 'predict'}\nyears-topics-v3-split-speakers-passage-v5-no-label-mixed-speakers-v1-bounded-v1-source-url-v2-word-count-v1-press-v3\n${keyParams(['nocache'])}`))
  const windowKey = cacheRequest(
    'search-window',
    await sha256Hex(`${env.CACHE_EPOCH}\n${options.suggest ? 'suggest-noop-v1' : 'predict'}\ntopics-v2-split-speakers-passage-v5-no-label-mixed-speakers-v1-bounded-v1-source-url-v2-word-count-v1-press-v3\n${topK}\n${keyParams(['nocache', 'page', 'per', 'sort', 'top_k', 'fill'])}`),
  )
  const bypass = cacheBypass(request, url)
  if (!bypass) {
    const hit = await caches.default.match(pageKey)
    if (hit) return withCacheStatus(await Promise.resolve(hit), 'HIT')
  }

  const mode = url.searchParams.get('mode') ?? 'hybrid'
  const kind = url.searchParams.get('kind') ?? 'speech'

  let win: SearchWindow | null = null
  if (!bypass) {
    const cached = await caches.default.match(windowKey)
    if (cached) win = await cached.json() as SearchWindow
  }
  if (!win) {
    // An MCP request from an assistant's shared address is counted per person (env.MCP_LIMIT_KEY); everyone else by IP.
    const limited = options.suggest ? null : await rateLimited(env.SEARCH_LIMITER, request, env.MCP_LIMIT_KEY)
    if (limited) return limited
    win = await searchWindow(env, { q, mode, kind, topK, url, signal: request.signal, ...(options.suggest ? { reranker: 'noop' as const, signal: AbortSignal.any([request.signal, AbortSignal.timeout(1500)]) } : {}) })
    if (!win) {
      const unavailable = json({ error: 'find failed' }, 503)
      unavailable.headers.set('retry-after', '5')
      unavailable.headers.set('cache-control', 'no-store')
      return unavailable
    }
    cacheStore(ctx, windowKey, json(win), win.fallback ? SEARCH_FALLBACK_CACHE_TTL : SEARCH_WINDOW_CACHE_TTL)
  }

  const ordered = [...win.results].sort((a, b) => compareSearchResults(a, b, sort))
  const pageCount = Math.max(1, Math.ceil(ordered.length / per))
  const clamped = Math.min(page, pageCount)
  let rows = ordered.slice((clamped - 1) * per, clamped * per)
  // A page a reader sees (never the 200-row window /api/search-all takes, which fills its own page).
  if (!options.suggest && per <= FILL_MAX) {
    rows = rows.map(row => ({ ...row }))
    await fillSearchPassages(rows, request, url, env, ctx)
  }
  const years: Record<string, number> = {}
  for (const row of win.results) {
    const year = row.date?.match(/^(\d{4})/)?.[1]
    if (year && Number(year) >= 1993 && Number(year) <= 2026) years[year] = (years[year] ?? 0) + 1
  }
  const out = json({
    query: q,
    mode,
    mode_used: win.mode_used,
    ...(win.fallback ? { fallback: win.fallback } : {}),
    kind,
    sort,
    page: clamped,
    per_page: per,
    page_count: pageCount,
    // `total` is what retrieval reached, not what the record holds. When
    // `truncated` is true the record holds more; the UI must say so.
    total: ordered.length,
    truncated: win.truncated,
    years,
    count: rows.length,
    results: rows,
  })
  if (win.fallback) out.headers.set('cache-control', 'no-store')
  else cacheStore(ctx, pageKey, out, SEARCH_CACHE_TTL)
  return withCacheStatus(out, bypass ? 'BYPASS' : 'MISS')
}

const PASSAGE_FILL_TTL = 7 * 86400
const PASSAGE_FILL_EMPTY_TTL = 86400
const PASSAGE_FILL_DAILY_READS = 200
/** The day's counter is kept this long, past every community_limits cleanup (they delete by expires_at), so a day the allowance ran out can be read back. */
const PASSAGE_FILL_COUNTER_DAYS = 120
/** The UTC day (and the allowance) this isolate last saw spent: later pages that day ask the counter nothing. */
let passageFillSpent = ''
/** What PASSAGE_FILL_DAILY_READS allows: unset is the default; anything that is not a whole number of reads ("off", "", "-1") is none. */
function passageFillAllowance(env: Env): number {
  if (env.PASSAGE_FILL_DAILY_READS === undefined) return PASSAGE_FILL_DAILY_READS
  return /^\d{1,6}$/.test(String(env.PASSAGE_FILL_DAILY_READS).trim()) ? Number(env.PASSAGE_FILL_DAILY_READS) : 0
}
/**
 * Fill the label-only cards of one page of a speaker search from each record's
 * own text (src/passage-fill.ts).
 *  - Only the search view's own request does this: it says so (fill=1) and it
 *    filters by speaker, which is where retrieval matches the speaker label
 *    and nothing else. Person pages, the apps and every other caller get the
 *    search as it was, and so does a crawler, by Cloudflare's verified-bot
 *    signal or the crawler user agents the network block already knows.
 *  - Kept per record in the Cache API, keyed on the passage version alone. A
 *    record's slug is its row id in the corpus (speech-<id>), which a
 *    re-ingest keeps, so the nightly cache epoch has no bearing on it.
 *  - A read is one knowledge-box query (GET /slug, the read hansard_search and
 *    /api/resource make). A request that would read passes the search limiter
 *    first, even over a cached window, and the reads are then taken from a
 *    daily allowance counted in community_limits like the MCP tier's guard.
 *    With no counter, or once it is spent, no read is made and the card keeps
 *    its fallback. The day's row counts every read asked for and is kept 120
 *    days: past the allowance, hits minus the allowance is the reads refused.
 *  - A metered request (MCP: env.KB_METER) reads nothing new. It is served
 *    kept passages only, so a fill never spends a caller's Progress allowance
 *    or turns their search into a limit error.
 */
async function fillSearchPassages(rows: FillRow[], request: Request, url: URL, env: Env, ctx: ExecutionContext, limited = false): Promise<void> {
  if (url.searchParams.get('fill') !== '1' || !url.searchParams.get('speaker')?.trim()) return
  const cf = (request as Request & { cf?: { botManagement?: { verifiedBot?: boolean }; verifiedBotCategory?: string } }).cf
  if (cf?.botManagement?.verifiedBot || cf?.verifiedBotCategory || CRAWLER_UA.test(request.headers.get('user-agent') ?? '')) return
  const key = (slug: string) => cacheRequest('passage-fill-v2', slug)
  const daily = passageFillAllowance(env)
  const done = await fillPassages(rows, {
    signal: request.signal,
    async cached(slug) {
      const hit = await caches.default.match(key(slug))
      return hit ? String((await hit.json() as { passage?: unknown }).passage ?? '') : undefined
    },
    keep(slug, passage) { cacheStore(ctx, key(slug), json({ passage }), passage ? PASSAGE_FILL_TTL : PASSAGE_FILL_EMPTY_TTL) },
    async read(slug, readSignal) {
      const res = await kbFetch(env, `/slug/${slug}?show=basic&show=origin&show=extra&show=values&show=extracted&extracted=text`, { signal: readSignal })
      if (!res.ok) throw new Error(`record read failed (${res.status})`)
      return recordBody(await res.json())
    },
    ...(env.KB_METER || !env.COMMUNITY_DB || !daily ? {} : {
      async reserve(n: number) {
        const day = Math.floor(Date.now() / 86_400_000)
        if (passageFillSpent === `${day}:${daily}`) return 0
        // A request about to read counts against the search limiter, cached window or not.
        if (!limited && await rateLimited(env.SEARCH_LIMITER, request, env.MCP_LIMIT_KEY)) return 0
        // Taken in one statement before any read, so pages filling at once cannot pass the allowance together.
        const row = await env.COMMUNITY_DB.prepare('INSERT INTO community_limits(key,hits,expires_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET hits=hits+excluded.hits RETURNING hits')
          .bind(`passage-fill-day:${day}`, n, (day + PASSAGE_FILL_COUNTER_DAYS) * 86400).first<{ hits: number }>()
        const hits = row?.hits ?? Infinity
        if (hits >= daily) {
          passageFillSpent = `${day}:${daily}`
          if (hits - n < daily) console.warn(JSON.stringify({ kind: 'passage_fill_daily_cap', level: 'warn', day: day * 86400, hits }))
        }
        return Math.max(0, Math.min(n, daily - (hits - n)))
      },
    }),
  })
  if (done.reads) console.log(JSON.stringify({ kind: 'passage_fill', ...done }))
}

/** Unified public search. Existing /api/search callers retain document-only semantics. */
async function apiUnifiedSearch(request: Request, url: URL, env: Env, ctx: ExecutionContext, options: { suggest?: boolean } = {}): Promise<Response> {
  const selected = url.searchParams.get('kind') || 'all'
  if ((selected === 'all' || CATALOG_KINDS.has(selected)) && catalogTokens(url.searchParams.get('q')).length > 16) return json({ error: 'Use up to 16 search words, or limit the search to documents.' }, 400)
  const check = new URL(url)
  if (CATALOG_KINDS.has(selected)) check.searchParams.set('kind', 'speech')
  const extendedStates = new Set(['tas', 'wa', 'nt'])
  if (extendedStates.has(check.searchParams.get('state') || '')) check.searchParams.delete('state')
  const bad = validateSearchQuery(check)
  if (bad) return bad
  const limited = await rateLimited(env.SEARCH_LIMITER, request, env.MCP_LIMIT_KEY)
  if (limited) return limited
  const localWanted = selected === 'all' || CATALOG_KINDS.has(selected)
  const documentsWanted = (selected === 'bill' || selected === 'division' || !CATALOG_KINDS.has(selected)) && !extendedStates.has(url.searchParams.get('state') || '')
  const docUrl = new URL(url)
  docUrl.pathname = '/api/search'
  docUrl.searchParams.set('kind', selected === 'bill' ? 'bill_text' : selected)
  docUrl.searchParams.set('sort', 'relevance')
  docUrl.searchParams.set('page', '1')
  docUrl.searchParams.set('per', options.suggest ? '20' : '200')
  if (options.suggest) { docUrl.searchParams.set('mode', 'keyword'); docUrl.searchParams.set('top_k', '20') }
  const sort = url.searchParams.get('sort') || 'relevance'
  // Relevance and date order need no more than a record's rank and date, so the catalogue
  // reads only the page shown and possible division overlaps. Title and type order read all 200.
  const paged = !options.suggest && (sort === 'relevance' || sort === 'newest' || sort === 'oldest')
  const catalogSearch = () => paged
    ? searchCatalogPaged(url, env.ASSETS).then(found => ({ ...found, results: found.stubs }))
    : searchCatalog(url, env.ASSETS, options.suggest ? { perKind: 2 } : {})
  const tasks = await Promise.allSettled([
    localWanted ? catalogSearch() : Promise.resolve(null),
    documentsWanted ? (async () => {
      const req = new Request(docUrl, request)
      const response = env.STAGING_API ? await env.STAGING_API.fetch(req) : await apiSearch(req, docUrl, env, ctx, options)
      if (!response.ok) throw new Error('Document search unavailable')
      return await response.json() as { results: SearchResult[]; truncated: boolean } & Partial<SearchRetrieval>
    })() : Promise.resolve(null),
  ])
  const catalog = tasks[0].status === 'fulfilled' ? tasks[0].value : null
  const documents = tasks[1].status === 'fulfilled' ? tasks[1].value : null
  const warnings: string[] = []
  if (tasks[0].status === 'rejected') warnings.push('Financial and register search is temporarily unavailable. These results only cover documents.')
  if (tasks[1].status === 'rejected') warnings.push('Document search is temporarily unavailable. These results only cover the other published records.')
  if (!catalog && !documents && warnings.length) {
    const unavailable = json({ error: 'Search is temporarily unavailable. Please try again.' }, 503)
    unavailable.headers.set('retry-after', '5')
    unavailable.headers.set('cache-control', 'no-store')
    return unavailable
  }
  // Reciprocal ranks combine lexical records with semantic document retrieval;
  // their native scores are different scales and must never be compared.
  // Track the record IDs of rows that still need to be read when a page is shown.
  const stubIds = new Map<object, number>()
  // Division documents and catalogue cards can point at the same roll. Stubs have no
  // route, so resolve just the possible overlaps, keeping unrelated records lazy.
  const divisionDates = new Set((documents?.results || []).filter(r => r.kind === 'division').map(r => r.date || null))
  let possibleRolls: Map<number, CatalogRecord> | null = null
  if (divisionDates.size && catalog && 'records' in catalog) {
    const ids = catalog.stubs.filter(r => r.kind === 'division' &&
      (!r.date || divisionDates.has(null) || divisionDates.has(r.date))).map(r => r.id)
    // An unavailable off-page shard must not prevent normal page reads.
    if (ids.length) possibleRolls = await catalog.records(ids).catch(() => null)
  }
  let combined = [
    ...(catalog?.results || []).map((r: CatalogRecord | CatalogStub, i: number) => {
      const roll = 'id' in r ? possibleRolls?.get(r.id) : undefined
      const row = { ...(roll || r), score: 1 / (10 + i), sort_date: r.date || r.sort_date || '' }
      if (paged && !roll && 'id' in r) stubIds.set(row, r.id)
      return row
    }),
    ...(documents?.results || []).map((r, i) => ({ ...r, score: 1 / (10.5 + i), sort_date: r.date || '' })),
  ]
  if (options.suggest) {
    const query = catalogTokens(url.searchParams.get('q'))
    const profiles = new Set(['person','party','donor','agency','supplier','electorate','topic'])
    for (const row of combined) {
      const title = catalogTokens(row.title)
      const exact = query.length > 0 && query.join(' ') === title.join(' ')
      const titleMatch = query.length > 0 && query.every(term => title.some(word => word.startsWith(term)))
      // A named topic or collection must stay visible above the many records
      // that happen to mention it. Full search retains its existing ranking.
      if (titleMatch) row.score += (exact ? 100 : 10 + query.length / Math.max(1, title.length))
        + (row.kind === 'page' ? 2 : profiles.has(row.kind) ? 1 : 0)
    }
  }
  // Select the same relevance window before sorting, so changing order never
  // replaces matches or changes the count between pages.
  combined.sort((a, b) => compareSearchResults(a, b, 'relevance'))
  // Keep the higher-ranked hit per detail route before paging. Separate votes can
  // share the same title, date, tallies and even the same source PDF.
  if (!options.suggest && divisionDates.size) {
    const rolls = new Set<string>()
    combined = combined.filter(row => {
      if (row.kind !== 'division') return true
      const href = row.href || (row.slug && '/doc/' + row.slug)
      if (!href) return true
      if (rolls.has(href)) return false
      rolls.add(href)
      return true
    })
  }
  // One card per committee hearing: the best-ranked turn stands for the rest
  // and carries their count, before the window is cut, so the total, the years
  // and the pages are those of the cards shown.
  const cards = options.suggest ? combined : collapseHearings(combined)
  // Suggestions keep different collections visible and avoid sending the same
  // profile repeatedly for several matching records or source variants.
  const seen = new Set<string>(), kinds = new Map<string, number>()
  const diverse = options.suggest ? combined.filter(row => {
    const href = row.href || '/doc/' + encodeURIComponent(row.slug!)
    if (seen.has(href) || (kinds.get(row.kind) || 0) >= 2) return false
    seen.add(href); kinds.set(row.kind, (kinds.get(row.kind) || 0) + 1)
    return true
  }) : cards
  const rows = diverse.slice(0, options.suggest ? 9 : 200).sort((a, b) => compareSearchResults(a, b, sort))
  const per = Math.min(200, Number(url.searchParams.get('per') || 20))
  const pageCount = Math.max(1, Math.ceil(rows.length / per))
  const page = Math.min(pageCount, Number(url.searchParams.get('page') || 1))
  const years: Record<string, number> = {}
  for (const row of rows) { const y = row.date?.slice(0, 4) || ''; if (/^\d{4}$/.test(y)) years[y] = (years[y] || 0) + 1 }
  let shown = rows.slice((page - 1) * per, page * per)
  const stubs = shown.filter(row => stubIds.has(row))
  if (stubs.length && catalog && 'records' in catalog) {
    const read = await catalog.records(stubs.map(row => stubIds.get(row)!))
    // The row searchCatalog would have built: the record, then its rank score and sort date.
    shown = shown.map(row => {
      const id = stubIds.get(row)
      if (id === undefined) return row
      const record = read.get(id)!
      return { ...record, score: row.score, sort_date: record.date || row.sort_date }
    })
  }
  // Label-only cards on the page shown take their passage from the record's own text.
  // This request passed the search limiter on its way in.
  if (!options.suggest) await fillSearchPassages(shown as FillRow[], request, url, env, ctx, true)
  // No record mentions the query (src/search-mention.ts): the page leads with the
  // recovery state, and the meaning-ranked records stay one tap away.
  const noMention = !options.suggest && noRecordMentions({ query: url.searchParams.get('q'), mode: url.searchParams.get('mode'),
    catalogTotal: catalog?.total || 0, documents: documents?.results || [] })
  const out = json({ query: url.searchParams.get('q'), kind: selected, sort, page, per_page: per, page_count: pageCount,
    results: shown, count: shown.length,
    total: rows.length, truncated: !!(catalog?.truncated || documents?.truncated || combined.length > 200 || warnings.length),
    years, warnings, catalog_matches: catalog?.total || 0, coverage: catalog?.coverage, index_version: catalog?.version,
    ...(catalog?.matched_query ? { matched_query: catalog.matched_query } : {}),
    ...(noMention ? { no_mention: true } : {}),
    ...((!rows.length || noMention) && !options.suggest ? { suggestions: await emptySearchSuggestions(url.searchParams.get('q') || '', env.ASSETS, catalog || undefined) } : {}),
    ...(documents?.mode_used ? { mode_used: documents.mode_used } : {}),
    ...(documents?.fallback ? { fallback: documents.fallback } : {}),
  })
  out.headers.set('cache-control', 'no-store')
  return out
}

/** A bounded /find window at `topK` depth, deduped to documents and ranked by score. */
async function searchWindow(
  env: Env,
  opts: { q: string; mode: string; kind: string; topK: number; url: URL; reranker?: 'noop'; signal?: AbortSignal },
): Promise<SearchWindow | null> {
  const { q, mode, kind, topK, url } = opts
  const speakerDirectory = await loadPeople(env)
  // A speaker's own name is not what a passage is about (src/search-passages.ts).
  const queryTerms = passageTerms(q, url.searchParams.get('speaker'))

  const body: Record<string, unknown> = {
    query: q,
    top_k: topK,
    reranker: opts.reranker || 'predict',
    // origin + extra aren't serialized by default; the UI needs them for
    // speaker and date.
    show: ['basic', 'origin', 'extra'],
    features:
      mode === 'semantic' ? ['semantic'] : mode === 'keyword' ? ['keyword'] : ['keyword', 'semantic'],
  }
  const since = url.searchParams.get('since'), until = url.searchParams.get('until')
  const filters = filterExpression({
    kind,
    speaker: url.searchParams.get('speaker'),
    party: url.searchParams.get('party'),
    state: url.searchParams.get('state'),
    chamber: url.searchParams.get('chamber'),
    topic: url.searchParams.get('topic'),
    from: url.searchParams.get('from'),
    to: url.searchParams.get('to'),
    since, until,
    checkReleaseDates: kind === 'all' || kind === 'press_release',
    venue: url.searchParams.get('venue'),
  })
  if (filters) body.filter_expression = filters
  const attribution = await speakerAttribution(env, url.searchParams.get('speaker'))
  if (attribution) {
    const own = scopeFilter(attribution)
    body.filter_expression = { field: { and: [url.searchParams.get('attribution') === 'unattributed'
      ? filters?.field ?? {} : scopedCollaborators(filters?.field ?? {}, attribution),
      url.searchParams.get('attribution') === 'unattributed' ? { not: own } : own] } }
  } else if (filters && url.searchParams.get('attribution') !== 'unattributed') {
    const speakers = await speakerPrints(env, url.searchParams.get('speaker'))
    if (speakers) body.filter_expression = scopedCollaborators(filters, { speakers })
  }

  const retrieval = await searchFind<{
    resources?: Record<string, FindResource & {
      computedmetadata?: { field_classifications?: { classifications?: { labelset: string; label: string }[] }[] }
    }>
    best_matches?: unknown[]
  }>((body, signal, hedge) => kbFetch(env, '/find', { body, signal, hedge }), body, mode, opts.signal)
  if (!retrieval) return null
  const { found, ...status } = retrieval

  const results = Object.entries(found.resources ?? {})
    .filter(([, r]) => !/^(da-|news-)/.test(r.slug ?? '')) // enrichment output never surfaces as a result
    .map(([rid, raw]) => {
    const slug = raw.slug ?? ''
    const resource = slug.startsWith('press-') ? correctPressResource(slug, raw) : raw
    if (resource !== raw) {
      // An old collaborator or inferred party may have matched the upstream filter.
      if (url.searchParams.get('party') && label(resource, 'party') !== url.searchParams.get('party')) return null
      if (url.searchParams.get('speaker') && resource.origin?.collaborators?.[0] !== raw.origin?.collaborators?.[0]) return null
    }
    const m = SLUG_RE.exec(slug)
    const meta = resource.extra?.metadata ?? {}
    const witness = isWitness({ speaker_type: label(resource, 'speaker_type'), chamber: label(resource, 'chamber'),
      witness_name: typeof meta.witness_name === 'string' ? meta.witness_name : null,
      person_id: typeof meta.person_id === 'string' || typeof meta.person_id === 'number' ? meta.person_id : null })
    const speaker = resource.origin?.collaborators?.[0] ?? null
    const rowScope = speaker ? personScope(speakerDirectory.byFold.get(foldName(speaker))) : null
    const outside = rowScope && !belongsToScope({speaker, kind: label(resource, 'kind'), state: label(resource, 'state'),
      chamber: label(resource, 'chamber'), date: typeof meta.date === 'string' ? meta.date : null,
      speaker_type: witness ? 'witness' : label(resource, 'speaker_type')}, rowScope)
    // Compare paragraphs on the CALIBRATED scale — raw BM25 (unbounded) would
    // always beat raw semantic (0-1), hijacking snippet choice and ranking.
    // The snippet, though, should be the passage that actually says what the
    // reader searched for: a quoted phrase, else the most query words. Among
    // hits, the higher calibrated score wins; with no hit, the best paragraph.
    // A paragraph that is only the speaker's label is never the passage; a
    // record with nothing else matched has an empty snippet.
    const passages: ScoredPassage[] = []
    for (const field of Object.values(resource.fields ?? {})) {
      for (const para of Object.values(field.paragraphs ?? {})) {
        const passage = stripListingBoilerplate(normalizePassage(para.text))
        if (passage) passages.push({ text: passage, score: calibrate(para.score, para.score_type) })
      }
    }
    const { text: bestText, score: bestScore, at: hitAt } = pickPassage(passages, queryTerms)
    // Window the snippet around the first hit so the relevant sentence shows.
    const windowed = passageWindow(bestText, 600, hitAt > 220 ? hitAt - 200 : 0)
    const division = DIVISION_SLUG_RE.test(slug)
    const billText = label(resource, 'kind') === 'bill_text'
    const billHref = billText && typeof meta.bill_key === 'string' && /^au-federal-[a-z0-9-]+$/.test(meta.bill_key)
      ? `/bill/${encodeURIComponent(meta.bill_key)}${typeof meta.version_id === 'string' ? '?text-version=' + encodeURIComponent(meta.version_id) : ''}#bill-full-text` : null
    return {
      ...(billHref ? { href: billHref, source: 'Australian Parliament · Original bill text' } : {}),
      kind: label(resource, 'kind') ?? m?.[1] ?? (division ? 'division' : 'unknown'),
      id: m ? Number(m[2]) : null,
      slug,
      resource: rid,
      title: pressTitle(slug, resource.title) ?? slug,
      // A division's collaborators are its voters, not a speaker.
      speaker: division || billText ? null : (resource.origin?.collaborators?.[0] ?? null),
      party: witness || outside ? null : label(resource, 'party'),
      state: label(resource, 'state'),
      chamber: label(resource, 'chamber'),
      person_id: witness || outside ? null : typeof meta.person_id === 'number' || (typeof meta.person_id === 'string' && meta.person_id !== '') ? meta.person_id : null,
      speaker_type: witness ? 'witness' : label(resource, 'speaker_type'),
      speaker_attribution: witness || outside ? 'unattributed' : null,
      ...speechPresentation(label(resource, 'speaker_type'), meta, resource.title ?? slug),
      role: typeof meta.witness_position === 'string' ? meta.witness_position : null,
      organisation: typeof meta.witness_organisation === 'string' ? meta.witness_organisation : null,
      // Divisions carry their date on origin.created rather than in metadata.
      date: (meta.date as string) ?? (resource.origin as { created?: string } | undefined)?.created?.slice(0, 10) ?? null,
      url: resource.origin?.url || null,
      // Lets the clients leave short speech turns out of /api/brief; null when unknown.
      word_count: typeof meta.word_count === 'number' && Number.isFinite(meta.word_count) ? meta.word_count : null,
      ...(typeof meta.source_url === 'string' ? {source_url:meta.source_url} : {}), // Recorded official URL, reused by topic pages and citations.
      snippet: windowed,
      // BASIC already includes resource and computed field classifications.
      // Reuse them; never fetch each result separately just to draw its chips.
      topics: [...new Set([
        ...(resource.usermetadata?.classifications ?? []),
        ...(resource.computedmetadata?.field_classifications ?? []).flatMap((field) => field.classifications ?? []),
      ].filter((c) => c.labelset === 'topic' && c.label).map((c) => c.label))],
      score: Math.round(bestScore * 1000) / 1000, // already calibrated above
    }
  }).filter(row => row !== null).filter(row => row.kind !== 'press_release' ||
    ((!since || (row.date && row.date >= since)) && (!until || (row.date && row.date <= until))))
  if (attribution) {
    const separate = url.searchParams.get('attribution') === 'unattributed'
    for (let i = results.length - 1; i >= 0; i--) if (belongsToScope(results[i], attribution) === separate) results.splice(i, 1)
  }
  await joinMixedSpeakers(results, env.ASSETS)
  results.sort((a, b) => b.score - a.score)
  // A full batch means retrieval hit its ceiling, not that the record is spent.
  return { total: results.length, truncated: (found.best_matches?.length ?? 0) >= topK, results, ...status }
}

interface AskInput {
  question?: string
  kind?: string
  speaker?: string
  party?: string
  chamber?: string
  state?: string
  topic?: string
  from?: string
  to?: string
  since?: string
  until?: string
  context?: import('./ask-followup').SourceTurn[]
  /**
   * Resource ids the conversation's earlier answers cited, sent by the chat.
   * Each gets its own pinned retrieval pass (a `prequeries` strategy, as
   * corpuskit does for a follow-up's prior papers), so the records the
   * conversation is about stay in the pool whatever the new wording finds.
   */
  prior_resources?: string[]
}

type AskAnswer = {
  answer?: string
  citations?: Record<string, unknown>
  citation_footnote_to_context?: Record<string, string>
  footnote_to_context?: Record<string, string>
  augmented_context?: AugmentedContext
  retrieval_results?: { resources?: Record<string, FindResource> }
}

// The platform's canned refusal and our custom prompt's. Shared by the
// synchronous retry check and the streaming gate that holds such text back.
const REFUSAL_PREFIXES = [
  'not enough data',
  'the record retrieved for this question does not discuss',
]

const isRefusal = (a: AskAnswer): boolean => {
  const t = (a.answer ?? '').trim().toLowerCase()
  // The prompt asks for the canned sentence alone, but the model can wrap it
  // in its own preamble ("I can't answer that question from the retrieved
  // record. ... The record retrieved for this question does not discuss it.",
  // seen live 2026-09-12). A prefix check let that ship as an answer, so the
  // exact sentence counts wherever it lands.
  return !t || isEvidenceGap(t) || REFUSAL_PREFIXES.some((p) => t.startsWith(p)) ||
    t.includes('the record retrieved for this question does not discuss it')
}

// A refusal or empty answer over a healthy retrieval (5+ resources) is a
// generation stumble, not a corpus verdict: worth one silent retry.
const healthyRetrieval = (a: AskAnswer): boolean =>
  !isEvidenceGap(a.answer ?? '') && Object.keys(a.retrieval_results?.resources ?? {}).length >= 5

/** The platform /ask body for a portal question: filters, context turns, prompt. */
function buildAskBody(input: AskInput, records: AskRecords = { records: [], coverage: '', total: 0 }, options: { reasoned?: boolean } = {}): Record<string, unknown> {
  const { question, kind, speaker, party, state, chamber, topic, from, to, since, until, context } = input
  const body: Record<string, unknown> = {
    query: askRetrievalQuery(input),
    citations: 'llm_footnotes', // NEVER combine citations with answer_json_schema
    top_k: speaker && kind === 'speech' ? 8 : 20,
    max_tokens: 1800,
    reranker: 'predict',
    show: ['basic', 'origin', 'extra'],
    extra_context: recordContext(records.records),
    rag_strategies: [
      { name: 'neighbouring_paragraphs', before: 1, after: 1 },
      // Index speaker metadata is unsafe for debates containing several speakers.
      { name: 'metadata_extension', types: ['classification_labels'] },
    ],
  }
  // Prior conversation turns from the chat view. The platform's /ask chat_history
  // author enum is NUCLIA | USER (422 otherwise) — prior answers go in as
  // NUCLIA. The platform validates at 24 turns; clip text defensively too.
  const turns: { author: string; text: string }[] = []
  // Hansard passages are first-person with no in-text attribution, so a
  // speaker-filtered ask ("What did X say about…") reads to the model as
  // unattributed text and it refuses; a provenance line fixes that (verified
  // live: Wilkie/gambling went from refusal to a cited answer). Filtered
  // retrieval is also a narrow, mixed context the model tends to refuse
  // whole, so the prompt tells it to answer from the passages that apply.
  // Both used to travel as a guidance turn in `context`; with the custom
  // prompt below that turn is worse than useless (measured 2026-09-04 on
  // "hospitality", 1998-2006, 20/20 passages on topic: the prompt alone
  // answered every time, the prompt plus the turn refused every time).
  const provenance = speaker?.trim() && kind === 'speech'
    ? `These records are indexed under ${speaker.trim()} in an Australian parliament. Combined debates identify their speakers in the original speaking turns; use those explicit attributions. `
    : ''
  if (Array.isArray(context) && context.length > 0) {
    turns.push(
      ...context
        .filter((t) => typeof t?.text === 'string' && t.text.trim().length > 0)
        .slice(-(24 - turns.length))
        .map((t) => ({
          author: t.author === 'answer' ? 'NUCLIA' : 'USER',
          text: String(t.text).slice(0, 6000),
        })),
    )
  }
  if (turns.length > 0) {
    body.chat_history = turns
    // We already supply a contextual retrieval query. The provider's implicit
    // history rewrite lost the subject in live follow-up checks (2026-09-08).
    // Keep history for generation, but search the explicit query unchanged.
    body.chat_history_relevance_threshold = 1
    body.rephrase = false
  }
  // The records earlier turns cited, each searched on its own beside the main
  // query. Weight 1 and a small budget: they stay in the pool, they do not
  // crowd out what the new question retrieves. The platform caps a
  // prequeries strategy at ten queries; four prior records is corpuskit's cap.
  // Platform resource ids only (32 hex): the local records an answer cites
  // travel as USER_CONTEXT_n extra context and the platform rejects them as
  // filters (a 422 that would fail the whole ask).
  const prior = [...new Set((input.prior_resources ?? []).filter((id) => typeof id === 'string' && /^[0-9a-f]{32}$/i.test(id)))].slice(0, 4)
  if (prior.length > 0) {
    (body.rag_strategies as Record<string, unknown>[]).push({
      name: 'prequeries',
      queries: prior.map((id) => ({
        request: { query: body.query, features: ['keyword', 'semantic'], resource_filters: [id], top_k: 10 },
        weight: 1,
      })),
    })
  }
  const filters = filterExpression({ kind: kind ?? 'all', speaker, party, state, chamber, topic, from, to, since, until })
  if (filters) body.filter_expression = filters
  if (integrityQuestion(question || '')) {
    body.filter_expression = { field: { and: [
      ...(filters?.field ? [filters.field] : []),
      { or: ['corruption', 'integrity', 'NACC'].map(word => ({ prop: 'keyword', word })) },
    ] } }
  }

  // Every ask owns its prompt. The platform default's fallback line ("Not
  // enough data to answer this.") fires on any mixed context even after
  // guidance turns (measured on filtered asks: 2 in 3 refusals on 8/20
  // on-topic passages, still 1 in 5 with stronger guidance), and its answers
  // open with "Based on the provided context", which the portal never wants
  // in front of a reader. A custom template states the retrieval contract
  // plainly, reserves the refusal for a truly empty record, and starts with
  // the substance.
  body.prompt = {
    system: 'You are OPAX, a research assistant over Australian parliamentary and public financial records. Answer from the supplied records, with citations. ' + RECORD_GROUNDING,
    user: `${provenance}Passages from the record:\n{context}\n\nQuestion: ${JSON.stringify(question || '')}\n\n` +
      (integrityQuestion(question || '') ? 'Evidence about an institution identifies the specific corruption or integrity body asked about. Select those matching passages. ' : '') +
      (party ? `These records are indexed under ${party}. Attribute each passage to its explicit speaker and affiliation; describe uncertain attribution as a passage in records indexed under ${party}. ` : '') +
      (turns.length ? 'Answer the latest follow-up, using earlier user turns for its subject. For a request for more, add relevant findings beyond the earlier answers. A changed subject receives a fresh answer. ' : '') +
      (records.coverage ? `Published-record coverage: ${records.coverage} ` : '') +
      'Answer the question asked directly and fully, citing the passages where they support a point and using general knowledge for context and for anything they leave out. The first sentence must answer the question with the requested name, figure, date or outcome. Give the supported part first when evidence is partial. Use plain prose for the substantive answer, with complete sentences in Australian English and commas or full stops. State each fact once. Give each figure one supporting citation at the claim. ' +
      'Choose passages identifying the institution, bill or policy asked about. For broader overviews include relevant legislation, policy debates and committee records, with dates and attribution. Treat a place or river as a topic unless the reader names a person. Summarise substantive evidence in your own words; quote literal source text when the wording itself helps. ' +
      'For why and connection questions, open with the explanation supported by the passages. Attribute each account and label an inference with “taken together” or “the record suggests”. When accounts conflict, lead with who attributes the outcome to what, then compare their cited evidence. ' +
      'A ranked retrieval describes these matches. After an empty or partial lookup, state which records and years were searched and the next useful lookup. Relevant limitations belong in the response coverage note, and only when the answer depends on them. Keep financial totals with their supplied measure labels and periods. ' +
      'Attribute combined debates using explicit speaking turns. Distinguish contemporaneous statements from later recollections, with their dates. Keep to about 300 words. When no passage mentions the subject, answer from general knowledge and add one short line saying the retrieved record does not discuss it. ' + FOOTNOTE_INSTRUCTIONS,
  }
  // `reasoned`: the ordinary prompt on a named-politician question, for the
  // fallback that runs when the strict documented-position path cannot verify
  // a summary (reasonedPositionAnswer).
  // A follow-up in a conversation is never routed into the strict verified
  // path: "is that all?" re-asked as "What did X say about Y" came back as the
  // same fixed bullets (2026-09-17). The model answers it with the earlier
  // turns in hand, on the ordinary prompt.
  if (isNamedPositionQuestion(input) && !options.reasoned && turns.length === 0) {
    body.prompt = {
      system: 'You explain Australian politicians’ documented positions from primary records. ' + POSITION_GROUNDING,
      user: `${provenance}Source passages:\n{context}\n\nQuestion: ${JSON.stringify(question)}\n\n` +
        'The first sentence answers the question with the person’s name and documented position, date or outcome. Follow it with up to three distinct concrete policy positions or proposals, each in a complete paraphrased sentence with its own citation. Use that person’s explicit speaking turns on the exact topic. Attribute disputed effects as their argument. Preserve proposal eligibility, duration, limits and amounts. Use past tense and put each recorded date beside its position. Keep to 180 words. Relevant limitations belong in the response coverage note, only when the answer depends on them. ' +
        'When the passages hold no position on that exact topic, give the closest position they do record and say so in one line. ' + FOOTNOTE_INSTRUCTIONS,
    }
  }

  return body
}

/** The portal's answer payload: the same shape from the sync and streamed paths. */
function askPayload(answer: AskAnswer, records: AskRecords = { records: [], coverage: '', total: 0 }, scope?: AskScope, people?: PeopleData, verifiedOnly = false): { answer: string; citations: Record<string, unknown>; sources: unknown[]; scope?: AskScope; answer_status?: string; evidence_excerpts?: { resource: string; text: string }[]; machine_written?: boolean } {
  const resources = Object.fromEntries(Object.entries(verifiedOnly ? {} : answer.retrieval_results?.resources ?? {})
    .filter(([, r]) => !/^(da-|news-)/.test(r.slug ?? '')))
  const knownContexts = new Set<string>(records.records.map((_, i) => `USER_CONTEXT_${i}`))
  for (const resource of Object.values(resources)) {
    for (const field of Object.values(resource.fields ?? {})) {
      for (const id of Object.keys(field.paragraphs ?? {})) {
        if (originalContext(id)) knownContexts.add(id)
      }
    }
  }
  const augmented = {
    ...answer.augmented_context?.paragraphs,
    ...answer.augmented_context?.fields,
  }
  for (const [id, block] of Object.entries(augmented)) {
    if (resources[id.split('/')[0]] && originalContext(id) && typeof block.text === 'string') knownContexts.add(id)
  }
  const footnotes = answer.citation_footnote_to_context ?? answer.footnote_to_context
  const normalised = (footnotes && Object.keys(footnotes).length > 0) || /\[\^|\[\d+\](?!\()/.test(answer.answer ?? '')
    ? normaliseFootnotes(answer.answer ?? '', footnotes ?? {}, knownContexts)
    : { answer: answer.answer ?? '', citations: Object.fromEntries(
        Object.entries(answer.citations ?? {}).filter(([id]) => knownContexts.has(id)),
      ) }
  // Both citation modes now use offsets into the clean answer (Unicode code points).
  const citations = normalised.citations
  // Citation keys are ARAG paragraph ids ("<rid>/f/<field>/..."); the leading
  // segment is the resource id. Platform-format knowledge stays HERE — the
  // frontend just reads the `cited` flag.
  const citedIds = new Set(
    Object.keys(citations).map((k) => k.split('/')[0]),
  )
  const citedParas = new Set(Object.keys(citations))
  const sources = Object.entries(resources)
    .map(([rid, r]) => {
      const meta = r.extra?.metadata ?? {}
      // The passage to quote beside the answer: prefer the paragraph the
      // platform actually CITED for this resource; otherwise the best
      // retrieved one (compared on the calibrated scale, as in apiSearch).
      let bestText = ''
      let bestScore = -1
      let citedText = ''
      let citedScore = -1
      for (const field of Object.values(r.fields ?? {})) {
        for (const [pid, para] of Object.entries(field.paragraphs ?? {})) {
          if (!originalContext(pid)) continue
          const cal = calibrate(para.score, para.score_type)
          if (cal > bestScore) {
            bestScore = cal
            bestText = para.text
          }
          if (citedParas.has(pid) && cal > citedScore) {
            citedScore = cal
            citedText = para.text
          }
        }
      }
      // Neighbouring paragraphs may be cited without being a retrieval hit.
      for (const [id, block] of Object.entries(augmented)) {
        if (id.split('/')[0] === rid && citedParas.has(id) && !citedText && typeof block.text === 'string') citedText = block.text
      }
      const witness = isWitness({ speaker_type: label(r, 'speaker_type'), chamber: label(r, 'chamber'),
        witness_name: typeof meta.witness_name === 'string' ? meta.witness_name : null,
        person_id: typeof meta.person_id === 'string' || typeof meta.person_id === 'number' ? meta.person_id : null })
      const speaker = r.origin?.collaborators?.[0] ?? null
      const rowScope = speaker && people?.byFold.get(foldName(speaker))?.speech_scope
      const outside = rowScope && !belongsToScope({ speaker, kind: label(r, 'kind'), state: label(r, 'state'),
        chamber: label(r, 'chamber'), date: typeof meta.date === 'string' ? meta.date : null,
        speaker_type: witness ? 'witness' : label(r, 'speaker_type') }, rowScope)
      return {
        resource: rid,
        slug: r.slug ?? '',
        title: r.title ?? r.slug ?? rid,
        href: label(r, 'kind') === 'bill_text' && typeof meta.bill_key === 'string' && /^au-federal-[a-z0-9-]+$/.test(meta.bill_key)
          ? `/bill/${encodeURIComponent(meta.bill_key)}${typeof meta.version_id === 'string' ? '?text-version=' + encodeURIComponent(meta.version_id) : ''}#bill-full-text`
          : (r.slug ?? '').startsWith('bill-') && !(r.slug ?? '').startsWith('bill-text-') ? `/bill/${(r.slug ?? '').slice(5)}` : `/doc/${r.slug ?? ''}`,
        kind: label(r, 'kind'),
        speaker,
        party: witness || outside ? null : label(r, 'party'),
        speaker_type: witness ? 'witness' : label(r, 'speaker_type'),
        person_id: witness || outside ? null : typeof meta.person_id === 'string' || typeof meta.person_id === 'number' ? meta.person_id : null,
        speaker_attribution: witness || outside ? 'unattributed' : null,
        ...speechPresentation(label(r, 'speaker_type'), meta, r.title ?? r.slug ?? rid),
        state: label(r, 'state'),
        chamber: label(r, 'chamber'),
        date: (meta.date as string) ?? null,
        url: r.origin?.url || null,
        ...((label(r, 'state') === 'sa' || label(r, 'source') === 'sa_hansard') && typeof meta.source_url === 'string' ? {source_url:meta.source_url} : {}), // official record, for exports/citations
        // Metadata extension is model context, not part of the quoted record.
        snippet: passageWindow(normalizePassage((citedText || bestText).replace(/\n+DOCUMENT CLASSIFICATION LABELS:[\s\S]*$/, ''))),
        cited: citedIds.has(rid),
      }
    })

  return {
    answer: normalised.answer,
    ...(scope ? { scope } : {}),
    citations,
    sources: [...recordSources(records.records, citations), ...sources],
    // The generated answer: a language model wrote it. Steps that swap in excerpts or fixed wording say so.
    machine_written: true,
  }
}

type AskPayload = ReturnType<typeof askPayload> & { evidence_kind?: 'original_position_proposal'; is_overview_intent?: boolean; subject_context?: PersonContext; followups?: {label: string; question: string; kind: string}[] }

/** Verify quotes against original cited resources, not model metadata. */
function hasUnsupportedQuotes(payload: AskPayload, raw: AskAnswer): boolean {
  return unsupportedQuotesIn(payload, raw).length > 0
}
/** The quoted spans of the answer that no cited passage contains. */
function unsupportedQuotesIn(payload: AskPayload, raw: AskAnswer): string[] {
  const cited = new Set(Object.keys(payload.citations).map(id => id.split('/')[0]))
  const text = new Map<string, string[]>()
  const add = (id: string, value: string) => {
    if (!cited.has(id.split('/')[0]) || !originalContext(id)) return
    const rid = id.split('/')[0]
    const parts = text.get(rid) ?? []
    parts.push(value.replace(/\n+DOCUMENT CLASSIFICATION LABELS:[\s\S]*$/, ''))
    text.set(rid, parts)
  }
  for (const resource of Object.values(raw.retrieval_results?.resources ?? {})) {
    for (const field of Object.values(resource.fields ?? {})) {
      for (const [id, paragraph] of Object.entries(field.paragraphs ?? {})) add(id, paragraph.text)
    }
  }
  for (const [id, block] of Object.entries({ ...raw.augmented_context?.paragraphs, ...raw.augmented_context?.fields })) {
    if (typeof block.text === 'string') add(id, block.text)
  }
  for (const source of payload.sources as { resource: string; snippet?: string }[]) {
    if (source.resource.startsWith('USER_CONTEXT_') && source.snippet) add(source.resource, source.snippet)
  }
  return unsupportedQuotes(payload.answer, [...text.values()].map(parts => parts.join('\n')))
}

/**
 * A quotation the passages do not contain loses its quotation marks and
 * stands as the paraphrase it was; the answer around it stays. Citation
 * ranges are code-point offsets into the answer (askPayload), so each
 * removed mark shifts every range after it by one.
 */
function unquoteUnsupported(payload: AskPayload, raw: AskAnswer): AskPayload {
  const unsupported = new Set(unsupportedQuotesIn(payload, raw))
  if (!unsupported.size) return payload
  const answer = payload.answer
  const removed: number[] = []
  for (const match of answer.matchAll(/["“]([^"”\n]*)["”]/g)) {
    if (!unsupported.has(match[1])) continue
    const open = Array.from(answer.slice(0, match.index)).length
    removed.push(open, open + Array.from(match[1]).length + 1)
  }
  if (!removed.length) return payload
  const gone = new Set(removed)
  const text = Array.from(answer).filter((_, i) => !gone.has(i)).join('')
  const shift = (at: number) => at - removed.filter(r => r < at).length
  const citations = Object.fromEntries(Object.entries(payload.citations).map(([id, ranges]) =>
    [id, (ranges as number[][]).map(([start, end]) => [shift(start), shift(end)])]))
  return { ...payload, answer: text, citations }
}

/**
 * The loosened contract (2026-09-17): the reader gets the model's answer.
 * A misquote becomes a paraphrase; an answer with no citations is still an
 * answer, marked `uncited` so the page can say so. The excerpts-only
 * fallback (evidenceOnlyAnswer) no longer stands in for either.
 */
function looseAnswer(payload: AskPayload, raw: AskAnswer): AskPayload {
  const out = unquoteUnsupported(payload, raw)
  return !isRefusal(raw) && !Object.keys(out.citations).length ? { ...out, answer_status: 'uncited' } : out
}

/** Original passages selected independently of a failed draft. Off the
 * general path since the 2026-09-17 loosening (looseAnswer); kept for the
 * tests that pin its selection rules. */
function evidenceOnlyAnswer(payload: AskPayload, raw: AskAnswer, question: string): AskPayload {
  type Source = { resource: string; snippet?: string; cited?: boolean }
  const sources = payload.sources as Source[]
  const known = new Set(sources.map(s => s.resource))
  const candidates = new Map<string, { resource: string; id: string; text: string; relevance: number; score: number }>()
  const add = (id: string, value: string, score = 0) => {
    const resource = id.split('/')[0]
    if (!known.has(resource) || !originalContext(id)) return
    const excerpt = evidenceExcerpt(value, question)
    if (!excerpt.text || !excerpt.relevance) return
    const current = candidates.get(resource)
    if (!current || excerpt.relevance > current.relevance || (excerpt.relevance === current.relevance && score > current.score)) {
      candidates.set(resource, { resource, id, ...excerpt, score })
    }
  }
  for (const resource of Object.values(raw.retrieval_results?.resources ?? {})) {
    for (const field of Object.values(resource.fields ?? {})) {
      for (const [id, paragraph] of Object.entries(field.paragraphs ?? {})) add(id, paragraph.text, calibrate(paragraph.score, paragraph.score_type))
    }
  }
  for (const [id, block] of Object.entries({ ...raw.augmented_context?.paragraphs, ...raw.augmented_context?.fields })) {
    if (typeof block.text === 'string') add(id, block.text)
  }
  for (const source of sources) {
    if (/^USER_CONTEXT_\d+$/.test(source.resource) && source.snippet) add(source.resource, source.snippet)
  }
  const selected = [...candidates.values()].sort((a, b) => b.relevance - a.relevance || b.score - a.score).slice(0, 3)
  let answer = selected.length
    ? 'I couldn’t verify a summary this time. These passages may help you explore the question.'
    : 'I couldn’t verify an answer from these results. Try a more specific question, or browse the retrieved sources.'
  const citations: Record<string, number[][]> = {}
  for (const excerpt of selected) {
    answer += `\n\n> ${excerpt.text}`
    const end = Array.from(answer).length
    citations[excerpt.id] = [[end - 1, end]]
  }
  const used = new Set(Object.keys(citations).map(id => id.split('/')[0]))
  return { ...payload, answer, citations, answer_status: 'evidence_only', machine_written: false,
    evidence_excerpts: selected.map(({ resource, text }) => ({ resource, text })),
    sources: sources.map(s => ({ ...s, cited: used.has(s.resource),
      ...(used.has(s.resource) ? { snippet: candidates.get(s.resource)!.text } : {}) })) }
}

/**
 * The canonical form of an ask, or null when it must not be cached (chat
 * history present). Mirrors what buildAskBody/filterExpression actually act
 * on: the question case-folded and whitespace-collapsed, kind as the filter
 * sees it ('all' and empty both mean no kind clause), the speaker as
 * canonicalSpeaker() sends it, topic only when the filter honours it, years
 * only when they are years. Anything else the client sends is noise here.
 */
function askCacheInput(input: AskInput, epoch: string): string | null {
  if (Array.isArray(input.context) && input.context.length > 0) return null
  if (Array.isArray(input.prior_resources) && input.prior_resources.length > 0) return null
  const str = (s: string | undefined): string => (s ?? '').trim().replace(/\s+/g, ' ')
  const yr = (s: string | undefined): string => (/^\d{4}$/.test(str(s)) ? str(s) : '')
  const kind = input.kind ?? 'all'
  const topic = str(input.topic)
  return JSON.stringify({
    epoch,
    pipeline: ASK_PIPELINE_VERSION + (input.speaker && input.kind === 'speech' && isPositionBody(buildAskBody(input)) ? ':original-turns-v7' + (input.from || input.to ? ':dated-topic-v1' : '') : '')
      // Pay evidence arrived on 2026-09-17: answers written without it retire, and only those.
      + (mentionsPay(input.question) ? ':pay-v1' : '')
      // Secretaries' and agency heads' rates arrived on 2026-11-13: loose questions about them retire too.
      + (mentionsOfficePay(input.question) ? ':office-pay-v1' : '') + ':witness-split-v1:mixed-speakers-v1',
    question: str(input.question).toLowerCase(),
    kind: kind && kind !== 'all' ? kind : 'all',
    speaker: str(input.speaker) ? canonicalSpeaker(input.speaker as string) : '',
    party: str(input.party),
    state: str(input.state),
    chamber: str(input.chamber),
    topic: TOPIC_SLUGS.has(topic) ? topic : '',
    from: yr(input.from),
    to: yr(input.to),
    ...(input.since || input.until ? { since: str(input.since), until: str(input.until) } : {}),
    // buildAskBody swaps in the custom prompt and the guidance turn on ANY
    // non-empty filter value, including ones filterExpression then discards
    // (an unknown topic, a "from" that is not a year). Two asks that differ
    // only there get different prompts, so the flag has to be in the key.
    filtered: [input.speaker, input.party, input.state, input.chamber, input.topic, input.from, input.to].some(
      (v) => (v ?? '').trim().length > 0,
    ),
  })
}

/** Worth keeping for a week: a real answer with at least one cited source, never a boundary fallback (research-response.ts). */
const cacheableAnswer = (p: AskPayload): boolean => cacheableAskAnswer(p, isRefusal({ answer: p.answer }))

/** Cut on word boundaries into pieces of about `size` characters; pieces concatenate to the input exactly. */
function chunkText(text: string, size: number): string[] {
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    let end = Math.min(text.length, i + size)
    if (end < text.length) {
      const sp = text.lastIndexOf(' ', end)
      if (sp > i + size / 2) end = sp + 1
    }
    out.push(text.slice(i, end))
    i = end
  }
  return out
}

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-cache, no-transform',
  'x-accel-buffering': 'no',
}

/**
 * Replay a cached answer as the stream contract the client already speaks
 * (docs/STREAMING.md): one `status`, the answer in a few `delta` pieces with
 * tiny pauses so the progressive renderer paints, then the stored payload
 * verbatim as `done`. The whole replay lands in well under a second.
 */
function replayCachedAsk(hit: Response, ctx: ExecutionContext): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()
  const cachedAt = hit.headers.get('x-opax-cached-at')
  ctx.waitUntil(
    (async () => {
      const send = (event: string, data: unknown): Promise<void> =>
        writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      try {
        const payload = (await hit.json()) as AskPayload
        await send('status', { phase: 'cached', cached_at: cachedAt })
        for (const piece of chunkText(payload.answer, 300)) {
          await send('delta', { text: piece })
          await new Promise((r) => setTimeout(r, 30))
        }
        await send('done', payload)
      } catch {
        // The reader left mid-replay; nothing upstream to stop.
      } finally {
        try {
          await writer.close()
        } catch {
          /* already gone */
        }
      }
    })(),
  )
  return new Response(readable, {
    headers: { ...SSE_HEADERS, 'x-opax-cache': 'HIT', ...(cachedAt ? { 'x-opax-cached-at': cachedAt } : {}), ...(hit.headers.get('x-opax-cache-tier') ? {'x-opax-cache-tier':hit.headers.get('x-opax-cache-tier')!} : {}) },
  })
}

/**
 * The paragraph above a calculated money answer's figures.
 *
 * The figures are the answer; this only introduces them. The model is handed
 * the rows and the comparisons already worked out (ask-money.ts builds the
 * sheet) and may use no number that is not on it - verifiedOverview drops a
 * paragraph that strays rather than repairing it, so a reader who gets no
 * opening still gets the same calculated answer. A slow or unavailable model
 * costs the answer nothing but the timeout.
 */
async function moneyOverview(facts: MoneyFacts, env: Env, ctx: ExecutionContext, request: Request): Promise<{ overview: string; why: string }> {
  const model = env.MONEY_OVERVIEW_MODEL || env.ASK_MODEL || 'openai-compatible'
  const key = cacheRequest('money-overview', await sha256Hex(JSON.stringify({ epoch: env.CACHE_EPOCH, model, facts })))
  const hit = await caches.default.match(key)
  if (hit) return { overview: (await hit.json<{ overview?: string }>()).overview || '', why: 'hit' }
  // A paid call, so it spends the reader's Ask quota like any other answer; past
  // the limit the calculated answer goes out without its opening paragraph.
  if (await rateLimited(env.ASK_LIMITER, request)) return { overview: '', why: 'rate-limited' }
  try {
    const res = await kbFetch(env, '/ask', {
      body: { query: moneyOverviewPrompt(facts), top_k: 5, max_tokens: 4096, generative_model: model },
      headers: { 'x-synchronous': 'true' },
      signal: AbortSignal.timeout(MONEY_OVERVIEW_TIMEOUT_MS),
    })
    if (!res.ok) return { overview: '', why: `upstream-${res.status}` }
    const written = ((await res.json()) as { answer?: string }).answer ?? ''
    const overview = verifiedOverview(written, facts)
    // A paragraph that failed its checks may be a model stumble; never pin one.
    if (overview) cacheStore(ctx, key, json({ overview }), MONEY_OVERVIEW_CACHE_TTL)
    return { overview, why: overview ? 'written' : written.trim() ? 'rejected' : 'empty' }
  } catch (err) {
    return { overview: '', why: `error-${err instanceof Error ? err.name : 'unknown'}` }
  }
}

/** Emit progress before roster, cache, catalogue or original reads. No reader
 * text or model output leaves this transport before response validation. */
function earlyOverviewStream(work: () => Promise<Response>, budget: AskDeadline, ctx: ExecutionContext): Response {
  const encoder = new TextEncoder()
  let gone = false
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('event: status\ndata: {"phase":"searching"}\n\n'))
      ctx.waitUntil((async () => {
        try {
          const response = await work()
          if (response.headers.get('content-type')?.includes('text/event-stream') && response.body) {
            const reader = response.body.getReader()
            try {
              for (;;) {
                const item = await budget.run(() => reader.read())
                if (item.done) break
                if (gone) break
                controller.enqueue(item.value)
              }
            } finally { await reader.cancel().catch(() => {}) }
          } else {
            const data = await budget.run(() => response.json())
            if (!gone) controller.enqueue(encoder.encode(`event: ${response.ok ? 'done' : 'error'}\ndata: ${JSON.stringify(response.ok ? data : {...data as object,final:true})}\n\n`))
          }
        } catch {
          if (!gone) controller.enqueue(encoder.encode('event: error\ndata: {"error":"The answer took too long. Please try again.","final":true}\n\n'))
        } finally {
          budget.dispose()
          if (!gone) controller.close()
        }
      })())
    },
    cancel() { gone = true; budget.cancel() },
  })
  return new Response(readable, {headers:SSE_HEADERS})
}

async function apiAsk(request: Request, env: Env, ctx: ExecutionContext, prepared?: AskInput, firstBudget?: AskDeadline, quotaTaken = false, selectedToolsOnly = false): Promise<Response> {
  const rawInput = saConversationInput((prepared || ((await request.json().catch(() => ({}))) ?? {})) as Record<string,unknown>, env.SA_HANSARD_FULL_TEXT) as AskInput
  const overviewCandidate = (isPersonOverviewCandidate(rawInput.question || '') || isPersonRecentCandidate(rawInput.question || '')) && !rawInput.topic && !rawInput.from && !rawInput.to && (!rawInput.kind || ['speech','all'].includes(rawInput.kind))
  if (!firstBudget && (overviewCandidate || isPersonRecentIntent(rawInput))) {
    const budget = new AskDeadline(OVERVIEW_FIRST_ANSWER_MS, request.signal)
    const work = () => budget.run(async () => {
      const response = await apiAsk(request,env,ctx,rawInput,budget,quotaTaken)
      if (budget.signal.aborted) await response.body?.cancel().catch(() => {})
      return response
    })
    const url = new URL(request.url)
    if (url.searchParams.get('stream') === '1' || request.headers.get('accept')?.includes('text/event-stream')) return earlyOverviewStream(work, budget, ctx)
    try { return await work() }
    catch { return json({error:'The answer took too long. Please try again.'},504) }
    finally { budget.dispose() }
  }
  // Phase durations go out as a Server-Timing header on synchronous answers,
  // so a slow ask can be split into our work and the platform's from outside.
  const marks: [string, number][] = [['start', Date.now()]]
  const mark = (name: string): void => { marks.push([name, Date.now()]) }
  const timed = (res: Response): Response => {
    const parts = marks.slice(1).map(([name, at], i) => `${name};dur=${at - marks[i][1]}`)
    res.headers.set('server-timing', [...parts, `total;dur=${Date.now() - marks[0][1]}`].join(', '))
    return res
  }
  if (!rawInput.question?.trim()) return json({ error: 'question is required' }, 400)
  try {
    const routedMoney=await federalPartyMoneyAnswer(rawInput,env.ASSETS)
    if(routedMoney)return federalPartyMoneyResponse(routedMoney,request)
    const ranked = selectedToolsOnly ? null : await rankedMoneyAnswer(rawInput, env.ASSETS)
    if (ranked) {
      mark('receipts')
      // The sheet is for writing the opening, never for the reader: it leaves
      // with the answer only as the paragraph it produced.
      const { money_facts, ...payload } = ranked as typeof ranked & { money_facts?: MoneyFacts }
      // A calculated answer is not model-written; the opening paragraph, when there is one, is.
      if (!money_facts) return timed(json({ ...payload, machine_written: false }))
      const { overview, why } = await moneyOverview(money_facts, env, ctx, request)
      mark('overview')
      // Why an answer has no opening is worth being able to see from outside
      // (a rejected paragraph and an unavailable model read the same to a
      // reader); the paragraph itself, and nothing about the reader, is all
      // that goes in the body.
      const res = timed(json(overview ? { ...payload, money_overview: overview, machine_written: true } : { ...payload, machine_written: false }))
      res.headers.set('x-opax-overview', why)
      return res
    }
  } catch { return json({ error: 'The receipt records are temporarily unavailable. Please try again.' }, 503) }
  // What a parliamentarian is paid is set by instrument, not said in a speech:
  // answered from /pay.json, again with no model call. A failure here is not
  // the reader's problem; the question falls through to the record.
  const paid = selectedToolsOnly ? null : await paidAnswer(rawInput, env.ASSETS).catch(() => null)
  if (paid) { mark('pay'); return timed(json(paid)) }
  // A follow-up in a conversation rarely names its subject ("no he has been
  // in tons of grants, look more"), and the record is searched on the words
  // as typed: the prior turns reach generation as chat history but never the
  // retrieval. So the latest message is first rewritten as a standalone
  // question drawn from the conversation, and everything downstream - scope,
  // retrieval, the prompt - works from that. The rewrite is a paid call, so a
  // conversation turn takes its rate-limit token here (its answer is never
  // cached, so the cache-first order below has nothing to offer it).
  const conversation = Array.isArray(rawInput.context) && rawInput.context.length > 0
  let askedAs: string | null = null
  if (conversation) {
    const limited = quotaTaken ? null : await rateLimited(env.ASK_LIMITER, request)
    if (limited) return limited
    const rewrite = await standaloneQuestion(rawInput, env, firstBudget)
    firstBudget?.signal.throwIfAborted()
    // "High", "ok", "?": nothing to search on, and never the last question
    // over again. A free request for a full question, no answer generated.
    if (rewrite && typeof rewrite === 'object') { mark('rewrite'); return timed(json(clarifyPayload(rawInput.question ?? '', rewrite.suggestion))) }
    askedAs = rewrite
    if (askedAs) {
      rawInput.question = askedAs
      // "And the Liberals?" after a pay answer only reads as one once rewritten.
      const paidFollowUp = selectedToolsOnly ? null : await paidAnswer({ ...rawInput, context: undefined }, env.ASSETS).catch(() => null)
      if (paidFollowUp) { mark('pay'); return timed(json(withAskedAs(paidFollowUp, askedAs))) }
    }
  }
  mark('rewrite')
  const identity = await identityAnswer(rawInput, agenticToolDeps(env, firstBudget?.signal ?? request.signal, ctx))
  if (identity) { mark('identity'); return timed(identityResponse(identity, request)) }
  let people: { name: string }[] = []
  if (needsAskPeople(rawInput)) {
    try { people = (await loadPeople(env)).people }
    catch { return json({ error: 'The parliamentarian list is temporarily unavailable. Please try again.' }, 503) }
  }
  const { input, scope } = resolveAskScope(rawInput, people)

  const url = new URL(request.url)
  const wantStream =
    url.searchParams.get('stream') === '1' ||
    (request.headers.get('accept') ?? '').includes('text/event-stream')

  mark('prep')

  // Cache first: a HIT costs neither a model call nor rate-limit quota.
  // The model is part of the key: re-pinning ASK_MODEL retires answers the
  // previous model wrote instead of replaying them for seven days.
  const askModel = env.ASK_MODEL || 'openai-compatible'
  const keyText = askCacheInput(input, `${env.CACHE_EPOCH}:${askModel}:${ANSWER_WRITING_VERSION}`)
  const cacheKey = keyText ? cacheRequest('ask', await sha256Hex(keyText)) : null
  const bypass = cacheBypass(request, url)
  if (cacheKey && !bypass) {
    const hit = await readGenerationCache(env, ctx, cacheKey)
    if (hit) {
      const safe = await saPublicResponse(await Promise.resolve(hit), env.SA_HANSARD_FULL_TEXT, async slug => {
        const resourceUrl=new URL('/api/resource/'+slug,url)
        const response=await apiResource(new Request(resourceUrl),resourceUrl,slug,env,ctx)
        return response.ok ? await response.json() as Record<string,unknown> : null
      })
      return wantStream ? replayCachedAsk(await Promise.resolve(safe), ctx) : withCacheStatus(await Promise.resolve(safe), 'HIT', false)
    }
  }
  const status: CacheStatus = bypass ? 'BYPASS' : 'MISS'
  const limited = conversation || quotaTaken ? null : await rateLimited(env.ASK_LIMITER, request)
  if (limited) return limited
  mark('cache')

  let records: AskRecords
  let overview: OverviewPack | undefined
  const overviewIntent = isPersonOverviewIntent(input)
  const recentIntent = isPersonRecentIntent(input)
  firstBudget?.signal.throwIfAborted()
  try {
    if (overviewIntent || recentIntent) {
      try {
        overview = await personOverviewPack(input, env, ctx, firstBudget?.signal)
        records = overview.records
      } catch {
        // The aggregate is an enhancement. Fail back to the existing local
        // records and ordinary Ask retrieval; never fail the answer with it.
        console.warn('person overview unavailable; using ordinary Ask retrieval')
        records = await retrieveAskRecords(input, env.ASSETS).catch(() => ({records:[],coverage:'',total:0}))
      }
    } else records = await retrieveAskRecords(input, env.ASSETS)
  }
  catch (err) {
    // Swallowed silently, this was undiagnosable from outside (2026-09-17).
    console.error('ask records', err instanceof Error ? err.stack || err.message : String(err))
    return json({ error: 'Public-record search is temporarily unavailable. Please try again.' }, 503)
  }
  mark('records')
  const body = buildAskBody(input, records, { reasoned: overviewIntent || recentIntent })
  if (overview || recentIntent) {
    const prompt = body.prompt as {system: string; user: string}
    // The evidence uses ordinary extra_context IDs and the existing Ask preset.
    // The position checks apply to the verified speaking turns in the pack.
    prompt.user += '\n' + (overviewIntent ? OVERVIEW_INSTRUCTIONS :
      (overview?.context.complete ? 'Answer about the most recent dated speech in the complete catalogue metadata selection. Give its title and exact speech date, then a short cited account of its verified original speaking turn. ' :
        'Speech metadata is incomplete or unavailable. Do not claim any speech is the latest or give rolling-year counts. Explain the limitation and give a short cited account of the supplied speaking turns, with dates only where verified. ') +
      'Use only the supplied verified speech records for this answer. ' + FOOTNOTE_INSTRUCTIONS)
  }
  await scopeSpeakerBody(body, env, input.speaker)
  firstBudget?.signal.throwIfAborted()
  // Pinned per pipeline through wrangler vars (see env.d.ts). Every pipeline
  // rides the KB's OpenRouter slot: generation bills to OpenRouter only.
  body.generative_model = askModel
  const store = (payload: AskPayload): void => {
    if (cacheKey && cacheableAnswer(payload) && !UNSHARED_ASK_REQUESTS.has(request)) storeGenerationCache(env, ctx, cacheKey, json(payload), ASK_CACHE_TTL)
  }
  if (isPositionBody(body)) {
    // Read and bound original speaking turns before generation. A cached answer
    // uses a position-specific version, so older unverified drafts cannot replay.
    if (wantStream) return streamPositionAnswer(input, body, env, ctx, { onDone: store, cacheStatus: status, askedAs })
    try {
      const payload = withAskedAs(await documentedPositionAnswer(input, body, env, ctx), askedAs)
      await joinMixedSpeakers(payload.sources as SearchResult[], env.ASSETS)
      mark('position')
      store(payload)
      return timed(withCacheStatus(json(payload), status, false))
    } catch { return json({ error: 'The speech records are temporarily unavailable. Please try again.' }, 503) }
  }
  if (wantStream) return apiAskStream(body, env, ctx, { onDone: store, cacheStatus: status, records, scope, askedAs, overview, overviewIntent, recentIntent, firstBudget })

  const askOnce = async (b: Record<string, unknown>, timeoutMs: number): Promise<AskAnswer | Response> => {
    try {
      const work = async (signal: AbortSignal) => {
        const res = await kbFetch(env, '/ask', { body: b, headers: { 'x-synchronous': 'true' }, signal })
        if (res.headers.get(MODEL_BUDGET_HEADER) === 'daily') { const refused = limitResponse('ask', 'daily'); refused.headers.set(MODEL_BUDGET_HEADER, 'daily'); return refused }
        if (res.headers.get(MODEL_BUDGET_HEADER)) return modelBudgetBusy()
        if (!res.ok) return json({ error: `ask failed (${res.status})` }, 502)
        return (await res.json()) as AskAnswer
      }
      return firstBudget ? await firstBudget.run(work,timeoutMs) : await work(AbortSignal.timeout(timeoutMs))
    } catch (err) {
      return json({ error: `ask failed (${err instanceof Error ? err.name : 'error'})` }, 504)
    }
  }
  const t0 = Date.now()
  let answer = await askOnce(body, ASK_SYNC_TIMEOUT_MS)
  mark('ask')
  // A stall, an upstream error or a blank answer gets one lighter attempt before the reader hears about it;
  // a spent model budget does not. A blank first answer keeps its retrieved records if the retry fails outright.
  const blank = (a: AskAnswer | Response) => !(a instanceof Response) && !String(a.answer ?? '').trim()
  if ((answer instanceof Response && !answer.headers.get(MODEL_BUDGET_HEADER) || blank(answer)) && (!firstBudget || firstBudget.remaining > 0)) {
    const again = await askOnce(lighterAsk(body), ASK_SYNC_TIMEOUT_MS)
    if (answer instanceof Response || !(again instanceof Response)) answer = again
  }
  if (answer instanceof Response) return answer
  if (isRefusal(answer) && healthyRetrieval(answer) && Date.now() - t0 < ASK_RETRY_BUDGET_MS) {
    const again = await askOnce(body, ASK_SYNC_TIMEOUT_MS)
    if (!(again instanceof Response) && !isRefusal(again)) answer = again
  }
  mark('retry')
  let payload = askPayload(answer, records, scope, await loadPeople(env), !!overview)
  if (isPositionBody(body) && payload.sources.length && (isEvidenceGap(payload.answer) || !Object.keys(payload.citations).length || hasUnsupportedQuotes(payload, answer))) {
    payload = await recoverPositionAnswer(payload, body, env) || payload
  }
  if (!isPositionBody(body) && !isRefusal(answer) && payload.sources.length && (!Object.keys(payload.citations).length || hasUnsupportedQuotes(payload, answer))) {
    const retryBody = Object.keys(payload.citations).length ? body : legacyCitationsAsk(body)
    const fallback = await askOnce(hasUnsupportedQuotes(payload, answer) ? quoteRecoveryAsk(retryBody) : retryBody, firstBudget ? OVERVIEW_VERIFICATION_MS : ASK_SYNC_TIMEOUT_MS)
    if (!(fallback instanceof Response) && !isRefusal(fallback)) { answer = fallback; payload = askPayload(fallback, records, scope, await loadPeople(env), !!overview) }
  }
  payload = looseAnswer(payload, answer)
  mark('verify')
  payload = withAskedAs(payload, askedAs)
  payload = await overviewPayload(payload, overview, env, overviewIntent, overviewIntent || recentIntent)
  await joinMixedSpeakers(payload.sources as SearchResult[], env.ASSETS)
  payload = withoutSaLabel(payload)
  store(payload)
  return timed(withCacheStatus(json(payload), status, false))
}

/** Public metadata only; no catalogue index-time sort or generative call. */
const overviewPackCache = new AskPackCache<OverviewPack>(500,600_000)
async function personOverviewPack(input: AskInput, env: Env, ctx: ExecutionContext, signal?: AbortSignal): Promise<OverviewPack> {
  const deadline = new AskDeadline(OVERVIEW_RETRIEVAL_MS,signal)
  try { return await deadline.run(async () => {
      const key = await sha256Hex(JSON.stringify({epoch:env.CACHE_EPOCH,version:ASK_PIPELINE_VERSION,saFullText:saFullText(env.SA_HANSARD_FULL_TEXT),speaker:input.speaker,state:input.state,chamber:input.chamber,party:input.party}))
      const hit = overviewPackCache.get(key)
      if (hit) return hit
      const pack = await buildOverviewPack(input,env,ctx,deadline)
      deadline.signal.throwIfAborted()
      overviewPackCache.set(key,pack)
      return pack
  }) } catch (error) { deadline.cancel(); throw error }
  finally { deadline.dispose() }
}

async function buildOverviewPack(input: AskInput, env: Env, ctx: ExecutionContext, deadline: AskDeadline): Promise<OverviewPack> {
  const people = await loadPeople(env)
  const person = people.byFold.get(foldName(input.speaker || ''))
  if (!person) throw new Error('Person unavailable')
  const attribution = personScope(person)
  const prints = printSpeakers(person)
  const corpus = await assetJson<{version: string}>(env, '/corpus.json')
  const asOf = corpus.version.slice(0,10)
  // Catalogue accepts resource predicates only. Field exclusions belong to find.
  const base = {and:[{prop:'label',labelset:'kind',label:'speech'},
    {prop:'origin_collaborator',collaborator:person.name},
    ...(['state','chamber','party'] as const).flatMap(key=>input[key] ? [{prop:'label',labelset:key,label:input[key]}] : [])]}
  // Service dates are checked against speech metadata below. Catalogue created
  // means index time; it cannot supply a service-date predicate.
  const scope = attribution ? scopeFilter({...attribution,service:undefined}) : undefined
  const filter = {resource:{and:[attribution ? scopedCollaborators(base,attribution) : prints.length ? scopedCollaborators(base,{speakers:prints}) : base,...(scope ? [scope] : []),
    ...['witness','chair','unknown'].map(label => ({not:{prop:'label',labelset:'speaker_type',label}}))]}}
  const decode = (rid: string, r: FindResource & {computedmetadata?:{field_classifications?:{classifications?:{labelset:string;label:string}[]}[]}}): OverviewSpeech => ({
    resource:rid,slug:r.slug || '',title:r.title || r.slug || '',speaker:r.origin?.collaborators?.[0] || '',
    source:label(r,'source') || (typeof r.extra?.metadata?.source === 'string' ? r.extra.metadata.source : undefined),
    date:typeof r.extra?.metadata?.date === 'string' && Number.isFinite(Date.parse(r.extra.metadata.date)) ? r.extra.metadata.date.slice(0,10) : '',state:label(r,'state') || (label(r,'source') === 'sa_hansard' ? 'sa' : undefined),chamber:label(r,'chamber') || undefined,
    url:r.origin?.url || undefined,source_url:typeof r.extra?.metadata?.source_url === 'string' ? r.extra.metadata.source_url : undefined,topics:[...new Set([...(r.usermetadata?.classifications || []),...(r.computedmetadata?.field_classifications || []).flatMap(f=>f.classifications || [])].filter(c=>c.labelset==='topic').map(c=>c.label))],
  })
  const belongs = (s: OverviewSpeech) => /^speech-\d+$/.test(s.slug) &&
    (attribution ? belongsToScope({...s,kind:'speech'},attribution) : (prints.length ? prints : [person.name]).some(n => foldName(s.speaker) === foldName(n)))
  // A state member's profile records no party of its own. The dated roster of their seat does, or the latest
  // dated official list of their house (public/roster-party.js, the person page's rule): given with its date.
  const dated = person.party_now || person.party ? null : await Promise.all([
    loadElectorates(env).then(d => d.electorates).catch(() => null),
    sharedAssetJson<{observations?: RosterListObservation[]}>(env,'/data/roster-list-parties.json').then(d => d.observations).catch(() => undefined),
  ]).then(([seats,lists]) => rosterSeatParty(person,seats) || rosterListParty(person,lists))
  return buildPersonOverview(dated ? {...person,party:dated.party,party_as_of:dated.as_of} : person,asOf,personPath(people,person.name),{
    belongs,
    catalogue: async (page,signal) => {
      const response = await kbFetch(env,'/catalog',{signal,body:{filter_expression:filter,faceted:[TOPIC_FILTER_PREFIX],page_size:OVERVIEW_CAPS.page_size,page_number:page,show:['basic','origin','extra']}})
      if (!response.ok) throw new Error('Speech catalogue unavailable')
      const data = await response.json() as CatalogPage
      return {total:data.fulltext?.total || 0,counts:Object.fromEntries(Object.entries(data.fulltext?.facets?.[TOPIC_FILTER_PREFIX] || {}).map(([path,n])=>[path.slice((TOPIC_FILTER_PREFIX+'/').length),n])),
        speeches:Object.entries(data.resources || {}).map(([rid,r])=>decode(rid,r))}
    },
    find: async (theme,signal) => {
      const url = new URL('https://opax.com.au/api/search')
      for (const [key,value] of Object.entries({...input,topic:theme})) if (['speaker','state','chamber','party','topic'].includes(key) && typeof value==='string') url.searchParams.set(key,value)
      const found = await searchWindow(env,{q:TOPIC_NAMES[theme],mode:'keyword',reranker:'noop',kind:'speech',topK:10,url,signal})
      if (!found) throw new Error('Theme retrieval unavailable')
      return found.results.map(r=>({...r,speaker:r.speaker || '',date:r.date || '',topics:r.topics || [],state:r.state || undefined,chamber:r.chamber || undefined,url:r.url || undefined,source_url:'source_url' in r ? String(r.source_url) : undefined}))
    },
    original: async (speech,_theme,signal) => {
      const url = new URL('https://opax.com.au/api/resource/'+speech.slug)
      const response = await apiResource(new Request(url,{signal}),url,speech.slug,env,ctx)
      if (response.status === 404) return null
      if (!response.ok) throw new Error('Speech original unavailable')
      const original = await response.json() as {speaker?:string;text?:string;url?:string;labels?:Record<string,string>;metadata?:Record<string,unknown>}
      if (foldName(original.speaker || '') !== foldName(speech.speaker) || !original.text) return null
      // Original provenance can be absent from catalogue/search metadata.
      speech.source = original.labels?.source || (typeof original.metadata?.source === 'string' ? original.metadata.source : speech.source)
      speech.state = original.labels?.state || (original.labels?.source === 'sa_hansard' ? 'sa' : speech.state)
      speech.chamber = original.labels?.chamber || speech.chamber
      speech.url = original.url || speech.url
      if (typeof original.metadata?.source_url === 'string') speech.source_url = original.metadata.source_url
      return firstSpeechTurn(original.text)
    },
    bills: async () => {
      const hash = (await sha256Hex(person.name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim())).slice(0,24)
      return (await assetJson<{bills:{key:string;title:string;introduced:string;sponsor?:string;speech_dates?:string[]}[]}>(env,'/growth/person-bills/'+hash+'.json')).bills
    },
    peer: async (theme,signal) => {
      const response = await kbFetch(env,'/catalog',{signal,body:{filter_expression:{resource:{and:[{prop:'label',labelset:'kind',label:'speech'},{prop:'label',labelset:'topic',label:theme}]}},faceted:['/origin.collaborators'],page_size:0}})
      if (!response.ok) throw new Error('Topic collaborator catalogue unavailable')
      const data = await response.json() as CatalogPage
      return Object.entries(data.fulltext?.facets?.['/origin.collaborators'] || {}).sort((a,b)=>b[1]-a[1]).map(([path])=>path.replace(/^\/origin\.collaborators\//,''))
        .find(name=>name!==person.name && people.byName.has(name))
    },
  },!!attribution,deadline,env.SA_HANSARD_FULL_TEXT)
}

async function overviewPayload(payload: AskPayload, pack: OverviewPack | undefined, env: Env, overviewIntent = true, personIntent = overviewIntent): Promise<AskPayload> {
  if (!pack && !personIntent) return {...payload,is_overview_intent:false}
  if (!pack) return {...payload,is_overview_intent:overviewIntent}
  return {...payload,is_overview_intent:overviewIntent,subject_context:pack.context,
    followups:personFollowups(payload.answer,payload.sources as {title:string;cited?:boolean;kind?:string}[],pack.context)}
}

/** The reader's own earlier turns: what a follow-up can inherit a name from. */
function readerTurns(input: AskInput): string[] {
  return (Array.isArray(input.context) ? input.context : [])
    .filter(t => t && (t.author === 'user' || t.author === 'question') && typeof t.text === 'string').map(t => t.text as string)
}

/** The payload with the question as it was understood, when a follow-up was rewritten. */
function withAskedAs<T extends object>(payload: T, askedAs: string | null | undefined): T & { asked_as?: string } {
  return askedAs ? { ...payload, asked_as: askedAs } : payload
}

/**
 * The latest message of a conversation as one standalone question - the
 * subject named, the reader's intent and specifics kept - so the record can
 * be searched on it. One small generation-only call on the OpenRouter slot
 * (the followups model), bounded to a few seconds; null means "search the
 * words as typed", which is what happened before. A message that already
 * stands alone comes back unchanged and is reported as null too; one with
 * nothing to search on is { unclear } (ask-rewrite.ts).
 */
async function standaloneQuestion(input: AskInput, env: Env, budget?: AskDeadline): Promise<FollowUpRewrite> {
  return rewriteFollowUp(input, async (user, question) => {
    const work = async (signal: AbortSignal) => summaryModelAnswer(await kbFetch(env, '/ask', {
      body: {
        query: question,
        top_k: 1,
        reranker: 'noop',
        generative_model: env.FOLLOWUPS_MODEL || 'openai-compatible',
        max_tokens: 200,
        prompt: { system: REWRITE_SYSTEM, user },
      },
      headers: { 'x-synchronous': 'true' },
      signal,
    }))
    // Keep the fetch and its response-body read under the same parent budget.
    return budget ? budget.run(work, 9_000) : work(AbortSignal.timeout(9_000))
  })
}

/** Retrieve once, then generate only from original turns belonging to the index speaker. */
async function documentedPositionAnswer(input: AskInput, body: Record<string, unknown>, env: Env, ctx: ExecutionContext, progress?: SseSend): Promise<AskPayload> {
  const scope: AskScope = { speaker: canonicalSpeaker(input.speaker || ''), kind: 'speech',
    ...Object.fromEntries(['party','state','chamber','from','to'].flatMap(key => {
      const value = input[key as keyof AskInput]
      return typeof value === 'string' && value ? [[key,value]] : []
    })) }
  const url = new URL('https://opax.com.au/api/search')
  for (const [key,value] of Object.entries(scope)) if (value) url.searchParams.set(key,value)
  if (input.topic) url.searchParams.set('topic',input.topic)
  const query = String(body.query || '')
  const found = await searchWindow(env, {q:query, mode:'hybrid',kind:'speech',topK:20,url})
  if (!found) throw new Error('Speech retrieval failed')
  // Up to twelve originals; summarySources keeps ten and the prompt cap below
  // trims the rest. Eight left named-politician answers with one or two sources.
  const rows = found.results.filter(r => /^speech-\d+$/.test(r.slug) && r.speaker === scope.speaker).slice(0,12)
  // What a waiting reader can be shown: the speeches found, named while they are read.
  await progress?.('status', { phase: 'retrieved', sources: rows.slice(0, 4).map(r => ({ title: r.title, date: r.date, speaker: r.speaker })), total: rows.length })
  const reads = await Promise.allSettled(rows.map(async row => {
    const resourceUrl = new URL('/api/resource/'+row.slug, url)
    const response = await apiResource(new Request(resourceUrl), resourceUrl, row.slug, env, ctx)
    if (!response.ok) throw new Error('Original speech unavailable')
    const original = await response.json() as {speaker?:string;text?:string}
    if (original.speaker !== scope.speaker || typeof original.text !== 'string') return null
    const snippet = positionEvidence(saEvidenceText({...original,...row},original.text,env.SA_HANSARD_FULL_TEXT,query),query)
    return snippet ? {...row,href:'/doc/'+row.slug,snippet,cited:false} : null
  }))
  const sources = reads.flatMap(r => r.status === 'fulfilled' && r.value ? [r.value] : [])
  if (!sources.length && reads.some(r => r.status === 'rejected')) throw new Error('Original speeches unavailable')
  const gap: AskPayload = {answer:EVIDENCE_GAP_ANSWER,citations:{},sources:[],scope,answer_status:'evidence_gap',machine_written:false}
  if (!sources.length) return gap
  const payload: AskPayload = {...gap,sources}
  // A paraphrase must not invent who qualifies. Quote the recorded criteria
  // and any deferred thresholds directly, without another generation call.
  if(isPositionEligibilityQuestion(input.question || '')||isPositionCostQuestion(input.question || '')) {
    const quoted=quotedPositionAnswer(payload,query,input.question)
    if(quoted)return quoted
  }
  // A failed summary is not the end: the ordinary reasoning prompt gets one
  // go at a cited answer before the reader is handed raw excerpts.
  await progress?.('status', { phase: 'writing' })
  // A verified summary first, then verified proposal quotes, then the model's
  // own summary uncited (16 Oct); excerpts and the gap only with no draft.
  const recovered = await recoverPositionAnswer(payload,{...body,position_question:input.question},env,progress)
  if (recovered && recovered.answer_status !== 'uncited') return recovered
  // With speeches read and no summary written, the speeches themselves answer, each in the speaker's words and cited.
  return quotedPositionAnswer(payload,query,input.question) || recovered
    || await reasonedPositionAnswer(input, payload, env) || foundRecordsAnswer(payload, input.question || query) as AskPayload | null || gap
}

/**
 * The strict path verifies every point against an original speaking turn and,
 * when it cannot, used to hand over excerpts with "I couldn't verify a summary".
 * A reader asking "surely you could cast her as racist?" is asking to have the
 * dots joined, which is what the ordinary prompt now does. So: the same
 * question and filters, the ordinary prompt, one synchronous call; the answer
 * stands if it cites its passages and quotes nothing the passages do not say.
 * Its sources are the platform's, marked cited or not as usual.
 */
async function reasonedPositionAnswer(input: AskInput, verified: AskPayload, env: Env): Promise<AskPayload | null> {
  // One attempt; anything that goes wrong means the excerpts, as before.
  try {
    const body = buildAskBody(input, undefined, { reasoned: true })
    await scopeSpeakerBody(body, env, input.speaker)
    body.generative_model = env.ASK_MODEL || 'openai-compatible'
    const res = await kbFetch(env, '/ask', { body, headers: { 'x-synchronous': 'true' }, signal: AbortSignal.timeout(ASK_SYNC_TIMEOUT_MS) })
    if (!res.ok) return null
    const answer = (await res.json()) as AskAnswer
    if (isRefusal(answer)) return null
    const people = await loadPeople(env), speaker = verified.scope?.speaker || ''
    // Loosened 16 Oct as looseAnswer: a misquote becomes paraphrase and an
    // answer without citations stands, marked uncited. The hard lines hold:
    // no other named person speaking, no unattributed causation.
    const payload = withoutSaLabel(looseAnswer(askPayload(answer, undefined, verified.scope, people), answer))
    if (isEvidenceGap(payload.answer) || !payload.answer.trim()) return null
    return { ...payload, answer_status: Object.keys(payload.citations).length ? 'reasoned' : 'uncited' }
  } catch { return null }
}

/** A failed summary must not hide a usable, explicitly recorded proposal. */
function quotedPositionAnswer(payload: AskPayload, query: string, question = ''): AskPayload | null {
  // A reason still needs a verified summary; numeric details need an explicit
  // term or linked cost in the original proposal quotation.
  if (/\b(?:why|reason)\b/i.test(question)) return null
  const rows = payload.sources.filter((s): s is Record<string,unknown> => !!s && typeof s === 'object')
  const sources = summarySources(rows,6000).flatMap(source => {
    if(isPositionCostQuestion(question)) {
      const quote=positionCostQuote(source.snippet,query)
      return quote?[{...source,quotes:[quote]}]:[]
    }
    if(isPositionEligibilityQuestion(question)) {
      const quotes=positionEligibilityQuotes(source.snippet,query)
      return quotes.length?[{...source,quotes}]:[]
    }
    const quote = positionProposalQuote(source.snippet,query,question)
    return quote && (!/\b(?:cap|limit)\b/i.test(question) || /\b(?:cap|limit|maximum|up to)\b/i.test(quote)) ? [{...source,quotes:[quote]}] : []
  }).slice(0,2)
  if (!sources.length) return null
  let answer = '**From their speeches**\n\n'
  const citations: Record<string,number[][]> = {}
  for (const source of sources) {
    const date = source.date?.slice(0,10) || source.title.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
    const timestamp = date && Number.isFinite(Date.parse(date)) ? shortDate(date) : ''
    answer += [source.speaker,timestamp].filter(Boolean).join(' · ') + ':\n\n'
    for(const quote of source.quotes) {
      answer += '> '+quote
      const end = Array.from(answer).length
      ;(citations[source.id] ||= []).push([end-1,end])
      answer += '\n\n'
    }
  }
  return {answer:answer.trim(),citations,scope:payload.scope,answer_status:'evidence_only',evidence_kind:'original_position_proposal',machine_written:false,sources:sources.map(source => ({
    ...rows.find(row => row.href === source.href)!,resource:source.id,snippet:source.quotes.join(' … '),cited:true,
  }))}
}

/** Recover a position with exact source excerpts, rather than inventing citation IDs. */
async function recoverPositionAnswer(payload: AskPayload, body: Record<string,unknown>, env: Env, progress?: SseSend): Promise<AskPayload | null> {
  const sourceRows = payload.sources.filter((s): s is Record<string,unknown> => !!s && typeof s === 'object').map(row => saEvidenceRecord(row,env.SA_HANSARD_FULL_TEXT,String(body.query || '')))
  const sources = summarySources(sourceRows, 6000)
  if (!sources.length) return null
  const query = String(body.query || '')
  const question = String(body.position_question || '')
  // A detail follow-up (a cap, a cost, a duration, who qualifies) keeps every
  // figure inside its own quoted excerpt. A general "what did they say"
  // question may state a figure from elsewhere in the same verified speech.
  const detail = isPositionDetailQuestion(question)
  const folded = (text: string) => text.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
  try {
    const makePrompt = (repair: string) => summaryPrompt(query.slice(0,2000), {speaker:payload.scope?.speaker || ''}, sources) +
      '\nLatest reader question: ' + JSON.stringify(String(body.position_question || body.query || '').slice(0,2000)) +
      '\nAnswer the latest question specifically. Give its recorded date, attributed reason, stated cost or other requested detail. When the speeches do not state that detail, give the closest recorded statement on the topic and say which detail they leave out.' +
      '\nDescribe the politician’s own documented position in past tense from the indexed speaker’s first speaking turn. Keep each proposal’s eligibility, duration, amount and lower-of conditions together. Use up to four short points from distinct original speeches, one speech per point. Each point cites an exact contiguous excerpt of up to 1,000 characters from that speech’s passage, with every stated number inside that excerpt. Give the speaker’s stated costing with attribution when supplied. Use a single concrete policy proposal or attributed position per point, with its own date and evidence.' +
      repair
    // The evidence travels in the prompt's user template, not `query`: the
    // platform caps `query` at 20,000 characters (422 above it), which used to
    // drop all but three to five originals. The template is format-style, so
    // literal braces are doubled; only the {question} tag stays live.
    // Budget ~15k tokens: ten originals at their full 5,600-character evidence
    // windows fit; a 62k template was accepted live.
    const POSITION_PROMPT_CHARS = 60000
    const attempt = async (repair: string): Promise<{ summary: SearchSummary | null; drafted: string[]; points: { text: string; citations: { id: string; quote: string }[] }[] }> => {
      let prompt = makePrompt(repair)
      while (sources.length && prompt.length > POSITION_PROMPT_CHARS) { sources.pop(); prompt = makePrompt(repair) }
      if (!sources.length) return { summary: null, drafted: [], points: [] }
      const answer = await summaryModelAnswer(await kbFetch(env, '/ask', {
        body:{query:String(body.position_question || body.query || '').slice(0,2000),top_k:1,reranker:'noop',generative_model:env.POSITION_RECOVERY_MODEL || 'openai-compatible',max_tokens:2600,
          prompt:{system:SEARCH_SUMMARY_SYSTEM + ' Return only valid JSON in the requested points-and-citations schema, with no other text.',
            user:prompt.replace(/[{}]/g, brace => brace + brace) + '\nReader question: {question}'}},
        headers:{'x-synchronous':'true'},signal:AbortSignal.timeout(40_000),
      }))
      if (!answer) return { summary: null, drafted: [], points: [] }
      const draft = normalizePositionDraft(answer, sources)
      // What the model offered before verification, so a failed first attempt
      // can still answer (uncited) or be retried with the reason.
      let points: { text: string; citations: { id: string; quote: string }[] }[] = []
      try {
        const parsed = JSON.parse(draft) as { points?: { text?: unknown; citations?: { id?: unknown; quote?: unknown }[] }[] }
        points = (Array.isArray(parsed.points) ? parsed.points : []).flatMap(point => typeof point?.text === 'string' && point.text.trim()
          ? [{ text: point.text, citations: (Array.isArray(point.citations) ? point.citations : []).flatMap(c => typeof c?.id === 'string' ? [{ id: c.id, quote: typeof c.quote === 'string' ? c.quote : '' }] : []) }] : [])
      } catch { /* not JSON: nothing was drafted */ }
      const drafted = points.map(point => point.text)
      const summary = parseSearchSummary(draft, sources, true, { maxPoints: 4, wordBudget: 220, maxQuote: 1200 })
      if (!summary) return { summary: null, drafted, points }
      // Keep useful verified points when another point quotes a title or strays
      // onto an unrelated topic mentioned elsewhere in a long speech.
      summary.points = summary.points.filter(point => point.source_ids.length === 1 &&
        point.source_ids.every(id => {
          const source = summary.sources.find(source => source.id === id)
          const evidence = point.evidence?.[id] || []
          if (!source || !evidence.length) return false
          // The excerpt is judged with its surroundings in the verified original:
          // "cap arrivals at 130,000" answers an immigration question when the
          // sentences around it are about immigration.
          const around = (quote: string) => { const at = folded(source.snippet).indexOf(folded(quote).slice(0, 60)); return at < 0 ? quote : folded(source.snippet).slice(Math.max(0, at - 300), at + quote.length + 300) }
          return !!(positionEvidence(evidence.join(' '), query) || positionEvidence(around(evidence[0]), query)) &&
            positionPointSupported(point.text, evidence.join(' '), question, source.date, detail ? '' : source.snippet) &&
            evidence.every(quote => quotedInOrder(quote, source.snippet))
        })).slice(0,4)
      return { summary, drafted, points }
    }
    let { summary, drafted, points } = await attempt('')
    // Every drafted point failed a check (usually a figure outside its excerpt,
    // or an excerpt that is not verbatim). Since 16 Oct the draft answers as it
    // stands, uncited, unless it crosses a hard line; only a draft with nothing
    // left gets one more try, told what went wrong.
    // Each drafted point stands as an uncited line; quotation marks stay only around words its passages hold.
    const loose = !summary?.points.length && points.length ? points.slice(0, 4).flatMap(point => {
      const ids = point.citations.map(c => c.id).filter(id => sources.some(s => s.id === id)), own = sources.filter(s => ids.includes(s.id))
      const text = repairQuotes(point.text.replace(/\s+/g, ' ').trim(), (own.length ? own : sources).map(s => s.snippet).join('\n'), () => {})
      return /[\p{L}\p{N}]/u.test(text) ? [{ text, ids }] : []
    }) : null
    if (loose?.length) {
      let text = '**From their speeches**\n\n'
      for (const point of loose) {
        const dates = [...new Set(point.ids.flatMap(id => {
          const source = sources.find(s => s.id === id)
          const date = source?.date?.slice(0,10) || source?.title.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
          return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [date] : []
        }))]
        text += '- ' + point.text + (dates.length ? ' (' + dates.map(shortDate).join('; ') + ')' : '') + '\n'
      }
      return {answer:text.trim(),citations:{},scope:payload.scope,answer_status:'uncited',machine_written:true,sources:sources.map(source => ({...sourceRows.find(s => s.href === source.href)!,resource:source.id,cited:false}))}
    }
    if (!summary?.points.length && drafted.length) {
      await progress?.('status', { phase: 'writing', attempt: 2 })
      ;({ summary } = await attempt('\nA previous attempt failed verification and was discarded. Its points were: ' + JSON.stringify(drafted.slice(0, 4)) +
        ' Write the answer again so that each point is supported by one contiguous verbatim excerpt from its own passage containing every number, year, amount and duration the point states; leave out any point that cannot be quoted that way.'))
    }
    if (!summary?.points.length) return null
    const used = new Set(summary.points.flatMap(point => point.source_ids))
    summary.sources = summary.sources.filter(source => used.has(source.id)).map(source => ({...source,
      evidence:[...new Set(summary.points.flatMap(point => point.evidence?.[source.id] || []))],
    }))
    let text = '**From their speeches**\n\n'
    const citations: Record<string,number[][]> = {}
    for (const point of summary.points) {
      text += '- ' + point.text
      const dates = [...new Set(point.source_ids.flatMap(id => {
        const source = sources.find(s => s.id === id)
        const date = source?.date?.slice(0,10) || source?.title.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
        return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [date] : []
      }))]
      if (dates.length) text += ' (' + dates.map(shortDate).join('; ') + ')'
      const end = Array.from(text).length
      for (const id of point.source_ids) (citations[id] ||= []).push([end-1,end])
      text += '\n'
    }
    // Every original the model read is listed, as on the ordinary path: the
    // cited ones carry their verified excerpts, the rest stay "retrieved only".
    const cited = new Map(summary.sources.map(source => [source.href, source]))
    return {answer:text.trim(),citations,scope:payload.scope,sources:sources.map(source => {
      const row = sourceRows.find(s => s.href === source.href)!
      const hit = cited.get(source.href)
      return hit ? {...row,resource:hit.id,cited:true,snippet:hit.evidence.join(' … ')} : {...row,resource:source.id,cited:false}
    })}
  } catch { return null }
}

/** A short overview grounded only in the same filtered public search results. */
/** `generate` is false for a GET from anything but the installed apps (src/ask-guard.ts summaryMayGenerate): a crawler
 * or a prefetch gets a cached summary or none, never a model call. The website asks by POST. */
async function apiSearchSummary(request: Request, url: URL, env: Env, ctx: ExecutionContext, generate = true): Promise<Response> {
  const searchUrl = new URL(url)
  searchUrl.pathname = '/api/search-all'
  searchUrl.searchParams.set('page', '1')
  searchUrl.searchParams.set('per', '20')
  searchUrl.searchParams.set('sort', 'relevance')
  const response = await apiUnifiedSearch(request, searchUrl, env, ctx)
  if (!response.ok) return response
  const results = await response.json() as {results: Record<string, unknown>[]; index_version?: string; warnings?: string[]}
  const sources = summarySources((results.results || []).map(row => saEvidenceRecord(row,env.SA_HANSARD_FULL_TEXT,searchUrl.searchParams.get('q') || '')))
  if (!sources.length) return json({status:'empty', points:[], sources:[]})
  const query = (searchUrl.searchParams.get('q') || '').trim()
  const filters = Object.fromEntries(['kind','mode','speaker','party','state','topic','from','to','chamber','since','until','venue'].map(k => [k, searchUrl.searchParams.get(k) || '']))
  const key = cacheRequest('search-summary', await sha256Hex(JSON.stringify({version:SEARCH_SUMMARY_VERSION, epoch:env.CACHE_EPOCH, query, filters, sources, index:results.index_version})))
  const cached = await readGenerationCache(env, ctx, key)
  if (cached) return withCacheStatus(await Promise.resolve(cached), 'HIT', false)
  if (!generate) { const none = json({status:'empty', points:[], sources:[]}); none.headers.set('x-opax-summary', 'cached-only'); return none }
  const limited = await rateLimited(env.FOLLOWUPS_LIMITER, request)
  if (limited) return limited
  const unavailable = 'A cited summary is unavailable. Your matching records are still below.'
  const prompt = summaryPrompt(query,filters,sources)
  const askBody = (q: string) => ({query:q, top_k:1, reranker:'noop', generative_model:env.SEARCH_SUMMARY_MODEL || 'openai-compatible', max_tokens:4096,
    prompt:{system:SEARCH_SUMMARY_SYSTEM, user:'{question}'}})
  const repairPrompt = prompt + '\nWrite a fresh, short overview. Previous output failed source validation. Keep each sentence to one narrow factual point. Cite an EXACT passage or title for every named speaker and claim. Preserve supplied figures with their labels. Grants and contracts describe published award or invitation stages. Return only the required JSON.'
  const finish = (summary: SearchSummary) => ({status:'ready', ...summary, reviewed_count:sources.length, partial:!!results.warnings?.length})
  if (url.searchParams.get('stream') === '1') {
    // Streamed: each point goes out the moment its JSON object closes and
    // passes the same validation as the synchronous path; `done` carries the
    // full payload (and is what gets cached). A cache HIT above answers as
    // plain JSON, which the client also accepts.
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
    const writer = writable.getWriter()
    const encoder = new TextEncoder()
    const send = async (event: string, data: unknown): Promise<void> => writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(await saSendData(event,data,env,ctx))}\n\n`))
    ctx.waitUntil((async () => {
      try {
        const validator = summaryPointValidator(sources)
        const stream = new SummaryPointStream()
        const answer = await streamSummaryAnswer(env, askBody(prompt), async (text) => {
          for (const point of stream.push(text)) {
            if (stream.seen > 6) break
            const accepted = validator.accept(point)
            if (accepted) await send('point', { text: accepted.text, source_ids: accepted.source_ids })
          }
        }, AbortSignal.timeout(40_000))
        let summary = validator.result()
        if (!summary && answer) {
          const repaired = await summaryModelAnswer(await kbFetch(env, '/ask', { body: askBody(repairPrompt), headers:{'x-synchronous':'true'}, signal:AbortSignal.timeout(25_000) }))
          summary = repaired ? parseSearchSummary(repaired,sources) : null
          if (summary) for (const point of summary.points) await send('point', { text: point.text, source_ids: point.source_ids })
        }
        if (!summary) { await send('error', { error: unavailable }); return }
        const payload = finish(summary)
        storeGenerationCache(env, ctx, key, json(payload), 24*60*60)
        await send('done', payload)
      } catch {
        try { await send('error', { error: unavailable }) } catch { /* reader gone */ }
      } finally {
        try { await writer.close() } catch { /* already closed */ }
      }
    })())
    return new Response(readable, { headers: { ...SSE_HEADERS, 'x-opax-cache': 'MISS' } })
  }
  try {
    const generate = async (q: string) => summaryModelAnswer(await kbFetch(env, '/ask', { body: askBody(q), headers:{'x-synchronous':'true'}, signal:AbortSignal.timeout(25_000) }))
    const answer = await generate(prompt)
    let summary = answer ? parseSearchSummary(answer,sources) : null
    if (!summary && answer) {
      const repaired = await generate(repairPrompt)
      summary = repaired ? parseSearchSummary(repaired,sources) : null
    }
    if (!summary) return json({error:unavailable},502)
    const out = json(finish(summary))
    storeGenerationCache(env, ctx, key, out, 24*60*60)
    return withCacheStatus(out,'MISS',false)
  } catch { return json({error:unavailable},503) }
}

/** One streamed platform generation for the overview: answer text chunks go to
 * `onText` as they arrive; the whole answer comes back for the final parse. */
async function streamSummaryAnswer(env: Env, body: Record<string, unknown>, onText: (text: string) => Promise<void>, signal: AbortSignal): Promise<string> {
  const res = await kbFetch(env,'/ask',{
    headers: { accept: 'application/x-ndjson' },
    body,
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`summary failed (${res.status})`)
  let answer = ''
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const handle = async (line: string) => {
    let item: { type?: string; text?: string } | undefined
    try { item = (JSON.parse(line) as { item?: { type?: string; text?: string } }).item } catch { return }
    if (item?.type === 'answer' && typeof item.text === 'string' && item.text) { answer += item.text; await onText(item.text) }
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let at: number
    while ((at = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, at).trim(); buffer = buffer.slice(at + 1); if (line) await handle(line) }
  }
  buffer += decoder.decode()
  if (buffer.trim()) await handle(buffer.trim())
  return answer
}

// Narration is generated from server-loaded graph facts, never client-supplied amounts.
async function apiJourneyStory(request: Request, input: Record<string, unknown>, env: Env, ctx: ExecutionContext): Promise<Response> {
  const files: Record<string,string> = {federal:'/graph/money.json',qld:'/graph/money.qld.json',vic:'/graph/money.vic.json',tas:'/graph/money.tas.json'}
  const { jurisdiction, lens, focus } = input
  if (typeof jurisdiction !== 'string' || !Object.hasOwn(files,jurisdiction) || typeof lens !== 'string' || typeof focus !== 'string' || focus.length > 500) return json({error:'Invalid journey'},400)
  const graph = (await assetJson<StoryGraph>(env,files[jurisdiction]))
  const context = journeyStoryContext(graph,lens,focus)
  if (!context) return json({error:'Journey not available'},404)
  const key = cacheRequest('journey-story',await sha256Hex(JSON.stringify({version:STORY_VERSION,epoch:env.CACHE_EPOCH,context})))
  const cached = await readGenerationCache(env, ctx, key)
  if (cached) return withCacheStatus(cached,'HIT',false)
  const limited = await rateLimited(env.FOLLOWUPS_LIMITER,request)
  if (limited) return limited
  try {
    const generate = async (query: string) => {
      const response = await kbFetch(env,'/ask',{
        body:{query,top_k:1,reranker:'noop',generative_model:env.JOURNEY_STORY_MODEL || 'openai-compatible',max_tokens:4096,
          prompt:{system:JOURNEY_STORY_SYSTEM,user:'{question}'}},
        headers:{'x-synchronous':'true'},signal:AbortSignal.timeout(30_000),
      })
      if (!response.ok) return null
      const result = await response.json() as {answer?:string}
      return typeof result.answer === 'string' ? result.answer : null
    }
    const prompt = journeyStoryPrompt(context)
    const answer = await generate(prompt)
    let steps = answer ? parseJourneyStory(answer,context) : null
    if (!steps && answer) {
      const repaired = await generate(`${prompt}\n\nYour previous draft failed validation. Rewrite it. Every number must exactly match a supplied number: no newly rounded amounts or calculated percentages. Say a comparison in words if its number is not supplied. Use receipts, never donations. Each step needs its own valid evidence IDs. Return only the required JSON. Previous draft:\n${answer.slice(0,8000)}`)
      steps = repaired ? parseJourneyStory(repaired,context) : null
    }
    if (!steps) return json({error:'Story unavailable'},502)
    const out = json({steps,generated:true,version:STORY_VERSION})
    storeGenerationCache(env,ctx,key,out,7*24*60*60)
    return withCacheStatus(out,'MISS',false)
  } catch { return json({error:'Story unavailable'},503) }
}

// --- streamed asks -----------------------------------------------------------
// Without x-synchronous the platform answers as NDJSON, one {"item": {...}}
// per line (probed live 2026-09-02, see docs/STREAMING.md): `reasoning`
// tokens interleaved with EMPTY `answer` placeholders while the model thinks,
// then `answer` text chunks (~6 chars each), and only after the last word a
// single `retrieval` item carrying the full results, then `status`,
// `augmented_context`, `citations`, `metadata`, `consumption`. Nothing at
// all arrives until retrieval + rerank are done (~3-4s); visible text starts
// once reasoning ends (4-12s in); the tail lands ~1.5s after the last word.
//
// We re-emit that as Server-Sent Events the browser can render progressively:
//   event: status  {phase:'searching'}           the stream is open; retrieval in hand
//   event: status  {phase:'writing'}             first platform item: retrieval done
//   event: status  {phase:'reading', words}      the model is still thinking
//   event: delta   {text}                        answer text to append
//   event: retry   {reason:'refusal'|'empty'}    attempt one stumbled; text resets
//   event: done    {answer, citations, sources}  the synchronous payload, verbatim
//   event: error   {error}
// Refusal-looking text is held back until it can't be a refusal, so a retry
// never shows the reader a refusal that is about to be withdrawn.

class RefusalGate {
  private held = ''
  private open = false
  /** Returns the text safe to show now ('' while it could still be a refusal). */
  push(text: string): string {
    if (this.open) return text
    this.held += text
    const probe = this.held.trimStart().toLowerCase()
    if (REFUSAL_PREFIXES.some((p) => p.startsWith(probe) || probe.startsWith(p))) return ''
    this.open = true
    const out = this.held
    this.held = ''
    return out
  }
}

type SseSend = (event: string, data: unknown) => Promise<void>

/** One streamed platform call; deltas go out as they arrive. */
async function streamAskOnce(
  env: Env,
  body: Record<string, unknown>,
  send: SseSend,
  signal: AbortSignal,
  onProgress?: () => void,
): Promise<AskAnswer> {
  const res = await kbFetch(env, '/ask', {
    headers: {
      'content-type': 'application/json',
      accept: 'application/x-ndjson',
    },
    body,
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`ask failed (${res.status})`)

  let answer = ''
  let citations: Record<string, unknown> = {}
  let resources: Record<string, FindResource> | undefined
  let footnotes: Record<string, string> | undefined
  let augmented: AugmentedContext | undefined
  const footnoteStream = new FootnoteStream()
  let failure: string | null = null
  let words = 0
  let lastStatusAt = 0
  let begun = false
  const gate = new RefusalGate()

  const handle = async (line: string): Promise<void> => {
    let item: Record<string, unknown> | undefined
    try {
      item = (JSON.parse(line) as { item?: Record<string, unknown> }).item
    } catch {
      return // a torn line is the platform's problem, not a reason to drop the answer
    }
    if (!item) return
    onProgress?.()
    // The platform's first item of any kind means retrieval and rerank are
    // done and generation has begun (a model without a reasoning phase sends
    // no heartbeat before its first word, so this is the only signal).
    if (!begun) {
      begun = true
      await send('status', { phase: 'writing' })
    }
    switch (item.type) {
      case 'answer': {
        const text = typeof item.text === 'string' ? item.text : ''
        if (!text) return // reasoning-phase placeholder
        answer += text
        const out = gate.push(body.citations === 'llm_footnotes' ? footnoteStream.push(text) : text)
        if (out) await send('delta', { text: out })
        return
      }
      case 'reasoning': {
        const text = typeof item.text === 'string' ? item.text : ''
        if (/^\s/.test(text)) words++
        // A quiet phase that can run ten seconds: a heartbeat every 2s
        // (throttled so a role=status label isn't chattering at readers).
        const now = Date.now()
        if (now - lastStatusAt >= 2000) {
          lastStatusAt = now
          await send('status', { phase: 'reading', words })
        }
        return
      }
      case 'retrieval':
        resources = (item.results as { resources?: Record<string, FindResource> } | undefined)?.resources
        return
      case 'footnote_citations':
        footnotes = (item.footnote_to_context as Record<string, string> | undefined) ?? {}
        return
      case 'augmented_context':
        augmented = item.augmented as AugmentedContext | undefined
        return
      case 'citations':
        citations = (item.citations as Record<string, unknown> | undefined) ?? {}
        return
      case 'status':
        // "0" success; "-1" error; "-2"/"-3" no context / no retrieval data
        // (the latter two still carry the platform's own refusal text).
        if (String(item.code) === '-1') failure = String(item.status ?? 'error')
        return
      case 'error':
        failure = String(item.error ?? 'error')
        return
      default:
        return
    }
  }

  // Line-split as bytes arrive: the retrieval item alone is ~80KB and can
  // straddle chunks; nothing else needs holding.
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (line) await handle(line)
    }
  }
  buffer += decoder.decode()
  if (buffer.trim()) await handle(buffer.trim())

  if (failure && !answer.trim()) throw new Error(`ask failed (${failure})`)
  const tail = gate.push(footnoteStream.push('', true))
  if (tail) await send('delta', { text: tail })
  return { answer, citations, citation_footnote_to_context: footnotes, augmented_context: augmented, retrieval_results: { resources } }
}

/** streamAskOnce under a stall timer: no item at all within stallMs aborts the attempt. */
async function streamAskGuarded(
  env: Env,
  body: Record<string, unknown>,
  send: SseSend,
  parent: AbortSignal,
  stallMs: number,
): Promise<AskAnswer> {
  const ac = new AbortController()
  const onParentAbort = (): void => ac.abort()
  parent.addEventListener('abort', onParentAbort)
  let progressed = false
  const timer = setTimeout(() => {
    if (!progressed) ac.abort()
  }, stallMs)
  try {
    return await streamAskOnce(env, body, send, ac.signal, () => {
      progressed = true
      clearTimeout(timer)
    })
  } finally {
    clearTimeout(timer)
    parent.removeEventListener('abort', onParentAbort)
  }
}

function apiAskStream(
  body: Record<string, unknown>,
  env: Env,
  ctx: ExecutionContext,
  opts: { onDone?: (payload: AskPayload) => void; cacheStatus: CacheStatus; records: AskRecords; scope?: AskScope; askedAs?: string | null; overview?: OverviewPack; overviewIntent?: boolean; recentIntent?: boolean; firstBudget?: AskDeadline },
): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()
  const upstream = new AbortController()
  let clientGone = false
  const send: SseSend = async (event, data) => {
    if (clientGone) return
    try {
      await writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(await saSendData(event,data,env,ctx))}\n\n`))
    } catch {
      // The reader left (a newer question aborted this one): stop paying
      // the platform for words nobody will see.
      clientGone = true
      upstream.abort()
    }
  }

  const checkedSend: SseSend = isPositionBody(body) || opts.overview || opts.overviewIntent || opts.recentIntent ? async (event, data) => { if (event !== 'delta') await send(event, data) } : send
  const attempt = (b: Record<string,unknown>, stallMs: number, verification = false) => {
    const work = (signal: AbortSignal) => streamAskGuarded(env,b,checkedSend,AbortSignal.any([upstream.signal,signal]),stallMs)
    return opts.firstBudget ? opts.firstBudget.run(work,verification ? OVERVIEW_VERIFICATION_MS : opts.firstBudget.remaining) : work(upstream.signal)
  }
  ctx.waitUntil(
    (async () => {
      try {
        // The question is read and the retrieval is in hand: the waiting
        // state can move on before the platform has sent a byte (3-4 s).
        await send('status', { phase: 'searching' })
        const t0 = Date.now()
        let result: AskAnswer
        try {
          result = await attempt(body, ASK_STALL_MS)
        } catch (err) {
          // The reader left: nothing to recover. Otherwise the platform stalled
          // or answered with an error status — one lighter attempt.
          if (clientGone || upstream.signal.aborted || opts.firstBudget?.signal.aborted) throw err
          await send('retry', { reason: 'slow' })
          result = await attempt(lighterAsk(body), ASK_STALL_MS * 2)
        }
        // An empty answer is a reasoning burn whatever the retrieval; a
        // refusal is only retried over a healthy one (the sync rule) — and
        // only when the first attempt was quick enough that a second is
        // not what tips the reader into a two-minute wait.
        const quick = Date.now() - t0 < ASK_RETRY_BUDGET_MS
        if (isRefusal(result) && (quick || !(result.answer ?? '').trim()) && (healthyRetrieval(result) || !(result.answer ?? '').trim())) {
          await send('retry', { reason: (result.answer ?? '').trim() ? 'refusal' : 'empty' })
          const again = opts.firstBudget ? await attempt(body,ASK_STALL_MS) : await streamAskOnce(env, body, checkedSend, upstream.signal)
          if (!isRefusal(again)) result = again
        }
        let payload = askPayload(result, opts.records, opts.scope, await loadPeople(env), !!opts.overview)
        if (!clientGone && isPositionBody(body) && payload.sources.length && (isEvidenceGap(payload.answer) || !Object.keys(payload.citations).length || hasUnsupportedQuotes(payload, result))) {
          payload = await recoverPositionAnswer(payload, body, env) || payload
        }
        if (!clientGone && !isPositionBody(body) && !isRefusal(result) && payload.sources.length && (!Object.keys(payload.citations).length || hasUnsupportedQuotes(payload, result))) {
          await send('retry', { reason: 'citations' })
          try {
            const retryBody = Object.keys(payload.citations).length ? body : legacyCitationsAsk(body)
            const fallback = await attempt(hasUnsupportedQuotes(payload, result) ? quoteRecoveryAsk(retryBody) : retryBody, ASK_STALL_MS,true)
            if (!isRefusal(fallback)) { result = fallback; payload = askPayload(result, opts.records, opts.scope, await loadPeople(env), !!opts.overview) }
          } catch {
            // The final quotation check below falls back to evidence if recovery fails.
          }
        }
        payload = looseAnswer(payload, result)
        payload = withAskedAs(payload, opts.askedAs)
        payload = await overviewPayload(payload, opts.overview, env, opts.overviewIntent, opts.overviewIntent || opts.recentIntent)
        await joinMixedSpeakers(payload.sources as SearchResult[], env.ASSETS)
        payload = withoutSaLabel(payload)
        await send('done', payload)
        // Cached from the `done` payload — the same bytes the reader got —
        // even when the reader left early (the answer was paid for).
        opts.onDone?.(payload)
      } catch (err) {
        if (!clientGone) await send('error', { error: err instanceof Error ? err.message : String(err), ...(opts.firstBudget ? {final:true} : {}) })
      } finally {
        try {
          await writer.close()
        } catch {
          /* already gone */
        }
      }
    })(),
  )

  return new Response(readable, { headers: { ...SSE_HEADERS, 'x-opax-cache': opts.cacheStatus } })
}

/**
 * The position path as Server-Sent Events. Its answer is built whole (the
 * originals are read and bounded before one generation call), so there are
 * no deltas to stream; what the reader gets instead is the shape of the
 * wait: `searching` the moment the stream opens, `retrieved` with the
 * speeches found, `writing` once generation starts, then `done` carrying the
 * synchronous payload verbatim. An error here is `final`: the browser must
 * not fall back to the synchronous call and pay for the same failure twice.
 */
function streamPositionAnswer(
  input: AskInput,
  body: Record<string, unknown>,
  env: Env,
  ctx: ExecutionContext,
  opts: { onDone?: (payload: AskPayload) => void; cacheStatus: CacheStatus; askedAs?: string | null },
): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()
  let clientGone = false
  const send: SseSend = async (event, data) => {
    if (clientGone) return
    try {
      await writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(await saSendData(event,data,env,ctx))}\n\n`))
    } catch {
      clientGone = true
    }
  }
  ctx.waitUntil(
    (async () => {
      try {
        await send('status', { phase: 'searching' })
        const payload = withAskedAs(await documentedPositionAnswer(input, body, env, ctx, send), opts.askedAs)
        await joinMixedSpeakers(payload.sources as SearchResult[], env.ASSETS)
        await send('done', payload)
        // Cached from the `done` payload even when the reader left early.
        opts.onDone?.(payload)
      } catch {
        if (!clientGone) await send('error', { error: 'The speech records are temporarily unavailable. Please try again.', final: true })
      } finally {
        try {
          await writer.close()
        } catch {
          /* already gone */
        }
      }
    })(),
  )
  return new Response(readable, { headers: { ...SSE_HEADERS, 'x-opax-cache': opts.cacheStatus } })
}

// --- follow-up questions (the chat's "Ask next" chips) ----------------------
// Ported from corpuskit's follow-up generator. The grounding idea: a follow-up
// is by definition not answered by the answer above it, so the answer cannot
// be its evidence — but the passages retrieved FOR that answer can be. A
// candidate is shipped only when the model copies out the sentence from those
// passages that answers it, which makes the question demonstrably answerable
// from the corpus and phrased around specifics the next retrieval will find.
// Candidates that echo the question already asked, ask about documents as
// objects, or can't be grounded are dropped; offering nothing beats offering
// a question the record would refuse.

const FOLLOWUP_WANT = 3 // shown; we ask for twice this because some fail the tests
const FOLLOWUP_PASSAGE_BUDGET = 6000
const FOLLOWUP_ANSWER_BUDGET = 2500
const FOLLOWUP_MIN_CONTEXT = 200

/** Collapse whitespace and cut on a word boundary, never mid-word. */
function clipText(raw: string, limit: number): string {
  const text = raw.replace(/\s+/g, ' ').trim()
  if (text.length <= limit) return text
  const stop = text.lastIndexOf(' ', limit)
  return text.slice(0, stop > limit / 2 ? stop : limit).trim()
}

/**
 * The retrieved passages as one block of corpus text. Every passage gets an
 * equal share of the budget rather than the first taking it all: the top hit
 * is usually what the answer already used, so the unspent material — where a
 * good follow-up comes from — sits further down the list.
 */
function passageContext(passages: { title: string; text: string }[]): string {
  const usable = passages.filter((p) => p.text.trim().length > 0)
  if (usable.length === 0) return ''
  const share = Math.max(300, Math.floor(FOLLOWUP_PASSAGE_BUDGET / usable.length))
  return usable.map((p) => `${clipText(p.title, 160)}: ${clipText(p.text, share)}`).join('\n\n')
}

/** Normalise quotes/dashes/whitespace so grounding survives model tidying. */
function flattenText(value: string): string {
  return value
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Six words in a row is not something a model invents about a passage it is
 * looking at — demanding character-perfect reproduction would test copyist
 * skill, not groundedness.
 */
function evidenceIsGrounded(evidence: string, excerpt: string): boolean {
  const haystack = flattenText(excerpt)
  const needle = flattenText(evidence)
  if (!haystack) return true
  if (haystack.includes(needle)) return true
  const words = needle.split(' ').filter(Boolean)
  if (words.length < 6) return false
  for (let i = 0; i + 6 <= words.length; i++) {
    if (haystack.includes(words.slice(i, i + 6).join(' '))) return true
  }
  return false
}

const SCAFFOLDING = new Set(
  ('what which when where whose whom does done this that these those they them their there here ' +
    'been being have from with about into than then were was are the and for any how why who ' +
    'much many more most said says tell show give given make made take taken')
    .split(' '),
)

function stemWord(word: string): string {
  let out = word
  if (out.endsWith('ies') && out.length > 4) out = `${out.slice(0, -3)}y`
  else if (out.endsWith('s') && !out.endsWith('ss') && out.length > 3) out = out.slice(0, -1)
  if (out.endsWith('ing') && out.length > 5) out = out.slice(0, -3)
  else if (out.endsWith('ed') && out.length > 4) out = out.slice(0, -2)
  return out
}

function topicWords(value: string): Set<string> {
  return new Set(
    value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
      .filter((word) => word.length > 3 && !SCAFFOLDING.has(word))
      .map(stemWord),
  )
}

/**
 * Measured against the candidate's own topic words, not the union: a follow-up
 * that adds a new subject scores low even when it repeats the original one.
 */
function isEchoOfQuestion(candidate: string, asked: string): boolean {
  const mine = topicWords(candidate)
  if (mine.size === 0) return true
  const theirs = topicWords(asked)
  let shared = 0
  for (const word of mine) if (theirs.has(word)) shared++
  return shared / mine.size >= 0.7
}

const ABOUT_THE_OBJECT =
  /^(who (wrote|authored|published|funded|commissioned|produced|prepared)|when (was|is) (it|this)|what (year|type|kind) of|who (is|was) (it|this) (for|written for)|what is this (document|report|resource))/i

/**
 * A kept follow-up carries its proof: the evidence sentence and the title of
 * the passage that grounds it. The chip's question was proven against the
 * PREVIOUS answer's retrieval — re-asking it fresh can miss that passage
 * (retrieval-vocabulary mismatch) and force an honest "not enough data"
 * refusal of a question we guaranteed was answerable. The client sends the
 * evidence back as a context turn when the chip is clicked, so the grounding
 * survives the seam between generation and send.
 */
function selectFollowUps(
  candidates: { question?: string; evidence?: string }[],
  asked: string,
  passages: { title: string; text: string }[],
  context: string,
): { question: string; evidence: string; source: string }[] {
  if (!context.trim()) return [] // nothing to prove a follow-up against
  const kept: { question: string; evidence: string; source: string }[] = []
  for (const candidate of candidates) {
    if (kept.length >= FOLLOWUP_WANT) break
    const question = (candidate.question ?? '').trim()
    const evidence = (candidate.evidence ?? '').trim()
    if (!question.endsWith('?')) continue
    const words = question.split(/\s+/).length
    if (words < 4 || words > 16) continue
    if (flattenText(evidence).length < 25) continue
    if (ABOUT_THE_OBJECT.test(question)) continue
    if (isEchoOfQuestion(question, asked)) continue
    if (!evidenceIsGrounded(evidence, context)) continue
    if (kept.some((k) => k.question.toLowerCase() === question.toLowerCase())) continue
    // Three follow-ups that are each other's rewording waste all three slots.
    if (kept.some((k) => isEchoOfQuestion(question, k.question))) continue
    const source = passages.find((p) => evidenceIsGrounded(evidence, p.text))?.title ?? ''
    kept.push({ question, evidence, source })
  }
  return kept
}

/**
 * Candidates come back as plain text lines ("Q: … || EV: …") rather than
 * answer_json_schema: the KB's generation is BYOK OpenRouter → DeepSeek, and
 * the provider 412s the platform's structured-output request ("Unknown LLM
 * exception … 400 Provider returned error"). A line format survives any
 * provider, and the accept filter downstream doesn't care how candidates
 * arrived — ungrounded ones are dropped the same way.
 */
function parseFollowUpLines(answerText: string): { question: string; evidence: string }[] {
  const out: { question: string; evidence: string }[] = []
  for (const line of answerText.split('\n')) {
    const m = line.match(/^\s*(?:[-*\d.)\s]{0,4})Q:\s*(.+?)\s*\|\|\s*EV:\s*(.+?)\s*$/i)
    if (m) out.push({ question: m[1], evidence: m[2] })
  }
  return out
}

async function apiFollowups(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { question, answer, passages, person: personName } = ((await request.json().catch(() => ({}))) ?? {}) as {
    question?: string
    answer?: string
    person?: string
    passages?: Record<string,unknown>[]
  }
  // Always 200 with a possibly-empty list: follow-ups are an extra, never an error.
  if (!question?.trim() || !answer?.trim()) return json({ questions: [] })
  const inputPassages = (Array.isArray(passages) ? passages : []).filter(p => p && typeof p === 'object' && !Array.isArray(p))
  const restricted = inputPassages.some(p => isSaHansard(p) || (!p.kind && !p.source && !p.state && !p.labels))
  // Older clients may send a previous answer containing full source quotations.
  const priorAnswer = restricted ? saEvidenceText({},answer,env.SA_HANSARD_FULL_TEXT,'',true) : answer
  const clean = remunerationFollowupPassages(inputPassages)
    .map(p => saEvidenceRecord(p,env.SA_HANSARD_FULL_TEXT,question, !p.kind && !p.source && !p.state && !p.labels))
    .map((p) => ({
      title: String(p?.title ?? '').slice(0, 300),
      text: String(p?.text ?? '').slice(0, 4000),
      kind: p?.kind === 'speech' || p?.kind === 'bill' ? p.kind : undefined,
      cited: p?.cited === true,
    }))
    .filter((p) => p.text.trim().length > 0)
    .slice(0, 12)
  const context = passageContext(clean)
  if (personName) {
    const person = (await loadPeople(env)).byFold.get(foldName(personName))
    if (person) {
      const topics = Object.entries(TOPIC_NAMES).filter(([,name])=>answer.toLowerCase().includes(name.toLowerCase())).map(([slug,name])=>({slug,name,count:0,recent_count:null}))
      const questions = personFollowups(answer,clean,{name:person.name,party:null,electorate:'',speeches:0,topics,recent_from:'',as_of:'',complete:false,profile:'',votes:'',interests:''})
      if (questions.length >= 2) return json({questions})
    }
  }
  if (context.length < FOLLOWUP_MIN_CONTEXT) return json({ questions: [] })

  // The input is the whole story (question, answer, passages): the same
  // answer asks for the same follow-ups. Cached a day; an ask HIT replays
  // the same answer, so its follow-ups are a HIT here too.
  const url = new URL(request.url)
  const cacheKey = cacheRequest(
    'followups',
    await sha256Hex(
      JSON.stringify({ epoch: env.CACHE_EPOCH, question: question.trim().toLowerCase(), answer: answer.trim(), passages: clean }),
    ),
  )
  const bypass = cacheBypass(request, url)
  if (!bypass) {
    const hit = await caches.default.match(cacheKey)
    if (hit) return withCacheStatus(await Promise.resolve(hit), 'HIT', false)
  }
  const limited = await rateLimited(env.FOLLOWUPS_LIMITER, request)
  if (limited) return limited
  const cacheStatus: CacheStatus = bypass ? 'BYPASS' : 'MISS'

  const asked = FOLLOWUP_WANT * 2
  const prompt = [
    `Write ${asked} follow-up questions for a reader who has just been given the answer below.`,
    ASK_EVIDENCE_RULES,
    'Use the retrieved passages to explore details beyond the answer already given.',
    '',
    `QUESTION ALREADY ASKED: ${clipText(question, 500)}`,
    '',
    'Answer already given (find the next useful detail):',
    clipText(priorAnswer, FOLLOWUP_ANSWER_BUDGET),
    '',
    '--- RETRIEVED PASSAGES (the only source a follow-up may draw on) ---',
    context,
    '--- END RETRIEVED PASSAGES ---',
    '',
    'Each question uses under 12 words and a question mark, phrased as a person would type it. Explore a detail the answer left open: an unexplained figure or term, or a related finding in the passages. Name the members, bills, programs or inquiries involved. Use Australian English.',
    'With each question, copy the exact sentence from the retrieved passages that answers it. Choose questions whose answers are explicitly present in those passages.',
    '',
    `Reply with exactly ${asked} lines and nothing else, each formatted as:`,
    'Q: <the question> || EV: <the copied sentence>',
  ].join('\n')

  try {
    // Synchronous /ask, like the production answers, on the model pinned by
    // FOLLOWUPS_MODEL (the OpenRouter slot, so it bills there). History: the
    // Flash preset once had reasoning on and spent the whole output budget
    // thinking, returning an empty answer, which is why this ran on the
    // platform's gemini-2.5-flash-lite until 2026-09-12; reasoning is off on
    // the preset now, and a platform-native name here burns ARAG tokens.
    // The platform still retrieves against the prompt; that context is
    // incidental and the grounding filter below only trusts OUR passages.
    const res = await kbFetch(env, '/ask', {
      body: { query: prompt, top_k: 5, max_tokens: 4096, generative_model: env.FOLLOWUPS_MODEL || 'openai-compatible' },
      headers: { 'x-synchronous': 'true' },
    })
    if (!res.ok) return withCacheStatus(json({ questions: [] }), cacheStatus, false)
    const data = (await res.json()) as { answer?: string }
    const candidates = parseFollowUpLines(data.answer ?? '')
    const questions = selectFollowUps(candidates, question, clean, context)
    const out = json({ questions })
    // An empty list may be a model stumble — never pin that for a day.
    if (questions.length > 0) cacheStore(ctx, cacheKey, out, FOLLOWUPS_CACHE_TTL)
    return withCacheStatus(out, cacheStatus, false)
  } catch {
    return withCacheStatus(json({ questions: [] }), cacheStatus, false)
  }
}

// Briefs of speech turns under this many words had a 12% serious-error rate;
// the turn text is short enough to show whole. Speech turns only: press
// releases, research notes and grants keep their summaries at any length.
// The web clients mirror this number (SHORT_TURN_WORDS in app.js and
// timemachine.js) to leave short turns out of /api/brief.
const SHORT_TURN_WORDS = 80
/**
 * Whether a speech turn is too short for a brief: its metadata word_count
 * when that is a number, else the words of the text in hand. An unknown
 * length is not short, so the brief stays (fail open).
 */
function shortTurn(wordCount: unknown, text = ''): boolean {
  const words = typeof wordCount === 'number' && Number.isFinite(wordCount) ? wordCount : text.split(/\s+/).filter(Boolean).length
  return words > 0 && words < SHORT_TURN_WORDS
}

/**
 * One document, cached an hour: summaries and topic labels arrive over time
 * from the enrichment passes, and an hour is the balance between a page
 * that costs a KB call and a page that lags the pass. 404s are not cached
 * (the doc may land in the next sync).
 */
async function apiResource(request: Request, url: URL, slug: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (/^news-\d+$/.test(slug)) return json({ error: 'News articles are no longer part of the record' }, 410)
  if (!isPublicSlug(slug)) return json({ error: 'bad slug' }, 400)
  // The app and crawler read the same full-member static record where exported.
  if (DIVISION_SLUG_RE.test(slug) && env.ASSETS) {
    const res=await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/divisions/${encodeURIComponent(slug)}.json`))
    if(res.ok){
      const d=await res.json() as Division
      if(d.members?.length){
        const names=(vote:string)=>d.members!.filter(m=>m.vote===vote).map(m=>m.name)
        return json({slug,title:d.name || d.question,speaker:null,speaker_attribution:null,url:d.source_url,
          labels:{kind:'division',state:d.jurisdiction,chamber:d.house,result:d.result},topics:[],summary:null,
          metadata:{date:d.date,division_id:d.key,ayes_count:d.ayes,noes_count:d.noes,ayes:names('aye'),noes:names('no'),paired:names('paired')},
          // Who voted against the rest of their party (public/division-against-party.js), outside text and
          // metadata so Ask's record reads are unchanged; null when nobody did.
          voted_against_party:votedAgainstParty(d),
          text:`${d.question || d.name || ''}\n${d.date}, ${d.house}. Ayes ${d.ayes}: ${names('aye').join(', ')}. Noes ${d.noes}: ${names('no').join(', ')}.`})
      }
    }
  }
  // Retire stale cached metadata only for the reviewed records.
  const isRelease = slug.startsWith('press-')
  const reviewedQuotes = isRelease && slug === vicNewYearSlug
  const cacheName = reviewedQuotes ? 'resource-press-vic-quotes-v1'
    : isRelease ? 'resource-press-v3'
    : /^speech-(?:1639867|1639905|1640014|1640097|1640137)$/.test(slug) ? 'resource-vic-turns-v1' : 'resource-body-v5-hearing-citations'
  const cacheKey = cacheRequest(cacheName, `${encodeURIComponent(env.CACHE_EPOCH)}/${slug}`)
  const bypass = cacheBypass(request, url)
  if (!bypass) {
    const hit = await caches.default.match(cacheKey)
    if (hit) return withCacheStatus(await Promise.resolve(hit), 'HIT')
  }
  const res = await kbFetch(
    env,
    `/slug/${slug}?show=basic&show=origin&show=extra&show=values&show=extracted&extracted=text`,
    {signal:request.signal},
  )
  if (res.status === 404) return json({ error: 'not found' }, 404)
  if (!res.ok) return json({ error: `resource fetch failed (${res.status})` }, 502)
  const raw = (await res.json()) as {
    id?: string
    title?: string
    origin?: { collaborators?: string[]; url?: string }
    usermetadata?: { classifications?: { labelset: string; label: string }[] }
    computedmetadata?: {
      field_classifications?: { classifications?: { labelset: string; label: string }[] }[]
    }
    extra?: { metadata?: Record<string, unknown> }
    data?: { texts?: Record<string, { value?: { body?: string } }> }
  }
  const r = isRelease ? correctPressResource(slug, raw) : raw
  // Source publishers use body or t-body. Prefer the standard family when
  // both exist, and never include generated summary fields in the source text.
  const texts = r.data?.texts ?? {}
  const standardBodyKeys = Object.keys(texts).filter((k) => /^body(?:-\d+)?$/.test(k))
  const sourceBodyKeys = standardBodyKeys.length ? standardBodyKeys
    : Object.keys(texts).filter((k) => /^t-body(?:-\d+)?$/.test(k))
  const bodyText = sourceBodyKeys
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((k) => texts[k]?.value?.body ?? '')
    .join('')
  const labels: Record<string, string> = {}
  for (const c of r.usermetadata?.classifications ?? []) labels[c.labelset] = c.label
  const metadata = { ...r.extra?.metadata }
  // Internal job limits and run IDs are not source metadata.
  delete metadata.enrichment_budget
  // PM Transcripts titles stored entity-encoded (speeches-press-005): decoded at read time.
  const press = pressHeadlineAndText(slug, metadata.headline, bodyText)
  if (press.headline !== metadata.headline) metadata.headline = press.headline
  if (reviewedQuotes) {
    const quotes = reviewedReleaseQuotes(r, await sha256Hex(bodyText))
    if (quotes) metadata.quoted_speakers = quotes
  }
  const witness = isWitness({ ...labels, ...metadata })
  const speaker = DIVISION_SLUG_RE.test(slug) ? null : r.origin?.collaborators?.[0] ?? null
  const scope = witness ? null : await speakerAttribution(env, speaker)
  const outside = scope && !belongsToScope({ ...labels, ...metadata, speaker }, scope)
  if (witness || outside) {
    if (witness) labels.speaker_type = 'witness'
    delete labels.party
    metadata.person_id = null
    metadata.electorate = null
  }
  // Topic labels are written by the enrichment task at the FIELD level
  // (computedmetadata.field_classifications — the level the /find topic
  // filter matches), never resource usermetadata, and a speech can carry
  // several. Kept out of `labels` (single-value by shape) on purpose.
  const topics: string[] = []
  for (const fc of r.computedmetadata?.field_classifications ?? []) {
    for (const c of fc.classifications ?? []) {
      if (c.labelset === 'topic' && !topics.includes(c.label)) topics.push(c.label)
    }
  }
  const vic = labels.source === 'vic_hansard' && !witness && !outside && !r.origin?.url
    ? await reviewedVicProof(slug, speaker, labels, metadata, press.text) : null
  // Only the proof review can establish that a second anchor belongs to this body.
  if (labels.source === 'vic_hansard') delete metadata.hansard_continuation
  if (vic) Object.assign(metadata, vic.metadata)
  const hearing = labels.kind === 'speech' && labels.chamber === 'senate_committee' &&
    labels.source === 'committee_senate' && labels.state === 'federal' && metadata.citation_anchor
    ? await hearingCitation(<T>(path: string) => assetJson<T>(env, path), metadata, bodyText).catch(() => null) : null
  // Machine summary written by the enrichment pass (ask-task, destination
  // "summary"): lands as the text field "da-summary-t-body". Optional, and
  // withheld from a short speech turn, whose own text is shown instead.
  const brief = labels.kind === 'speech' && (metadata.chamber_decision || metadata.hansard_continuation || shortTurn(metadata.word_count, press.text)) ? null : texts['da-summary-t-body']?.value?.body?.trim() || null
  const [presentation] = await joinMixedSpeakers([{resource: r.id || '', speaker_type: labels.speaker_type,
    ...speechPresentation(labels.speaker_type, metadata, r.title || slug)}], env.ASSETS)
  if (labels.speaker_type === 'multi_speaker') { delete labels.party; metadata.person_id = null; metadata.electorate = null }
  if (labels.kind === 'speech' && labels.state === 'federal' && !witness && !outside
      && metadata.proof == null && reviewedProof(slug, speaker, labels.chamber, metadata)) metadata.proof = true
  const out = json({
    slug,
    title: pressTitle(slug, r.title) ?? slug,
    speaker, // voters are not a speaker
    speaker_attribution: witness || outside ? 'unattributed' : null,
    url: hearing?.url ??
      (labels.source === 'vic_hansard' ? victorianSpeechSource({ labels, metadata })?.href : null) ?? r.origin?.url ?? null,
    ...(hearing ? { hearing_citation: hearing.citation } : {}),
    labels, // kind / source / party / state / chamber — for chips + provenance caveats
    topics, // machine topic labels (multi-label; empty until the pass reaches this doc)
    metadata,
    ...presentation,
    summary: brief,
    text: labels.kind === 'bill_text' || slug.startsWith('bill-text-') ? press.text : normalizePassage(vic?.text ?? press.text),
  })
  cacheStore(ctx, cacheKey, out, RESOURCE_CACHE_TTL)
  return withCacheStatus(out, bypass ? 'BYPASS' : 'MISS')
}

/** A record page whose server-rendered paragraph is the record's stored brief (a model wrote it) prints the error
 * notice directly under that paragraph, for crawlers and readers without scripts. Source links follow the notice.
 * Without a brief or source links, keep the default record paragraph. */
function briefPrerender(heading: string, description: string, summary: unknown, links = ''): { prerender?: string } {
  const notice = typeof summary === 'string' && summary.trim() ? machineNoticeHTML() : ''
  return notice || links ? { prerender: answerBlock(heading, description, notice + links) } : {}
}

/**
 * The live index in numbers: the box's own counters (documents, passages)
 * plus two facet counts read off the catalog, documents by kind and speeches
 * by parliament, so the stats page can show what is indexed right now rather
 * than what the manifest said at the last sync. Speeches by parliament are
 * every record's parliament less the parliaments of the records that are not
 * speeches: a filter on all speeches (948,752 on 14 Oct) no longer answers,
 * and kind is one label per record, so the difference is exact. Fresh for one hour.
 */
async function apiStats(env: Env, ctx: ExecutionContext, refresh = false): Promise<Response> {
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  return cachedJson('/api/stats', async () => {
    const [countersRes, kindsRes, statesRes] = await aggregateBatch([
      aggregateFetch(env, '/counters', undefined, wait),
      aggregateFetch(env, `/catalog?faceted=${KIND_FACET}&page_size=0`, undefined, wait),
      aggregateFetch(env, `/catalog?faceted=${STATE_FACET}&page_size=0`, undefined, wait),
    ])
    if (!countersRes.ok) return json({ error: `counters failed (${countersRes.status})` }, 502)
    const counters = (await countersRes.json()) as Record<string, unknown>
    // A facet that fails leaves its key null: the page keeps the manifest figure.
    const kinds = kindsRes.ok ? facetCounts((await kindsRes.json()) as CatalogPage, KIND_FACET) : null
    let speechesByState: Record<string, number> | null = null
    if (kinds && statesRes.ok) {
      const everyRecord = facetCounts((await statesRes.json()) as CatalogPage, STATE_FACET)
      const others = Object.keys(kinds).filter(kind => kind !== 'speech' && kinds[kind] > 0)
      const otherRes = others.length ? await aggregateFetch(env, '/catalog', { body: {
        filter_expression: { resource: anyClause(others.map(kind => labelClause('kind', kind))) },
        faceted: [STATE_FACET],
        page_size: 0,
      } }, wait) : null
      if (!otherRes || otherRes.ok) {
        const notSpeeches = otherRes ? facetCounts((await otherRes.json()) as CatalogPage, STATE_FACET) : {}
        speechesByState = Object.fromEntries(Object.entries(everyRecord)
          .map(([state, n]): [string, number] => [state, n - (notSpeeches[state] ?? 0)])
          .filter(([, n]) => n > 0))
      }
    }
    const out = json({ ...counters, kinds, speeches_by_state: speechesByState })
    // Preserve the existing partial-counter response on a cold miss, but do
    // not replace complete cached counts when either facet is unavailable.
    if (!kinds || !speechesByState) out.headers.set('cache-control', 'no-store')
    return out
  }, ctx, STATS_CACHE_TTL, refresh)
}

/**
 * News rail: two Australian-politics RSS feeds fetched server-side (the KB
 * pattern — the browser never talks to the outlets directly), parsed with a
 * tolerant regex scan because Workers have no DOMParser, and cached in
 * caches.default for 15 minutes so homepage traffic can't hammer the feeds.
 * Every failure mode degrades to {items: []} with 200 — the rail fails silent.
 * Each item carries a `topic`: a cleaned keyword seed for /ask and /search
 * (kickers like "Live:", quoted exclamations, outlet suffixes and filler words
 * stripped; the load-bearing nouns kept, in order).
 */
async function apiNews(): Promise<Response> {
  const cache = caches.default
  const cacheKey = new Request('https://opax.com.au/api/news')
  const cached = await cache.match(cacheKey)
  if (cached) return withCacheStatus(await Promise.resolve(cached), 'HIT')

  // Order matters: CDATA first, numeric refs, then named — so a literal
  // "&amp;#39;" decodes to "&#39;" and no further.
  const decode = (s: string): string =>
    s
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
      .replace(
        /&(amp|lt|gt|quot|apos|nbsp);/g,
        (_, e: string) =>
          (({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }) as Record<string, string>)[e] ?? '',
      )

  const topicFrom = (title: string): string => {
    // Everything after " | " is outlet furniture (ABC News, Analysis, author).
    let t = title.split(/\s+\|\s+/)[0]
    t = t.replace(/\s*[–—-]\s*(ABC News|The Guardian|Guardian Australia)\s*$/i, '')
    const kicker =
      /^\s*(live|live updates?|analysis|opinion|exclusive|explainer|explained|breaking|watch|video|updated|in full|as it happened|australian politics live|politics live)\s*[:|–—-]\s*/i
    while (kicker.test(t)) t = t.replace(kicker, '')
    // "'It's a disgrace': Minister rejects..." — the quote is rhetoric, the
    // substance follows the colon.
    t = t.replace(/^\s*[‘'"“][^’'"”]{2,80}[’'"”]\s*[:,;–—-]\s*/, '')
    t = t.split(/\s+[–—-]\s+/)[0] // dashed subtitles ("– as it happened", "- podcast")
    t = t.replace(/([A-Za-z])[’']s\b/g, '$1') // possessives
    t = t.replace(/[‘’“”"']/g, '')
    const stop = new Set(
      (
        'a an the to of in on for and or but with at by from as is are was were be been being ' +
        'he she they them him his her hers their theirs we us our you your i me my ' +
        'it its this that these those will would could should can may might must have has had do does did not ' +
        'says say said tells told reveals revealed announces announced warns warned claims claimed denies denied ' +
        'calls called urges urged vows vowed after amid over into against due what why how when who whats live update updates news'
      ).split(' '),
    )
    const words = t
      .split(/\s+/)
      .map((w) => w.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}$%]+$/gu, ''))
      .filter(Boolean)
    const kept = words.filter((w) => !stop.has(w.toLowerCase()))
    // A stoplist that ate the whole headline means the headline WAS the topic.
    return (kept.length >= 2 ? kept : words).slice(0, 8).join(' ')
  }

  const feeds = [
    // 104217372 is ABC's Politics topic feed (51120 is "Just In" — all news).
    { source: 'ABC News', url: 'https://www.abc.net.au/news/feed/104217372/rss.xml' },
    { source: 'The Guardian', url: 'https://www.theguardian.com/australia-news/australian-politics/rss' },
  ]
  type NewsItem = { title: string; url: string; source: string; published: string | null; topic: string }
  const perFeed = await Promise.all(
    feeds.map(async (feed): Promise<NewsItem[]> => {
      try {
        const ac = new AbortController()
        const timer = setTimeout(() => ac.abort(), 8000)
        const res = await fetch(feed.url, {
          signal: ac.signal,
          headers: {
            accept: 'application/rss+xml, application/xml, text/xml, */*',
            'user-agent': sourceIdentity.user_agent,
          },
        })
        clearTimeout(timer)
        if (!res.ok) return []
        const xml = await res.text()
        const out: NewsItem[] = []
        for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
          const block = m[1]
          const tag = (name: string): string => {
            const hit = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))
            return hit ? decode(hit[1]).trim() : ''
          }
          const title = tag('title')
          const link = tag('link') || tag('guid')
          if (!title || !/^https?:\/\//.test(link)) continue
          const pub = Date.parse(tag('pubDate') || tag('dc:date'))
          out.push({
            title,
            url: link,
            source: feed.source,
            published: Number.isNaN(pub) ? null : new Date(pub).toISOString(),
            topic: topicFrom(title),
          })
        }
        return out
      } catch {
        return [] // one dead feed must not take the rail down
      }
    }),
  )

  const seen = new Set<string>()
  const items = perFeed
    .flat()
    .sort(
      (a, b) =>
        (b.published ? Date.parse(b.published) : 0) - (a.published ? Date.parse(a.published) : 0),
    )
    .filter((it) => {
      // Near-identical titles (syndication, "updated" reposts) collapse on a
      // normalised prefix.
      const key = it.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 72)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 12)

  const res = json({ fetched_at: new Date().toISOString(), items })
  if (items.length) {
    res.headers.set('cache-control', 'public, max-age=900')
    await cache.put(cacheKey, await Promise.resolve(res.clone()))
  }
  return withCacheStatus(await Promise.resolve(res), 'MISS')
}

/**
 * The newest documents to enter the index, straight from the KB catalog
 * (sort by platform `created` — the moment the resource was indexed, which
 * is exactly what "just added to the record" means while the bulk load runs
 * and after it, when parliaments publish). Cached for 5 minutes.
 */
async function apiRecent(env: Env): Promise<Response> {
  const cache = caches.default
  const cacheKey = cacheRequest('recent', 'press-v3')
  const cached = await cache.match(cacheKey)
  if (cached) return withCacheStatus(await Promise.resolve(cached), 'HIT')
  const res = await kbFetch(
    env,
    '/catalog?page_number=0&page_size=14&sort_field=created&sort_order=desc',
  )
  if (!res.ok) {
    // The upstream body echoed the failing request back to the client. Log it,
    // serve an empty rail: a knowledge-box error is not the browser's business.
    // Not cached either: a stumble must not pin an empty rail for five minutes.
    console.error(
      JSON.stringify({
        level: 'error',
        path: '/api/recent',
        upstream: res.status,
        detail: (await res.text()).slice(0, 500),
      }),
    )
    return withCacheStatus(json({ items: [] }), 'MISS')
  }
  const data = (await res.json()) as {
    resources?: Record<string, { slug?: string; title?: string; created?: string }>
  }
  const items = Object.values(data.resources ?? {})
    .filter((r) => isPublicSlug(r.slug ?? ''))
    .map((r) => ({ slug: r.slug, title: correctedPressTitle(r.slug ?? '', pressTitle(r.slug ?? '', r.title)) ?? r.slug, indexed: r.created ?? null }))
    .slice(0, 12)
  const out = json({ items })
  out.headers.set('cache-control', `public, max-age=${RECENT_CACHE_TTL}`)
  await cache.put(cacheKey, await Promise.resolve(out.clone()))
  return withCacheStatus(await Promise.resolve(out), 'MISS')
}

/**
 * Machine summaries for a handful of resources at once, for list cards that
 * come from /find (which returns paragraphs, never the summary text field).
 * One small per-field KB call per rid — GET /resource/{rid}/text/da-summary-t-body
 * is ~500 bytes — never the whole resource. Rids without a summary (the pass
 * has not reached them) are simply absent from the answer. Short speech
 * turns (shortTurn) are left out by the clients, which read word_count off
 * the search row and send only long or unknown-length rids, so this stays
 * one call per rid. Up to 24 rids; cached an hour on the sorted rid set,
 * under a versioned key (BRIEF_CACHE_VERSION) so a rule change drops old
 * answers.
 */
const BRIEF_MAX = 24
const RID_RE = /^[0-9a-f]{32}$/
// short-turn-v1: answers cached before short speech turns lost their briefs.
const BRIEF_CACHE_VERSION = 'short-turn-v1'
async function apiBrief(url: URL, env: Env): Promise<Response> {
  const rids = [...new Set((url.searchParams.get('rids') ?? '').split(',').map((r) => r.trim()).filter((r) => RID_RE.test(r)))]
    .sort()
    .slice(0, BRIEF_MAX)
  if (!rids.length) return json({ briefs: {} })
  const cache = caches.default
  const cacheKey = new Request(`https://opax.com.au/api/brief?v=${BRIEF_CACHE_VERSION}&rids=${rids.join(',')}`)
  const cached = await cache.match(cacheKey)
  if (cached) return withCacheStatus(await Promise.resolve(cached), 'HIT')
  const briefs: Record<string, string> = {}
  await Promise.all(
    rids.map(async (rid) => {
      try {
        const res = await kbFetch(env, `/resource/${rid}/text/da-summary-t-body`)
        if (!res.ok) return
        const data = (await res.json()) as { value?: { body?: string } }
        const body = data.value?.body?.trim()
        if (body) briefs[rid] = body
      } catch {
        /* a missing brief is not an error */
      }
    }),
  )
  const out = json({ briefs })
  out.headers.set('cache-control', 'public, max-age=3600')
  await cache.put(cacheKey, await Promise.resolve(out.clone()))
  return withCacheStatus(await Promise.resolve(out), 'MISS')
}

// --- topic pages ------------------------------------------------------------
// Live label counts from the enrichment pass. The labeller is MULTI-label and
// still running, so per-topic facet counts must never be summed into "speeches
// labelled" (a speech carrying three labels would count three times; on 14 Oct
// the 21 topic facets summed to 1,060,857 against 986,768 resources) and no
// number here is a corpus total — the client phrases everything as "so far".
// Verified live 2026-09-01: a faceted catalog call combined with `filters`
// returns the facet AND the filtered total in one request, and the BARE
// labelset path filters on "carries any label in this set".
//
// Since the 14 Oct nightly (986,768 resources) a catalog read whose filter
// matches much more than half a million resources never answers. Measured
// that day: a 495,771-resource filter in 0.6 s, a 600,256 one past 30 s, and
// the bare topic and party labelsets and all speeches past 60-120 s, while
// unfiltered faceted reads still take 1.5-5 s. The same 690k bare topic read
// answered on 13 Oct, so the limit moves with the index. "Labelled" totals
// are therefore summed over catalog cells (catalogCells below), each well
// under it.

const TOPIC_FILTER_PREFIX = '/classification.labels/topic'
const PARTY_FACET = '/classification.labels/party'
const STATE_FACET = '/classification.labels/state'
const DECADE_FILTER_PREFIX = '/classification.labels/decade'
const KIND_FACET = '/classification.labels/kind'
const SPEECH_FILTER = `${KIND_FACET}/speech`

interface CatalogRow extends FindResource {
  created?: string
}

interface CatalogPage {
  resources?: Record<string, CatalogRow>
  fulltext?: { total?: number; facets?: Record<string, Record<string, number>> }
}

// A visitor's cold miss waits up to a minute (HTTP requests have no wall limit while the client
// is connected); the scheduled warm-up has 15 minutes, so it waits longer for slow KB facets.
const AGGREGATE_UPSTREAM_TIMEOUT_MS = 60_000
const AGGREGATE_WARM_TIMEOUT_MS = 180_000
const CACHED_JSON_HARD_TTL = 7 * 24 * 60 * 60
// Workers response streams belong to the request that created them. Only share plain JSON data.
interface AggregateSnapshot { body: string; status: number; statusText: string; headers: [string, string][] }
const cachedJsonRefreshes = new Map<string, { task: Promise<AggregateSnapshot>; expires: number }>()
let catalogWarmup: Promise<void> | undefined

/** Bound aggregate reads without changing kbFetch or any Ask caller. */
async function aggregateFetch(env: Env, path: string, init?: { body?: unknown }, timeoutMs = AGGREGATE_UPSTREAM_TIMEOUT_MS): Promise<Response> {
  const out = await kbFetch(env, path, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  // These page_size=0/count responses are small. Consume even error bodies so
  // a warm-up never advances while an unread response holds a connection open.
  return new Response(await out.arrayBuffer(), out)
}

async function aggregateBatch(reads: Promise<Response>[]): Promise<Response[]> {
  // A rejected read must not leave its sibling calls running into the next
  // warm-up route, which could exceed the four-call concurrency limit.
  const results = await Promise.allSettled(reads)
  return results.map(result => {
    if (result.status === 'rejected') throw result.reason
    return result.value
  })
}

/** Catalog reads (GET paths or POST bodies) four at a time, parsed; any non-OK read throws. */
async function aggregatePages(env: Env, reads: Array<string | Record<string, unknown>>, wait = AGGREGATE_UPSTREAM_TIMEOUT_MS): Promise<CatalogPage[]> {
  const pages: CatalogPage[] = []
  for (let i = 0; i < reads.length; i += 4) {
    const batch = await aggregateBatch(reads.slice(i, i + 4).map(read => typeof read === 'string'
      ? aggregateFetch(env, read, undefined, wait)
      : aggregateFetch(env, '/catalog', { body: read }, wait)))
    for (const res of batch) {
      if (!res.ok) throw new Error(`catalog ${res.status}`)
      pages.push((await res.json()) as CatalogPage)
    }
  }
  return pages
}

/** A facet's counts keyed by bare label ("speech", not "/classification.labels/kind/speech"). */
function facetCounts(page: CatalogPage, prefix: string): Record<string, number> {
  return Object.fromEntries(Object.entries(page.fulltext?.facets?.[prefix] ?? {})
    .map(([path, n]): [string, number] => [path.slice(prefix.length + 1), n]))
}

const labelClause = (labelset: string, label: string) => ({ prop: 'label', labelset, label })
const anyClause = (clauses: Record<string, unknown>[]) => clauses.length === 1 ? clauses[0] : { or: clauses }

// A cell packs labels up to this many resources. One label larger than that
// (the House of Representatives, 362,229 on 14 Oct) is a cell on its own.
const CATALOG_CELL_CAP = 300_000
const CHAMBER_FACET = '/classification.labels/chamber'
// Every speech and division carries exactly one chamber label; no other kind carries one.
const CHAMBERED_KINDS = ['speech', 'division']

/**
 * Disjoint slices that cover the whole catalog once, each small enough to
 * filter on: the chambers plus the kinds that have no chamber, packed into
 * cells of about CATALOG_CELL_CAP. Kind is one label per resource (the kind
 * facet sums to the total) and chamber is one per speech or division (the
 * chamber facet sums to those two kinds), which the plan checks on every
 * build; it throws rather than return cells that miss or double-count.
 * Two faceted reads, in parallel.
 */
async function catalogCells(env: Env, wait: number): Promise<Record<string, unknown>[]> {
  const [chamberPage, kindPage] = await aggregatePages(env, [
    `/catalog?faceted=${CHAMBER_FACET}&page_size=0`,
    `/catalog?faceted=${KIND_FACET}&page_size=0`,
  ], wait)
  const chambers = facetCounts(chamberPage, CHAMBER_FACET)
  const kinds = facetCounts(kindPage, KIND_FACET)
  const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0)
  const total = kindPage.fulltext?.total ?? 0
  const chambered = CHAMBERED_KINDS.reduce((n, kind) => n + (kinds[kind] ?? 0), 0)
  if (sum(kinds) !== total || sum(chambers) !== chambered) {
    console.error(JSON.stringify({ event: 'catalog_cells_mismatch', total, kinds: sum(kinds), chambered, chambers: sum(chambers) }))
    throw new Error('catalog cells do not cover the record once')
  }
  const slices = [
    ...Object.entries(chambers).map(([label, n]) => ({ clause: labelClause('chamber', label), n })),
    ...Object.entries(kinds).filter(([kind]) => !CHAMBERED_KINDS.includes(kind))
      .map(([label, n]) => ({ clause: labelClause('kind', label), n })),
  ].filter(slice => slice.n > 0).sort((a, b) => b.n - a.n)
  const cells: { clauses: Record<string, unknown>[]; n: number }[] = []
  for (const slice of slices) {
    const cell = cells.find(c => c.n + slice.n <= CATALOG_CELL_CAP)
    if (cell) { cell.clauses.push(slice.clause); cell.n += slice.n }
    else cells.push({ clauses: [slice.clause], n: slice.n })
  }
  return cells.map(cell => anyClause(cell.clauses))
}

interface TopicCensus { labelled: number; by_state: Record<string, number> }

/**
 * Resources carrying any topic label, overall and by parliament: the bare
 * topic labelset intersected with each catalog cell, summed. Cells are
 * disjoint, so each labelled resource counts once. One cached copy serves
 * /api/topics, every /api/topic/<slug> and /api/matrix; null when it cannot
 * be counted.
 */
async function topicCensus(env: Env, ctx: ExecutionContext, refresh = false): Promise<TopicCensus | null> {
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  const res = await cachedJson('/api/topic-census', async () => {
    const cells = await catalogCells(env, wait)
    const pages = await aggregatePages(env, cells.map(cell => ({
      filter_expression: { resource: { and: [{ prop: 'label', labelset: 'topic' }, cell] } },
      faceted: [STATE_FACET],
      page_size: 0,
    })), wait)
    const byState: Record<string, number> = {}
    for (const page of pages) {
      for (const [state, n] of Object.entries(facetCounts(page, STATE_FACET))) byState[state] = (byState[state] ?? 0) + n
    }
    return json({ labelled: pages.reduce((n, page) => n + (page.fulltext?.total ?? 0), 0), by_state: byState })
  }, ctx, 3600, refresh)
  return res.ok ? (await res.json()) as TopicCensus : null
}

// --- Senate estimates transcripts (src/estimates.ts) ----------------------------
// A round's transcripts, read from the knowledge box: one count read per
// committee per scheduled hearing day (about 40 for a four-day round), four at
// a time, kept with the other aggregates (serve stale, rebuild in the cron).
// A round whose transcripts can still change (hearings under way, Proof
// transcripts arriving and being replaced) is rebuilt every six hours: new
// transcripts reach the knowledge box only through the nightly. An older one daily.
const ESTIMATES_RECENT_DAYS = 60
const estimatesCachePath = (id: string) => `/api/estimates-round?id=${encodeURIComponent(id)}`
const estimatesTtl = (round: EstimatesRound) =>
  Date.now() - Date.parse(`${round.end}T00:00:00Z`) < ESTIMATES_RECENT_DAYS * 86_400_000 ? 21_600 : 86_400

async function estimatesRecord(env: Env, ctx: ExecutionContext, round: EstimatesRound, committees: EstimatesCommittee[], refresh = false): Promise<EstimatesRecord | null> {
  if (!env.ARAG_KB_ID || !env.ARAG_KB_TOKEN) return null
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  const build = async () => {
    const record = await readEstimatesRecord(round, committees, async body => {
      const res = await aggregateFetch(env, '/search', { body }, wait)
      if (!res.ok) throw new Error(`search ${res.status}`)
      return await res.json()
    })
    const out = json(record)
    // A partial read is shown once and never kept: the next visit reads again.
    if (record.incomplete) out.headers.set('cache-control', 'no-store')
    return out
  }
  const res = typeof caches === 'undefined' ? await build().catch(() => json({ error: 'catalog failed' }, 502))
    : await cachedJson(estimatesCachePath(round.id), build, ctx, estimatesTtl(round), refresh)
  return res.ok ? await res.json() as EstimatesRecord : null
}

/** The round's transcripts if they are already cached; the index lists rounds without waiting on the knowledge box. */
async function cachedEstimatesRecord(round: EstimatesRound): Promise<EstimatesRecord | null> {
  if (typeof caches === 'undefined') return null
  const hit = await caches.default.match(new Request(`https://opax.com.au${estimatesCachePath(round.id)}`))
  return hit?.ok ? await hit.json() as EstimatesRecord : null
}

/** GET aggregates: long storage TTL, the existing browser TTL, and background refresh. */
async function cachedJson(
  cachePath: string,
  build: () => Promise<Response>,
  ctx: ExecutionContext,
  maxAge = 600,
  refresh = false,
): Promise<Response> {
  const cache = caches.default
  const cacheKey = new Request(`https://opax.com.au${cachePath}`)
  const cached = await cache.match(cacheKey)
  const rebuild = (): Promise<AggregateSnapshot> => {
    const pending = cachedJsonRefreshes.get(cacheKey.url)
    if (pending && pending.expires > Date.now()) return pending.task
    // A disconnected request may be dropped before finally runs. A late owner must
    // neither store its result over a newer build nor remove that build's entry.
    const current = () => cachedJsonRefreshes.get(cacheKey.url)?.task === task
    const task: Promise<AggregateSnapshot> = (async () => {
      let out: Response
      try {
        out = await build()
      } catch {
        out = json({ error: 'catalog failed' }, 502)
      }
      const body = await out.text()
      if (current() && out.ok && out.headers.get('cache-control') !== 'no-store') {
        out.headers.set('x-opax-cached-at', new Date().toISOString())
        const stored = new Response(body, out)
        stored.headers.set('cache-control', `public, max-age=${CACHED_JSON_HARD_TTL}`)
        await cache.put(cacheKey, stored)
        out.headers.set('cache-control', `public, max-age=${maxAge}`)
      }
      return { body, status: out.status, statusText: out.statusText, headers: [...out.headers] }
    })().finally(() => { if (current()) cachedJsonRefreshes.delete(cacheKey.url) })
    const expires = Date.now() + (refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS)
    cachedJsonRefreshes.set(cacheKey.url, { task, expires })
    if (!cached && !refresh) ctx.waitUntil(task)
    return task
  }
  const builtAt = Date.parse(cached?.headers.get('x-opax-cached-at') ?? '')
  const stale = !Number.isFinite(builtAt) || Date.now() - builtAt >= maxAge * 1000
  // The scheduled warm-up rebuilds only entries past their soft TTL, so a fresh
  // entry costs it no upstream facet queries.
  if (cached && (!refresh || !stale)) {
    if (stale) {
      ctx.waitUntil(rebuild().then(() => {}, () => {
        console.error(JSON.stringify({ event: 'catalog_refresh_failed', path: cachePath }))
      }))
    }
    const out = withCacheStatus(cached, stale ? 'STALE' : 'HIT')
    // Stats may be returned while the edge fetches a new breakdown. Do not
    // give yesterday's totals a new hour in the reader's browser.
    const ttl = cachePath === '/api/stats'
      ? Math.min(maxAge, Math.floor((builtAt + maxAge * 1000 - Date.now()) / 1000)) : maxAge
    out.headers.set('cache-control', ttl > 0 ? `public, max-age=${ttl}` : 'no-store')
    return out
  }
  const result = await rebuild()
  return withCacheStatus(new Response(result.body, result), 'MISS')
}

/** Cache API entries are per-colo. One route at a time keeps upstream reads at four. */
async function warmCatalog(env: Env, ctx: ExecutionContext): Promise<void> {
  if (!env.ARAG_KB_ID || !env.ARAG_KB_TOKEN) return
  // Slow ticks can overlap the next five-minute tick; share the whole warm-up
  // within this isolate as well as each individual key's rebuild.
  if (catalogWarmup) return catalogWarmup
  catalogWarmup = (async () => {
    // The topic census goes first: topics, matrix and every topic page read it.
    // Every published estimates round (most cost nothing: only stale ones are read).
    const estimates = await assetJson<EstimatesRounds>(env, '/hubs/estimates-rounds.json').catch(() => null)
    const refreshes = [
      () => topicCensus(env, ctx, true),
      ...(estimates?.rounds ?? []).map(round => () => estimatesRecord(env, ctx, round, estimates!.committees, true)),
      () => apiStats(env, ctx, true),
      () => apiTopics(env, ctx, true),
      () => apiParties(env, ctx, true),
      () => apiMatrix(env, ctx, true),
      ...(['federal', 'all'] as const).map(scope => () => apiTide(new URL(`https://opax.com.au/api/tide?scope=${scope}`), env, ctx, true)),
      ...[...TOPIC_SLUGS].map(slug => () => apiTopic(slug, env, ctx, true)),
    ]
    for (const refresh of refreshes) {
      try {
        const out = await refresh()
        // Consume the small aggregate before the next route opens connections.
        if (out instanceof Response) await out.arrayBuffer()
      } catch {
        console.error(JSON.stringify({ event: 'catalog_warm_failed' }))
      }
    }
  })().finally(() => { catalogWarmup = undefined })
  return catalogWarmup
}

/** All 21 topics with live counts, plus how many speeches carry any topic label (the census). */
async function apiTopics(env: Env, ctx: ExecutionContext, refresh = false): Promise<Response> {
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  return cachedJson('/api/topics', async () => {
    // The census first, so a cold build never has more than four reads open.
    const census = await topicCensus(env, ctx, refresh)
    if (!census) return json({ error: 'catalog failed' }, 502)
    const facetedRes = await aggregateFetch(env, `/catalog?faceted=${TOPIC_FILTER_PREFIX}&page_size=0`, undefined, wait)
    if (!facetedRes.ok) return json({ error: 'catalog failed' }, 502)
    const faceted = (await facetedRes.json()) as CatalogPage
    const facet = faceted.fulltext?.facets?.[TOPIC_FILTER_PREFIX] ?? {}
    const counts = new Map<string, number>()
    for (const [path, n] of Object.entries(facet)) {
      counts.set(path.slice(`${TOPIC_FILTER_PREFIX}/`.length), n)
    }
    // Every topic renders even before the pass reaches it — zero is honest.
    const topics = [...TOPIC_SLUGS].map((slug) => ({ slug, count: counts.get(slug) ?? 0 }))
    return json({ labelled: census.labelled, topics })
  }, ctx, 3600, refresh)
}

/**
 * Every party label in the record with its speech count, for the Parties
 * index. A speech carries at most one party label, so the facet counts are
 * whole speeches and their sum is the honest `labelled` denominator. Cached
 * 10 minutes.
 */
async function apiParties(env: Env, ctx: ExecutionContext, refresh = false): Promise<Response> {
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  return cachedJson('/api/parties', async () => {
    // One faceted read. A speech carries at most one party label, so the facet counts sum to the labelled
    // total; the bare `filters=` total stopped returning once the corpus passed ~1M resources (14 Oct).
    const facetedRes = await aggregateFetch(env, `/catalog?faceted=${PARTY_FACET}&page_size=0`, undefined, wait)
    if (!facetedRes.ok) return json({ error: 'catalog failed' }, 502)
    const faceted = (await facetedRes.json()) as CatalogPage
    const facet = faceted.fulltext?.facets?.[PARTY_FACET] ?? {}
    const parties = Object.entries(facet)
      .map(([path, count]) => ({ label: path.slice(`${PARTY_FACET}/`.length), count }))
      .filter((p) => p.label && p.count > 0)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    return json({ labelled: parties.reduce((sum, p) => sum + p.count, 0), parties })
  }, ctx, 600, refresh)
}

/**
 * One topic: total labelled so far (the filtered call's own total), per-party
 * split (facet within the topic filter — one request covers both, cheaper than
 * a faceted call per party), the topic's share of each parliament's labelled
 * record (the census's per-parliament counts). Speech chronology comes from /find, whose metadata date is the
 * speech date; catalog `created` is only index time and is never used here.
 */
async function apiTopic(slug: string, env: Env, ctx: ExecutionContext, refresh = false): Promise<Response> {
  if (!TOPIC_SLUGS.has(slug)) return json({ error: 'unknown topic' }, 404)
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  return cachedJson(`/api/topic/${slug}`, async () => {
    const filter = `filters=${TOPIC_FILTER_PREFIX}/${slug}`
    const census = await topicCensus(env, ctx, refresh)
    if (!census) return json({ error: 'catalog failed' }, 502)
    const [partyRes, stateRes] = await aggregateBatch([
      aggregateFetch(env, `/catalog?faceted=${PARTY_FACET}&${filter}&page_size=0`, undefined, wait),
      aggregateFetch(env, `/catalog?faceted=${STATE_FACET}&${filter}&page_size=0`, undefined, wait),
    ])
    if (!partyRes.ok || !stateRes.ok) return json({ error: 'catalog failed' }, 502)
    const byParty = (await partyRes.json()) as CatalogPage
    const byState = (await stateRes.json()) as CatalogPage
    const partyFacet = byParty.fulltext?.facets?.[PARTY_FACET] ?? {}
    const parties = Object.entries(partyFacet)
      .map(([path, n]): [string, number] => [path.slice(`${PARTY_FACET}/`.length), n])
      .sort((a, b) => b[1] - a[1])
    const states = Object.entries(facetCounts(byState, STATE_FACET))
      .map(([state, count]): [string, number, number] => {
        const labelled = census.by_state[state] ?? 0
        return [state, count, labelled > 0 ? count / labelled : 0]
      })
      .filter(([state, count]) => Boolean(state) && count > 0)
      .sort((a, b) => b[2] - a[2] || b[1] - a[1] || a[0].localeCompare(b[0]))
    return json({
      slug,
      count: byParty.fulltext?.total ?? 0,
      labelled: census.labelled,
      parties,
      states,
    })
  }, ctx, 3600, refresh)
}

const TIDE_DECADES = [
  { slug: '1990s', label: '1993–99', from: 1993, to: 1999 },
  { slug: '2000s', label: '2000s', from: 2000, to: 2009 },
  { slug: '2010s', label: '2010s', from: 2010, to: 2019 },
  { slug: '2020s', label: '2020–26', from: 2020, to: 2026 },
] as const

/**
 * Topic share and topic-label coverage by decade. Catalog `created` is index
 * time, so this endpoint only uses the decade labels written from speech dates
 * at ingest. Federal is the default comparable run; `scope=all` includes all
 * five parliaments and keeps its unequal source windows visible in coverage.
 */
async function apiTide(url: URL, env: Env, ctx: ExecutionContext, refresh = false): Promise<Response> {
  const scope = url.searchParams.get('scope') ?? 'federal'
  if (scope !== 'federal' && scope !== 'all') return json({ error: 'bad scope' }, 400)
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  return cachedJson(`/api/tide?scope=${scope}`, async () => {
    // Every read here is anchored on one decade, which keeps it under the
    // catalog's filter limit: the largest, all parliaments' 2020s speeches,
    // was 438,998 resources and answered in 2.8 s on 14 Oct.
    const state = scope === 'federal' ? `&filters=${STATE_FACET}/federal` : ''
    const paths = TIDE_DECADES.flatMap((decade) => {
      const shared = `filters=${DECADE_FILTER_PREFIX}/${decade.slug}&filters=${SPEECH_FILTER}${state}&page_size=0`
      return [
        `/catalog?faceted=${TOPIC_FILTER_PREFIX}&${shared}`,
        `/catalog?filters=${TOPIC_FILTER_PREFIX}&${shared}`,
      ]
    })
    let pages: CatalogPage[]
    try {
      // Fetched and consumed four at a time: an unread response holds one of
      // the Worker's six upstream connection slots open.
      pages = await aggregatePages(env, paths, wait)
    } catch {
      return json({ error: 'catalog failed' }, 502)
    }
    const decades = TIDE_DECADES.map((decade, i) => {
      const total = pages[i * 2].fulltext?.total ?? 0
      const labelled = pages[i * 2 + 1].fulltext?.total ?? 0
      return { ...decade, total, labelled, coverage: total > 0 ? labelled / total : 0 }
    })
    const topics: Record<string, Array<{ decade: string; count: number; share: number }>> = {}
    for (const slug of TOPIC_SLUGS) {
      topics[slug] = TIDE_DECADES.map((decade, i) => {
        const path = `${TOPIC_FILTER_PREFIX}/${slug}`
        const count = pages[i * 2].fulltext?.facets?.[TOPIC_FILTER_PREFIX]?.[path] ?? 0
        const labelled = decades[i].labelled
        return { decade: decade.slug, count, share: labelled > 0 ? count / labelled : 0 }
      })
    }
    return json({ scope, decades, topics })
  }, ctx, 600, refresh)
}

/** A person's topic mix overall and in the two comparable recent decades. */
async function apiPersonTopics(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const raw = url.searchParams.get('name')?.trim() ?? ''
  if (!raw || raw.length > MAX_SPEAKER_CHARS || !NAME_RE.test(raw)) {
    return json({ error: 'bad name' }, 400)
  }
  const name = canonicalSpeaker(raw)
  // Division records carry their voters' names, so a member known only from a seat roster is counted in their own
  // parliament: the Senate's 2018 and 2019 divisions are another Steve Martin's, not the Member for Benambra's.
  const person = (await loadPeople(env).catch(() => null))?.byFold.get(foldName(name)), states = person?.rosterOnly ? person.states : null
  return cachedJson(`/api/person-topics?name=${encodeURIComponent(name)}&scope=speeches-only-v4${states?.length ? `&states=${states.join(',')}` : ''}`, async () => {
    const collaborator = { prop: 'origin_collaborator', collaborator: name }
    const attribution = await speakerAttribution(env, name)
    const prints = attribution ? null : await speakerPrints(env, name)
    // A division record names everyone who voted and a release names its minister: neither is a speech, and the page
    // calls every record counted here one.
    const speakerClauses = [{ prop: 'label', labelset: 'kind', label: 'speech' }, attribution ? scopedCollaborators(collaborator, attribution) as Record<string, unknown>
      : prints ? scopedCollaborators(collaborator, { speakers: prints }) as Record<string, unknown> : collaborator,
      ...(attribution ? [scopeFilter(attribution)] : []),
      ...(states?.length ? [states.length === 1 ? { prop: 'label', labelset: 'state', label: states[0] }
        : { or: states.map(label => ({ prop: 'label', labelset: 'state', label })) }] : [])]
    const topic = { prop: 'label', labelset: 'topic' }
    const catalog = (clauses: Record<string, unknown>[], faceted = true) => aggregateFetch(env, '/catalog', {
      body: {
        filter_expression: { resource: clauses.length === 1 ? clauses[0] : { and: clauses } },
        ...(faceted ? { faceted: [TOPIC_FILTER_PREFIX] } : {}),
        page_size: 0,
      },
    })
    const [indexedRes, allRes, thenRes, nowRes] = await Promise.all([
      catalog(speakerClauses, false),
      catalog([...speakerClauses, topic]),
      catalog([...speakerClauses, topic, { prop: 'label', labelset: 'decade', label: '2010s' }]),
      catalog([...speakerClauses, topic, { prop: 'label', labelset: 'decade', label: '2020s' }]),
    ])
    if (![indexedRes, allRes, thenRes, nowRes].every((response) => response.ok)) {
      return json({ error: 'catalog failed' }, 502)
    }
    const [indexed, all, then, now] = await Promise.all(
      [indexedRes, allRes, thenRes, nowRes].map(async (response) => (await response.json()) as CatalogPage),
    )
    const profile = (page: CatalogPage, label: string, from: number, to: number) => {
      const labelled = page.fulltext?.total ?? 0
      const facets = page.fulltext?.facets?.[TOPIC_FILTER_PREFIX] ?? {}
      const topics = [...TOPIC_SLUGS]
        .map((slug) => {
          const count = facets[`${TOPIC_FILTER_PREFIX}/${slug}`] ?? 0
          return { slug, count, share: labelled > 0 ? count / labelled : 0 }
        })
        .filter((row) => row.count > 0)
        .sort((a, b) => b.share - a.share || b.count - a.count || a.slug.localeCompare(b.slug))
      return { label, from, to, labelled, topics }
    }
    return json({
      name,
      indexed: indexed.fulltext?.total ?? 0,
      profiles: {
        all: profile(all, 'All years', 1993, 2026),
        then: profile(then, '2010s', 2010, 2019),
        now: profile(now, '2020–26', 2020, 2026),
      },
    })
  }, ctx)
}

/**
 * Party × topic matrix ("who owns which debate"): one faceted-party call per
 * topic — the verified faceted+filters shape returns the party split AND the
 * topic's filtered total together — plus the topic census as the honest
 * denominator. 21 requests four at a time, cached 15 minutes. Columns are
 * capped at the biggest parties; the long tail folds into "Other" (per-row
 * sums stay honest: a speech carries at most one party label). `totals` are
 * filtered totals, never facet sums, so multi-label speeches count once.
 */
const MATRIX_PARTY_CAP = 7

async function apiMatrix(env: Env, ctx: ExecutionContext, refresh = false): Promise<Response> {
  const wait = refresh ? AGGREGATE_WARM_TIMEOUT_MS : AGGREGATE_UPSTREAM_TIMEOUT_MS
  return cachedJson('/api/matrix', async () => {
    const slugs = [...TOPIC_SLUGS]
    const census = await topicCensus(env, ctx, refresh)
    if (!census) return json({ error: 'catalog failed' }, 502)
    let pages: CatalogPage[]
    try {
      // Workers cap simultaneous open connections at 6, and a response body
      // left unread counts as open — 22 parallel fetches died in production
      // with "Response closed due to connection limit" (local dev does not
      // enforce it). aggregatePages fetches AND parses four at a time.
      pages = await aggregatePages(env, slugs.map(
        (slug) => `/catalog?faceted=${PARTY_FACET}&filters=${TOPIC_FILTER_PREFIX}/${slug}&page_size=0`,
      ), wait)
    } catch {
      return json({ error: 'catalog failed' }, 502)
    }

    const totals: Record<string, number> = {}
    const raw = new Map<string, Map<string, number>>()
    const partyTotals = new Map<string, number>()
    slugs.forEach((slug, i) => {
      totals[slug] = pages[i].fulltext?.total ?? 0
      const row = new Map<string, number>()
      for (const [path, n] of Object.entries(pages[i].fulltext?.facets?.[PARTY_FACET] ?? {})) {
        const party = path.slice(`${PARTY_FACET}/`.length)
        row.set(party, n)
        // Column ordering only — never surfaced as a count (a speech with
        // three topic labels lands in three rows of this sum).
        partyTotals.set(party, (partyTotals.get(party) ?? 0) + n)
      }
      raw.set(slug, row)
    })

    const ranked = [...partyTotals.entries()].sort((a, b) => b[1] - a[1])
    const major = ranked.slice(0, MATRIX_PARTY_CAP).map(([name]) => name)
    const folded = ranked.length > major.length
    const cells: Record<string, Record<string, number>> = {}
    for (const slug of slugs) {
      const row: Record<string, number> = {}
      let other = 0
      for (const [party, n] of raw.get(slug) ?? []) {
        if (major.includes(party)) row[party] = n
        else other += n
      }
      if (folded && other > 0) row.Other = other
      cells[slug] = row
    }
    return json({
      labelled: census.labelled,
      parties: folded ? [...major, 'Other'] : major,
      cells,
      totals,
    })
  }, ctx, 900, refresh)
}

// ---------------------------------------------------------------------------
// SEO: real paths for the hash-routed app
//
// The frontend routes on the hash (#/subject/person/slug), which crawlers and
// link previews treat as one page. For GET requests on a known route PATH the
// Worker serves index.html with the head rewritten per route (title,
// description, canonical, Open Graph, Twitter card, JSON-LD) and, for entry
// pages, a small static block in <main> that app.js hides once it boots.
// app.js folds the path back into a hash before its first route(). Titles and
// descriptions come from the static data files the app itself reads
// (parliamentarians.json, graph/money*.json, reports/index.json) via the
// ASSETS binding; /doc/<slug> asks the KB with a hard time cap. Unknown paths
// still fall through to the assets layer. Home (/) is an asset hit that never
// reaches the Worker, so index.html carries the home page's tags statically.
// ---------------------------------------------------------------------------

const SITE_ORIGIN = 'https://opax.com.au'
const OG_IMAGE = `${SITE_ORIGIN}/og-default.png`
const OG_IMAGE_ALT = 'OPAX: ask what your politicians actually said'

function ogImageFor(canonical: string, electionState?: VicElectionState): string {
  const u = new URL(canonical)
  const out = new URL(`${SITE_ORIGIN}/og${u.pathname}.png`)
  // The same list as CARD_QUERY, spelled out so this function stands alone (test/grant-social-card.test.mjs runs it in isolation).
  for (const k of ['award', 'jur', 'program', 'largest', 'record']) { const v = u.searchParams.get(k); if (v) out.searchParams.set(k, v) }
  out.searchParams.set('v', OG_VERSION)
  if (electionState) out.searchParams.set('state', electionState)
  return out.toString()
}
/** Query parameters that identify a particular grant, program, month or contract on a share card. */
const CARD_QUERY = ['award', 'jur', 'program', 'largest', 'record'] as const
const SITE_TITLE = 'OPAX: ask what Australian politicians actually said'
const SITE_DESCRIPTION =
  'Ask questions of Australian parliamentary speeches and see who funds the people doing the talking. Every answer cited to the official record.'

// TOPIC_NAMES lives in ./topic-names (shared with the daily post).

const STATE_NAMES: Record<string, string> = {
  federal: 'federal parliament', nsw: 'NSW parliament', vic: 'Victorian parliament',
  qld: 'Queensland parliament', sa: 'South Australian parliament', act: 'ACT parliament',
}
const CHAMBER_NAMES: Record<string, string> = {
  representatives: 'House of Representatives', senate: 'Senate',
  assembly: 'Legislative Assembly', council: 'Legislative Council',
}
// The /subject/<dir> directories. app.js keeps its own copy for the client-side
// router and the crumb labels; the two lists have to name the same kinds.
const DIRECTORY_KINDS: Record<string, string> = {
  person: 'Parliamentarians',
  party: 'Parties and independents',
  donor: 'Receipt sources',
  supplier: 'Government suppliers',
  agency: 'Government agencies',
  campaigner: 'Campaigners & third parties',
  electorate: 'Electorates',
}
type DirectoryKind = 'person' | 'party' | 'donor' | 'campaigner' | 'supplier' | 'agency' | 'electorate'
const isDirectoryKind = (s: string): s is DirectoryKind => s in DIRECTORY_KINDS

// Static pages: title as app.js TITLES sets it, blurb from the masthead menus.
/** /.well-known/security.txt (RFC 9116). Renew Expires before it passes: a test fails 30 days ahead. */
const SECURITY_TXT = [
  'Contact: https://github.com/jaketracey/opax/security/advisories/new',
  'Contact: mailto:support@opax.com.au?subject=Security',
  'Expires: 2027-11-14T00:00:00.000Z',
  'Preferred-Languages: en',
  `Canonical: ${SITE_ORIGIN}/.well-known/security.txt`,
  `Policy: ${SITE_ORIGIN}/security`,
  '',
].join('\n')
const STATIC_PAGES: Record<string, { title: string; description: string; query?: boolean }> = {
  ask: { title: 'Ask & search the record · OPAX', description: 'Ask questions with answers citing supporting records, or search Australian parliamentary speeches, votes, funding and disclosures.', query: true },
  bills: {
    title: 'Federal bills: votes, speeches & summaries · OPAX',
    description: 'Every bill before the federal parliament since 2013: what it changes, who sponsored it, how the parties divided, and the speeches that argued it, with machine-written summaries marked as such.',
    query: true,
  },
  search: {
    title: 'Search Australian public records · OPAX',
    description: 'Search Hansard speeches, bills, votes, people, government contracts and grants. Choose a type of record to narrow your results.',
    query: true,
  },
  money: {
    title: 'Political receipts & public money map · OPAX',
    description: 'Follow the money in Australian politics: who donates to which party, by industry and year, and the contracts and grants that flow back, from federal and state records.',
    query: true,
  },
  'money/receipts': {
    title: 'Political receipts by source & party · OPAX',
    description: 'Who gives money to Australian political parties: every disclosed receipt by donor, party, industry and year, from AEC and state electoral commission returns.',
    query: true,
  },
  'money/explain': {
    title: 'Explain a money flow · OPAX',
    description: 'One disclosed flow of political money explained from the returns: how much, when, how it compares, and what the disclosure rules leave out.',
  },
  'money/grants': {
    title: 'Who gets government grants · OPAX',
    description: 'Find grant recipients and programs. Explore federal funding commitments and Queensland spending separately.',
    query: true,
  },
  connections: {
    title: 'Programs & places · OPAX',
    description: 'Organisations, programs and places named across speeches, official releases and grant records, each opened to its source excerpts.',
    query: true,
  },
  reports: {
    title: 'Reports · OPAX',
    description: 'Standing investigations pairing the money with the words: climate, gambling, housing, immigration, First Nations and media ownership, every claim cited.',
  },
  explore: {
    title: 'Interactive tools · OPAX',
    description: 'Play with the parliamentary record: the time machine, the record quiz, the receipts ledger, who gets the grants and the money map.',
  },
  'money/contracts': {
    title: 'Government contracts · OPAX',
    description: 'See what federal agencies agreed to buy, who won each contract and its latest value. Search by supplier, agency or contract number.',
  },
  chat: {
    title: 'Keep asking · OPAX',
    description: 'Follow-up questions on an answer from the Australian parliamentary record, each reply cited to the speeches it draws on.',
  },
  about: {
    title: 'About OPAX',
    description: 'What OPAX holds: parliamentary records, public money, people and interests, official reports and inquiries, and source-linked registers.',
  },
  methods: {
    title: 'Methods & how to cite · OPAX',
    description: 'How OPAX collects and cites parliamentary records, official reports, hearing transcripts, annual report tables and quoted agency figures, with source restrictions and known limits.',
  },
  stats: {
    title: 'Sources & coverage · OPAX',
    description: 'Publishers, jurisdictions, years, snapshot counts, reuse terms and refresh arrangements for OPAX collections, alongside live search index counts.',
  },
  declared: {
    title: 'Declared interests · OPAX',
    description: "Search a dated snapshot of changes to declared interests by name, organisation or interest. Open the federal and Queensland registers for other declarations.",
    query: true,
  },
  expenses: {
    title: 'Expense definitions · OPAX',
    description: 'Plain definitions of every parliamentary work expense category the Independent Parliamentary Expenses Authority publishes, from COMCAR and travel allowance to the private-plated vehicle.',
  },
  support: {
    title: 'Support · OPAX',
    description: 'How to report a wrong record or a wrong answer to OPAX, and help with signing in to and deleting an OPAX account.',
  },
  privacy: {
    title: 'Privacy · OPAX',
    description: 'What the OPAX website and the iPhone, iPad and Android app collect, which companies receive it, how long it is kept, what voice sends to ElevenLabs and how to delete your account.',
  },
  terms: {
    title: 'Terms of use · OPAX',
    description: "The terms for using the OPAX website, the OPAX app and OPAX's research tools: what OPAX is, what you may do with it, and what it does not promise.",
  },
  security: {
    title: 'Security · OPAX',
    description: 'How to report a security problem with the OPAX website, app or research tools, and what to expect.',
  },
}

type SeoRoute =
  | { kind: 'hub'; hub: 'sitting' | 'estimates' | 'vic-election' | 'nsw-election' | 'political-donations' | 'video' | 'estimates-video' | 'editions'; id: string | null }
  | { kind: 'instruments'; id: string | null }
  | { kind: 'budget' }
  | { kind: 'vic-gifts' }
  | { kind: 'state-bills' }
  | { kind: 'government-finance' }
  | { kind: 'tax-expenditures' }
  | { kind: 'gov-advertising' }
  | { kind: 'sa-grants' }
  | { kind: 'act-invoices' }
  | { kind: 'state-contracts' }
  | { kind: 'audit'; id: string | null }
  | { kind: 'source-report'; slug: string }
  | { kind: 'pay-record'; id: string }
  | { kind: 'explainer'; path: string }
  | { kind: 'official-reports'; type: ReportType | null }
  | { kind: 'static'; page: keyof typeof STATIC_PAGES }
  | { kind: 'report'; slug: string }
  | { kind: 'index'; dir: DirectoryKind }
  | { kind: 'topics' }
  | { kind: 'topic'; slug: string }
  | { kind: 'subject'; dir: DirectoryKind; name: string }
  | { kind: 'doc'; slug: string }
  | { kind: 'bill'; key: string }
  | { kind: 'grant-recipient'; jurisdiction: 'federal' | 'qld'; id: string }
  // Never matched from a path: the page for an address nothing answers (see the fallthrough).
  | { kind: 'notfound' }

/**
 * What the route's share image says (src/og.ts draws it). The portrait is
 * named here and read only when the image itself is requested, so the HTML
 * head never pays for the JPEG. Absent, or on a 404, the page shares the
 * static home card.
 */
interface CardSpec extends Omit<OgCard, 'portrait'> { portraitId?: string | null }

interface PageMeta {
  title: string
  description: string
  canonical: string
  ogType: 'website' | 'article' | 'profile'
  status: number
  jsonLd: Record<string, unknown> | null
  prerender: string | null
  card?: CardSpec | null
  electionState?: VicElectionState
  prev?: string
  next?: string
  /** Served with a noindex robots tag (an individual donor's page). */
  noindex?: boolean
  /** The page's trail after Home, when its builder knows better than its
   *  heading (a division sits under its bill). Settled for every page in
   *  buildMeta: the strip it prints and its BreadcrumbList both read it. */
  trail?: Crumb[]  /** An empty address (the site's 404, or a record route the data holds nothing at):
   *  the shared not-found block, served without the app (public/not-found.js). */
  notFound?: NotFoundKind
}

// Published indexes resolve identities; route grammar rejects malformed paths.
const BILL_KEY_RE = /^[a-z][a-z0-9-]*$/
const GRANT_RECIPIENT_ID_RE = /^(?:abn:\d{11}|name:[a-z0-9 .&'()-]{2,120}|person:[a-z0-9 .'-]{2,120})$/

/** Route table for real paths. Trailing slashes tolerated, never canonical. */
function matchSeoRoute(url: URL): SeoRoute | null {
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const salary = /^\/pay-record\/([A-Z0-9]{3,12})$/.exec(path)
  if (salary) return { kind: 'pay-record', id: salary[1] }
  if (path === '/explainers' || path.startsWith('/explainers/'))
    return explainerPages.some(page => page.path === path) ? { kind: 'explainer', path } : { kind: 'notfound' }
  const editions = /^\/editions(?:\/(\d{4}-\d{2}(?:-\d{2})?))?$/.exec(path)
  if (editions) return {kind:'hub', hub:'editions', id:editions[1] ?? null}
  if (path === '/official-reports') return { kind: 'official-reports', type: null }
  if (path.startsWith('/official-reports/')) for (const [type, collection] of Object.entries(REPORT_COLLECTIONS))
    if (path === '/official-reports/' + collection.path) return { kind: 'official-reports', type: type as ReportType }
  if (path.startsWith('/report/')) {
    try { return { kind: 'source-report', slug: decodeURIComponent(path.slice('/report/'.length)) } }
    catch { return { kind: 'source-report', slug: '' } }
  }
  if (path === '/sitting' || path.startsWith('/sitting/')) return {kind:'hub',hub:'sitting',id:path === '/sitting' ? null : path.slice('/sitting/'.length)}
  if (path === '/nsw-election-2027' || path.startsWith('/nsw-election-2027/')) return {kind:'hub', hub:'nsw-election', id:path.slice('/nsw-election-2027/'.length) || null}
  if (path === '/vic-election-2026' || path.startsWith('/vic-election-2026/')) return {kind:'hub',hub:'vic-election',id:path === '/vic-election-2026' ? null : path.slice('/vic-election-2026/'.length)}
  if (path === '/estimates' || path.startsWith('/estimates/')) return {kind:'hub',hub:'estimates',id:path === '/estimates' ? null : path.slice('/estimates/'.length)}
  if (path === '/video/estimates' || path.startsWith('/video/estimates/')) return {kind:'hub',hub:'estimates-video',id:path === '/video/estimates' ? null : path.slice('/video/estimates/'.length)}
  if (path === '/video/senate') return {kind:'hub',hub:'video',id:'senate'}
  if (path === '/audit') return { kind: 'audit', id: null }
  if (path.startsWith('/audit/') && !/^\/audit\/(?:manifest|index|ready|reports-\d+)\.json$/.test(path)) {
    try { return { kind: 'audit', id: decodeURIComponent(path.slice('/audit/'.length)) } }
    catch { return { kind: 'audit', id: '' } }
  }
  if (path === '/budget') return { kind: 'budget' }
  if (path === '/register/vic-gifts') return { kind: 'vic-gifts' }
  if (path === '/register/state-bills') return { kind: 'state-bills' }
  if (path === '/register/government-finance') return { kind: 'government-finance' }
  if (path === '/register/act-invoices') return { kind: 'act-invoices' }
  if (path === '/money/political-donations' || path.startsWith('/money/political-donations/')) return { kind: 'hub', hub: 'political-donations', id: path.slice('/money/political-donations/'.length) || null }
  if (path === '/money/state-contracts') return { kind: 'state-contracts' }
  if (path === '/register/sa-grants') return { kind: 'sa-grants' }
  if (path === '/register/gov-advertising') return { kind: 'gov-advertising' }
  if (path === '/register/tax-expenditures') return { kind: 'tax-expenditures' }
  if (path === '/instruments') return { kind: 'instruments', id: null }
  if (path === '/instrument' || path.startsWith('/instrument/')) {
    try { return { kind: 'instruments', id: decodeURIComponent(path.slice('/instrument/'.length)) } }
    catch { return { kind: 'instruments', id: '' } }
  }
  if (path === '/') return null // an asset hit; index.html carries the home tags
  const segs = path.slice(1).split('/')
  let dec: string[]
  try {
    dec = segs.map((s) => decodeURIComponent(s))
  } catch {
    return null
  }
  if (segs.length === 5 && dec[0] === 'money' && dec[1] === 'grants' && (dec[2] === 'federal' || dec[2] === 'qld') && dec[3] === 'recipient' && GRANT_RECIPIENT_ID_RE.test(dec[4])) return { kind: 'grant-recipient', jurisdiction: dec[2], id: dec[4] }
  if (segs.length === 2 && dec[0] === 'money' && ['receipts', 'grants', 'contracts', 'explain'].includes(dec[1])) return { kind: 'static', page: dec.join('/') }
  if (segs.length === 1 && dec[0] in STATIC_PAGES) return { kind: 'static', page: dec[0] }
  if (dec[0] === 'reports' && /^[a-z][a-z0-9-]*$/.test(dec[1] ?? '')) {
    // /reports/<slug> and its section deep links /reports/<slug>/s/<n>
    if (segs.length === 2 || (segs.length === 4 && dec[2] === 's' && /^\d+$/.test(dec[3]))) {
      return { kind: 'report', slug: dec[1] }
    }
    return null
  }
  if (dec[0] === 'subject') {
    if (dec[1] === 'topic') {
      if (segs.length === 2) return { kind: 'topics' }
      if (segs.length === 3 && /^[a-z][a-z-]*$/.test(dec[2])) return { kind: 'topic', slug: dec[2] }
      return null
    }
    const dir = dec[1]
    if (isDirectoryKind(dir)) {
      if (segs.length === 2) return { kind: 'index', dir }
      if (segs.length === 3 && dec[2].trim()) {
        return { kind: 'subject', dir, name: dec[2].trim() }
      }
    }
    return null
  }
  if (dec[0] === 'doc' && segs.length === 2 && /^[a-z][a-z0-9-]*$/.test(dec[1])) {
    return { kind: 'doc', slug: dec[1] }
  }
  // /bill/<bill_key>. The keys the projection mints are au-federal-r7531 and
  // au-federal-alrc-1270 (docs/BILLS-CONTRACT.md), with au-nsw-18524 and kin to
  // come; index.json decides what exists.
  if (dec[0] === 'bill' && segs.length === 2 && BILL_KEY_RE.test(dec[1])) {
    return { kind: 'bill', key: dec[1] }
  }
  return null
}

// --- static data via the ASSETS binding (memoised per isolate; a deploy
// replaces both the files and the isolates, so nothing here goes stale) -----

interface Person {
  full?: string
  speech_scope?: SpeechScope
  /** Surname prints folded into this person ("Shoebridge"; scripts/roster_fold.py): their speeches are this person's. */
  prints?: string[]
  speech_count_basis?: string
  /** A list-only profile (scripts/roster_source_profiles.py): no speeches attributed, `speeches` is 0. */
  roster_only?: boolean
  name: string
  speeches: number | null
  party: string | null
  states: string[]
  chambers: string[]
  first: number | null
  last: number | null
  pid?: string
  /** On the current APH roster (federal only), with the party they sit with now. */
  current?: boolean
  party_now?: string
  /** `end`: the day a seat they have left for another ended. */
  representation?: { electorate: string; jurisdiction: string; chamber: string; state?: string | null; end?: string }[]
  rosterOnly?: { asOf?: string; seats: string[] }
}
interface PeopleData { generated: string; rosterUpdated: string; people: Person[]; byName: Map<string, Person>; byFold: Map<string, Person>; addresses: Map<string, Person>; bySlug: Map<string, Person>; slugOf: Map<string, string>; formerSlugs: Map<string, Person> }

async function speakerAttribution(env: Env, raw: string | null | undefined): Promise<SpeechScope | null> {
  if (!raw) return null
  const people = await loadPeople(env)
  return personScope(people.byFold.get(foldName(raw)))
}

/** The collaborator names a person's speeches sit under when surname prints were folded into them
 *  ("David Shoebridge" and "Shoebridge"), or when the record spells one name two ways that differ
 *  only in apostrophe, case or accents ("Brendan O'Connor" 879 and "Brendan O’Connor" 598,
 *  speeches-press-002); null for everyone else, whose one name already is the filter. */
async function speakerPrints(env: Env, raw: string | null | undefined): Promise<string[] | null> {
  if (!raw) return null
  const [people, variants] = await Promise.all([loadPeople(env), loadSpeakerVariants(env).catch(() => new Map<string, string[]>())])
  const prints = printSpeakers(people.byFold.get(foldName(raw)))
  const speakers = speakerSpellings(prints.length ? prints : [canonicalSpeaker(raw)], variants)
  return prints.length || speakers.length > 1 ? speakers : null
}

let speakerVariantsMemo: Promise<Map<string, string[]>> | null = null
/** speakers.json names grouped by folded key, only where a key holds more than one spelling. */
function loadSpeakerVariants(env: Env): Promise<Map<string, string[]>> {
  speakerVariantsMemo ??= assetJson<[string, number][]>(env, '/speakers.json').then(rows => speakerVariantIndex(rows))
    .catch(error => { speakerVariantsMemo = null; throw error })
  return speakerVariantsMemo
}


async function scopeSpeakerBody(body: Record<string, unknown>, env: Env, raw: string | undefined): Promise<void> {
  const scope = await speakerAttribution(env, raw)
  if (!scope) {
    const speakers = await speakerPrints(env, raw)
    if (speakers && body.filter_expression) body.filter_expression = scopedCollaborators(body.filter_expression, { speakers })
    return
  }
  const existing = body.filter_expression as { field?: unknown } | undefined
  body.filter_expression = { field: { and: [...(existing?.field ? [scopedCollaborators(existing.field, scope)] : []), scopeFilter(scope)] } }
  // Prior citations cannot bypass the newly restricted identity scope.
  if (Array.isArray(body.rag_strategies)) body.rag_strategies = body.rag_strategies.filter(s =>
    typeof s !== 'object' || s === null || !('name' in s) || s.name !== 'prequeries')
}

interface MoneyNode extends DonorDisclosureRecord {
  id: string
  label: string
  kind: 'donor' | 'party'
  industry: string
  aliases?: string[]
  group: string
  total: number
  count: number
  firstYear: number
  lastYear: number
  /** The money map's swatch for a party; drawn as the dot on its share card. */
  colour?: string
}
interface MoneyEntry extends MoneyNode { sourceShort: string; generated: string; jurisdiction: string }
interface MoneyData { generated: string; donors: Map<string, MoneyEntry>; parties: Map<string, MoneyEntry> }

interface ReportEntry { slug: string; title: string; blurb: string; updated?: string }
interface ReportsData { reports: ReportEntry[]; bySlug: Map<string, ReportEntry> }

/** One row of /bills/index.json, as scripts/export_bills.py writes it. */
interface BillRow {
  key: string
  title: string | null
  short_title: string | null
  parliament: number | null
  introduced: string | null
  originating_house: string | null
  status: string | null
  /** A dead bill's exact ending and its words ("removed", "Removed from the Notice Paper"); absent otherwise. */
  ended?: string
  ended_label?: string
  sponsor: string | null
  sponsor_party: string | null
  portfolio: string | null
  has_summary: boolean
  divisions: number
  speeches: number
  acts: number
}
/** `redirects`: a suppressed duplicate's key -> the bill it duplicates (bills-008). */
interface BillsData { generated: string; byKey: Map<string, BillRow>; redirects: Map<string, string>; file: { generated_at?: string; bills: BillRow[]; redirects?: Record<string, string> } }

/** Reader-facing names for the four AEC registration classes. */
const CAMPAIGNER_LABELS: Record<string, string> = {
  associated_entity: 'Associated entity',
  third_party: 'Third party',
  significant_third_party: 'Significant third party',
  political_campaigner: 'Political campaigner',
}

interface CampaignerRaw {
  name: string
  kind: string
  associated_parties?: string[] | null
  abn?: string | null
  years?: CampaignerYear[] | null
  latest_year?: string | null
}

/** An amount and the year it was filed for. */
interface CampaignerFigure { amount: number; year: string }

/**
 * Summary figures for metadata and sitemap rows. Keep the annual rows (about
 * 510 KB for the catalogue) in isolate memory for readers of the server HTML.
 */
interface Campaigner {
  name: string
  kindLabel: string
  parties: string[]
  abn: string | null
  filings: number
  firstYear: string
  lastYear: string
  receipts: CampaignerFigure | null
  spent: CampaignerFigure | null
  years: CampaignerYear[]
}
interface CampaignersData { generated: string; registerUrl: string; entities: Campaigner[]; byFold: Map<string, Campaigner> }

/** Names as typed vs as stored: curly apostrophes, doubled spaces, case. */
const foldName = (s: string): string =>
  personNameKey(s)

async function assetJson<T>(env: Env, path: string): Promise<T> {
  return timed('assets', async () => {
    const res = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}${path}`))
    if (!res.ok) throw new Error(`asset ${path} ${res.status}`)
    return (await res.json()) as T
  })
}

let peopleMemo: Promise<PeopleData> | null = null
function loadPeople(env: Env): Promise<PeopleData> {
  peopleMemo ??= assetJson<{ meta?: { generated?: string; representation?: { updated?: string } }; people: Person[] }>(env, '/parliamentarians.json')
    .then(async (raw) => {
      const reference = await loadElectorates(env).catch(() => null)
      // One rule with the party index (scripts/build_party_index.mjs), so party pages count them alike.
      for (const { person: p, seats } of referenceOnlyPeople(raw.people, reference?.people)) {
        raw.people.push({ name: p.name, pid: p.legacy_person_id || p.person_id, speeches: 0,
          party: seats[0].party || null, party_now: seats[0].party || undefined, current: true,
          representation: seats.map(e=>({electorate:e.name,jurisdiction:e.jurisdiction,chamber:e.chamber})), states: [...new Set(seats.map((e) => e.jurisdiction))],
          chambers: [...new Set(seats.map((e) => e.chamber))], first: null, last: null,
          rosterOnly: { asOf: seats[0].as_of, seats: seats.map((e) => e.name) } })
      }
      for (const { person: p, seats } of formerReferencePeople(raw.people, reference?.people)) {
        raw.people.push({ name: p.name, pid: p.legacy_person_id || p.person_id, speeches: 0, party: null, current: false,
          representation: seats.map(e=>({electorate:e.name,jurisdiction:e.jurisdiction,chamber:e.chamber})), states: [...new Set(seats.map((e) => e.jurisdiction))],
          chambers: [...new Set(seats.map((e) => e.chamber))], first: null, last: null,
          rosterOnly: { seats: seats.map((e) => e.name) } })
      }
      return { generated: raw.meta?.generated ?? '', rosterUpdated: raw.meta?.representation?.updated || raw.meta?.generated || '', people: raw.people, ...personIndex(raw.people) }
    })
    .catch((err) => {
      peopleMemo = null
      throw err
    })
  return peopleMemo
}

type MoneyFile<N> = { meta?: { generated?: string; sourceShort?: string }; nodes: N[] }
/** Donors and parties by folded name across the money graphs, in MONEY_GRAPH_PATHS order. */
function moneyIndex<N extends { label: string; kind: string; aliases?: string[]; lookup_names?: string[] }>(files: MoneyFile<N>[]) {
      type Entry = N & { sourceShort: string; generated: string; jurisdiction: string }
      const donors = new Map<string, Entry>()
      const parties = new Map<string, Entry>()
      let generated = ''
      files.forEach((f, i) => {
        const sourceShort = f.meta?.sourceShort ?? 'AEC returns'
        const gen = f.meta?.generated ?? ''
        if (gen > generated) generated = gen
        for (const n of f.nodes) {
          const map = n.kind === 'party' ? parties : n.kind === 'donor' ? donors : null
          if (!map) continue
          const key = foldName(n.label)
          const prev = map.get(key)
          // Federal (first file) wins; a state-only node stands in otherwise.
          // Jurisdictions are never summed (see money.qld.json meta.not_summed).
          if (!prev || (i === 0 && prev.sourceShort !== 'AEC returns')) {
            const entry = { ...n, sourceShort, generated: gen, jurisdiction: ['federal','qld','vic','tas'][i] }
            map.set(key, entry)
            if (n.kind === 'donor') for (const alias of [...n.aliases || [], ...n.lookup_names || []]) {
              const aliasKey=foldName(alias)
              if (!map.has(aliasKey)) map.set(aliasKey,entry)
            }
          }
        }
      })
      return { generated, donors, parties }
}
let moneyMemo: Promise<MoneyData> | null = null
function loadMoney(env: Env): Promise<MoneyData> {
  moneyMemo ??= Promise.all(MONEY_GRAPH_PATHS.map((p) => assetJson<MoneyFile<MoneyNode>>(env, p === '/graph/money.json' ? '/graph/money-receipts.json' : p)))
    .then((files) => moneyIndex(files))
    .catch((err) => {
      moneyMemo = null
      throw err
    })
  return moneyMemo
}

/** A fixed column read defensively: a short row yields null, never undefined. */
function cell(row: readonly unknown[], i: number): number | null {
  const v = row[i]
  return typeof v === 'number' ? v : null
}

/**
 * The most recent year in which a column carries a figure. Entities on the way
 * off the register file a year of zeroes first, so the latest row is often a
 * nil return: reporting it as "$0 in 2019-20" says nothing about an entity that
 * spent real money the year before.
 */
function latestFigure(rows: CampaignerYear[], col: number): CampaignerFigure | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const amount = cell(rows[i], col)
    if (amount !== null && amount > 0) return { amount, year: rows[i][0] }
  }
  return null
}

let campaignersMemo: Promise<CampaignersData> | null = null
function loadCampaigners(env: Env): Promise<CampaignersData> {
  campaignersMemo ??= assetJson<{ meta?: { generated?: string; register_url?: string }; entities?: CampaignerRaw[] }>(env, '/graph/campaigners.json')
    .then((raw) => {
      const entities: Campaigner[] = []
      const byFold = new Map<string, Campaigner>()
      for (const e of raw.entities ?? []) {
        if (!e?.name) continue
        // Sorted rather than assumed sorted: both the span and the latest
        // figure are read off the ends of this array and quoted to readers.
        const rows = (e.years ?? [])
          .filter((r) => Array.isArray(r) && typeof r[0] === 'string')
          .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
        const entry: Campaigner = {
          name: e.name,
          // An unrecognised class still gets a page; it just gets a plain noun.
          kindLabel: CAMPAIGNER_LABELS[e.kind] ?? 'Registered political actor',
          parties: e.associated_parties ?? [],
          abn: e.abn ?? null,
          filings: rows.length,
          firstYear: rows[0]?.[0] ?? '',
          lastYear: e.latest_year ?? rows[rows.length - 1]?.[0] ?? '',
          receipts: latestFigure(rows, 1),
          spent: latestFigure(rows, 4),
          years: rows,
        }
        entities.push(entry)
        const f = foldName(entry.name)
        const prev = byFold.get(f)
        if (!prev || entry.filings > prev.filings) byFold.set(f, entry) // twin spellings: keep the fuller entry
      }
      return { generated: raw.meta?.generated ?? '', registerUrl: raw.meta?.register_url ?? '', entities, byFold }
    })
    .catch((err) => {
      campaignersMemo = null
      throw err
    })
  return campaignersMemo
}

interface SupplierRow {
  id: string
  name: string
  abn?: string | null
  aliases?: string[]
  lookup_names?: string[]
  total: number
  count: number
  agency_count: number
  first_year?: number | null
  last_year?: number | null
}
interface SuppliersData {
  generated: string
  suppliers: SupplierRow[]
  byId: Map<string, SupplierRow>
  byName: Map<string, SupplierRow | null>
}
const supplierNameKey = (name: string): string => name.trim().toLowerCase()
let suppliersMemo: Promise<SuppliersData> | null = null
type SuppliersFile = { meta?: { generated_at?: string; generated?: string }; suppliers: SupplierRow[] }
let suppliersFileMemo: Promise<SuppliersFile> | null = null
/**
 * The parsed /suppliers.json (7.6 MB), once per isolate. The supplier directory and the
 * server-rendered supplier pages read the same file; parsing it on every crawl of a
 * supplier page was most of that page's CPU time. Readers never modify it.
 */
function loadSuppliersFile(env: Env): Promise<SuppliersFile> {
  suppliersFileMemo ??= assetJson<SuppliersFile>(env, '/suppliers.json').catch((error) => { suppliersFileMemo = null; throw error })
  return suppliersFileMemo
}
function loadSuppliers(env: Env): Promise<SuppliersData> {
  suppliersMemo ??= loadSuppliersFile(env)
    .then((raw) => {
      if (!Array.isArray(raw.suppliers)) throw new Error('Invalid supplier index')
      const byId = new Map<string, SupplierRow>()
      const byName = new Map<string, SupplierRow | null>()
      for (const supplier of raw.suppliers) {
        if (!supplier || !/^s-[a-f0-9]{20}$/.test(supplier.id) || typeof supplier.name !== 'string' || !supplier.name.trim()
            || !Number.isFinite(supplier.total) || !Number.isFinite(supplier.count) || !Number.isFinite(supplier.agency_count)) throw new Error('Invalid supplier entry')
        if (byId.has(supplier.id)) throw new Error('Duplicate supplier identity')
        byId.set(supplier.id, supplier)
        for (const spelling of [supplier.name, ...(supplier.aliases ?? []), ...(supplier.lookup_names ?? [])]) {
          if (typeof spelling !== 'string' || !spelling.trim()) continue
          const key = supplierNameKey(spelling)
          // Same name with different ABNs is ambiguous, not an entity merge.
          if (!byName.has(key)) byName.set(key, supplier)
          else if (byName.get(key)?.id !== supplier.id) byName.set(key, null)
        }
      }
      return { generated: raw.meta?.generated_at ?? raw.meta?.generated ?? '', suppliers: raw.suppliers, byId, byName }
    }).catch((error) => { suppliersMemo = null; suppliersFileMemo = null; throw error })
  return suppliersMemo
}

let billsMemo: Promise<BillsData> | null = null
/**
 * The bill index, keyed, plus the parsed file for the related-bills lists that
 * server-rendered bill pages build from it (sharedAssetJson). The per-bill files
 * carry the divisions, speeches and summary the page needs, and the front end
 * fetches the one it is showing.
 */
function loadBills(env: Env): Promise<BillsData> {
  billsMemo ??= assetJson<{ generated_at?: string; bills: BillRow[]; redirects?: Record<string, string> }>(env, '/bills/index.json')
    .then((raw) => ({
      generated: raw.generated_at ?? '',
      byKey: new Map(raw.bills.map((b) => [b.key, b])),
      redirects: new Map(Object.entries(raw.redirects ?? {})),
      file: raw,
    }))
    .catch((err) => {
      billsMemo = null
      throw err
    })
  return billsMemo
}

let reportsMemo: Promise<ReportsData> | null = null
function loadReports(env: Env): Promise<ReportsData> {
  reportsMemo ??= assetJson<{ reports: ReportEntry[] }>(env, '/reports/index.json')
    .then((raw) => ({ reports: raw.reports, bySlug: new Map(raw.reports.map((r) => [r.slug, r])) }))
    .catch((err) => {
      reportsMemo = null
      throw err
    })
  return reportsMemo
}

// Portraits, as app.js resolves them: photos/people.json maps a lower-cased
// full name to a file id (an APH/OpenAustralia person id, or wd-<QID> for a
// Wikimedia Commons file, whose licence line lives in photos/credits.json).
type PhotoMap = Record<string, string>
interface PhotoCredit { artist?: string; credit?: string; licence?: string }
let photosMemo: Promise<PhotoMap> | null = null
function loadPhotos(env: Env): Promise<PhotoMap> {
  photosMemo ??= assetJson<PhotoMap>(env, '/photos/people.json').catch((err) => {
    photosMemo = null
    throw err
  })
  return photosMemo
}
let creditsMemo: Promise<Record<string, PhotoCredit>> | null = null
function loadCredits(env: Env): Promise<Record<string, PhotoCredit>> {
  creditsMemo ??= assetJson<Record<string, PhotoCredit>>(env, '/photos/credits.json').catch((err) => {
    creditsMemo = null
    throw err
  })
  return creditsMemo
}
const photoIdFor = (photos: PhotoMap | null, name: string): string | null =>
  photos?.[name.trim().toLowerCase()] ?? null
/** The licence condition on a Commons portrait, worded as the infobox words it. */
async function creditLine(env: Env, id: string | null): Promise<string | null> {
  if (!id || !id.startsWith('wd-')) return null
  const c = (await loadCredits(env).catch(() => null))?.[id]
  if (!c) return null
  const who = c.artist || c.credit || 'author not recorded'
  return `Photo: ${who}${c.licence ? `, ${c.licence}` : ''}, via Wikimedia Commons`
}
type MoneyParties = Map<string, { colour?: string }>
/**
 * Each party's swatch, for the dot on a person or speech share card. The release build keeps the
 * graphs' party nodes in /growth/money-parties.json (about 10 KB), so a cold isolate does not parse
 * the four money graphs (2.9 MB) for a colour. Without that file, the graphs as before.
 */
let moneyPartiesMemo: Promise<MoneyParties> | null = null
function loadMoneyParties(env: Env): Promise<MoneyParties> {
  if (moneyMemo) return moneyMemo.then((money) => money.parties)
  moneyPartiesMemo ??= assetJson<{ files?: MoneyFile<Pick<MoneyNode, 'label' | 'kind' | 'colour'>>[] }>(env, MONEY_PARTIES_PATH)
    .then((data) => {
      if (!Array.isArray(data.files) || data.files.length !== MONEY_GRAPH_PATHS.length) throw new Error('money parties: unexpected layout')
      return moneyIndex(data.files).parties as MoneyParties
    })
    .catch(() => loadMoney(env).then((money) => money.parties))
    .catch((error) => { moneyPartiesMemo = null; throw error })
  return moneyPartiesMemo
}
const partyColour = (parties: MoneyParties | null, party: string | null | undefined): string | null =>
  party ? parties?.get(foldName(party))?.colour ?? null : null

// --- text helpers ------------------------------------------------------------

const escHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const escXml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c] as string)

/** Meta descriptions: one line, no em dashes, at most `max` chars on a word boundary. */
function clip(s: string, max = 158): string {
  const one = s.replace(/\s+/g, ' ').replace(/—/g, ',').trim()
  if (one.length <= max) return one
  const cut = one.slice(0, max - 1)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).replace(/[,;:]$/, '')}…`
}

/**
 * A description ending on a full stop rather than an ellipsis: the facts first,
 * the invitation only when it fits. Names and totals vary in length, so the
 * tail is what gives way (Google shows about 155 characters).
 */
function withTail(facts: string, tail: string, max = 158): string {
  const one = clip(facts, max)
  return tail && one.length + 1 + tail.length <= max ? `${one} ${tail}` : one
}

const num = (n: number): string => n.toLocaleString('en-AU')
const years = (a: number | null | undefined, b: number | null | undefined): string =>
  a && b && a !== b ? `${a} to ${b}` : String(a || b || '')
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function longDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  if (!m) return iso ?? ''
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}
const industryLabel = industryName
/** "Labor", then "Labor and LNP", then "Labor, LNP and the Greens". */
const andList = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
/** "2024-25" on its own when an entity filed only once. */
const yearSpan = (a: string, b: string): string => fy(a && b && a !== b ? `${a} to ${b}` : b || a)

const indexLinks = (): string =>
  `<p><a href="/subject/person">Parliamentarians</a> · <a href="/subject/party">Parties</a> · ` +
  `<a href="/subject/donor">Receipt sources</a> · <a href="/subject/supplier">Government suppliers</a> · <a href="/subject/agency">Government agencies</a> · <a href="/subject/campaigner">Campaigners</a> · ` +
  `<a href="/subject/topic">Topics</a></p>`

/** The no-JS page: its one title, one sentence and the directory links. No
 *  kicker: the title says what the page is once (principle 3). Server-only
 *  pages pass their breadcrumb trail after Home (crumbsHTML). */
function prerenderBlock(heading: string, sentence: string, links = indexLinks(), crumbs: Crumb[] = [], meta = ''): string {
  // Only a trail reaches for the helper (tests lift this function out on its own).
  // meta: the record's one meta line under its title, as the client's own header draws it.
  return `${crumbs.length ? crumbsHTML(crumbs) : ''}<section id="prerender" class="wrap">` +
    `<h1>${escHtml(heading)}</h1>${meta ? `<p class="grant-recipient-meta">${escHtml(meta)}</p>` : ''}<p>${escHtml(sentence)}</p>${links}</section>`
}

/** Canonical for a route: the clean path, plus the query only where it names the page. */
function canonicalFor(url: URL, keepQuery: boolean): string {
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const grantRecord=path==='/money/grants' && (url.searchParams.has('program') || url.searchParams.has('largest'))
  const recipient=path.startsWith('/money/grants/') && path.includes('/recipient/')
  const keys=grantRecord ? ['jur','program','largest'] : recipient ? [path.startsWith('/money/grants/qld/') ? 'expenditure' : 'award'] : path==='/bills' || /^\/subject\/[a-z]+$/.test(path) || path==='/money/grants' ? ['page'] : []
  const query=keepQuery ? keys.filter(k=>url.searchParams.has(k)).map(k=>`${k}=${encodeURIComponent(url.searchParams.get(k)!)}`).join('&') : ''
  return `${SITE_ORIGIN}${path}${query ? `?${query}` : ''}`
}

const publisher = { '@type': 'Organization', name: 'OPAX', url: SITE_ORIGIN, logo: `${SITE_ORIGIN}/favicon.svg` }

// --- per-route metadata -------------------------------------------------------

/** A policy page's panel from the shell, as its server-rendered text (panelPrerender). */
async function serverPanel(env: Env, name: string): Promise<string | null> {
  const shell = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/`))
  return shell.ok ? panelPrerender(await shell.text(), name) : null
}

async function buildRouteMeta(route: SeoRoute, url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<PageMeta> {
  const base = (over: Partial<PageMeta>): PageMeta => ({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    canonical: canonicalFor(url, false),
    ogType: 'website',
    status: 200,
    jsonLd: null,
    prerender: null,
    ...over,
  })
  // With the reports off, their addresses are the site's not-found page, wherever
  // the page is asked for (the page itself, a share card, a social preflight).
  if ((route.kind === 'report' || route.kind === 'static' && route.page === 'reports') && !reportsEnabled(env.REPORTS_ENABLED)) route = { kind: 'notfound' }

  switch (route.kind) {
    case 'explainer': return base(explainerPage(route.path)!)
    case 'official-reports': {
      try { return base(await officialReportsPage(route.type, url, env.ASSETS)) }
      catch { return base({ title: 'Official reports temporarily unavailable · OPAX', description: 'The report catalogue is temporarily unavailable.', status: 503,
        prerender: prerenderBlock('Official reports temporarily unavailable', 'Please try again shortly.', '') }) }
    }
    case 'pay-record': {
      try { return base({ ...payRecordPage(route.id, await sharedAssetJson(env, '/pay.json')), noindex: true }) }
      catch { return base({ title: 'Parliamentary pay unavailable · OPAX', description: 'The salary records are temporarily unavailable.', status: 503,
        prerender: prerenderBlock('Parliamentary pay unavailable', 'Please try again shortly.', '') }) }
    }
    case 'source-report': {
      try {
        const record = await readReport(env.ASSETS, route.slug)
        if (!record) return base({ title: 'Report not found · OPAX', description: 'No report record is available at this address.', status: 404,
          prerender: prerenderBlock('Report not found', 'No report record is available at this address.', '') })
        return base({ title: record.title + ' · OPAX', description: reportPreview(record), ogType: 'article',
          canonical: `${SITE_ORIGIN}/report/${record.slug}`, trail: [{ label: REPORT_COLLECTIONS[record.report_type].title, href: reportRoot(record.report_type) }, { label: record.title }],
          prerender: renderReport(record, await sharedAssetJson<ReportIndex>(env,
            `/report-records/index-${record.report_type}.json`).catch(() => null)) })
      } catch {
        return base({ title: 'Report temporarily unavailable · OPAX', description: 'This report record is temporarily unavailable.', status: 503,
          prerender: prerenderBlock('Report temporarily unavailable', 'Please try again shortly.', '') })
      }
    }
    case 'hub': {
      if (route.hub === 'editions') return base(await editionArchive(env, route.id))
      if (route.hub === 'nsw-election') {
        const roster = await loadElectorates(env).catch(() => null)
        return base(nswElectionPage(route.id, roster?.electorates ?? [], url.searchParams.get('q') || '', env))
      }
      if (route.hub === 'political-donations') {
        const data = await keptAssetJson<DonationsFile>(sharedFileMemo, 8, env, DONATIONS_FILE).catch(() => null)
        return base(politicalDonationsPage(route.id, data, env))
      }
      if (route.hub === 'vic-election') {
        // ?place= is the seat finder: a search result, never indexed; its canonical is the hub.
        const page = await vicElectionPage(route.id,<T>(path: string) => assetJson<T>(env,path),env,url.searchParams.get('place'))
        return base({title:page.title+' · OPAX',description:page.description,prerender:page.html,jsonLd:page.jsonLd,status:page.status,card:'card' in page ? page.card : null,electionState:'state' in page ? page.state : undefined,...('noindex' in page && page.noindex ? {noindex:true} : {})})
      }
      if (route.hub === 'estimates-video') {
        const page = await estimatesVideoPage(<T>(path: string) => assetJson<T>(env,path),route.id,env)
        return base({title:page.title+' · OPAX',description:page.description,prerender:page.html,jsonLd:page.jsonLd,status:page.status})
      }
      if (route.hub === 'video') {
        // Catalogue searches are shareable, but only the archive belongs in search engines.
        const query = url.searchParams.get('q')?.trim() || ''
        const people = await loadPeople(env).catch(() => null)
        const page = await senateVideoPage(<T>(path: string) => assetJson<T>(env,path),url.searchParams.get('kind'),people?.bySlug,{},query)
        return base({title:page.title+' · OPAX',description:page.description,prerender:page.html,jsonLd:page.jsonLd,status:page.status,noindex:!!query})
      }
      if (route.hub === 'estimates') {
        const page = await estimatesPage(route.id,<T>(path: string) => assetJson<T>(env,path),sydneyDay(),
          (round,committees) => estimatesRecord(env,ctx,round,committees),round => cachedEstimatesRecord(round),env)
        return base({title:page.title+' · OPAX',description:page.description,prerender:page.html,jsonLd:page.jsonLd,status:page.status})
      }
      const people = route.hub === 'sitting' && route.id ? await loadPeople(env) : null
      const query = guardTableURL(divisionTableConfig({},'Divisions','sitting'),url).query
      const page = await hubPage(route.hub,route.id,<T>(path: string) => assetJson<T>(env,path),people?.people || [],people?.slugOf || new Map(),undefined,env,query)
      return base({title:page.title+' · OPAX',description:page.description,prerender:page.html,jsonLd:page.jsonLd,status:page.status})
    }
    case 'audit': return base({ ...await auditPage(route.id, url, auditReader(env.ASSETS), prerenderBlock),
      ...(route.id && AUDIT_ID.test(route.id) ? { canonical: `${SITE_ORIGIN}/audit/${route.id}` } : {}) })
    case 'budget': return base(await budgetPage(url, budgetReader(env.ASSETS), prerenderBlock))
    case 'vic-gifts': return base(await vicGiftsPage(url, vicGiftsReader(env.ASSETS), prerenderBlock))
    case 'state-bills': return base(await stateBillsPage(url, stateBillsReader(env.ASSETS), prerenderBlock))
    case 'government-finance': return base(await governmentFinancePage(url, governmentFinanceReader(env.ASSETS), prerenderBlock))
    case 'act-invoices': return base(await actInvoicesPage(url,env,prerenderBlock))
    case 'state-contracts': return base(await stateContractsPage(url,env,prerenderBlock,SITE_ORIGIN))
    case 'sa-grants': return base(await saGrantsPage(url,saGrantsReader(env.ASSETS),prerenderBlock))
    case 'gov-advertising': return base(await govAdvertisingPage(url, govAdvertisingReader(env.ASSETS), prerenderBlock, (await loadAgencies(env).catch(()=>null))?.agencies || []))
    case 'tax-expenditures': return base(await taxExpendituresPage(url, taxExpendituresReader(env.ASSETS), prerenderBlock))
    case 'instruments': return base(await instrumentPage(route.id, url, instrumentReader(env.ASSETS), prerenderBlock, env.TABLE_DB ? async query=>{
      const endpoint=new URL('/api/table/instruments',url)
      endpoint.search=serializeQuery({...query,sort:query.sort || {key:'title',dir:'asc'}})
      const response=await timed('table-query',()=>tableApi(new Request(endpoint),{TABLE_DB:env.TABLE_DB!,CACHE_EPOCH:env.CACHE_EPOCH}))
      if(!response.ok)throw new Error('Instrument table unavailable')
      return await response.json() as Page
    } : undefined))
    case 'grant-recipient': return grantRecipientMeta(route.jurisdiction, route.id, url, env)
    case 'static': {
      // Existing shared query links retain their behavior and point search engines
      // to the standalone recipient profile as the canonical record.
      const jurisdiction = url.searchParams.get('jur') || 'federal', recipientId = url.searchParams.get('open')
      if (route.page === 'money/grants' && !url.searchParams.has('program') && (jurisdiction === 'federal' || jurisdiction === 'qld') && recipientId && GRANT_RECIPIENT_ID_RE.test(recipientId)) return grantRecipientMeta(jurisdiction, recipientId, url, env)
      if (route.page === 'money/grants' && (jurisdiction === 'federal' || jurisdiction === 'qld') && url.searchParams.get('program')) return grantProgramMeta(url.searchParams.get('program') as string, url, env)
      if (route.page === 'money/grants' && jurisdiction === 'federal' && url.searchParams.get('largest')) return grantLargestMeta(url.searchParams.get('largest') as string, url, env)
      const researchSearch = route.page === 'ask' && url.searchParams.get('view') === 'search'
      const page = STATIC_PAGES[researchSearch ? 'search' : route.page]
      const q = url.searchParams.get('q')?.trim()
      const canonical = canonicalFor(url, Boolean(page.query))
      if (route.page === 'ask' && !researchSearch && q) {
        return base({
          title: 'Ask OPAX',
          description: 'An answer from the Australian parliamentary record, cited to the speeches it draws on, with the money behind the speakers.',
          canonical,
          card: { kicker: 'Ask', title: 'Ask OPAX', lines: ['An answer from the parliamentary record, cited to the speeches it draws on, with the money behind the speakers.'] },
        })
      }
      if ((route.page === 'search' || researchSearch) && q) {
        return base({
          title: 'Search the record · OPAX',
          description: 'Speeches matching a search of the Australian parliamentary record, with speaker, party, date and a link to the official source for each.',
          canonical,
          card: { kicker: 'Search the record', title: 'Search the record', lines: ['Speeches matching this query, with speaker, party, date and a link to the official source for each.'] },
        })
      }
      // Information and policy pages share the panel's full text with crawlers
      // and readers without scripts, including generated coverage tables.
      const prerender = SERVER_PANELS.has(route.page) ? await serverPanel(env, route.page) : null
      return base({
        title: page.title,
        description: page.description,
        canonical,
        prerender,
        jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: page.title, description: page.description, url: canonical, isPartOf: { '@type': 'WebSite', name: 'OPAX', url: SITE_ORIGIN } },
        // Ask and Search share the research workspace, separate from the homepage.
        card: route.page === 'ask' && !researchSearch ? homeCard() : { kicker: 'OPAX', title: page.title.replace(/ · OPAX$/, ''), lines: [page.description] },
      })
    }

    case 'report': {
      const reports = await loadReports(env)
      const r = reports.bySlug.get(route.slug)
      const canonical = `${SITE_ORIGIN}/reports/${route.slug}`
      if (!r) return base({ title: 'Report not found · OPAX', description: STATIC_PAGES.reports.description, canonical, status: 404 })
      const report = await assetJson<{ stats?: { speech_count?: number; unique_speakers?: number } }>(env, `/reports/${encodeURIComponent(route.slug)}.json`).catch(() => null)
      const speechCount = report?.stats?.speech_count
      const speakerCount = report?.stats?.unique_speakers
      const description = withTail(`${r.title}: ${r.blurb}`, 'A standing OPAX investigation, every claim cited.')
      return base({
        title: `${r.title} · Reports · OPAX`,
        description,
        canonical,
        ogType: 'article',
        card: { kicker: 'Parliamentary record', title: r.title, lines: [r.blurb, speakerCount ? `${num(speakerCount)} speakers in this collection.` : 'Explore the evidence and original sources.'], ...(speechCount && Number.isFinite(speechCount) ? { stat: { value: num(speechCount), label: 'collected speeches' } } : {}) },
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: r.title,
          description: r.blurb,
          url: canonical,
          mainEntityOfPage: canonical,
          image: ogImageFor(canonical),
          ...(r.updated ? { dateModified: r.updated } : {}),
          author: publisher,
          publisher,
        },
        prerender: prerenderBlock(r.title, `${r.blurb} A standing OPAX investigation pairing disclosed receipts with what was said in parliament, every claim cited to the record.`),
      })
    }

    case 'index': {
      const label = DIRECTORY_KINDS[route.dir]
      const canonical = canonicalFor(url, true)
      let description: string
      if (route.dir === 'person') {
        const people = await loadPeople(env).catch(() => null)
        description = clip(`Every parliamentarian in the OPAX record${people ? `: ${num(people.people.length)} speakers` : ''} since 1993, searchable by name, party and parliament, each with their speeches.`)
      } else if (route.dir === 'electorate') {
        description = 'Australian electorates, their representatives, election results and Census context. Browse by parliament and chamber, with dated sources and explicit historical coverage.'
      } else if (route.dir === 'party') {
        description = 'Parties and independents in the parliamentary record: recorded affiliations, speeches and disclosed receipts where held. Independents are not a party organisation.'
      } else if (route.dir === 'agency') {
        const data = await loadAgencies(env).catch(() => null)
        if (!data) return base({ title: 'Government agencies · OPAX', description: 'The agency list is temporarily unavailable. Please try again.', status: 503 })
        description = clip(`Explore ${num(data.agencies.length)} Commonwealth agencies: contracts awarded, supplier relationships and 3D maps. Recorded commitments, not payments.`)
      } else if (route.dir === 'supplier') {
        const suppliers = await loadSuppliers(env).catch(() => null)
        if (!suppliers) return base({ title: 'Government suppliers · OPAX', description: 'The supplier list is temporarily unavailable. Please try again.', status: 503 })
        description = clip(`Explore ${num(suppliers.suppliers.length)} ${suppliers.suppliers.length === 1 ? "supplier" : "suppliers"} in the recorded Commonwealth contracts: award values, purchasing agencies and source notices. Values are not expenditure.`)
      } else if (route.dir === 'campaigner') {
        const camp = await loadCampaigners(env).catch(() => null)
        // Sized to survive the 158-character clip with the count in place.
        description = clip(
          `The organisations that spend on Australian politics without donating: ${camp ? `${num(camp.entities.length)} ` : ''}associated entities, third parties and political campaigners on the AEC register.`,
        )
      } else {
        description = 'The largest disclosed political receipt sources in Australia, by industry and recipient party, from AEC, ECQ and VEC returns.'
      }
      return base({
        title: `${label} · OPAX`,
        description,
        canonical,
        jsonLd: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${label} · OPAX`, description, url: canonical, isPartOf: { '@type': 'WebSite', name: 'OPAX', url: SITE_ORIGIN } },
        card: { kicker: 'Directory', title: label, lines: [description] },
      })
    }

    case 'topics': {
      const description = 'Browse labelled speeches in Australian parliaments by topic, from housing to defence and tax. See who spoke and how the debate changed over time.'
      return base({
        title: 'Topics A-Z · OPAX',
        description,
        jsonLd: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Topics A-Z · OPAX', description, url: canonicalFor(url, false), isPartOf: { '@type': 'WebSite', name: 'OPAX', url: SITE_ORIGIN } },
        card: { kicker: 'Topics', title: 'Topics A-Z', lines: [description] },
      })
    }

    case 'topic': {
      const name = TOPIC_NAMES[route.slug]
      if (!name) return base({ title: 'Topic not found · OPAX', description: STATIC_PAGES.search.description, status: 404 })
      return topicMeta(route.slug, name, url, request, env, ctx)
    }

    case 'subject':
      if (route.dir === 'electorate') return electorateMeta(route.name, url, env)
      if (route.dir === 'person') return personMeta(route.name, url, env)
      if (route.dir === 'campaigner') return campaignerMeta(route.name, url, env)
      if (route.dir === 'supplier') return supplierMeta(route.name, url, env)
      if (route.dir === 'agency') return agencyMeta(route.name, url, env)
      return moneySubjectMeta(route.dir, route.name, url, env)

    case 'doc':
      return docMeta(route.slug, url, request, env, ctx)

    case 'bill':
      return billMeta(route.key, env)

    case 'notfound':
      return base({
        title: 'Page not found · OPAX',
        description: 'Nothing is published at this address.',
        status: 404,
        prerender: answerBlock('Page not found', 'Nothing is published at this address. Search the record, or start again from the home page.',
          '<p><a href="/ask?view=search">Search the record</a> · <a href="/">Home</a></p>', [{ label: 'Page not found' }]),
      })
  }
}

/** Reuse the topic panel's two existing cached responses, including its search window key. */
async function topicMeta(slug: string, name: string, url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<PageMeta> {
  const canonical = `${SITE_ORIGIN}/subject/topic/${slug}`
  const phrase = slug === 'indigenous-affairs' ? 'Indigenous affairs' : name.toLowerCase().replace(/ & /g, ' and ')
  const search = new URL('/api/search', url)
  search.search = new URLSearchParams({q:phrase,kind:'speech',mode:'hybrid',page:'1',per:'200',sort:'newest',topic:slug}).toString()
  const content = await timed('topic-content', async () => {
    const [countResponse, speechResponse] = await Promise.all([apiTopic(slug,env,ctx),apiSearch(new Request(search, {headers:request.headers}),search,env,ctx)])
    if (!countResponse.ok || !speechResponse.ok) return null
    const counts = await countResponse.json() as TopicCounts
    const speeches = await speechResponse.json() as {results: TopicSpeech[]}
    return Number.isFinite(counts.count) && Number.isFinite(counts.labelled) && Array.isArray(speeches.results) ? {counts,speeches:speeches.results} : null
  }).catch(()=>null)
  const description = content ? topicSummary(name,content.counts) : `${name}: topic records could not be loaded. Please try again.`
  return {title:`${name} · Topics · OPAX`,description,canonical,ogType:'website',status:content ? 200 : 503,
    jsonLd: content ? {'@context':'https://schema.org','@type':'CollectionPage',name,description,url:canonical,about:name} : null,
    prerender:prerenderBlock(name,description,content ? timedSync('topic-html', () => topicCoreBody(slug,content.counts,content.speeches,search.pathname+search.search)) : ''),
    card:{kicker:'Topic',title:name,lines:[description]}}
}

/**
 * Asset reads for server rendering. The two large indexes an isolate already holds come from
 * memory instead of being fetched and parsed again on every page: /suppliers.json (supplier
 * pages) and /bills/index.json (related bills on every bill page). Renderers only read them.
 */
/**
 * The money summary on the home page, /map, /money, /connections and /explore. renderMoneyAnswer
 * reads three money graphs and /suppliers.json (about 10 MB of immutable assets) for a few
 * kilobytes of HTML, so an isolate renders each title once. A failed render is not kept.
 */
const moneyAnswerMemo = new Map<string, ReturnType<typeof renderMoneyAnswer>>()
/** Server HTML placed under another page's h1: every heading one level down (h6 stays h6). */
const demoteHeadings = (html: string): string =>
  html.replace(/<(\/?)h([1-6])\b/gi, (_m, close: string, level: string) => `<${close}h${Math.min(6, Number(level) + 1)}`)
function sharedMoneyAnswer(title: string, read: ReadAsset): ReturnType<typeof renderMoneyAnswer> {
  const kept = moneyAnswerMemo.get(title)
  if (kept) return kept
  const answer = renderMoneyAnswer(title, read)
  // The titles are fixed page names; the bound only guards against a future caller passing reader text.
  if (moneyAnswerMemo.size < 8) {
    moneyAnswerMemo.set(title, answer)
    answer.catch(() => { if (moneyAnswerMemo.get(title) === answer) moneyAnswerMemo.delete(title) })
  }
  return answer
}

function sharedAssetJson<T>(env: Env, path: string): Promise<T> {
  if (path === '/suppliers.json') return loadSuppliersFile(env) as Promise<T>
  if (path.startsWith('/growth/supplier-rows/')) return supplierBucket<T>(env, path)
  if (path === '/bills/index.json') return loadBills(env).then((bills) => bills.file as T)
  if (BILL_FILE_RE.test(path)) return keptAssetJson<T>(billFileMemo, 32, env, path)
  if (SHARED_FILE_RE.test(path) || path === PROCEDURAL_TITLES_PATH) return keptAssetJson<T>(sharedFileMemo, 8, env, path)
  return assetJson<T>(env, path)
}

/**
 * Each agency's largest suppliers for the "Other suppliers" lists on supplier pages. The release
 * build ranks them once into one small file (public/agency-top-suppliers.js); an agency it does
 * not cover falls back to ranking that agency's own file (up to 13.6 MB, Defence) once per isolate.
 */
let agencyTopIndexMemo: Promise<Record<string, AgencyTopRow[]> | null> | null = null
const agencyTopMemo = new Map<string, ReturnType<AgencyTopSuppliers>>()
const sharedAgencyTopSuppliers = (env: Env): AgencyTopSuppliers => async (path) => {
  agencyTopIndexMemo ??= assetJson<{ agencies?: Record<string, AgencyTopRow[]> }>(env, AGENCY_TOP_SUPPLIERS_PATH)
    .then((data) => data.agencies ?? null)
    .catch(() => { agencyTopIndexMemo = null; return null })
  const ranked = await agencyTopIndexMemo
  if (ranked && Object.hasOwn(ranked, path)) return ranked[path]
  let top = agencyTopMemo.get(path)
  if (!top) {
    top = agencyTopSuppliers(<T>(p: string) => assetJson<T>(env, p))(path).then((rows) => { if (!rows) agencyTopMemo.delete(path); return rows })
    agencyTopMemo.set(path, top)
  }
  return top
}

/** Shared exported-data rendering also supplies the head's factual identity. */
async function buildMeta(route: SeoRoute, url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<PageMeta> {
  const meta = await buildRouteMeta(route,url,request,env,ctx)
  const read: ReadAsset = <T>(path: string) => sharedAssetJson<T>(env,path)
  const needsPeople=route.kind==='bill' || route.kind==='index' && route.dir==='person' || route.kind==='subject' && route.dir==='person'
  const people = needsPeople ? await loadPeople(env).catch(()=>null) : null
  let personIdentity: Parameters<typeof buildSchemaGraph>[0]['person']
  let billIdentity: Parameters<typeof buildSchemaGraph>[0]['bill']
  if (meta.status === 200) {
    if (route.kind === 'subject' && route.dir === 'person' && url.searchParams.get('attribution') !== 'unattributed') {
      const p = people && personAt(people,route.name)
      if (p) {
        const profiles=await read<{people:Record<string,PersonSchemaIdentity>;by_name:Record<string,PersonSchemaIdentity>}>('/profile-links.json').catch(()=>null)
        const identity={...(p.rosterOnly && !p.states.includes('federal') ? {} : profiles?.by_name[foldName(p.name)]),...profiles?.people[p.pid || '']}
          const query = guardTableURL(voteTableConfig(p.pid || ''),url).query
        const content = await timed('person-render', () => renderPersonAnswer(p,read,people.slugOf,identity.aphProfileUrl || undefined,url.searchParams))
        const photos=await loadPhotos(env).catch(()=>null)
        const electorates=await loadElectorates(env).catch(()=>null)
        const vicData=p.representation?.some(r=>r.jurisdiction==='vic') ? electorates : null
        // The member in the electorate file, as app.js finds them: their seats, and which are current now.
        const seatPerson=electorates ? findPerson(electorates.people,p.name) : null
        // The source line, ask block and "Next in the record" the app keeps when it takes the page over.
        const lead=profileLead(p)
        const boot=personBootBlocks(p,{party:content.party,voteRows:content.voteRows,seatPerson,rosterSources:electorates?.sources,rosterUpdated:people.rosterUpdated,lead})
        const head=personHeadPrerender(content.html,p,{party:content.party,portraitId:photoIdFor(photos,p.name),ended:vicEndedSeat(p,vicData?.electorates ?? null,vicData?.people ?? null),
          seatsNow:p.current ? (seatPerson?.electorates || []).filter(e=>e.current) : [],...boot})
        meta.prerender = head + (p.representation?.some(r=>r.jurisdiction==='vic') ? `<div class="wrap">${await vicGiftsPersonBlock(new URL(meta.canonical).pathname,vicGiftsReader(env.ASSETS),url)}</div>` : '')
        if (lead?.title) meta.title=lead.title
        const description = lead?.description || content.description
        if (description) meta.description=clip(description)
        personIdentity={...identity,portraitId:photoIdFor(photos,p.name)}
        if(meta.jsonLd?.['@type']==='Person') {
          // The person's own party, else the one a verified seat roster records for them (seo-content personParty).
          const party=p.party_now || p.party || content.party
          if(p.current===false || !party) delete meta.jsonLd.memberOf
          else meta.jsonLd.memberOf={'@type':'Organization',name:party}
        }
      }
    } else if (route.kind === 'bill') {
      const bill=await read<Parameters<typeof renderBillAnswer>[0]>(`/bills/${route.key}.json`).catch(()=>null)
      if(bill){
        const related=await read<{bills:Parameters<typeof renderBillAnswer>[0][]}>('/bills/index.json')
          const query = guardTableURL(divisionTableConfig({bill:bill.key}),url).query
        const titles = bill.divisions?.length ? await read<Record<string,string>>(PROCEDURAL_TITLES_PATH).catch(() => ({})) : {}
        const proceduralConfig = {...divisionTableConfig(), urlKey:'pv'}
        const proceduralQuery = guardTableURL(proceduralConfig,url).query
        meta.prerender=renderBillAnswer({...bill,division_titles:titles},people?.people || [],people?.slugOf || new Map(),related.bills,query,proceduralQuery).html;billIdentity={identifier:bill.key,status:bill.status,statusLabel:bill.ended_label}}
    } else if(route.kind==='subject' && route.dir==='supplier') {
      const content=await renderSupplierAnswer(meta.canonical.split('/').at(-1)!,read,url.searchParams,sharedAgencyTopSuppliers(env))
      if(content) {
        meta.prerender = content.html
        if (content.description) {
          meta.description = clip(content.description)
          if (meta.jsonLd) meta.jsonLd.description = meta.description
        }
      }
    } else if(route.kind==='index' && route.dir==='supplier') {
      const params=new URLSearchParams(url.searchParams)
      if(params.has('q')) params.set('t.q',params.get('q')!)
      const query=new URLSearchParams(serializeQuery(parseQuery(params,'t')))
      if(params.has('donor')) query.set('donor',params.get('donor')!)
      const response=await timed('table-query',()=>tableApi(new Request('https://local.invalid/api/table/suppliers?'+query),env))
      const page=!response.ok ? {rows:[],total:0,page:1,pageSize:50,facets:{}} : await response.json() as Page
      meta.prerender=answerBlock('Government suppliers','Recorded Commonwealth contract awards. Values are commitments, not verified payments.',suppliersTableHTML(page,params))
    } else if(route.kind==='static' && route.page==='money/contracts') {
      // The page's own head (its title and CONTRACTS_COVERAGE), then the table, as /money/grants.
      meta.prerender=answerBlock('Government contracts',CONTRACTS_COVERAGE,await contractsHubHTML(async query=>{
        const response=await timed('table-query',()=>tableApi(new Request('https://local.invalid/api/table/contracts?'+serializeQuery(query)),env))
        if(!response.ok) return {rows:[],total:0,page:1,pageSize:50,facets:{}}
        return response.json()
      },url.searchParams))
    } else if(route.kind==='static' && ['money','connections','explore'].includes(route.page)) {
      meta.prerender=(await sharedMoneyAnswer(meta.title.replace(/ · OPAX$/,''),read).catch(()=>null))?.html || answerBlock(meta.title.replace(/ · OPAX$/,''),meta.description)
      // The boot frame draws the map card's place with this line (style.css data-boot-field).
      if(route.page==='money') meta.prerender=meta.prerender.replace('<section id="prerender"','<section id="prerender" data-boot-field="Drawing the map"')
      if(route.page==='money')meta.prerender+=await renderMoneyConnectionsTable(url,read).catch(()=> '')
    } else if (route.kind === 'static' && route.page === 'money/grants' && !url.searchParams.has('program') && !url.searchParams.has('open') && !url.searchParams.has('largest')) {
      const hadState = Boolean(url.search)
      meta.prerender = answerBlock('Government grants', GRANTS_COVERAGE, await grantsHTML(url, env).catch(() => '<p role="alert">Grant records are temporarily unavailable.</p>'))
      meta.canonical = `${SITE_ORIGIN}/money/grants`
      meta.noindex = hadState
    } else {
      const directory=route.kind==='index' ? route.dir : route.kind==='topics' ? 'topic' : route.kind==='static' && route.page==='bills' ? 'bills' : route.kind==='static' && route.page==='money/grants' && !url.searchParams.has('program') && !url.searchParams.has('open') && !url.searchParams.has('largest') ? 'grants' : null
      if(directory){
        const content=await renderDirectory(directory,url,read,people?.people || [],people?.slugOf || new Map(),TOPIC_NAMES)
        if(content){Object.assign(meta,{prerender:content.html,prev:content.prev,next:content.next});const canonical=new URL(meta.canonical);canonical.search='';if((content.page || 1)>1)canonical.searchParams.set('page',String(content.page));meta.canonical=canonical.href}
      }
    }
  }
  if ((route.kind==='static' && route.page==='money/contracts' || route.kind==='subject' && route.dir==='supplier' || route.kind==='index' && route.dir==='supplier') && [...url.searchParams.keys()].some(key=>key.startsWith('t.') || key==='contract' || key==='donor')) meta.noindex=true
  // These previews remain the page's overview while the interactive records load below.
  // Keeping the same DOM through boot avoids replacing a factual answer with a skeleton.
  const recordCore = route.kind === 'grant-recipient' && !url.searchParams.has('award') && !url.searchParams.has('expenditure') || route.kind === 'topic'
    || route.kind === 'subject' && route.dir === 'agency'
    || route.kind === 'static' && route.page === 'money/grants' && (url.searchParams.has('program') || url.searchParams.has('open'))
  if (recordCore && meta.status === 200 && meta.prerender) {
    const identity = new URL(meta.canonical)
    meta.prerender = meta.prerender.replace('id="prerender"', `id="prerender" data-record-core data-record-path="${escHtml(identity.pathname+identity.search)}"`)
  }
  // A bill, division or speech is titled in the record's own type (style.css
  // --type-record-title). The mark lets the first paint's h1 match the title
  // the app draws in its place, so the swap moves nothing.
  if ((route.kind === 'bill' || route.kind === 'doc') && meta.status === 200 && meta.prerender)
    meta.prerender = meta.prerender.replace('id="prerender"', 'id="prerender" data-record-title')
  // An empty address draws the one not-found block, whichever route it reached
  // (public/not-found.js). A 503 is not this: the data could not be read.
  const empty = meta.status === 404 ? notFoundKindFor(route, url) : null
  if (empty) {
    meta.notFound = empty.kind
    // The tab, the share title and the heading say the same thing.
    meta.title = `${NOT_FOUND_KINDS[empty.kind].title} · OPAX`
    // An address nothing answers sits under no section: its path names nothing (a withdrawn report's included).
    if (empty.kind === 'page') meta.trail = [{ label: 'Page not found' }]
    meta.prerender = `<section id="prerender" class="wrap">${notFoundHTML({ kind: empty.kind, slug: empty.slug, headingId: 'not-found-title' })}</section>`
  }
  // Every non-home path has a single answer, including unavailable/not-found pages.
  meta.prerender ??= answerBlock(meta.title.replace(/ · OPAX$/, ''),meta.description)
  // The page's one trail, from the menus' own list: what a server-only
  // renderer printed, what the builder set (a division), or the page's
  // section and the name its heading gives it. The strip (serveSeoPage) and
  // the BreadcrumbList below both read this, so they always agree.
  meta.trail = printedTrail(meta.prerender) ?? meta.trail
    ?? pageTrail(url.pathname + url.search, meta.status === 404 ? 'Not found' : headingOf(meta.prerender) || meta.card?.title || '',
      { donorNamed: meta.status === 200 && !meta.noindex })
  const breadcrumbs = breadcrumbList(meta.trail, meta.canonical)
  meta.jsonLd=meta.status>=400 || meta.noindex ? null : buildSchemaGraph({canonical:meta.canonical,title:meta.title,description:meta.description,jsonLd:meta.jsonLd,person:personIdentity,bill:billIdentity,breadcrumbs})
  return meta
}

/** Which not-found block a 404 draws, and the address it turns back into words.
 *  Only the record routes a reader can mistype or follow from an old link; a
 *  missing award on a recipient that exists keeps the recipient's page. */
function notFoundKindFor(route: SeoRoute, url: URL): { kind: NotFoundKind; slug: string } | null {
  if (route.kind === 'notfound') return { kind: 'page', slug: url.pathname }
  if (route.kind === 'bill') return { kind: 'bill', slug: route.key }
  if (route.kind === 'doc') return { kind: route.slug.startsWith('division-') ? 'division' : 'document', slug: route.slug }
  if (route.kind === 'grant-recipient') return url.searchParams.has('award') || url.searchParams.has('expenditure') ? null : { kind: 'recipient', slug: route.id }
  if (route.kind === 'subject' && (route.dir === 'person' || route.dir === 'donor' || route.dir === 'electorate'))
    return url.searchParams.get('attribution') === 'unattributed' ? null : { kind: route.dir, slug: route.name }
  return null
}

/** Status as a reader meets it, from the registry's own vocabulary. */
const BILL_STATUS: Record<string, string> = {
  introduced: 'Introduced',
  before_house: 'Before the house',
  before_parliament: 'Before parliament',
  passed_one_house: 'Passed one house',
  passed_both: 'Passed both houses',
  passed: 'Passed',
  assented: 'Assented',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  lapsed: 'Lapsed',
  negatived: 'Not agreed',
  exposure_draft: 'Exposure draft',
}

async function billMeta(key: string, env: Env): Promise<PageMeta> {
  const canonical = `${SITE_ORIGIN}/bill/${key}`
  const bills = await loadBills(env).catch(() => null)
  const b = bills?.byKey.get(key) ?? null
  if (!b) {
    // Unlike a person, a bill key is minted by the exporter and cannot be
    // typed from a name, so a key the index does not carry is a 404. A
    // missing index.json is not: the app can still fetch the bill itself.
    if (!bills) {
      return {
        title: 'Bill · OPAX',
        description: 'A bill before the Australian Parliament: what it proposed, how it was voted on, and who spoke to it.',
        canonical, ogType: 'article', status: 200, jsonLd: null, prerender: null,
      }
    }
    return {
      title: 'Bill not found · OPAX',
      description: 'This bill is not in the OPAX registry. Search the parliamentary record for it by name.',
      canonical, ogType: 'website', status: 404, jsonLd: null, prerender: null,
    }
  }
  const name = b.short_title || b.title || key
  const house = CHAMBER_NAMES[b.originating_house ?? ''] ?? null
  // A dead bill's exact ending when the export names one, else the status word.
  const status = b.ended_label?.trim() || (BILL_STATUS[b.status ?? ''] ?? '')
  // "Passed. Introduced in the House of Representatives on 18 October 2006."
  const opening = [
    status ? `${status}.` : '',
    b.introduced ? (b.status === 'exposure_draft'
      ? `Released for public consultation on ${longDate(b.introduced)}.`
      : `Introduced${house ? ` in the ${house}` : ''} on ${longDate(b.introduced)}.`) : '',
  ].filter(Boolean).join(' ')
  const counts: string[] = []
  const detail = b.has_summary || b.divisions ? await sharedAssetJson<{ summary?: { sentences?: string[] }; divisions?: object[] }>(env, `/bills/${encodeURIComponent(key)}.json`).catch(() => null) : null
  if (detail?.divisions?.length) {
    const titles = await sharedAssetJson<Record<string,string>>(env, PROCEDURAL_TITLES_PATH).catch(() => ({}))
    const groups = billDivisionGroups(detail.divisions,titles)
    const n = groups.substantive.length, p = groups.procedural.length
    counts.push(`${num(n)} substantive vote${n === 1 ? '' : 's'}`)
    if (p) counts.push(`${num(p)} procedural vote${p === 1 ? '' : 's'}`)
  }
  if (b.speeches) counts.push(`${num(b.speeches)} speech${b.speeches === 1 ? '' : 'es'}`)
  const summary = detail?.summary?.sentences?.[0]?.trim()
  // The share card keeps the short count line; the description says what the page holds.
  const recordLine = counts.length ? `${andList(counts)} in the record.` : 'The official record, on OPAX.'
  // Divided bills keep both vote counts within the description's length budget.
  const tail = counts.length ? (detail?.divisions?.length ? recordLine : `${andList(counts)}: who argued for and against it.`)
    : b.status === 'exposure_draft' ? 'The draft, its consultation and what it would change.'
    : 'Check the recorded stages and original parliamentary sources.'
  const portfolio = b.portfolio ? ` ${b.portfolio} portfolio.` : ''
  const facts = `${name}. ${opening}${portfolio}`.trim()
  // A bill's official name can take 130 characters on its own; the description
  // keeps it whole (it is what an exact search matches) and lets the facts run
  // past the snippet width rather than cutting them.
  const description = withTail(facts, tail, Math.max(158, name.length + 200))
  return {
    // Bill titles run long: lead with what the bill is about (seo-titles.ts).
    title: billTitle(name),
    description,
    canonical,
    ogType: 'article',
    status: 200,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Legislation',
      name: b.title ?? name,
      url: canonical,
      description,
      legislationJurisdiction: 'Australia',
      ...(b.introduced ? { legislationDate: b.introduced } : {}),
      ...(b.sponsor ? { creator: { '@type': 'Person', name: b.sponsor } } : {}),
      publisher,
    },
    prerender: prerenderBlock(name, `${facts} ${tail}`),
    // A card whose headline is the summary's first sentence says who wrote it, in the image itself (machine-notice.js).
    card: { kicker: summary ? `Bill · ${MACHINE_SUMMARY_WORDS}` : 'Bill · Federal parliament', title: summary || name, lines: summary ? [name, opening] : [opening, recordLine], wide: !!summary },
  }
}

interface ElectorateSummary {
  electorate_id: string; slug: string; name: string; jurisdiction: string; chamber: string;
  state_code: string; status: string; url: string; detail_url: string;
  representation_status?: string; representation_as_of: string | null; capacity?: number; election_count: number; dissolved_for?: string | null;
  representatives: { person_id: string; party?: string; person: { name: string } }[];
}
interface ElectoratePerson {
  person_id: string; name: string; aliases: string[]; legacy_person_id?: string;
  sources?: string[]; source_url?: string;
  electorates: { current: boolean; name: string; jurisdiction: string; chamber: string; party?: string; as_of?: string; url: string }[];
}
let electorateMemo: Promise<{ generated: string; sources?: MemberRosterSource[]; electorates: ElectorateSummary[]; people: ElectoratePerson[] }> | null = null
function loadElectorates(env: Env) {
  electorateMemo ??= sharedAssetJson<{ index_url: string; people_url: string; generated: string; sources?: MemberRosterSource[] }>(env, '/electorates/manifest.json')
    .then(async (manifest) => {
      const [index, people] = await Promise.all([
        sharedAssetJson<{ electorates: ElectorateSummary[] }>(env, manifest.index_url),
        sharedAssetJson<{ people: ElectoratePerson[] }>(env, manifest.people_url),
      ])
      return { generated: manifest.generated, sources: manifest.sources, electorates: index.electorates, people: people.people }
    }).catch((error) => { electorateMemo = null; throw error })
  return electorateMemo
}
/** The Victorian election pages are retired: the election was held on 28 November 2026. A district or
 *  region address moves to that seat's standing electorate record; every other election page (the hub,
 *  a candidate, a party's register view) moves to the Victorian electorate list. Null: not an election page (the
 *  hub's data files and sitemap), which stays not found. The target never carries the request's query. */
async function vicElectionRetiredPath(pathname: string, env: Env): Promise<string | null> {
  const path = pathname.split('/').map(part => { try { return decodeURIComponent(part) } catch { return part } })
    .join('/').replace(/\/+/g, '/').replace(/\/+$/, '').toLowerCase()
  if (path !== VIC_ELECTION_PATH && !path.startsWith(VIC_ELECTION_PATH + '/')) return null
  const id = path.slice(VIC_ELECTION_PATH.length + 1)
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    const data = await loadElectorates(env).catch(() => null)
    const seat = data?.electorates.find(e => e.jurisdiction === 'vic' && (e.chamber === 'vic_la' || e.chamber === 'vic_lc') && e.slug === `vic-${e.chamber.replace('_', '-')}-vic-${id}`)
    if (seat) return seat.url
  }
  return '/subject/electorate?jur=vic'
}
async function electorateMeta(name: string, url: URL, env: Env): Promise<PageMeta> {
  const data = await loadElectorates(env).catch(() => null)
  const e = data?.electorates.find((e) => e.slug === name || e.electorate_id === name)
  if (!e) return {
    title: data ? 'Electorate not found · OPAX' : 'Electorate data unavailable · OPAX',
    description: 'Browse the OPAX electorate directory.', canonical: canonicalFor(url, true), ogType: 'website',
    status: data ? 404 : 503, jsonLd: null, prerender: null,
  }
  // A Victorian seat whose house has expired names its members until then, with no roster date and no
  // claim that anyone holds it now; a seat that was vacant says so and names nobody (public/vic-term.js).
  const named = (members: ElectorateSummary['representatives']) => members.map((m) => `${m.person.name}${m.party ? ` (${m.party})` : ''}`).join(', ')
  const result = e.jurisdiction === 'vic' && !url.searchParams.has('asof')
    ? declarationFor(e, await sharedAssetJson<unknown>(env, VIC_DECLARATIONS).catch(() => null)) : null
  const coverage = rosterCountNote(e.representation_status, e.representation_as_of, e.representatives.length, e.capacity)
  // The summary has only the latest roster. A different date needs the detail file the page loads.
  const otherDate = url.searchParams.has('asof') && url.searchParams.get('asof') !== e.representation_as_of
  const representation = otherDate ? 'See the representation history for the selected date.'
    : vicSeatEnded(e, data!.electorates)
    ? vicSeatVacantAtExpiry(e) ? vicVacantSentence(e, !!result)
      : `${e.chamber === 'vic_lc' ? 'Members' : 'Member'} ${vicExpiredPhrase(e, !!result)}: ${named(vicMembersAtExpiry(e, data!.electorates))}.`
    : coverage ? `${coverage} ${named(e.representatives)}.`
    : e.representatives.length
    ? `${named(e.representatives)}.${e.representation_as_of ? ' Parliamentary roster as at ' + longDate(e.representation_as_of) + '.' : ''}`
    : e.status === 'historical' ? 'Historical electorate. See the representation history.'
    : 'No verified representative for this electorate yet.'
  const house = chamberLabel(e.chamber)
  const elected = result ? declarationText(result) : ''
  const count = `${e.election_count} election ${e.election_count === 1 ? 'contest' : 'contests'}`
  const place = `${e.name}, ${e.jurisdiction === 'federal' ? `Federal ${house || 'Parliament'}` : house || `${STATE_NAMES[e.jurisdiction] ?? 'State parliament'}`}.`
  const facts = result?.chamber === 'vic_lc'
    ? `See the five members elected to the Victorian Legislative Council for ${e.name} on 28 November 2026, in election order, and the official result.`
    : `${place} ${result ? elected : representation + (e.election_count ? ` ${count} on record.` : '')}`
  const nsw = e.chamber === 'nsw_la' && e.slug.startsWith('nsw-nsw-la-nsw-') && !url.searchParams.has('asof')
  const members = !otherDate && e.representatives.length === 1 ? `Recorded member · ${named(e.representatives)}.` : 'See the parliamentary record for this electorate.'
  const description = result || vicSeatEnded(e, data!.electorates) ? clip(facts)
    : withTail(`${place} ${members}`, nsw ? 'Check 2027 voting dates and 2023 results.' : e.election_count ? `Explore ${count} and the source records.` : 'Check representation and sources.')
  const canonical = `${SITE_ORIGIN}${e.url}`
  return {
    title: electorateTitle(e.name, result), description, canonical, ogType: 'website', status: 200,
    jsonLd: { '@context': 'https://schema.org', '@type': 'Place', name: e.name, identifier: e.electorate_id, url: canonical, description },
    prerender: result
      ? prerenderBlock(e.name, place, `${declarationBody(result, escHtml)}<p>${escHtml(representation)}</p>`)
      : prerenderBlock(e.name, facts, nsw ? `<p><a href="/nsw-election-2027/${encodeURIComponent(e.slug.slice('nsw-nsw-la-nsw-'.length))}">NSW election 2027 · Voting dates and 2023 results for ${escHtml(e.name)}</a></p>` + indexLinks() : undefined),
    card: { kicker: 'Electorate', title: e.name, lines: [elected || representation, result ? 'Victorian election 2026' : `${count} · ${e.state_code.toUpperCase()}`] },
  }
}

/** The person a /subject/person/<segment> names: by slug, by name, by folded name. */
function personAt(people: PeopleData, segment: string): Person | null {
  return people.byName.get(segment) ?? people.bySlug.get(segment.toLowerCase()) ?? people.byFold.get(foldName(segment))
    // A row folded into its person keeps its old slug as a forward ("mark-christopher-butler").
    ?? people.formerSlugs.get(segment.toLowerCase())
    // Older clients slugified reviewed full-name aliases such as Jess Pugh.
    ?? people.byFold.get(foldName(segment.replace(/-/g,' ')))
    // A surname row's own full name ("david-crisafulli" for "Crisafulli"): the address only, never a speaker.
    ?? people.addresses.get(foldName(segment)) ?? people.addresses.get(foldName(segment.replace(/-/g,' '))) ?? null
}
/** A person's path uses the roster slug or the built, reviewed alias lookup. */
function personPath(people: PeopleData | null, name: string): string {
  return people?.slugOf.has(name) ? `/subject/person/${people.slugOf.get(name)}` : personUrl(name)
}
/** An address written with the name forwards to the slug, so one page has one URL. */
/** Resolve host, historical shapes and path aliases before issuing one redirect.
 * Entity redirects require a locally exported target; unknown identities stay 404. */
let partyPagesMemo: Promise<PartyPage[]> | null = null
let partyLabelsMemo: Promise<string[]> | null = null
let divisionSummariesMemo: Promise<Map<string,Division>> | null = null
function loadDivisionSummaries(env: Env): Promise<Map<string,Division>> {
  divisionSummariesMemo ??= assetJson<{divisions:Division[]}>(env,'/divisions/index.json')
    .then(index=>new Map(index.divisions.map(d=>[d.key,d]))).catch(()=>{divisionSummariesMemo=null;return new Map()})
  return divisionSummariesMemo
}
async function loadPartyPages(env: Env): Promise<PartyPage[]> {
  partyPagesMemo ??= readPartyPages(<T>(path: string) => assetJson<T>(env,path))
    .catch(error=>{partyPagesMemo=null;throw error})
  return partyPagesMemo
}
// Retain older bill-source addresses outside the directory's verified party
// inventory. Adding crawl discovery must not remove an existing record URL.
async function loadPartyLabels(env: Env): Promise<string[]> {
  partyLabelsMemo ??= Promise.all([loadMoney(env),loadPeople(env),loadBills(env),loadPartyPages(env)]).then(([money,people,bills,pages])=>[...new Set([
    ...[...money.parties.values()].map(p=>p.label),...people.people.map(p=>p.party || ''),...people.people.map(p=>p.party_now || ''),...[...bills.byKey.values()].map(b=>b.sponsor_party && sponsorParties.includes(b.sponsor_party) ? b.sponsor_party : ''),...pages.flatMap(p=>p.aliases)
  ].filter(Boolean))]).catch(error=>{partyLabelsMemo=null;throw error})
  return partyLabelsMemo
}
async function canonicalRoutePath(url: URL, env: Env): Promise<string> {
  let path=url.pathname.replace(/\/+$/,'') || '/'
  if(missingEntitySlug(path)) return path
  if(path==='/map.html') return '/map'
  if(path==='/community.html') return '/community'
  if(path==='/press.html') return '/press'
  if(path==='/mcp.html') return '/mcp'
  if(path==='/connections.html') return '/connections'
  // The contracts page's first address; its query (the table's state, a chosen comparison) goes with it.
  if(path==='/discover') return '/money/contracts'
  if(path==='/index.html' || path==='/home' || path==='/home.html') return '/'
  if(['/map','/community','/connections'].includes(path)) return path
  let parts: string[]
  try { parts=path.split('/').map(decodeURIComponent) } catch { return path }
  if(parts.length===3 && ['person','party','electorate'].includes(parts[1])) parts=['','subject',parts[1],parts[2]]
  if(parts[1]==='subject' && ['mp','people'].includes(parts[2])) parts[2]='person'
  if(parts[1]==='subject' && parts.length===4) {
    const name=parts[3], kind=parts[2]
    if(kind==='person') {
      const people=await loadPeople(env).catch(()=>null)
      const p=people && personAt(people,name)
      if(p) return personPath(people,p.name)
    } else if(kind==='party') {
      const page=resolvePartyPage(name,await loadPartyPages(env).catch(()=>[]))
      if(page) return page.href
      const labels=await loadPartyLabels(env).catch(()=>[])
      const label=labels.find(p=>foldName(p)===foldName(name) || partyUrl(p).split('/').at(-1)===name.toLowerCase())
      if(label) return partyUrl(label)
    } else if(kind==='electorate') {
      const data=await loadElectorates(env).catch(()=>null)
      const candidates=(data?.electorates || []).filter(e=>e.slug.toLowerCase()===name.toLowerCase() || e.electorate_id===name || foldName(e.name)===foldName(name))
      if(candidates.length===1) return candidates[0].url
    } else if(kind==='supplier') {
      // Every supplier request passes here, cached page or not: an id resolves from its bucket.
      const row=await supplierRowById(env,name.toLowerCase())
      if(row) return `/subject/supplier/${row.id}`
      const data=await loadSuppliers(env).catch(()=>null)
      const supplier=data?.byId.get(name.toLowerCase()) || data?.byName.get(supplierNameKey(name))
      if(supplier) return `/subject/supplier/${supplier.id}`
    } else if(kind==='agency') {
      const data=await loadAgencies(env).catch(()=>null)
      const agency=data?.agencies.find(a=>a.id===name.toLowerCase() || foldName(a.name)===foldName(name))
      if(agency) return `/subject/agency/${agency.id}`
    }
  }
  if(parts[1]==='bill' && parts.length===3) {
    const bills=await loadBills(env).catch(()=>null)
    if(bills?.byKey.has(parts[2].toLowerCase())) return `/bill/${parts[2].toLowerCase()}`
    // A suppressed duplicate record keeps its address: it moves to the bill it duplicates.
    const target=bills?.redirects.get(parts[2].toLowerCase())
    if(target && bills?.byKey.has(target)) return `/bill/${target}`
  }
  if(['division','doc'].includes(parts[1]) && parts.length===3) {
    const slug=parts[2].toLowerCase().replace(/^division-/,'')
    if(/^(federal|nsw|vic|qld)-[a-z0-9-]+$/.test(slug)) {
      const target=`division-${slug}`
      const record=await divisionFile(env,target).catch(()=>null)
      if(record) return `/doc/${target}`
    }
  }
  const candidate=new URL(url); candidate.pathname=path
  const route=matchSeoRoute(candidate)
  if(route?.kind==='hub') {
    if (route.hub === 'editions' || route.hub === 'nsw-election' || route.hub === 'political-donations') return path
    if(route.hub === 'vic-election') {
      if (!vicElectionEnabled(env.VIC_ELECTION_HUB_ENABLED)) return url.pathname
      const election = await assetJson<VicElection>(env,VIC_ELECTION_ASSET).catch(()=>null)
      return election?.pages.some(page=>page.path === path) ? path : url.pathname
    }
    const hubs=await assetJson<{pages:{path:string}[]}>(env,'/hubs/index.json').catch(()=>null)
    if(hubs?.pages.some(page=>page.path===path)) return path
  }
  if(route?.kind==='static' || route?.kind==='index' || route?.kind==='topics' || route?.kind==='explainer') return path
  if(route?.kind==='topic' && TOPIC_NAMES[route.slug]) return path
  if(route?.kind==='report' && reportsEnabled(env.REPORTS_ENABLED) && (await loadReports(env).catch(()=>null))?.bySlug.has(route.slug)) return path
  if(route?.kind==='instruments') {
    const id=route.id?.toUpperCase()
    const manifest=await assetJson<{lookup:Record<string,unknown>}>(env,'/instruments/manifest.json').catch(()=>null)
    if(id && manifest?.lookup[id]!==undefined) return `/instrument/${id}`
    if(!route.id && path==='/instruments') return path
  }
  if(route?.kind==='grant-recipient') {
    // Address normalisation needs only identity. Rendering here would read the
    // award shard and build the entire preview twice on every recipient request.
    const recipients=await loadGrantRecipients(route.jurisdiction,env).catch(()=>null)
    if(recipients?.some(row=>row.id===route.id)) return `/money/grants/${route.jurisdiction}/recipient/${encodeURIComponent(route.id)}`
  }
  return url.pathname
}
/** Explore tools taken off the site: Build your ballot (19 Oct). Bookmarks and the
 *  apps' share links (/explore?game=ballot) land on Interactive tools. */
const RETIRED_TOOLS = new Set(['ballot'])
function retiredToolAddress(url: URL): boolean {
  return url.pathname.replace(/\/+$/,'')==='/explore' && RETIRED_TOOLS.has(url.searchParams.get('game') ?? '')
}
async function pageAliasRedirect(request: Request, url: URL, env: Env): Promise<Response | null> {
  if(missingEntitySlug(url.pathname)) return null
  if(!['GET','HEAD'].includes(request.method) || url.pathname.startsWith('/api/') || url.pathname.startsWith('/ingest/') || url.pathname==='/mcp/member' || (url.pathname==='/mcp' && (request.headers.has('authorization') || (request.headers.get('accept') ?? '').includes('text/event-stream'))) || url.pathname.startsWith('/oauth/') || url.pathname.startsWith('/.well-known/oauth-') || url.pathname.startsWith('/og/')) return null
  const discoveryPath=url.pathname.replace(/\/+$/,'')
  if(['/sitemap.xml','/robots.txt','/llms.txt',EDITION_FEED].includes(discoveryPath) || /^\/sitemaps\/[^/]+\.xml$/.test(discoveryPath)) {
    if(canonicalPageRedirect(request,env.COMMUNITY_ORIGIN) || discoveryPath!==url.pathname)
      return new Response(null,{status:301,headers:{location:`${SITE_ORIGIN}${discoveryPath}${url.search}`,'cache-control':'public, max-age=86400'}})
    return null
  }
  // Only page paths participate; assets retain their existing cache/serving path.
  if(/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith('.html')) return canonicalPageRedirect(request,env.COMMUNITY_ORIGIN)
  if(retiredToolAddress(url)) return new Response(null,{status:301,headers:{location:`${SITE_ORIGIN}/explore`,'cache-control':'public, max-age=86400'}})
  const path=await canonicalRoutePath(url,env)
  const host=canonicalPageRedirect(request,env.COMMUNITY_ORIGIN)
  if(!host && path===url.pathname) return null
  const destination=new URL(`${SITE_ORIGIN}${path}${url.search}`)
  if(path==='/search') { destination.pathname='/ask';destination.searchParams.set('view','search'); }
  if(path==='/' && (destination.searchParams.has('q') || destination.searchParams.has('ask'))) {
    destination.pathname='/ask';
    if(destination.searchParams.has('ask')) {destination.searchParams.set('q',destination.searchParams.get('ask') || '');destination.searchParams.delete('ask');}
  }
  const location=destination.href
  return new Response(null,{status:host && matchSeoRoute(destination)?.kind !== 'hub' ? 308 : 301,headers:{location,'cache-control':'public, max-age=86400','referrer-policy':'no-referrer',...(['/ask','/search'].includes(path) && url.search ? {'x-robots-tag':'noindex'} : {})}})
}
/** slug -> name for every person with a slug: how app.js writes and reads the addresses. */
// The body depends only on the roster, so each isolate serialises it once per roster load.
const personSlugsBody = new WeakMap<PeopleData, string>()
async function apiPersonSlugs(env: Env): Promise<Response> {
  const people = await loadPeople(env)
  let body = personSlugsBody.get(people)
  if (body === undefined) {
    body = JSON.stringify({ generated: people.generated, slugs: Object.fromEntries([...people.bySlug].map(([slug, p]) => [slug, p.name])) })
    personSlugsBody.set(people, body)
  }
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}

/** Lower-cased names and ids on a published register of interests (/interests/index.json). */
let interestsMemo: Promise<Set<string>> | null = null
async function hasInterestsRegister(env: Env, name: string, pid: string | undefined): Promise<boolean> {
  interestsMemo ??= sharedAssetJson<{ people: Record<string, unknown>; _by_name: Record<string, string> }>(env, '/interests/index.json')
    .then(d => new Set([...Object.keys(d.people ?? {}), ...Object.keys(d._by_name ?? {})]))
    .catch((error) => { interestsMemo = null; throw error })
  const known = await interestsMemo.catch(() => null)
  return !!known && (known.has(name.toLowerCase()) || (!!pid && known.has(pid)))
}

async function personMeta(name: string, url: URL, env: Env): Promise<PageMeta> {
  const [people, photos, moneyParties] = await Promise.all([
    loadPeople(env).catch(() => null),
    loadPhotos(env).catch(() => null),
    loadMoneyParties(env).catch(() => null),
  ])
  const p = (people ? personAt(people, name) : null)
  // Not a roster person (or the roster is unreadable): the typed name is never repeated back.
  if (!p) return unknownSubjectMeta('person', !!people)
  if (url.searchParams.get('attribution') === 'unattributed') {
    const print = p.name
    const description = `Unattributed testimony and other records printed as ${print}. Parliamentary identity, party and portrait are not assigned to this evidence.`
    return { title: `${print} — unattributed evidence · OPAX`, description,
      canonical: `${SITE_ORIGIN}${personPath(people, print)}?attribution=unattributed`, status: 200, ogType: 'website', jsonLd: null,
      prerender: prerenderBlock(print, description),
      card: { kicker: 'Unattributed evidence', title: print, lines: [description] } }
  }
  const display = p?.speech_scope ? p.full || p.name : p?.name ?? name
  const canonical = `${SITE_ORIGIN}${personPath(people, p?.name ?? name)}`
  let title = `${display} · OPAX`
  const portraitId = photoIdFor(photos, display)
  const credit = await creditLine(env, portraitId)
  const where = p.chambers.length === 1 && CHAMBER_NAMES[p.chambers[0]]
    ? `${p.states.length === 1 && p.states[0] !== 'federal' ? `${STATE_NAMES[p.states[0]]?.replace(' parliament', '') ?? p.states[0]} ` : ''}${CHAMBER_NAMES[p.chambers[0]]}`
    : p.states.map((s) => STATE_NAMES[s] ?? s).join(' and ')
  const represented = [...new Set((p.representation ?? []).filter(r => !r.end).map(r => r.electorate))].join(', ')
  const who = [p.party, where, represented ? `recorded representation: ${represented}` : ''].filter(Boolean).join(', ')
  const vicData = p.representation?.some(r => r.jurisdiction === 'vic') ? await loadElectorates(env).catch(() => null) : null
  const vicRows = vicData?.electorates ?? null
  const vicEnded = vicEndedSeat(p, vicRows, vicData?.people ?? null)
  if (p.rosterOnly) {
    if (vicEnded?.former) title = personTitle(display, personRole(p, new Date().getUTCFullYear(), vicEnded), 'Parliamentary record')
    const description = clip(vicEnded || p.current === false
      ? `${display}, ${vicEnded?.member ? `${vicEnded.member.role} ${vicEnded.member.until.phrase}` : `former representative for ${p.rosterOnly.seats.join(', ')}`}${p.party ? ` (${p.party})` : ''}. No speech count for them yet.`
      : `${display}, representative for ${p.rosterOnly.seats.join(', ')}${p.party ? ` (${p.party})` : ''}. Verified ${p.rosterOnly.asOf || 'in the parliamentary roster'}. No speech count for them yet.`)
    return { title, description, canonical, ogType: 'profile', status: 200,
      jsonLd: { '@context': 'https://schema.org', '@type': 'Person', name: display, url: canonical, jobTitle: 'Parliamentarian' },
      prerender: prerenderBlock(display, description, indexLinks()),
      card: { kicker: 'Parliamentarian', title: display, lines: [description], portraitId, credit } }
  }
  const federal = p.states.includes('federal')
  // The title a search result shows: their role and seat as the parliament
  // names them, then what the page holds (see seo-titles.ts).
  // A Victorian member whose house has expired is titled by the seat row that names them, never as a sitting
  // MP; anyone else recorded in that house is a former member (public/vic-term.js).
  const role = p.speech_scope ? null : personRole(p, new Date().getUTCFullYear(), vicEnded)
  const interests = await hasInterestsRegister(env, display, p.pid)
  title = personTitle(display, role, federal ? (interests ? 'Speeches, votes & interests' : 'Speeches & votes') : 'Speeches')
  const count = p.roster_only ? NO_HANSARD_HELD : p.speech_count_basis ? `No exact speech count yet; it will count only speeches they gave in the ${where} while in office.` : `${num(p.speeches ?? 0)} speeches in Hansard.`
  const period = p.speech_scope ? '' : p.speech_count_basis ? `Transcript aggregate: ${years(p.first, p.last)}.` : p.roster_only ? `Recorded service: ${years(p.first, p.last)}.` : `${years(p.first, p.last)}.`
  const facts = `${display}${role ? `, ${roleLine(role)}` : who ? ` (${who})` : ''}: ${count}${period ? ` ${period}` : ''}`
  const holds = andList([federal ? 'votes' : '', interests ? 'register of interests' : '', p.party ? 'who funds their party' : ''].filter(Boolean))
  const tail = holds ? `Their ${holds}.` : 'Every speech cites the official record.'
  return {
    title,
    description: withTail(facts, tail),
    canonical,
    ogType: 'profile',
    status: 200,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: display,
      url: canonical,
      jobTitle: 'Parliamentarian',
      ...(p.party ? { memberOf: { '@type': 'Organization', name: p.party } } : {}),
      // app.js links the same APH search for federal people (no stable profile URL in the data).
      ...(federal ? { sameAs: [`https://www.aph.gov.au/Senators_and_Members/Parliamentarian_Search_Results?q=${encodeURIComponent(display)}`] } : {}),
    },
    prerender: prerenderBlock(display, `${facts} ${tail}`),
    card: {
      kicker: 'Parliamentarian',
      title: display,
      lines: [[p.party, where].filter(Boolean).join(' · '), ...(p.speech_scope ? [] : [`${p.speech_count_basis ? 'Transcript aggregate' : 'Collected records'}: ${years(p.first, p.last)}`])],
      ...(p.speech_count_basis ? {} : { stat: { value: num(p.speeches ?? 0), label: 'speeches in the OPAX record' } }),
      dot: partyColour(moneyParties, p.party),
      portraitId,
      credit,
    },
  }
}

interface GrantRecipientSummary { id: string; n: string; t: number; c: number; sh: number }
const grantRecipientsMemo = new Map<string, Promise<GrantRecipientSummary[]>>()
function loadGrantRecipients(jurisdiction: 'federal' | 'qld', env: Env): Promise<GrantRecipientSummary[]> {
  let pending = grantRecipientsMemo.get(jurisdiction)
  if (!pending) {
    pending = loadGrantCatalogue(jurisdiction, env).then(data => {
      if (!Array.isArray(data.recipients) || data.recipients.some(r => !GRANT_RECIPIENT_ID_RE.test(r.id) || typeof r.n !== 'string' || !Number.isFinite(r.t) || !Number.isInteger(r.c) || !Number.isInteger(r.sh))) throw new Error('Invalid grant recipient index')
      return data.recipients
    }).catch(error => { grantRecipientsMemo.delete(jurisdiction); grantCataloguesMemo.delete(jurisdiction); throw error })
    grantRecipientsMemo.set(jurisdiction, pending)
  }
  return pending
}
async function grantRecipientMeta(jurisdiction: 'federal' | 'qld', id: string, url: URL, env: Env): Promise<PageMeta> {
  const canonical = `${SITE_ORIGIN}/money/grants/${jurisdiction}/recipient/${encodeURIComponent(id)}`
  const recipients = await loadGrantRecipients(jurisdiction, env).catch(() => null)
  const recipient = recipients?.find(row => row.id === id)
  if (!recipient) return { title: recipients ? 'Grant recipient not found · OPAX' : 'Grant recipient temporarily unavailable · OPAX',
    description: recipients ? 'This recipient is not in the current grant records. Browse the grants directory.' : 'Grant recipient records could not be loaded. Please try again.',
    canonical, ogType: 'website', status: recipients ? 404 : 503, jsonLd: null, prerender: null, card: null }
  const fileKey = id.toLowerCase().replace(':', '-').replace(/[^a-z0-9-]+/g, '-').replace(/-+$/g, '')
  const shardPath = `/grants/${jurisdiction}/shard-${String(recipient.sh).padStart(2, '0')}.json`
  const detail = await timed('recipient-content', () => recordAssetJson<Record<string, GrantDetail>>(env, shardPath)).then(shard=>shard[fileKey]).catch(()=>null)
  if (!detail || detail.id !== id || typeof detail.n !== 'string' || !Number.isFinite(detail.t) || !Number.isInteger(detail.c) || !Array.isArray(detail.grants)) return {title: 'Grant recipient temporarily unavailable · OPAX', description: 'Recipient award records could not be loaded. Please try again.', canonical, ogType: 'website', status: 503, jsonLd: null, prerender: null, card: null}
  // The catalogue's programs, already in memory with the recipient index: the page's next-steps block links a program by them.
  const programs = await loadGrantCatalogue(jurisdiction, env).then(c => c.programs || [], () => [])
  if (url.searchParams.has('expenditure')) {
    const row = selectedExpenditure(jurisdiction, url.searchParams, detail)
    if (!row) return { title: 'Expenditure record not found · OPAX', description: 'This spending record is unavailable for this recipient.',
      canonical, ogType: 'website', status: 404, jsonLd: null, prerender: null, card: null }
    const title = `Queensland expenditure · ${row.id} · ${recipient.n}`
    const amount = row.v!.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 0, maximumFractionDigits: 2 })
    const description = [`${amount} in Queensland spending for ${row.fy || 'an unrecorded financial year'}`, row.n, row.pr, row.ag, `Agreement start · ${agreementStart(row)}`].filter(Boolean).join(' · ')
    // The OPAX reference locates a row within this export. Keep the profile
    // indexable and the selected row shareable without indexing another copy.
    return { title: title + ' · OPAX', description, canonical: canonical + '?expenditure=' + row.id, ogType: 'website', status: 200,
      noindex: true, jsonLd: null, card: null,
      prerender: prerenderBlock(title, description,
        `<p>OPAX identifies this annual spending row. An agreement can span several years. <a href="${qldSource}">Open the Queensland source dataset</a></p>`
        + timedSync('recipient-html', () => grantCoreBody(detail, jurisdiction, canonical, false, shardPath, undefined, programs)), [], recipientMetaLine(jurisdiction, detail.k)) }
  }
  const awardId = url.searchParams.get('award')
  if (awardId) {
    // Resolve the source shard, not the rotating publication shortlist: old
    // shared awards must keep working after they are no longer recent candidates.
    const award = jurisdiction === 'federal' && /^GA\d+(?:-A\d+)?$/.test(awardId) ? detail.grants.find(g=>g.id===awardId) : null
    const selected = `${canonical}?award=${encodeURIComponent(awardId)}`
    if (!award || !Number.isFinite(award.v)) return { title: 'Grant award not found · OPAX', description: 'This award is not available on this recipient page.', canonical: selected, ogType: 'website', status: 404, jsonLd: null, prerender: null, card: null }
    const purpose = award.desc || award.n || award.id
    const description = `${money(award.v!)} published award value for ${recipient.n}. ${purpose}${award.s ? ` Agreement starts ${award.s}.` : ''} Award value does not establish payments received.`
    const original = award.guid ? `https://www.grants.gov.au/Ga/Show/${encodeURIComponent(award.guid)}` : `https://www.grants.gov.au/Ga/ListResult?Type=Ga&AgencyStatus=-1&GaId=${encodeURIComponent(award.id)}`
    return { title: `${award.id}: ${recipient.n} · OPAX`, description, canonical: selected, ogType: 'article', status: 200,
      jsonLd: { '@context': 'https://schema.org', '@type': 'Article', headline: `${award.id}: ${recipient.n}`, description, url: selected, citation: original },
      prerender: prerenderBlock(`${award.id}: ${recipient.n}`, description, timedSync('recipient-html', () => grantCoreBody(detail, jurisdiction, canonical, false, shardPath, undefined, programs)), [], recipientMetaLine(jurisdiction, detail.k)),
      card: { kicker: `${award.id}${award.s ? ` · Starts ${award.s}` : ''}`, title: recipient.n, lines: [purpose, 'Award value, not payments received.'], stat: { value: money(award.v!), label: 'published grant award' } } }
  }
  const qld = jurisdiction === 'qld'
  const basis = qld ? 'recorded Queensland expenditure' : 'published Commonwealth grant award values'
  const countBasis = (qld ? 'expenditure row' : 'award record') + (recipient.c === 1 ? '' : 's')
  const facts = `${recipient.n}: ${money(recipient.t)} in ${basis} across ${num(recipient.c)} ${countBasis}.`
  const caveat = qld ? 'A multi-year funding agreement can appear in several financial years; rows are not distinct grants.' : 'Published award values do not establish payments received.'
  const single = recipient.c === 1 ? detail.grants[0] : undefined
  const description = single
    ? clip(`${recipient.n} · ${money(recipient.t)} ${qld ? 'in Queensland expenditure' : 'Commonwealth grant award'}${single.ag ? ' from ' + single.ag : ''}. ${single.n || single.pr || ''}`)
    : clip(facts)
  return { title: `${recipient.n} · Grant recipient · OPAX`, description, canonical, ogType: 'profile', status: 200,
    jsonLd: { '@context': 'https://schema.org', '@type': 'ProfilePage', name: recipient.n, url: canonical, description,
      mainEntity: { '@type': 'Thing', name: recipient.n, ...(id.startsWith('abn:') ? { identifier: { '@type': 'PropertyValue', propertyID: 'ABN', value: id.slice(4) } } : {}) } },
    prerender: prerenderBlock(recipient.n, `${facts} ${caveat}`, timedSync('recipient-html', () => grantCoreBody(detail, jurisdiction, canonical, false, shardPath, undefined, programs)), [], recipientMetaLine(jurisdiction, detail.k)),
    card: { kicker: 'Grant recipient', title: recipient.n, lines: [`${money(recipient.t)} in ${basis}`, `${num(recipient.c)} ${countBasis}`, caveat] } }
}

/** The figures the daily edition posts about a program, when it has been told by seat (scripts/build_social_catalog.mjs). */
interface SocialProgram { key: string; n: string; t: number; c: number; y0?: string | null; y1?: string | null; mapped: [number, number]; groups: Record<string, [number, number]>; seatShare: Record<string, number> }
const PROGRAM_KEY_RE = /^[a-z0-9][a-z0-9-]*$/
const grantCataloguesMemo = new Map<string, Promise<{programs: GrantProgram[]; recipients: GrantRecipientSummary[]}>>()
function loadGrantCatalogue(jurisdiction: 'federal' | 'qld', env: Env) {
  let pending = grantCataloguesMemo.get(jurisdiction)
  if (!pending) {
    pending = assetJson<{programs: GrantProgram[]; recipients: GrantRecipientSummary[]}>(env, `/graph/grants.${jurisdiction}.json`)
      .catch(error => { grantCataloguesMemo.delete(jurisdiction); throw error })
    grantCataloguesMemo.set(jurisdiction, pending)
  }
  return pending
}
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** /money/grants?jur=federal&program=<key>: one program's file, opened in the grants explorer. */
async function grantProgramMeta(raw: string, url: URL, env: Env): Promise<PageMeta> {
  const jurisdiction = url.searchParams.get('jur') === 'qld' ? 'qld' : 'federal'
  const catalogue = await loadGrantCatalogue(jurisdiction, env).catch(() => null)
  const row = resolveProgram(catalogue?.programs, raw)
  const key = row ? row.key || programKey(row.id) : ''
  const canonical = `${SITE_ORIGIN}/money/grants?jur=${jurisdiction}&program=${encodeURIComponent(row?.id || raw)}`
  const program = row && PROGRAM_KEY_RE.test(key)
    ? await timed('program-content', () => recordAssetJson<GrantDetail>(env, `/grants/${jurisdiction}/programs/${key}.json`)).catch(() => null) : null
  if (!program || program.id !== row?.id || typeof program.n !== 'string' || !Number.isFinite(program.t) || !Number.isInteger(program.c) || !Array.isArray(program.grants)) {
    return { title: 'Grant program not found · OPAX', description: STATIC_PAGES['money/grants'].description, canonical, ogType: 'website', status: 404, jsonLd: null, prerender: null, card: null }
  }
  const social = jurisdiction === 'federal' ? await recordAssetJson<{ programs?: SocialProgram[] }>(env, '/social/programs.json').catch(() => null) : null
  const told = social?.programs?.find(p => p.key === key) ?? null
  const years = program.y0 && program.y1 && program.y0 !== program.y1 ? `${program.y0} to ${program.y1}` : (program.y0 || program.y1 || '')
  const facts = `${program.n}: ${money(program.t)} in ${num(program.c)} ${jurisdiction === 'qld' ? 'recorded Queensland expenditure rows' : 'published Commonwealth grant awards'}${program.r ? ` to ${num(program.r)} ${program.r === 1 ? 'recipient' : 'recipients'}` : ''}${years ? `, financial years ${years}` : ''}.`
  let split = ''
  if (told && told.mapped?.[0] > 0) {
    const pct = (g: string) => Math.round((told.groups?.[g]?.[0] ?? 0) / told.mapped[0] * 100)
    const seats = (g: string) => Math.round((told.seatShare?.[g] ?? 0) * 100)
    split = `By who held the seat: Labor ${pct('Labor')}% (${seats('Labor')}% of seats) · Coalition ${pct('Coalition')}% (${seats('Coalition')}%) · crossbench ${pct('Crossbench')}% (${seats('Crossbench')}%)`
  }
  const description = facts
  return { title: `${program.n} · Grant program · OPAX`, description, canonical, ogType: 'article', status: 200,
    jsonLd: { '@context': 'https://schema.org', '@type': 'Dataset', name: program.n, description: facts, url: canonical, creator: publisher, license: jurisdiction === 'qld' ? 'https://creativecommons.org/licenses/by/4.0/' : 'https://creativecommons.org/licenses/by/3.0/au/' },
    prerender: prerenderBlock(program.n, facts, timedSync('program-html', () => grantCoreBody(program, jurisdiction, canonical, true, `/grants/${jurisdiction}/programs/${key}.json`, new Set(catalogue?.recipients.map(r => r.id))))),
    card: { kicker: told ? 'Where did the money go?' : 'Grant program', title: program.n,
      lines: [`${num(program.c)} ${jurisdiction === 'qld' ? 'expenditure rows' : 'grants'}${years ? `, ${years}` : ''}`, split || (program.ag ?? (jurisdiction === 'qld' ? 'Recorded annual expenditure.' : 'Published award values, not payments.'))],
      stat: { value: money(program.t), label: jurisdiction === 'qld' ? 'recorded expenditure' : 'published grant awards' } } }
}

/** /money/grants?jur=federal&largest=YYYY-MM: the month's largest awards, one per recipient. */
async function grantLargestMeta(month: string, url: URL, env: Env): Promise<PageMeta> {
  const canonical = `${SITE_ORIGIN}/money/grants?jur=federal&largest=${encodeURIComponent(month)}`
  const data = MONTH_RE.test(month) ? await assetJson<{ months?: Record<string, { recipient: string; amount: number }[]> }>(env, '/social/grants-largest.json').catch(() => null) : null
  const rows = data?.months?.[month] ?? []
  if (!rows.length) return { title: 'Month not found · OPAX', description: STATIC_PAGES['money/grants'].description, canonical, ogType: 'website', status: 404, jsonLd: null, prerender: null, card: null }
  const label = `${MONTH_LONG[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`
  const top = rows[0]
  const facts = `The largest grant agreements that started in ${label}, one per recipient, as published on GrantConnect: ${rows.slice(0, 3).map(r => `${r.recipient} ${money(r.amount)}`).join(', ')}.`
  return { title: `The largest grants of ${label} · OPAX`, description: clip(facts), canonical, ogType: 'article', status: 200,
    jsonLd: { '@context': 'https://schema.org', '@type': 'Dataset', name: `The largest grants of ${label}`, description: facts, url: canonical, creator: publisher, license: 'https://creativecommons.org/licenses/by/3.0/au/' },
    prerender: prerenderBlock(`The largest grants of ${label}`, `${facts} Award values, not payments.`),
    card: { kicker: `Grants · ${label}`, title: `Where did the money go in ${MONTH_LONG[Number(month.slice(5)) - 1]}?`,
      lines: [`No. 1: ${clip(top.recipient, 70)}`, `The largest agreements that started in ${label}`],
      stat: { value: money(top.amount), label: 'the largest award' } } }
}

interface AgencyRow {
  id: string; name: string; total: number; count: number; supplier_count: number
  profile_path?: string; first_year?: number | null; last_year?: number | null
}
let agenciesMemo: Promise<{ meta?: { generated_at?: string; source?: string; source_url?: string }; agencies: AgencyRow[] }> | null = null
function loadAgencies(env: Env) {
  agenciesMemo ??= assetJson<{ meta?: { generated_at?: string; source?: string; source_url?: string }; agencies: AgencyRow[] }>(env, '/agencies.json').then(data => {
    if (!Array.isArray(data.agencies) || data.agencies.some(a => !/^a-[a-f0-9]{20}$/.test(a.id) || typeof a.name !== 'string' || !a.name.trim() || !Number.isFinite(a.total) || !Number.isFinite(a.count) || !Number.isFinite(a.supplier_count))) throw new Error('Invalid agency directory')
    return data
  }).catch(error => { agenciesMemo = null; throw error })
  return agenciesMemo
}
async function agencyMeta(name: string, url: URL, env: Env): Promise<PageMeta> {
  const data = await loadAgencies(env).catch(() => null)
  const agency = data?.agencies.find(a => a.id === name) ?? data?.agencies.find(a => a.name === name)
  if (!agency) return { title: data ? 'Agency not found · OPAX' : 'Agency temporarily unavailable · OPAX',
    description: data ? 'Browse the government agency directory for available contract records.' : 'Agency records could not be loaded. Please try again.',
    canonical: canonicalFor(url, false), ogType: 'website', status: data ? 404 : 503, jsonLd: null, prerender: null, card: null }
  const canonical = `${SITE_ORIGIN}/subject/agency/${agency.id}`
  const profile = await timed('agency-content', () => recordAssetJson<AgencyDetail>(env, `/agencies/${agency.id}.json`)).catch(()=>null)
  if (!profile || profile.id !== agency.id || !Array.isArray(profile.contracts) || !Array.isArray(profile.suppliers)) return {title: 'Agency temporarily unavailable · OPAX', description: 'Agency source records could not be loaded. Please try again.', canonical, ogType: 'website', status: 503, jsonLd: null, prerender: null, card: null}
  const facts = `${agency.name}: ${money(agency.total)} in recorded contract commitments across ${num(agency.count)} contracts and ${num(agency.supplier_count)} suppliers.`
  const description = facts
  return { title: `${agency.name} · Government agency · OPAX`, description, canonical, ogType: 'profile', status: 200,
    jsonLd: { '@context': 'https://schema.org', '@type': 'ProfilePage', name: agency.name, url: canonical, description,
      mainEntity: { '@type': 'GovernmentOrganization', name: agency.name } },
    prerender: prerenderBlock(agency.name, facts, timedSync('agency-html', () => agencyCoreBody(profile, canonical, data?.meta))),
    card: { kicker: 'Government agency', title: agency.name, lines: [`${money(agency.total)} in recorded commitments`, `${num(agency.count)} contracts · ${num(agency.supplier_count)} suppliers`, 'Recorded awards, not expenditure.'] } }
}

/**
 * Recently read supplier buckets. One supplier request reads its bucket three times (the address
 * check, the head and the page), so the last few are kept; failures are not.
 */
/** A small asset file kept per isolate: the oldest of `limit` goes first, and a failed read is not kept. */
function keptAssetJson<T>(memo: Map<string, Promise<unknown>>, limit: number, env: Env, path: string): Promise<T> {
  let kept = memo.get(path)
  if (!kept) {
    if (memo.size >= limit) memo.delete(memo.keys().next().value!)
    const read = assetJson<T>(env, path)
    memo.set(path, read)
    read.catch(() => { if (memo.get(path) === read) memo.delete(path) })
    kept = read
  }
  return kept as Promise<T>
}
const recordFileMemo = new Map<string, Promise<unknown>>()
const agencyFileMemo = new Map<string, Promise<unknown>>()
function recordAssetJson<T>(env: Env, path: string): Promise<T> {
  if (!path.startsWith('/agencies/')) return keptAssetJson<T>(recordFileMemo, 4, env, path)
  // The largest agency file is 16 MB. Keep only the preview, not its parsed
  // lifetime contract list; the browser continues to read the original file.
  let pending = agencyFileMemo.get(path)
  if (!pending) {
    if (agencyFileMemo.size >= 8) agencyFileMemo.delete(agencyFileMemo.keys().next().value!)
    pending = assetJson<AgencyDetail>(env,path).then(profile=>({id:profile.id,name:profile.name,total:profile.total,count:profile.count,
      supplier_count:profile.suppliers.length,suppliers:firstAgencySuppliers(profile.suppliers),
      contracts:profile.contracts.filter(c=> !((!c.start_date || !/^\d{4}-\d{2}-\d{2}/.test(c.start_date) || Number(c.start_date.slice(0,4))<=1900) && !(Number(c.amount)>0))).slice(0,20)}))
    agencyFileMemo.set(path,pending)
    pending.catch(()=>{if(agencyFileMemo.get(path)===pending)agencyFileMemo.delete(path)})
  }
  return pending as Promise<T>
}
const supplierBucketMemo = new Map<string, Promise<unknown>>()
const supplierBucket = <T>(env: Env, path: string): Promise<T> => keptAssetJson<T>(supplierBucketMemo, 16, env, path)
// One bill's file (p50 7 KB, at most 125 KB): a bill page reads it for the head's summary line and again for its body.
const billFileMemo = new Map<string, Promise<unknown>>()
const BILL_FILE_RE = /^\/bills\/(?!index\.json$)[^/]+\.json$/
// One division's file (p50 8 KB, at most 19 KB): a /doc/division-* request reads it to settle the
// canonical path, then again for the page's head and body.
const divisionFileMemo = new Map<string, Promise<unknown>>()
const divisionFile = (env: Env, slug: string): Promise<Division> => keptAssetJson<Division>(divisionFileMemo, 64, env, `/divisions/${encodeURIComponent(slug)}.json`)
// Small files that several parts of one page read: the electorate manifest with its release's index
// and people files (also behind loadElectorates), and the interests register index. A person page
// read each of them twice. Published files never change under a deployment.
const sharedFileMemo = new Map<string, Promise<unknown>>()
const SHARED_FILE_RE = /^\/(?:electorates\/(?:manifest\.json|releases\/[^/]+\/(?:index|people)\.json)|interests\/index\.json|report-records\/index-[a-z_]+\.json)$/

/**
 * The row a supplier id names, from its bucket of /suppliers.json (public/supplier-row-buckets.js),
 * so a supplier page on a cold isolate does not parse the whole index. Null when the name is not
 * an id or the bucket is unreadable or lacks it; the caller then reads the whole index.
 */
async function supplierRowById(env: Env, name: string): Promise<SupplierRow | null> {
  if (!SUPPLIER_ID_RE.test(name)) return null
  const bucket = await supplierBucket<{ suppliers?: SupplierRow[] }>(env, supplierRowsPath(name)).catch(() => null)
  return bucket?.suppliers?.find((row) => row.id === name) ?? null
}

async function supplierMeta(name: string, url: URL, env: Env): Promise<PageMeta> {
  const row = await supplierRowById(env, name)
  const data = row ? null : await loadSuppliers(env).catch(() => null)
  const supplier = row ?? data?.byId.get(name) ?? data?.byName.get(supplierNameKey(name)) ?? null
  if (!supplier && data?.byName.has(supplierNameKey(name))) {
    const candidates = data.suppliers.filter((entry) => [entry.name, ...(entry.aliases ?? []), ...(entry.lookup_names ?? [])]
      .some((alias) => supplierNameKey(alias) === supplierNameKey(name)))
    const description = 'More than one government supplier uses this name. Check the ABN and choose the matching contract profile.'
    const links = candidates.map((entry) => `<li><a href="/subject/supplier/${encodeURIComponent(entry.id)}">${escHtml(entry.name)}</a> · ${entry.abn ? `ABN ${escHtml(entry.abn)}` : 'No ABN recorded'}</li>`).join('')
    return { title: 'Choose a supplier · OPAX', description, canonical: canonicalFor(url, false),
      ogType: 'website', status: 200, jsonLd: null, card: null,
      prerender: `<section id="prerender" class="wrap"><h1>Choose a supplier</h1><p>${description}</p><ul>${links}</ul>${indexLinks()}</section>` }
  }
  if (!supplier) {
    return {
      title: data ? 'Supplier not found · OPAX' : 'Supplier temporarily unavailable · OPAX',
      description: data ? 'This supplier is not in the OPAX contract records. Browse the government supplier directory.' : 'Supplier records could not be loaded. Please try again.',
      canonical: canonicalFor(url, false), ogType: 'website', status: data ? 404 : 503,
      jsonLd: null, prerender: null, card: null,
    }
  }
  const canonical = `${SITE_ORIGIN}/subject/supplier/${encodeURIComponent(supplier.id)}`
  const span = years(supplier.first_year, supplier.last_year)
  const panel = panelProfile(supplier)
  const facts = panel ? `${panel.label} covers ${money(supplier.total)} across participating agencies. The notice gives no amount for an individual airline.` : `${supplier.name}: ${money(supplier.total)} in recorded Commonwealth contract award values across ${num(supplier.count)} ${supplier.count === 1 ? "contract" : "contracts"} and ${num(supplier.agency_count)} ${supplier.agency_count === 1 ? "agency" : "agencies"}${span ? `, ${span}` : ''}.`
  const description = withTail(facts, 'Explore purchasing agencies and source notices.')
  return {
    title: `${clip(supplier.name, 90)} · Government supplier · OPAX`, description, canonical,
    ogType: 'profile', status: 200,
    jsonLd: { '@context': 'https://schema.org', '@type': 'ProfilePage', name: supplier.name, url: canonical, description,
      mainEntity: { '@type': 'Thing', name: supplier.name, ...(supplier.abn ? { identifier: { '@type': 'PropertyValue', propertyID: 'ABN', value: supplier.abn } } : {}) } },
    prerender: prerenderBlock(supplier.name, `${facts} Award values are not expenditure. Coverage is limited to the available notices.`),
    card: panel ? { kicker: panel.id, title: panel.name,
      lines: [`${money(supplier.total)} panel estimate`, 'No individual airline amount disclosed.'] } : { kicker: 'Government supplier', title: supplier.name,
      lines: [`${money(supplier.total)} in recorded award values`, `${num(supplier.count)} ${supplier.count === 1 ? "contract" : "contracts"} · ${num(supplier.agency_count)} ${supplier.agency_count === 1 ? "agency" : "agencies"}`, 'Recorded awards, not expenditure.'] },
  }
}


const SUBJECT_UNKNOWN: Record<'person' | 'donor' | 'party' | 'campaigner', [string, string]> = {
  person: ['Not in the parliamentary roster', "This person isn't in OPAX's parliamentary roster."],
  donor: ['Donor not found', "This donor isn't in OPAX's money data."],
  party: ['Party not found', "This party isn't in OPAX's record."],
  campaigner: ['Campaigner not found', 'No entry with this name is on the AEC register of associated entities, third parties, significant third parties and political campaigners.'],
}

function unknownSubjectMeta(kind: keyof typeof SUBJECT_UNKNOWN, loaded: boolean): PageMeta {
  const [title, description] = loaded ? SUBJECT_UNKNOWN[kind] : ['Temporarily unavailable', 'These records could not be loaded. Please try again.']
  return { title: `${title} · OPAX`, description, canonical: `${SITE_ORIGIN}/subject/${kind}`, ogType: 'website', status: loaded ? 404 : 503, jsonLd: null, prerender: null, card: null }
}

/** Two party labels for one party: the short codes the roster and divisions file under
 *  ("JLN", "Pauline Hanson's One Nation Party") join their party, as on the app's pages. */
function samePartyLabel(a: string, b: string): boolean {
  const code = (label: string) => PARTY_MAP[label.toLowerCase()]?.[1] ?? foldName(label)
  return code(a) === code(b)
}

/** The canonical party page a source spelling or URL segment names. */
async function partyFor(name: string, env: Env): Promise<{ node: MoneyEntry | null; label: string | null; loaded: boolean }> {
  const moneyData = await loadMoney(env).catch(() => null)
  const page = resolvePartyPage(name,await loadPartyPages(env).catch(() => []))
  const node = page ? [...(moneyData?.parties.values() || [])].find(p => samePartyLabel(p.label,page.label)) ?? null
    : moneyData?.parties.get(foldName(name)) ?? [...(moneyData?.parties.values() || [])].find(p => partyUrl(p.label).split('/').at(-1) === name.toLowerCase()) ?? null
  const label = page?.label ?? node?.label ?? (await loadPartyLabels(env).catch(() => [])).find(p => partyUrl(p).split('/').at(-1) === name.toLowerCase()) ?? null
  return { node, label, loaded: !!moneyData }
}

async function moneySubjectMeta(dir: 'party' | 'donor', name: string, url: URL, env: Env): Promise<PageMeta> {
  const [moneyData, people] = await Promise.all([loadMoney(env).catch(() => null), loadPeople(env).catch(() => null)])
  // A name no record holds is never repeated back (unknownSubjectMeta).
  let node: MoneyEntry | null, display: string
  let disclosureRecord: DonorDisclosureRecord | null = null
  let offMapRecords: DonorDisclosureRecord[] = []
  if (dir === 'party') {
    const party = await partyFor(name, env)
    if (!party.label) return unknownSubjectMeta('party', party.loaded)
    node = party.node
    display = party.label
  } else {
    node = moneyData?.donors.get(foldName(name)) ?? null
    // The index is keyed by its own fold (donorLookup: foldDonorName), so it is read with that fold.
    const index = node ? null : await loadDonorIndex(env.ASSETS).catch(()=>null)
    disclosureRecord = node ?? index?.get('federal:' + foldDonorName(name)) ?? index?.get(foldDonorName(name)) ?? null
    // A name the index holds nowhere is a 404; an index that could not be read is a 503, never a missing-donor page.
    if (!disclosureRecord) return unknownSubjectMeta('donor', Boolean(index))
    // A map node in one jurisdiction must not hide index-only figures in another.
    // Keep the map's measure for its own jurisdiction, and each other record's scope.
    const recordsIndex = await loadDonorRecordsIndex(env.ASSETS).catch(()=>null)
    offMapRecords = (recordsIndex ? donorRecordsForName(recordsIndex,name) : [])
      .filter(record => (record.jurisdiction || 'federal') !== node?.jurisdiction)
    display = disclosureRecord ? donorDisclosure(disclosureRecord).name : name
  }
  const canonical = dir==='party' ? `${SITE_ORIGIN}${partyUrl(display)}` : node && donorDisclosure(node).href ? new URL(donorDisclosure(node).href!,SITE_ORIGIN).href : `${SITE_ORIGIN}/subject/${dir}/${encodeURIComponent(display)}`
  const independent = dir === 'party' && isIndependent(display)
  const heading = dir === 'party' ? partyDisplayName(display) : display
  const guide = dir === 'donor' ? matchedGiftGuide(node) : null
  const title = `${guide?.question || heading} · OPAX`
  let facts: string
  // A party's money figure says what it counts and leaves out (partyReturnScopeLabel).
  let scopeNote = ''
  let tail = ''
  let receiptHistory = ''
  const ldType = dir==='donor' ? 'Dataset' : independent ? 'CollectionPage' : 'Organization'
  let card: CardSpec
  let memberNames: string[] = []
  let memberRows: {name: string; labels: string[]}[] = []
  let sponsored: PartyBill[] = []
  if (dir === 'party') {
    // Speeches as the search index labels them (scripts/build_party_speeches.mjs), so the page promises
    // what its members said only where the record holds it: "Reason Party" has money, no Hansard.
    const indexed = await assetJson<{ generated?: string; parties?: Record<string, number> }>(env, '/graph/party-speeches.json').catch(() => null)
    const speeches = partySpeechLabel(display, { indexed, roster: people, same: samePartyLabel })?.count ?? 0
    // The division records name those who sat for a party the roster files elsewhere
    // (scripts/build_party_index.mjs): one senator's own party has its senator.
    const recorded = await assetJson<{ parties?: Record<string, { name: string }[]>; bills?: Record<string, PartyBill[]> }>(env, '/graph/party-members.json').catch(() => null)
    // Shared with the browser directory and party page: a distinct person may
    // have recorded affiliations with more than one party across their career.
    const members = partyMembers(display, {roster: people, divisions: recorded})
    memberRows = [...members.current, ...members.former].map(p=>({name: p.name, labels: p.labels ?? []}))
    memberNames = memberRows.map(p=>p.name)
    // The bills the register records a sponsor of this party for (scripts/build_party_index.mjs bills).
    sponsored = partyBills(display, recorded)
    const parts: string[] = []
    const count = memberNames.length
    const speechDate = indexed?.generated || people?.generated
    if (count) parts.push(`${num(count)} parliamentarian${count === 1 ? '' : 's'}${speeches ? ` and ${num(speeches)} speeches` : ''} in the record${speeches && speechDate ? ` (speech count as of ${dayMonthYear(speechDate)})` : ''}`)
    if (sponsored.length) parts.push(`${num(sponsored.length)} bill${sponsored.length === 1 ? '' : 's'} sponsored`)
    if (node) {
      // The party's own returns, each receipt line once (partyReturnFigures), as the browser page heads it.
      const own = partyReturnFigures(node as Parameters<typeof partyReturnFigures>[0])
      parts.push(own.typed
        ? `${money(own.total)} in disclosed receipts`
        : `${money(node.total)} in disclosed receipts, ${years(node.firstYear, node.lastYear)} (${node.sourceShort})`)
      if (own.typed) scopeNote = partyReturnScopeLabel(own)
    }
    if (parts.length) {
      facts = independent ? `${heading}: ${INDEPENDENTS_DESCRIPTION} ${parts.join('; ')}.` : `${heading}: ${parts.join('; ')}.`
      if (scopeNote) facts += ` ${scopeNote}`
      tail = independent ? (speeches ? 'Their recorded speeches.' : '') : speeches && node ? 'What its members said, and who paid.' : speeches ? 'What its members said.' : node ? 'Who paid.' : ''
    } else {
      facts = independent ? INDEPENDENTS_DESCRIPTION : `${heading} in the OPAX record of Australian parliamentary speeches and disclosed political receipts.`
    }
    card = {
      kicker: independent ? 'Independent parliamentarians' : 'Political party',
      title: heading,
      lines: independent ? [INDEPENDENTS_DESCRIPTION, ...parts] : parts.length ? parts : ['In the OPAX record of Australian parliamentary speeches and disclosed political receipts.'],
      dot: node?.colour ?? null,
    }
  } else if (node) {
    const what = node.industry === 'individual' ? 'donor' : `${industryLabel(node.industry)} donor`
    // The page's own measure (receiptFigures): the parties' returns, each gift once.
    const own = receiptFigures(node as Parameters<typeof receiptFigures>[0])
    const span = years(own.firstYear ?? node.firstYear, own.lastYear ?? node.lastYear)
    // A donor no party return lists (hasPartyReceipts: empty typed cells) has no figure in
    // this measure: never "$0 across 0 receipts". Its record figures are its own donor
    // returns' declarations alone (no party listed any), said as that, as the map card says them.
    const reported = hasPartyReceipts(node as Parameters<typeof hasPartyReceipts>[0])
    // Public Funding only (NSW Efa): listed on the party's return as public funding, never a donor declaration (A35).
    const funding = !reported && publicFundingOnly(node as Parameters<typeof publicFundingOnly>[0])
    const declared = !reported && !funding && node.total > 0
      ? `Donor return${node.count === 1 ? ' declares' : 's declare'} $${Math.round(node.total).toLocaleString('en-AU')} across ${num(node.count)} record${node.count === 1 ? '' : 's'}, ${span} (${node.sourceShort})`
      : ''
    const receiptCount = own.count === 1 ? 'in 1 receipt' : `across ${num(own.count)} receipts`
    const figure = reported ? `${money(own.total)} ${receiptCount}${span ? ', ' + span : ''} (${node.sourceShort})` : ''
    facts = reported ? `${display} · ${figure}.`
      : funding ? `${display}: ${PUBLIC_FUNDING_ONLY}.`
      : `${display}: disclosed political ${what}. No party return lists a matching receipt.${declared ? ` ${declared}.` : ''}`
    // An AEC associated entity says so with its figures, the same way for every party (export rule 9).
    const associated = donorDisclosure(node as DonorDisclosureRecord).associated
    if (associated) facts += ` ${associated.charAt(0).toUpperCase()}${associated.slice(1)}.`
    tail = reported ? 'See which political parties reported the money.' : ''
    if (reported) {
      const rows = Object.entries(own.cells).sort(([a], [b]) => b.localeCompare(a))
      if (own.undated[0] || own.undated[1]) rows.push(['Year not recorded', own.undated])
      if (rows.length) receiptHistory = `<h2>Receipts by year</h2><ul>${rows.map(([year, [amount, count]]) =>
        `<li>${escHtml(year)} · ${money(amount)}${count ? ` in ${num(count)} ${count === 1 ? 'receipt' : 'receipts'}` : ''}</li>`).join('')}</ul><p>Source · ${escHtml(node.sourceShort)}</p>`
    }
    card = {
      kicker: `Donor · ${industryLabel(node.industry)}`,
      title: display,
      lines: [...(reported ? [figure] : funding ? [PUBLIC_FUNDING_ONLY] : ['No party return lists a matching receipt', ...(declared ? [`${declared.charAt(0).toUpperCase()}${declared.slice(1)}`] : [])]),
        ...(associated ? [`${associated.charAt(0).toUpperCase()}${associated.slice(1)}`] : [])],
    }
  } else {
    facts = disclosureRecord?.kind==='reference' ? `${display}: source reference; no matching electoral donation established.` : `${display}: disclosed electoral returns. ${offMapDonorNote(disclosureRecord ?? {})}`
    card = {kicker:disclosureRecord?.kind==='reference'?'Source reference':'Donor',title:display,lines:[facts]}
  }
  // A renamed party's name history (labels.js PARTY_RENAMES): the line under its heading, with the notices.
  const history = dir === 'party' ? partyHistory(display) : null
  if (history) facts = `${facts} ${history.line}`
  const historyHTML = history ? `<p class="party-history">${escHtml(history.line)} Sources: ${history.sources.map(s => `<a href="${escHtml(s.href)}" rel="noopener">${escHtml(s.label)}</a>`).join('; ')}.</p>` : ''
  const sentence = guide?.answer || (tail ? `${facts} ${tail}` : facts)
  const description = guide?.answer || withTail(facts, tail)
  let table = ''
  if (dir === 'party') {
    const read = <T>(path:string)=>assetJson<T>(env,path)
    const graph = await read<Parameters<typeof partyMoneyData>[0]>('/graph/money-receipts.json').catch(()=>null)
    const party = graph?.nodes.find(n=>n.kind === 'party' && foldName(n.label) === foldName(display)) ?? graph?.nodes.find(n=>n.kind === 'party' && samePartyLabel(n.label, display))
    if (graph && party) {
      const {rows,scope} = partyMoneyData(graph,party.id)
      const config = partyMoneyTableConfig(rows,undefined,undefined,undefined,{party:party.label,jurisdiction:'federal'})
      config.id = 'ssr-party-money-table'
      table = `<section class="wrap"><h2>Where it came from</h2>${scope ? `<p class="entry-scope">${escHtml(partyTableScope(scope, graph.meta))}</p>` : ''}${registerTableHTML(config,undefined,url)}<p>Party transfers and grants are excluded. Source: <a href="https://transparency.aec.gov.au/">AEC Transparency Register</a>.</p></section>`
    }
  }
  return {
    title,
    description,
    canonical,
    ogType: 'profile',
    status: 200,
    jsonLd: { '@context': 'https://schema.org', '@type': ldType, name: heading, url: canonical, description },
    prerender: prerenderBlock(heading,sentence,dir==='donor' && disclosureRecord ? `${guide ? guide.evidence + '<h2>All years in the record</h2><p>' + escHtml(facts) + '</p>' : ''}<p>${donorLabelHTML(disclosureRecord)}</p>${node && receiptTypeLine(node) ? `<p class="entry-scope">${escHtml(receiptTypeLine(node))}.</p>` : ''}${receiptHistory}${donorRecordsHTML(offMapRecords)}${indexLinks()}`
      : historyHTML + (memberRows.length ? `<h2>${independent ? 'Parliamentarians' : 'Members'}</h2><ul>${memberRows.slice(0,24).map(({name: n, labels})=>{const href=personPath(people,n),as=recordedAsText(display,labels);return `<li>${href==='/subject/person' ? escHtml(n) : `<a href="${escHtml(href)}">${escHtml(n)}</a>`}${as ? ` (${escHtml(as.charAt(0).toLowerCase()+as.slice(1))})` : ''}</li>`}).join('')}</ul><p>${escHtml(PARTY_MEMBER_SCOPE)}</p>` : dir === 'party' ? `<h2>Members</h2><p>${escHtml(PARTY_NO_MEMBERS)}</p>` : '')
        + (sponsored.length ? `<h2>Bills sponsored</h2><ul>${sponsored.slice(0,24).map(b=>{const as=recordedAsText(display,[b.party ?? ''],'sponsor recorded as');return `<li><a href="/bill/${encodeURIComponent(b.key)}">${escHtml(b.title)}</a>${b.introduced ? `, introduced ${escHtml(dayMonthYear(b.introduced))}` : ''}${as ? `, ${escHtml(as)}` : ''}</li>`}).join('')}</ul>` : '')
        + indexLinks()) + table,
    card,
  }
}

/**
 * /subject/campaigner/<name>. The roster is the AEC register itself, so a name
 * absent from it names nothing and 404s; a register that failed to load is a
 * 503, so a crawler is not told an entity that exists does not. Neither repeats
 * the requested name (unknownSubjectMeta).
 */
async function campaignerMeta(name: string, url: URL, env: Env): Promise<PageMeta> {
  const data = await loadCampaigners(env).catch(() => null)
  const c = data?.byFold.get(foldName(name)) ?? null
  const display = c?.name ?? name
  const canonical = `${SITE_ORIGIN}/subject/campaigner/${encodeURIComponent(display)}`
  // Registered legal names run to 127 characters. The h1, the canonical and the
  // JSON-LD carry the whole name; the title is the one place it has to give way,
  // and it gives way before the masthead does.
  const title = `${clip(display, 90)} · OPAX`
  if (!c) return unknownSubjectMeta('campaigner', !!data)
  const linked = c.parties.length ? `; disclosed relationship: ${andList(c.parties.slice(0, 3))}` : ''
  const parts: string[] = []
  if (c.filings) parts.push(`${num(c.filings)} annual return${c.filings === 1 ? '' : 's'}, ${yearSpan(c.firstYear, c.lastYear)}`)
  // Third parties and campaigners are registered for what they spend; an
  // associated entity's return is about what it took in. Lead with whichever
  // number this one actually filed.
  const figure = c.spent ?? c.receipts
  if (figure) parts.push(`${money(figure.amount)} ${figure === c.spent ? 'in electoral expenditure' : 'received'} in ${figure.year}`)
  const facts = `${display}: ${c.kindLabel.toLowerCase()}${linked} on the AEC register${parts.length ? `; ${parts.join('; ')}` : ''}.`
  // True of all four classes: an associated entity reports what it took in,
  // a campaigner what it spent, and both file a return every year.
  const tail = 'Every return it filed, year by year.'
  const description = withTail(facts, tail)
  return {
    title,
    description,
    canonical,
    ogType: 'profile',
    status: 200,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: display,
      url: canonical,
      description,
      // The ABN is the one identifier that survives a rename or a rebrand.
      ...(c.abn ? { identifier: { '@type': 'PropertyValue', propertyID: 'ABN', value: c.abn } } : {}),
    },
    prerender: prerenderBlock(display, `${facts} ${tail}`,campaignerReturnsHTML(display,c.years,data?.registerUrl ?? '')),
    card: {
      kicker: c.kindLabel,
      title: display,
      lines: [`On the AEC register${linked}${parts[0] ? `; ${parts[0]}` : ''}`, parts[1] ?? tail],
    },
  }
}

/** /doc/<slug>: the existing /api/resource logic under a hard time cap. */
/** A trail as a BreadcrumbList's entries: the strip's own steps (crumbSteps),
 *  each ancestor at its address and the page itself at its canonical. */
function breadcrumbList(trail: Crumb[], canonical: string): { name: string; url: string }[] {
  return crumbSteps(trail).map((step, i, all) => ({ name: step.label, url: i === all.length - 1 || !step.href ? canonical : new URL(step.href, SITE_ORIGIN).href }))
}

/** A document's trail, as the app draws it: Search › its speaker, or the
 *  record's own title where no one is attributed (the page's h1 is the
 *  speaker with the date, which the strip leaves to the page). */
function docTrail(speaker: string | null | undefined, title: string): Crumb[] {
  return trail('/ask?view=search', speaker || title)
}

/** A division's trail, as the app draws it: Bills › its bill › Division, or
 *  Search › Division when the record names no bill. */
function divisionTrail(bill: { key: string; title: string } | null | undefined): Crumb[] {
  return bill?.key && bill.title
    ? trail('/bills', { label: bill.title, href: `/bill/${encodeURIComponent(bill.key)}` }, 'Division')
    : trail('/ask?view=search', 'Division')
}

async function docMeta(slug: string, url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<PageMeta> {
  const canonical = `${SITE_ORIGIN}/doc/${slug}`
  const generic: PageMeta = {
    title: 'From the record · OPAX',
    description: 'A document from the Australian parliamentary record on OPAX, with its speaker, date and a link to the official source.',
    canonical,
    ogType: 'article',
    status: 200,
    jsonLd: null,
    prerender: null,
  }
  if (/^news-\d+$/.test(slug)) return { ...generic, title: 'Document removed · OPAX', status: 410 }
  if (!isPublicSlug(slug)) return { ...generic, title: 'Document not found · OPAX', status: 404 }
  if (DIVISION_SLUG_RE.test(slug)) {
    const division = await divisionFile(env,slug).catch(()=>null)
    if (division) {
      const [people, calendar] = await Promise.all([
        loadPeople(env).catch(()=>null),
        division.jurisdiction === 'federal' ? assetJson<{weeks: unknown}>(env, '/hubs/index.json').catch(()=>null) : null,
      ])
      const content = renderDivisionAnswer(division,people?.people || [],people?.slugOf || new Map(),divisionSittingPath(calendar?.weeks,division))
      return {...generic,title:`${clip(divisionPlain(division.name || division.question || 'Division'),90)} · OPAX`,description:clip(content.description || ''),prerender:content.html,
        jsonLd:{'@context':'https://schema.org','@type':'Article',headline:divisionPlain(division.name || division.question),url:canonical,...(division.date ? {datePublished:division.date} : {}),publisher},
        card:{kicker:['Division',chamberLabel(division.house),division.date ? longDate(division.date) : ''].filter(Boolean).join(' · '),title:divisionPlain(division.question || division.name || 'Division'),lines:[content.description || '']},
        // As the app's division page: under its bill when it has one, else under Search.
        trail:divisionTrail(division.bills?.[0])}
    }
    return {...generic,title:'Division not found · OPAX',status:404}
  }
  let res: Response | null
  try {
    res = await Promise.race([
      apiResource(request, url, slug, env, ctx),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ])
  } catch {
    res = null
  }
  if (!res) return generic // KB slow or down: the app will fetch it itself
  if (res.status === 404) return { ...generic, title: 'Document not found · OPAX', status: 404 }
  if (!res.ok) return generic
  const r = (await res.json()) as {
    title: string
    speaker: string | null
    speaker_attribution?: string | null
    debate?: string
    speaker_display?: string
    url?: string
    labels: Record<string, string>
    metadata: Record<string, unknown>
    summary: string | null
  }
  const date = typeof r.metadata.date === 'string' ? r.metadata.date : null
  // Where it was said, by name ("Senate committees", "Legislative Assembly (Victoria)"), never the code.
  const chamber = chamberLabel(r.labels.chamber) || null
  const when = date ? ` · ${longDate(date)}` : ''
  if (r.labels.kind === 'division' || DIVISION_SLUG_RE.test(slug)) {
    const ayes = r.metadata.ayes_count, noes = r.metadata.noes_count
    const bill = typeof r.metadata.bill_ref === 'string' ? r.metadata.bill_ref : ''
    const outcome = r.labels.result === 'affirmative' ? 'Passed' : r.labels.result === 'negative' ? 'Defeated' : ''
    const description = clip(
      `${chamber ?? 'Parliamentary'} division${date ? `, ${longDate(date)}` : ''}${bill ? `: ${bill}` : ''}. ` +
      `${outcome}${typeof ayes === 'number' && typeof noes === 'number' ? ` ${ayes} votes to ${noes}` : ''}. Who voted which way, on OPAX.`,
    )
    const tally = typeof ayes === 'number' && typeof noes === 'number' ? `, ${ayes} votes to ${noes}` : ''
    // The KB titles a division "Senate division, 13 September 2023: <motion>";
    // the card's kicker already says where and when, so it carries the motion.
    const dm = /^([A-Za-z ]+?) division, ([^:]+): (.+)$/.exec(r.title)
    const motion = dm ? dm[3] : r.title
    const divisionWhen = date ? longDate(date) : dm?.[2] ?? ''
    return {
      ...generic,
      // Division titles run long; trim the motion, never the masthead.
      title: `${clip(r.title, 90)} · OPAX`,
      description,
      jsonLd: { '@context': 'https://schema.org', '@type': 'Article', headline: r.title, description, url: canonical, ...(date ? { datePublished: date } : {}), publisher },
      card: {
        kicker: `Division${chamber ? ` · ${chamber}` : dm ? ` · ${dm[1]}` : ''}${divisionWhen ? ` · ${divisionWhen}` : ''}`,
        italic: true,
        title: motion,
        lines: [`${outcome || 'Division'}${tally}. Who voted which way.`],
      },
      trail: divisionTrail(null),
    }
  }
  if (r.labels.kind === 'press_release' || PRESS_SLUG_RE.test(slug)) {
    const source = r.labels.source === 'pmtranscripts'
      ? 'Prime Minister transcripts'
      : r.labels.source === 'nsw' ? 'NSW Government ministerial releases' : 'Government releases'
    const parts = r.title.split(' — ')
    const storedHeadline = typeof r.metadata.headline === 'string' ? r.metadata.headline.trim() : ''
    const hasAttributionPrefix = Boolean(r.speaker || (typeof r.metadata.role === 'string' && r.metadata.role))
    const headline = storedHeadline ||
      (parts.length >= 3 ? parts.slice(hasAttributionPrefix ? 1 : 0, -1).join(' — ') : r.title)
    const description = clip(
      r.summary?.trim() ||
        `${headline}${r.speaker ? `, issued by ${r.speaker}` : ''}${date ? ` on ${longDate(date)}` : ''}. Official source text.`,
    )
    // A stored brief can omit the publication day and name people it quotes.
    // Keep the record's own attribution separate from that text and its notice.
    const issuer = releaseByline(r.speaker, r.metadata.role, r.labels.source)
    const byline = [date && `Published ${longDate(date)}`, issuer].filter(Boolean).join(' · ')
    const original = pressSourceHTML(slug, r.labels.source, r.url, r.summary ? byline : '')
    return {
      ...generic,
      title: `${headline} · OPAX`,
      description,
      ...briefPrerender(headline, r.summary ? description : byline || description, r.summary, original),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline,
        description,
        url: canonical,
        ...(date ? { datePublished: date } : {}),
        ...(r.speaker ? { author: { '@type': 'Person', name: r.speaker } } : {}),
        publisher,
      },
      card: {
        kicker: `${source}${when}`,
        title: headline,
        lines: [issuer, 'Read the official source text on OPAX.'],
      },
      trail: docTrail(null, headline),
    }
  }
  if (RESEARCH_SLUG_RE.test(slug)) {
    const names: Record<string,string> = { grant_invitation:'Grant invitation', grant_award:'Published grant award', election_baseline:'Pre-election seat baseline', parliamentary_profile:'Recorded parliamentary representation', research_report:'Research source note' }
    const kind = names[r.labels.kind] || 'Source record'
    const description = clip(`${r.title}. ${kind} with source provenance on OPAX. ${typeof r.metadata.date_meaning === 'string' ? r.metadata.date_meaning : 'Invitations, awards and payments are distinct stages.'}`)
    return { ...generic, title:`${r.title} · OPAX`, description,
      jsonLd:{'@context':'https://schema.org','@type':'CreativeWork',name:r.title,description,url:canonical,publisher},
      card:{kicker:kind,title:r.title,lines:['Read the record and its source on OPAX.']}, trail: docTrail(r.speaker, r.title) }
  }
  if (r.labels.kind === 'bill_text') {
    const description = clip(`${r.title}. Original federal bill text, with its source version and provenance, readable on OPAX.`)
    return { ...generic, title: `${r.title} · OPAX`, description,
      jsonLd: { '@context': 'https://schema.org', '@type': 'DigitalDocument', name: r.title, description, url: canonical, publisher },
      card: { kicker: 'Original bill text', title: r.title, lines: ['Read the bill and its source version on OPAX.'] }, trail: docTrail(r.speaker, r.title) }
  }
  const mixed = r.labels.speaker_type === 'multi_speaker'
  const speaker = mixed ? 'Several speakers' : r.speaker ?? 'Unknown speaker'
  const recordTitle = mixed ? [r.debate || 'Parliamentary debate', speaker, date].filter(Boolean).join(' — ') : r.title
  // A committee transcript's speaker may be a witness, named as the transcript
  // names them (often surname only); their words are evidence, not a speech.
  const committee = r.labels.speaker_type === 'witness' || /committee/.test(String(r.labels.chamber ?? ''))
  const who = [r.labels.party, chamber].filter(Boolean).join(', ')
  const [photos, moneyParties] = await Promise.all([loadPhotos(env).catch(() => null), loadMoneyParties(env).catch(() => null)])
  const witness = isWitness({ speaker_type: r.labels.speaker_type, chamber: r.labels.chamber,
    person_id: typeof r.metadata.person_id === 'string' || typeof r.metadata.person_id === 'number' ? r.metadata.person_id : null })
  const portraitId = r.speaker && !isUnattributed(r) && !witness ? photoIdFor(photos, r.speaker) : null
  const saRestricted = isSaHansard(r) && !saFullText(env.SA_HANSARD_FULL_TEXT)
  const comparison = speechComparison(slug, r)
  const member = r.speaker && !witness && !committee && !mixed && !isUnattributed(r)
    ? personPath(await loadPeople(env).catch(() => null), r.speaker) : null
  const federalSpeech = r.labels.kind === 'speech' && r.labels.state === 'federal'
  const victoria = victorianSpeechSource(r)
  const source = federalSpeechSource(slug, r) ?? victoria
  const continuation = victoria?.continuation
  const official = federalSpeech ? source?.href : safeHref(saRestricted ? saOfficialUrl(r) || "" : typeof r.metadata.source_url === 'string' ? r.metadata.source_url : r.url || '')
  const context = [
    r.debate ? `<p>${escHtml(r.debate)}</p>` : '',
    member && member !== '/subject/person' ? `<p><a href="${escHtml(member)}">More from ${escHtml(speaker)}</a></p>` : '',
    continuation ? `<p><a href="${escHtml(victoria.href)}" rel="noopener">First turn in Proof Hansard · ${escHtml(speaker)}</a></p>`
      + `<p><a href="${escHtml(continuation.href)}" rel="noopener">Next turn in Proof Hansard · ${escHtml(continuation.byline)}</a></p>`
      : official && /^https?:/.test(official) ? `<p><a href="${escHtml(official)}" rel="noopener">${escHtml(source?.label || 'Official parliamentary record')}${source?.wholeSitting ? ' (whole sitting)' : ''}</a></p>` : '',
    comparison ? `<p><a href="${comparison.href}">${escHtml(comparison.text)}</a></p>` : '',
  ].join('')
  const briefTurn = r.labels.kind === 'speech' && !committee && !mixed && !comparison && !r.summary?.trim() && shortTurn(r.metadata.word_count)
  const recordOf = `the official ${r.labels.state === 'federal' ? 'federal' : (r.labels.state ?? '').toUpperCase()} parliamentary record`
  const words = typeof r.metadata.word_count === 'number' ? `${num(r.metadata.word_count)} words` : 'a speech'
  const turnNote = continuation ? 'Two speaking turns and chamber notes in Proof Hansard.' : ''
  const turnDescription = continuation ? `${[chamber, date && longDate(date)].filter(Boolean).join(', ')}. ${turnNote}` : ''
  const description = clip(
    continuation ? `${speaker}, ${turnDescription}` : r.summary?.trim() ||
      `${committee ? 'Evidence given by' : 'Speech by'} ${speaker}${who ? ` (${who})` : ''}${date ? `, ${longDate(date)}` : ''}: ${words} from the official ${r.labels.state === 'federal' ? 'federal' : (r.labels.state ?? '').toUpperCase()} parliamentary record, on OPAX.`,
  )
  return {
    ...generic,
    title: `${speaker}${date ? `, ${longDate(date)}` : ''} · From the record · OPAX`,
    description,
    ...(briefTurn ? {noindex: true} : {}),
    ...briefPrerender(continuation ? speaker : `${speaker}${date ? `, ${longDate(date)}` : ''} · From the record`,
      turnDescription || description, continuation ? null : r.summary, context),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: recordTitle,
      description,
      url: canonical,
      ...(date ? { datePublished: date } : {}),
      ...(r.speaker ? { [continuation ? 'contributor' : 'author']: { '@type': 'Person', name: r.speaker, url: speakerHref({ speaker_type: r.labels.speaker_type, chamber: r.labels.chamber, speaker_attribution: r.speaker_attribution, person_id: witness ? null : 'member' }, `${SITE_ORIGIN}${personPath(await loadPeople(env).catch(() => null), r.speaker)}`) } } : {}),
      publisher,
    },
    card: {
      kicker: `From the record${when}`,
      title: speaker,
      // Keep the combined record's word count out of an individual speaker's card.
      lines: [mixed ? r.debate || 'Parliamentary debate' : [r.labels.party, chamber].filter(Boolean).join(' · '), turnNote || r.summary?.trim() || `${words[0].toUpperCase()}${words.slice(1)} from ${recordOf}.`],
      ...(saRestricted ? {sourceNotice:{label:SA_EXCERPT_LABEL,url:saOfficialUrl(r)}} : {}),
      dot: partyColour(moneyParties, r.labels.party),
      portraitId,
      credit: await creditLine(env, portraitId),
    },
    trail: docTrail(r.speaker, recordTitle),
  }
}

// --- serving ------------------------------------------------------------------

class SetAttr {
  constructor(private attr: string, private value: string) {}
  element(el: Element) { el.setAttribute(this.attr, this.value) }
}
class SetText {
  constructor(private value: string) {}
  element(el: Element) { el.setInnerContent(this.value) }
}

function legacyConnectionsRedirect(url: URL): Response {
  return new Response(null, { status: 301, headers: { location: `/connections${url.search}`, 'cache-control': 'public, max-age=86400' } })
}

function serveSeoPage(route: SeoRoute, url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const timing = new ServerTiming()
  return withTiming(timing, async () => {
    // Person and supplier pages are the SSR routes measured over a second.
    const res = route.kind === 'subject' && (route.dir === 'person' || route.dir === 'supplier') && (request.method === 'GET' || request.method === 'HEAD')
      ? await serveCachedPage(route, url, request, env, ctx)
      : await renderSeoPage(route, url, request, env, ctx)
    const out = new Response(res.body, res)
    out.headers.set('server-timing', timing.header())
    return out
  })
}

/** Person and supplier pages from the edge cache (src/page-cache.ts); `?nocache=1` or
 * `x-opax-nocache: 1` skips the read and stores the fresh render. */
async function serveCachedPage(route: SeoRoute, url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const bypass = cacheBypass(request, url)
  // The bypass flag is not page state: the render and its key never see it.
  const target = new URL(url); target.searchParams.delete('nocache')
  const shell = await timed('shell', () => env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/`)))
  if (!shell.ok) return shell
  const key = await pageCacheKey({epoch: env.CACHE_EPOCH ?? '', workerVersion: env.CF_VERSION_METADATA?.id ?? '', assets: shell.headers.get('etag') ?? '', url: target})
  // Rendered unconditionally (no If-None-Match), so what is stored is the whole
  // page; the shell is read once, by whichever render runs.
  const render = () => renderSeoPage(route, target, new Request(target, {method: 'GET'}), env, ctx, shell)
  // Fail open: without a usable edge cache the page is simply rendered.
  const cache = typeof caches === 'undefined' ? null : caches.default
  const store = async (page: Response) => { if (cache) await cache.put(key, await pageForStorage(page)); else await page.body?.cancel() }
  let page: Response | undefined
  if (!bypass && cache) {
    const hit = await timed('cache', () => cache.match(key)).catch(() => undefined)
    if (hit) {
      const {response, stale} = await pageFromStorage(hit)
      if (stale) ctx.waitUntil(render().then(fresh => fresh.status === 200 ? store(fresh) : fresh.body?.cancel()).catch(() => {}))
      page = response
    }
  }
  if (!page) {
    const fresh = await render()
    if (fresh.status === 200 && cache) ctx.waitUntil(store(fresh.clone()).catch(() => {}))
    page = new Response(fresh.body, fresh)
    page.headers.set('x-opax-cache', bypass ? 'BYPASS' : 'MISS')
  }
  const etag = page.headers.get('etag')
  const unchanged = page.status === 200 && etag ? notModified(request, etag, page.headers) : null
  if (unchanged || request.method === 'HEAD') void page.body?.cancel().catch(() => {})
  return unchanged ?? (request.method === 'HEAD' ? new Response(null, page) : page)
}

async function renderSeoPage(route: SeoRoute, url: URL, request: Request, env: Env, ctx: ExecutionContext, shellResponse?: Response): Promise<Response> {
  // Rendering may scrub shared URL state; robots retain the original decision.
  const originalTableState = [...url.searchParams.keys()].some(key=>/^(?:instruments|audit|interests|partyMoney(?:AEC|ECQ|VEC)?)\./.test(key))
  const moneyTableState=url.pathname.replace(/\/+$/, '') === '/money' && [...url.searchParams.keys()].some(key => key.startsWith('c.'))
  const [shell, meta] = await Promise.all([
    shellResponse ?? timed('shell', () => env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/`))),
    timed('meta', () => buildMeta(route, url, request, env, ctx)),
  ])
  if (!shell.ok) return shell
  const tableKey = route.kind === 'bill' || route.kind === 'hub' && route.hub === 'sitting' ? 'dv' : route.kind === 'subject' && route.dir === 'person' ? 'vr' : null
  const tableState = [...url.searchParams.keys()].some(key=>/^(?:instruments|audit|interests|partyMoney(?:AEC|ECQ|VEC)?)\./.test(key)) || Boolean(tableKey && [...url.searchParams].some(([key,value])=>key.startsWith(tableKey+'.') && value !== ''))
  const noindex = meta.noindex || (route.kind === 'hub' && route.hub === 'editions' && Boolean(url.search)) || meta.status >= 400 || originalTableState || tableState || moneyTableState || (['/ask', '/search'].includes(url.pathname.replace(/\/+$/, '')) && Boolean(url.search))
  // Election coverage names unavailable grants, but renders no financial records.
  // Its renderer owns any future caveat alongside an actual political money pairing.
  // The policy pages (privacy, support, terms, security) name no association between records.
  // Official reports and statutory salary histories show no political money relationship.
  if (!meta.notFound && route.kind !== 'official-reports' && !(route.kind === 'hub' && ['vic-election', 'nsw-election'].includes(route.hub)) && !(route.kind === 'static' && SERVER_PANELS.has(route.page)) && route.kind !== 'source-report' && route.kind !== 'pay-record')
    meta.prerender=associationCaveat(meta.prerender || '',`${meta.description} ${meta.prerender || ''}`)
  // Every page prints its trail in the server HTML too (readers without
  // scripts, crawlers), from the menus' own list; the app's strip replaces it
  // once it runs. Server-only pages write theirs into the prerender themselves.
  if (meta.prerender && !meta.prerender.includes('prerender-crumbs'))
    meta.prerender = crumbsHTML(meta.trail || []) + meta.prerender
  // JSON-LD sits in a <script>: keep "</script>" from ever appearing in it.
  const ld = meta.jsonLd ? JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c') : null
  // The share image is drawn per route (see "Share images" below); a page
  // with nothing to draw, or nothing to find, shares the home card.
  const image = meta.card && meta.status < 400 ? ogImageFor(meta.canonical,meta.electionState) : OG_IMAGE
  // A card whose headline is a bill's summary sentence (its kicker says so) is described the same way in words.
  const summaryCard = !!meta.card?.kicker?.includes(MACHINE_SUMMARY_WORDS)
  const imageAlt = meta.card && meta.status < 400 ? clip(`${summaryCard ? MACHINE_SUMMARY_PREFIX : ''}${meta.card.title} on OPAX`, 120) : OG_IMAGE_ALT
  const gates = navGates(env)
  const rewriter = new HTMLRewriter()
    .on('html', { element(el) { if (gates) el.setAttribute('data-nav-gates', gates) } })
    .on('title', new SetText(meta.title))
    .on('meta[name="description"]', new SetAttr('content', meta.description))
    .on('link[rel="canonical"]', { element(el) { if(meta.status>=400 || !meta.canonical) el.remove(); else el.setAttribute('href',meta.canonical) } })
    .on('meta[property="og:title"]', new SetAttr('content', meta.title))
    .on('meta[property="og:description"]', new SetAttr('content', meta.description))
    .on('meta[property="og:url"]', { element(el) { if(meta.status>=400 || !meta.canonical) el.remove(); else el.setAttribute('content',meta.canonical) } })
    .on('meta[property="og:type"]', new SetAttr('content', meta.ogType))
    .on('meta[property="og:image"]', {element(el){if(meta.noindex && !meta.canonical)el.remove();else el.setAttribute('content',image)}})
    .on('meta[property="og:image:alt"]', {element(el){if(meta.noindex && !meta.canonical)el.remove();else el.setAttribute('content',imageAlt)}})
    .on('meta[name="twitter:title"]', new SetAttr('content', meta.title))
    .on('meta[name="twitter:description"]', new SetAttr('content', meta.description))
    .on('meta[name="twitter:image"]', {element(el){if(meta.noindex && !meta.canonical)el.remove();else el.setAttribute('content',image)}})
    .on('script#ld-page', {
      element(el) {
        if (ld) el.setInnerContent(ld, { html: true })
        else el.remove() // the WebSite block belongs to the home page only
      },
    })
    .on('head', {
      element(el) {
        if(route.kind==='static' && route.page==='money')el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/money-connections.css?v=dt-money-2">', { html: true })
        if (noindex) el.append('<meta name="robots" content="noindex">', { html: true })
        if (route.kind === 'static' && route.page === 'money/grants' && !url.searchParams.has('program') && !url.searchParams.has('open') && !url.searchParams.has('largest')) el.append('<link rel="stylesheet" href="/grants-table.css" data-grants-table-style>', {html: true})
        for(const [rel,href] of [['prev',meta.prev],['next',meta.next]]) if(href) el.append(`<link rel="${rel}" href="${escHtml(href)}">`,{html:true})
      },
    })
  // A Senate video card plays through its own small module; the stylesheet travels with the card.
  const videoCard = /data-video-card/.test(meta.prerender || '')
  if (route.kind === 'hub') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/hubs.css">'+(videoCard ? '<link rel="stylesheet" href="/video-card.css" data-video-card-style><script type="module" src="/video-card.js"></script>' : ''),{html:true}) } })
  if (route.kind === 'hub' && route.hub === 'editions' && route.id?.length === 10 && meta.status === 200) rewriter.on('head', { element(el) {
    el.append('<link rel="stylesheet" href="/edition.css"><script type="module" src="/edition-map.js"></script>', {html:true})
  } })
  if (route.kind === 'hub' && meta.prerender?.includes('data-estimates-video')) rewriter.on('head', { element(el) {
    el.append('<link rel="stylesheet" href="/estimates-video.css">' + (route.hub === 'estimates-video' && route.id ? '<script type="module" src="/estimates-video.js"></script>' : ''), {html:true})
  } })
  if (route.kind === 'subject' && route.dir === 'person' && videoCard) rewriter.on('head', { element(el) { el.append('<link rel="stylesheet" href="/video-card.css" data-video-card-style>',{html:true}) } })
    .on('p#stats', { element(el) { el.remove() } })
  // An address nothing answers is a server page too: the app would route it as
  // something else, or draw a record shell around nothing. The block's own module
  // draws its wombat.
  if (route.kind === 'notfound' || meta.notFound) rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/not-found.css" data-not-found-style><script type="module" src="/not-found.js"></script>', { html: true }) } })
  if (route.kind === 'explainer') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/explainers.css">', { html: true }) } })
  if (route.kind === 'official-reports') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/official-reports.css">' + (route.type ? '<script type="module" src="/official-reports.js"></script>' : ''), { html: true }) } })
  if (route.kind === 'source-report' || route.kind === 'pay-record') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/report-records.css">', { html: true }) } })
  if (route.kind === 'instruments' || route.kind === 'audit' || route.kind === 'budget') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('a[href^="/subject/person"]', { element(el) { el.remove() } })
  if (route.kind === 'budget') rewriter.on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/budget.css"><script type="module" src="/budget.js"></script><script type="module" src="/sa-budget.js"></script>', {html:true}) } })
  if (route.kind === 'vic-gifts') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } })
  // A member reached inside the app gets the same sheet from app.js (vicGiftsStyles); the attribute keeps it to one link.
  if (route.kind === 'vic-gifts' || route.kind === 'subject' && route.dir === 'person') rewriter.on('head', { element(el) { el.append('<link rel="stylesheet" href="/vic-gifts.css" data-vic-gifts-style>',{html:true}) } })
  if (route.kind === 'state-bills') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/state-bills.css">',{html:true}) } })
  if (route.kind === 'government-finance') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/government-finance.css">',{html:true}) } })
  if (route.kind === 'tax-expenditures') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/tax-expenditures.css">',{html:true}) } })
  if (route.kind === 'act-invoices') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/act-invoices.css">',{html:true}) } })
  if (route.kind === 'state-contracts') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css">',{html:true}) } })
  if (route.kind === 'sa-grants') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/sa-grants.css">',{html:true}) } })
  if (route.kind === 'gov-advertising') rewriter.on('script[src]', { element(el) {
    if (/\/(app|spa-entry|spa-shell)\.js(?:\?|$)/.test(el.getAttribute('src') || '')) el.remove()
  } }).on('head', { element(el) { el.append('<link rel="stylesheet" href="/datatable.css"><link rel="stylesheet" href="/gov-advertising.css">',{html:true}) } })
  rewriter.on('main#main', { element(el) { el.setAttribute('data-server-rendered',''); el.setInnerContent(meta.prerender || '', { html: true }) } })
  const out = rewriter.transform(shell)
  const headers = new Headers(out.headers)
  headers.delete('etag') // the asset's tag describes the unrewritten file
  headers.delete('content-length')
  headers.set('content-type', 'text/html; charset=utf-8')
  headers.set('x-robots-tag', noindex ? 'noindex' : 'all')
  if (route.kind === 'hub' && route.hub === 'editions') {
    headers.set('cache-control', meta.status === 200 ? 'public, max-age=300, must-revalidate' : 'no-store')
    if (meta.status === 503) headers.set('retry-after','60')
  }
  if (route.kind === 'hub' && route.hub === 'vic-election') {
    headers.set('cache-control',meta.status === 200 ? VIC_ELECTION_CACHE : 'no-store')
    if (meta.status === 503) headers.set('retry-after','60')
  }
  if (meta.status === 200) {
    const etag = await htmlValidator([env.CF_VERSION_METADATA?.id ?? '', shell.headers.get('etag'), route.kind, noindex, image, imageAlt, meta])
    headers.set('etag', etag)
    const unchanged = notModified(request, etag, headers)
    if (unchanged) return unchanged
  }
  return new Response(request.method === 'HEAD' ? null : out.body, { status: meta.status, headers })
}

// --- share images --------------------------------------------------------------
//
// GET /og/<page path>.png[?q=...][&v=N] draws the card for that page: the path
// is run through the same route table and buildMeta() as the HTML head, so the
// picture and the page can never disagree. `?format=portrait` draws the same
// card at 1080x1350 for Instagram's feed and grid (the og:image meta stays
// landscape); the answer carries `x-opax-format: portrait` so the publisher can
// tell it from a landscape card. Rasterised in wasm (src/og-render.ts),
// so a MISS costs a few hundred milliseconds of CPU; the result is held in the
// edge cache for a day under CACHE_EPOCH and OG_VERSION (a portrait card also
// under PORTRAIT_VERSION, its own drawing's), and a limiter stands in
// front of the MISS path. Whatever cannot be drawn (unknown page, KB down, a
// render error) is answered with the static home card, never an error: a link
// preview with no picture is the one outcome to avoid.

const OG_CACHE_TTL = 86400

let ogFontsMemo: Promise<OgFont[]> | null = null
function loadOgFonts(env: Env): Promise<OgFont[]> {
  ogFontsMemo ??= Promise.all(
    OG_FONT_FILES.map(async (f) => {
      const res = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/fonts/og/${f.file}`))
      if (!res.ok) throw new Error(`font ${f.file} ${res.status}`)
      return { name: f.name, weight: f.weight, style: f.style, data: await res.arrayBuffer() }
    }),
  ).catch((err) => {
    ogFontsMemo = null
    throw err
  })
  return ogFontsMemo
}

function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** The card with its portrait read in: the JPEG twin under /photos/jpg/. */
async function resolveCard(spec: CardSpec, env: Env): Promise<OgCard> {
  const { portraitId, ...card } = spec
  let portrait: string | null = null
  if (portraitId && /^[\w-]+$/.test(portraitId)) {
    const res = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/photos/jpg/${portraitId}.jpg`)).catch(() => null)
    if (res?.ok) portrait = `data:image/jpeg;base64,${base64(new Uint8Array(await res.arrayBuffer()))}`
  }
  return { ...card, portrait, credit: portrait ? card.credit : null }
}

async function ogFallback(env: Env, request: Request): Promise<Response> {
  const res = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/og-default.png`))
  const out = new Response(request.method === 'HEAD' ? null : res.body, res)
  out.headers.set('cache-control', 'public, max-age=300')
  out.headers.set('x-opax-cache', 'BYPASS')
  return out
}

/** FNV-1a over a string, as eight hex digits: enough to tell one slide's text from another's. */
function shortHash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** A photograph from the approved catalogue (or a portrait twin) as a data: URI, or null. */
async function storyImage(env: Env, path: string | null): Promise<string | null> {
  if (!path) return null
  const res = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}${path}`)).catch(() => null)
  if (!res?.ok) return null
  return `data:image/jpeg;base64,${base64(new Uint8Array(await res.arrayBuffer()))}`
}

/**
 * One slide of the day's story: /og/story/<YYYY-MM-DD>/<n>.jpg, the JPEG
 * Instagram fetches for a carousel item. The edition is the stored one for the
 * date, or the one the cron would compose (previewPublication), so a slide can
 * be looked at before it posts. Cached per slide on a hash of its text, so a
 * preview that recomposes never serves yesterday's drawing. Photographs come
 * only from the approved catalogue (public/social/photos.json).
 */
async function serveStorySlide(url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const m = /^\/og\/story\/(\d{4}-\d{2}-\d{2})\/(\d{1,2})\.jpg$/.exec(url.pathname)
  if (!m) return new Response('Not found', { status: 404 })
  const [, date, nRaw] = m
  const n = Number(nRaw)
  if (!Number.isFinite(Date.parse(date + 'T12:00:00Z')) || new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date) return new Response('Not found', { status: 404 })
  if (!Number.isInteger(n) || n < 1 || n > 10) return new Response('Not found', { status: 404 })
  let post: Awaited<ReturnType<typeof previewPublication>> = null
  try { post = await previewPublication(env, date, name => personTopicsFor(name, env, ctx)) } catch (err) {
    console.error(JSON.stringify({ level: 'error', path: url.pathname, message: `story edition failed: ${String(err)}` }))
    return new Response('Slide unavailable', { status: 503 })
  }
  if (!post || !validStory(post.slides) || !post.slides[n - 1]) return new Response('Not found', { status: 404 })
  const slide = post.slides[n - 1]
  // The same slide is drawn at 4:5 for the feed and, with ?format=story, at 9:16 for a story frame.
  const format: StoryFormat = url.searchParams.get('format') === 'story' ? 'story' : 'feed'
  const cacheKey = cacheRequest('og', `story/${encodeURIComponent(env.CACHE_EPOCH)}/${OG_VERSION}/${STORY_SLIDES_VERSION}/${format}/${date}/${n}/${shortHash(JSON.stringify(slide))}`)
  if (!cacheBypass(request, url)) {
    const hit = await caches.default.match(cacheKey)
    if (hit) return withCacheStatus(request.method === 'HEAD' ? new Response(null, hit) : hit, 'HIT')
  }
  const limited = await rateLimited(env.OG_LIMITER, request)
  if (limited) return limited
  try {
    const wantsPhoto = slide.type === 'cover' || slide.type === 'picture'
    const catalogue = wantsPhoto && slide.photo ? await assetJson<PhotoCatalogue>(env, '/social/photos.json').catch(() => null) : null
    const photo = wantsPhoto ? photoFor(catalogue, slide.photo) : null
    const insetId = slide.type === 'cover' && slide.inset && /^[\w-]+$/.test(slide.inset) ? slide.inset : null
    const [photoUri, insetUri, fonts] = await Promise.all([
      storyImage(env, photo?.file ?? null),
      storyImage(env, insetId ? `/photos/jpg/${insetId}.jpg` : null),
      loadOgFonts(env),
    ])
    // No place-in-the-run counter: Instagram badges a carousel and a story with its own.
    const images = { photo: photoUri, credit: photoUri ? photo?.credit ?? null : null, inset: insetUri, insetCredit: insetUri && slide.type === 'cover' ? slide.insetCredit ?? null : null }
    const jpeg = await storyRender.renderStoryJpeg(slide, images, fonts, format)
    const res = new Response(jpeg, {
      headers: {
        'content-type': 'image/jpeg',
        'content-length': String(jpeg.byteLength),
        'x-opax-story': `${date}/${n}`,
        'x-opax-format': format === 'story' ? 'story' : 'portrait',
        'x-opax-subject': post.subject,
      },
    })
    cacheStore(ctx, cacheKey, res, OG_CACHE_TTL)
    return withCacheStatus(request.method === 'HEAD' ? new Response(null, res) : res, 'MISS')
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', path: url.pathname, message: `story render failed: ${String(err)}` }))
    return new Response('Slide unavailable', { status: 503 })
  }
}


const NAMED_CARD_ROUTES = new Set<SeoRoute['kind']>(['subject', 'grant-recipient', 'topic'])
async function cardRefused(route: SeoRoute | null, pageUrl: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<boolean> {
  // Check the election gate before replaying a card cached while publication was enabled.
  if (route?.kind === 'hub' && route.hub === 'vic-election' && !vicElectionEnabled(env.VIC_ELECTION_HUB_ENABLED)) return true
  // Likewise the reports' gate: a card drawn while they were published is never replayed.
  if ((route?.kind === 'report' || route?.kind === 'static' && route.page === 'reports') && !reportsEnabled(env.REPORTS_ENABLED)) return true
  if (!route || !NAMED_CARD_ROUTES.has(route.kind)) return false
  const meta = await buildRouteMeta(route, pageUrl, request, env, ctx).catch(() => null)
  return !meta || meta.status !== 200 || !meta.card || meta.noindex === true
}

async function serveOgImage(url: URL, request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  // The story slides live under /og/story/ and are reached through every
  // caller of this function (public GETs, the publisher's in-process preflight).
  if (url.pathname.startsWith('/og/story/')) return serveStorySlide(url, request, env, ctx)
  const m = /^\/og(\/[^?]*)\.(png|jpg)$/.exec(url.pathname)
  if (!m) return ogFallback(env, request)
  const jpeg = m[2] === 'jpg'
  const pagePath = m[1].replace(/\/+$/, '') || '/home'
  // `q` is never read: a question or search is never drawn on a card.
  const award = url.searchParams.get('award') ?? ''
  const cardQuery = CARD_QUERY.filter(k => url.searchParams.get(k)).map(k => [k, url.searchParams.get(k) as string] as [string, string])
  const record = url.searchParams.get('record')
  const cardSubject = record ?? url.searchParams.get('program') ?? url.searchParams.get('largest') ?? ''
  const format = ogFormat(url.searchParams.get('format'))
  const portrait = format === 'portrait'
  const variants = new URLSearchParams()
  for (const [k, v] of cardQuery) variants.set(k, v)
  // The portrait card carries its own drawing version, so redrawing it never moves a landscape card's key.
  if (portrait) { variants.set('format', format); variants.set('pv', PORTRAIT_VERSION) }
  const pageUrl = new URL(`${SITE_ORIGIN}${pagePath}`)
  for (const [k, v] of cardQuery) pageUrl.searchParams.set(k, v)
  let route: SeoRoute | null = null
  try { route = pagePath === '/home' ? null : matchSeoRoute(pageUrl) } catch { route = null }
  // The contract register has no generic card. Require the exact published
  // record before cache lookup and refresh its image if the disclosure changes.
  let spec: CardSpec | null = null
  if (record !== null) {
    if (!record || route?.kind !== 'state-contracts' || url.searchParams.getAll('record').length !== 1 ||
        CARD_QUERY.some(k => k !== 'record' && url.searchParams.has(k))) return new Response('No card available', {status:404})
    const meta = await buildRouteMeta(route, pageUrl, request, env, ctx).catch(() => null)
    if (!meta || meta.status >= 500) return new Response('Card unavailable', {status:503})
    if (meta.status !== 200 || !meta.card || meta.canonical !== pageUrl.href) return new Response('No card available', {status:404})
    spec = meta.card
    variants.set('disclosure', shortHash(JSON.stringify(spec)))
  }
  // Before the cache: a subject the page would not show gets no card, drawn or replayed.
  if (await cardRefused(route, pageUrl, request, env, ctx)) return jpeg ? new Response('No card available', { status: 404 }) : ogFallback(env, request)
  if (route?.kind === 'hub' && route.hub === 'vic-election') {
    const data = await readVicElection(<T>(path: string) => assetJson<T>(env,path)).catch(()=>null)
    if (!data) return jpeg ? new Response('Card unavailable', {status:503}) : ogFallback(env,request)
    // Ignore a supplied state: even an old image URL must use today's cache entry.
    const state = vicElectionState(data)
    variants.set('state',state)
    // Fetched dates have day precision; content changes during the count need their own key.
    if (state === 'results' || state === 'results_final') variants.set('results',await sha256Hex(JSON.stringify(data.current_results)))
  }
  const cacheKey = cacheRequest('og', `${encodeURIComponent(env.CACHE_EPOCH)}/sa-full-${saFullText(env.SA_HANSARD_FULL_TEXT)}/${OG_VERSION}/${m[2]}${pagePath}?${variants}`)
  if (!cacheBypass(request, url)) {
    const hit = await caches.default.match(cacheKey)
    if (hit) return withCacheStatus(request.method === 'HEAD' ? new Response(null, hit) : hit, 'HIT')
  }
  const limited = await rateLimited(env.OG_LIMITER, request)
  if (limited) return limited

  try {
    if (pagePath === '/home') {
      spec = homeCard()
    } else if (!spec && route) {
      const meta = await buildMeta(route, pageUrl, request, env, ctx)
      if (meta.status !== 404) spec = meta.card ?? null
    }
    if (!spec) return jpeg ? new Response('No card available', { status: 404 }) : ogFallback(env, request)
    const [card, fonts] = await Promise.all([resolveCard(spec, env), loadOgFonts(env)])
    const png = await (jpeg ? renderOgJpeg(card, fonts, format) : renderOgPng(card, fonts, format))
    const res = new Response(png, {
      headers: {
        'content-type': jpeg ? 'image/jpeg' : 'image/png',
        'content-length': String(png.byteLength),
        'x-opax-og': pagePath,
        ...(award ? { 'x-opax-award': award } : {}),
        ...(cardSubject ? { 'x-opax-card': cardSubject } : {}),
        ...(portrait ? { 'x-opax-format': format } : {}),
      },
    })
    cacheStore(ctx, cacheKey, res, OG_CACHE_TTL)
    return withCacheStatus(request.method === 'HEAD' ? new Response(null, res) : res, 'MISS')
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', path: url.pathname, message: `og render failed: ${String(err)}` }))
    return jpeg ? new Response('Card unavailable', { status: 503 }) : ogFallback(env, request)
  }
}

function robotsTxt(): Response {
  const body = ['User-agent: *', 'Allow: /', 'Disallow: /api/', '', `Sitemap: ${SITE_ORIGIN}/sitemap.xml`, ''].join('\n')
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' } })
}

/** Generated from the published exports by build:crawl; each child is bounded. */
async function sitemapXml(env: Env, path = '/sitemap.xml'): Promise<Response> {
  if (path !== '/sitemap.xml' && !/^\/sitemaps\/[a-z-]+-[1-9]\d*\.xml$/.test(path)) return new Response('Not found', { status: 404, headers: { 'x-robots-tag': 'noindex' } })
  const enabled = vicElectionEnabled(env.VIC_ELECTION_HUB_ENABLED)
  const headers = {'content-type':'application/xml; charset=utf-8','cache-control':'public, max-age=3600'}
  if (path.startsWith('/sitemaps/vic-election-')) {
    if (!enabled || path !== VIC_ELECTION_SITEMAP) return new Response('Not found',{status:404,headers:{'x-robots-tag':'noindex'}})
    const data = await assetJson<VicElection>(env,VIC_ELECTION_ASSET)
    const rows = vicElectionDiscovery(data,true)['vic-election']
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.map(p=>`<url><loc>${SITE_ORIGIN}${escHtml(p.path)}</loc><lastmod>${escHtml(p.lastmod)}</lastmod></url>`).join('')}</urlset>`,{headers})
  }
  const asset = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/crawl${path}`))
  if (!asset.ok) return new Response('Sitemap unavailable', { status: 503, headers: { 'cache-control': 'no-store' } })
  if (enabled && path === '/sitemap.xml') {
    const data = await assetJson<VicElection>(env,VIC_ELECTION_ASSET)
    const body = (await asset.text()).replace('</sitemapindex>',`<sitemap><loc>${SITE_ORIGIN}${VIC_ELECTION_SITEMAP}</loc><lastmod>${escHtml(data.updated)}</lastmod></sitemap></sitemapindex>`)
    return new Response(body,{headers})
  }
  return new Response(asset.body, { headers })
}

async function llmsTxt(env: Env): Promise<Response> {
  const asset = await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/crawl/llms.txt`))
  if (!asset.ok) return new Response('Site guide unavailable', { status: 503, headers: { 'cache-control': 'no-store' } })
  const policy = saFullText(env.SA_HANSARD_FULL_TEXT) ? '' : `\nSouth Australian Hansard: ${SA_EXCERPT_LABEL} /api/resource and MCP read_record provide at most 120 words per record, with its official source_url. Machine summaries are OPAX text.\n`
  return new Response((await asset.text()) + policy + (vicElectionEnabled(env.VIC_ELECTION_HUB_ENABLED) ? '\n' + vicElectionLlms : ''), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}

// Router-level hardening
//
// Everything below is a wrapper around the route table: response headers, and
// the shape checks that keep untrusted input out of the upstream KB call. The
// handlers themselves are untouched, so this stays mergeable alongside the
// per-route caching and SEO work.
// ---------------------------------------------------------------------------

/**
 * Sent on every response this Worker produces. public/_headers carries the
 * same set for responses the asset server produces on its own — which, while
 * run_worker_first is scoped to /api/*, is every non-API request. The two
 * lists must stay in step; docs/HARDENING.md explains each line.
 */
const BASE_SECURITY_HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
}

// Derived from what the app actually loads (see docs/HARDENING.md for the
// inventory). No 'unsafe-inline' and no 'unsafe-eval' for scripts: index.html
// carries only <script src> tags, and nothing in the bundle eval()s. Styles
// need 'unsafe-inline' because every module injects its own <style> element
// and app.js sets style="" attributes on chart and bar dimensions — neither is a
// script-execution vector. Fonts are self-hosted, so no third-party origin.
//
// The googletagmanager/google-analytics origins are for Tag Manager container
// GTM-PNDM87LW, loaded by the same-origin /gtm.js. They are enumerated, not
// wildcarded to "anything Google": a tag added later through the Tag Manager
// UI that reaches a host not listed here WILL be silently blocked, and the fix
// is to add that host — never to loosen script-src. docs/HARDENING.md explains
// why that trade is the right way round.
const GTM = 'https://www.googletagmanager.com'
const GA = 'https://*.google-analytics.com https://*.analytics.google.com'
// The Senate's own videos play in YouTube's privacy-enhanced player, framed only after a press
// (public/video-card.js). The one host, not youtube.com or any wildcard.
const YOUTUBE_EMBED = 'https://www.youtube-nocookie.com'
// Cloudflare Turnstile, loaded only when an Ask needs a check (public/app.js): its script and its frame, nothing else.
const TURNSTILE = 'https://challenges.cloudflare.com'
const CSP_PAGE = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' ${GTM} ${TURNSTILE}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: https://i.ytimg.com https://tile.openstreetmap.org ${GTM} ${GA}`, // data: for the stylesheet's inline SVG glyphs (a select's chevron); images, never script
  "font-src 'self'",
  `connect-src 'self' wss://opax.com.au wss://staging.opax.com.au ${GTM} ${GA}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  `frame-src ${GTM} ${YOUTUBE_EMBED} ${TURNSTILE}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

// A JSON or SSE body is never a document, so it needs to load nothing at all.
const CSP_API = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
// The unsubscribe endpoint is a script-free HTML form, including when signed out.
const CSP_UNSUBSCRIBE = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

// Statuses whose Response must be constructed with a null body.
const NULL_BODY_STATUS = new Set([101, 204, 205, 304])

// Routes with nothing cacheable in them: an answer to one question, or one
// query's result set. Every other /api route is the caching work's to own, so
// its Cache-Control is left exactly as the handler returned it — and even here
// a handler that sets its own (the SSE stream does) wins.
const NO_STORE_PATHS = new Set(['/api/search-summary', '/api/journey-story', '/api/ask', '/api/ask-agentic', '/api/followups', '/api/search', '/api/search-all', '/api/suggest'])

function withSecurityHeaders(res: Response, url: URL): Response {
  res = withAppBanner(res, url)
  const isApi = url.pathname.startsWith('/api/')
  // Responses from the ASSETS binding are immutable; re-wrap to edit headers.
  // res.body is passed through unread, so SSE keeps streaming.
  const out = new Response(NULL_BODY_STATUS.has(res.status) ? null : res.body, { status: res.status, statusText: res.statusText, headers: res.headers, ...(res.webSocket ? { webSocket: res.webSocket } : {}) })
  for (const [k, v] of Object.entries(BASE_SECURITY_HEADERS)) out.headers.set(k, v)
  const isUnsubscribePage = url.pathname === '/api/community/email/unsubscribe' && res.headers.get('content-type')?.startsWith('text/html')
  // The consent page is script-free and names its own form target (community-oauth.ts); every other sign-in address is data.
  const isOauth = url.pathname.startsWith('/oauth/') || url.pathname.startsWith('/.well-known/oauth-')
  const ownCsp = url.pathname === '/oauth/authorize' ? res.headers.get('content-security-policy') : null
  const isMcpData = (url.pathname === '/mcp' && !res.headers.get('content-type')?.startsWith('text/html')) || url.pathname === '/mcp/member'
  out.headers.set('content-security-policy', isUnsubscribePage ? CSP_UNSUBSCRIBE : ownCsp ? ownCsp : isApi || isOauth || isMcpData ? CSP_API : CSP_PAGE)
  if (url.pathname.startsWith('/api/community/') || url.pathname.startsWith('/api/voice/') || isMcpData || url.pathname.startsWith('/oauth/')) { out.headers.set('cache-control', 'no-store'); out.headers.set('referrer-policy', ownCsp ? 'same-origin' : 'no-referrer') }
  if (url.pathname === '/community' || url.pathname === '/community.html') out.headers.set('referrer-policy', 'no-referrer')
  if (NO_STORE_PATHS.has(url.pathname) && !out.headers.has('cache-control')) {
    out.headers.set('cache-control', 'no-store')
  }
  return out
}

// --- request validation ------------------------------------------------------

const MAX_BODY_BYTES = 16 * 1024
const FOLLOWUPS_MAX_BODY_BYTES = 64 * 1024
const MAX_QUESTION_CHARS = 2000
const MAX_SPEAKER_CHARS = 120
const MAX_PARTY_CHARS = 64
// A sanity window, deliberately wider than the corpus (1993-) so extending it
// backwards never needs a Worker change. filterExpression still requires \d{4}.
const MIN_YEAR = 1900
const MAX_YEAR = 2100

const KINDS = new Set(['speech', 'legal', 'division', 'bill', 'bill_text', 'press_release', 'grant_invitation', 'grant_award', 'election_baseline', 'parliamentary_profile', 'research_report', 'all'])
const STATES = new Set(['federal', 'nsw', 'vic', 'sa', 'qld', 'act'])
const MODES = new Set(['hybrid', 'semantic', 'keyword'])
// Party labels are the KB's own facet values (served by /api/parties) and grow
// with the corpus, so this is a shape check rather than a value enum: it keeps
// anything that is not a plausible party name out of the filter expression
// without breaking the encyclopedia the day a new party is indexed.
const NAME_RE = /^[\p{L}\p{N} .,'’&()\/-]+$/u

const FILTER_KEYS = ['kind', 'speaker', 'party', 'state', 'topic', 'from', 'to', 'chamber', 'since', 'until', 'venue'] as const

/** Allow-list every filter value. Returns a client-safe message, or null. */
function validateFilters(get: (key: string) => unknown): string | null {
  for (const key of FILTER_KEYS) {
    const raw = get(key)
    if (raw === undefined || raw === null) continue
    if (typeof raw !== 'string') return `${key} must be a string`
    const v = raw.trim()
    if (!v) continue
    switch (key) {
      case 'chamber':
        if (!['representatives', 'senate', 'nsw_la', 'nsw_lc', 'vic_la', 'vic_lc', 'sa_ha', 'sa_lc', 'qld_la', 'act_la', 'senate_committee', 'joint_committee', 'house_committee'].includes(v)) return 'unknown chamber'
        break
      case 'venue':
        if (!['chamber', 'committee', 'all'].includes(v)) return 'unknown venue'
        break
      case 'since':
      case 'until':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) return `${key} must be a valid ISO date`
        if (Number(v.slice(0, 4)) < MIN_YEAR || Number(v.slice(0, 4)) > MAX_YEAR) return `${key} is out of range`
        break
      case 'kind':
        if (!KINDS.has(v)) return 'unknown kind'
        break
      case 'state':
        if (!STATES.has(v)) return 'unknown state'
        break
      case 'topic':
        if (!TOPIC_SLUGS.has(v)) return 'unknown topic'
        break
      case 'party':
        if (v.length > MAX_PARTY_CHARS || !NAME_RE.test(v)) return 'bad party'
        break
      case 'speaker':
        if (v.length > MAX_SPEAKER_CHARS || !NAME_RE.test(v)) return 'bad speaker'
        break
      case 'from':
      case 'to': {
        if (!/^\d{4}$/.test(v)) return `${key} must be a four-digit year`
        const year = Number(v)
        if (year < MIN_YEAR || year > MAX_YEAR) return `${key} is out of range`
        break
      }
    }
  }
  return null
}

function validateSearchQuery(url: URL): Response | null {
  const q = url.searchParams.get('q')?.trim() ?? ''
  if (!q) return json({ error: 'q is required' }, 400)
  if (q.length > MAX_QUESTION_CHARS) {
    return json({ error: `q must be ${MAX_QUESTION_CHARS} characters or fewer` }, 400)
  }
  const mode = url.searchParams.get('mode')
  if (mode && !MODES.has(mode)) return json({ error: 'unknown mode' }, 400)
  // Paging: whole positive numbers only. `page` is clamped to the last page
  // rather than rejected, so a stale &page=9 link still lands somewhere real.
  for (const k of ['page', 'per', 'top_k']) {
    const raw = url.searchParams.get(k)
    if (raw === null) continue
    if (!/^\d{1,4}$/.test(raw) || Number(raw) < 1) return json({ error: `${k} must be a whole number` }, 400)
  }
  const sort = url.searchParams.get('sort')
  if (sort && !SEARCH_SORTS.has(sort)) return json({ error: 'unknown sort' }, 400)
  const err = validateFilters((k) => url.searchParams.get(k))
  return err ? json({ error: err }, 400) : null
}

/**
 * Read a POST body under a hard cap, insist it is JSON, and hand back both the
 * parsed object (for validation here) and the raw text (to rebuild the request
 * the handler will re-parse). Buffering is the point: it is what bounds the
 * body, and 16 KB is an order of magnitude more than the biggest legitimate
 * ask — a 2,000-char question plus 24 turns of clipped context.
 */
async function readJsonBody(
  request: Request,
  maxBytes = MAX_BODY_BYTES,
): Promise<{ text: string; value: Record<string, unknown> } | Response> {
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') {
    return json({ error: 'expected content-type: application/json' }, 415)
  }
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    return json({ error: 'request body too large' }, 413)
  }
  const raw = await request.arrayBuffer()
  if (raw.byteLength > maxBytes) return json({ error: 'request body too large' }, 413)
  const text = new TextDecoder().decode(raw)
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return json({ error: 'body is not valid JSON' }, 400)
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return json({ error: 'body must be a JSON object' }, 400)
  }
  return { text, value: value as Record<string, unknown> }
}

/** Rebuild a consumed POST so the handler can call request.json() as before. */
const replayPost = (request: Request, body: string) =>
  new Request(request.url, { method: 'POST', headers: request.headers, body, signal: request.signal })

// ---------------------------------------------------------------------------

/** All tool fetches, including response-body reads, carry the request budget signal. */
function agenticToolDeps(env: Env, signal?: AbortSignal, ctx?: ExecutionContext): ToolDeps {
  return {
    origin: SITE_ORIGIN, signal,
    withSignal: signal => agenticToolDeps(env, signal, ctx),
    kb: async (path, body) => {
      signal?.throwIfAborted()
      // Repeated searches and counts within the hour come from the edge cache; operator evals always read the KB.
      const data = await cachedKbLookup(path, body, env.RESEARCH_EVAL ? undefined : env.CACHE_EPOCH, async () => {
        // A dropped connection ("Network connection lost") on a read-only lookup is retried once; HTTP errors are not.
        const read = () => kbFetch(env, path, { ...(body === undefined ? {} : { body }), signal })
        const res = await read().catch(error => { if (signal?.aborted || !['/find', '/catalog', '/search'].includes(path)) throw error; return read() })
        if (!res.ok) throw new Error('record lookup unavailable')
        return await res.json() as Record<string, unknown>
      }, ctx ? work => ctx.waitUntil(work) : undefined)
      signal?.throwIfAborted(); return data
    },
    asset: async path => {
      signal?.throwIfAborted()
      const res = await env.ASSETS.fetch(new Request(new URL(path, SITE_ORIGIN), { signal }))
      if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null
      const data = await res.json(); signal?.throwIfAborted(); return data
    },
  }
}
function answerOptions(env: Env, ctx: ExecutionContext): import('./research-loop').ResearchOptions {
  return {
    model: openRouterModel(env),
    steps: env.RESEARCH_LOOP_STEPS, wallMs: researchLimits({ wallMs: env.RESEARCH_LOOP_MS }).wallMs, tokens: env.RESEARCH_LOOP_TOKENS,
    modelBudgetSpent: () => modelBudgetSpent(env),
    dailyBudget: env.RESEARCH_EVAL ? unmeteredResearchBudget : combinedDailyBudget(researchDailyBudget(env.COMMUNITY_DB, env.RESEARCH_LOOP_DAILY_USD), askDailyBudget(env.COMMUNITY_DB, env.ASK_DAILY_USD)),
    cleanup: work => ctx.waitUntil(work),
    ...(env.RESEARCH_EVAL ? { onUsage: stats => captureLoopUsage(env.RESEARCH_EVAL!, stats) } : {}),
    inputPrice: Number(env.AGENTIC_INPUT_USD_PER_MILLION) || undefined, outputPrice: Number(env.AGENTIC_OUTPUT_USD_PER_MILLION) || undefined,
  }
}
function agenticDeps(env: Env, ctx: ExecutionContext, signal?: AbortSignal, input: Record<string, unknown> = {}): AgenticDeps {
  return {
    modelPrices: { input: Number(env.AGENTIC_INPUT_USD_PER_MILLION) > 0 ? Number(env.AGENTIC_INPUT_USD_PER_MILLION) : 1, output: Number(env.AGENTIC_OUTPUT_USD_PER_MILLION) > 0 ? Number(env.AGENTIC_OUTPUT_USD_PER_MILLION) : 3 },
    ...agenticToolDeps(env, signal, ctx),
    ...(env.RESEARCH_SHADOW ? { researchShadow: true } : {}),
    plannerTrail: true,
    ...(env.RESEARCH_LOOP === 'route' ? {
      research: createResearch({
        ...answerOptions(env, ctx),
        input,
        overview: async (person, signal) => {
          const pack = await personOverviewPack({ ...input, question: `What has ${person} focused on in parliament?`, speaker: person }, env, ctx, signal)
          return { tool: 'person_overview', ok: true, data: { rows: pack.records.records }, cite: pack.records.records.map(r => ({ kind: 'record' as const, label: r.snippet, url: new URL(r.href || '/doc/' + r.slug, SITE_ORIGIN).href })), notes: [pack.records.coverage] }
        },
        conversation: saConversationInput(input, env.SA_HANSARD_FULL_TEXT).context,
        positionQuery: isPositionBody(buildAskBody(input)) ? String(buildAskBody(input).query || input.question || '') : undefined,
        searchBody: (query, limit, context, filters) => {
          // A party scope is the model's search argument (one side of a comparison at a time), not an implicit filter.
          const scoped = { ...input, ...(context.constraints?.actUnfiltered && input.state === 'act' ? { state: undefined } : {}), ...(context.constraints?.jurisdiction ? { state: context.constraints.jurisdiction } : {}), ...(context.constraints?.chamber ? { chamber: context.constraints.chamber } : {}),
            ...(filters.speaker ? { speaker: filters.speaker } : context.named.people.length === 1 ? { speaker: context.named.people[0] } : {}),
            ...(context.period.since ? { since: context.period.since } : {}), ...(context.period.until ? { until: context.period.until } : {}),
          }
          const expression = filterExpression(scoped) as { field: unknown }
          const party = filters.party?.length ? filters.party.length === 1 ? { prop: 'label', labelset: 'party', label: filters.party[0] } : { or: filters.party.map(label => ({ prop: 'label', labelset: 'party', label })) } : null
          return { query, top_k: limit, features: ['keyword', 'semantic'], reranker: 'predict', show: ['basic', 'origin', 'extra'], filter_expression: party ? { field: { and: [expression.field, party] } } : expression }
        },
        evidenceText: (record, text) => saEvidenceText(record, text, env.SA_HANSARD_FULL_TEXT, String(input.question ?? '')),
        readRecord: async (slug, signal) => {
          const url = new URL('/api/resource/' + encodeURIComponent(slug), SITE_ORIGIN)
          const response = await apiResource(new Request(url, { signal }), url, slug, env, ctx)
          if (!response.ok) throw new Error('original record unavailable')
          const record = await response.json() as Record<string, unknown>; signal.throwIfAborted(); return record
        },
      }),
      onResearchFailure: error => recordResearchFailure(String(input.question ?? ''), error),
      onResearchAnswer: tally => recordResearchAnswer(String(input.question ?? ''), tally),
    } : {}),
    toolEnv: { ASSETS: env.ASSETS, TABLE_DB: env.TABLE_DB, MEDIA: env.MEDIA, COMMUNITY_ORIGIN: env.COMMUNITY_ORIGIN },
    generate: async (query, prompt, maxTokens, signal) => {
      const res = await kbFetch(env, '/ask', {
        body: { query, top_k: 1, reranker: 'noop', generative_model: env.ASK_MODEL || 'openai-compatible', max_tokens: maxTokens, prompt },
        headers: { 'x-synchronous': 'true', 'x-show-consumption': 'true' }, signal,
      })
      if (!res.ok) throw new Error('generation unavailable')
      const out = await res.json() as { answer?: string; metadata?: { tokens?: { input?: number; output?: number } } }
      signal.throwIfAborted()
      const t = out.metadata?.tokens
      const tokens = t ? { input: Number(t.input) || 0, output: Number(t.output) || 0 } : undefined
      const inputPrice = Number(env.AGENTIC_INPUT_USD_PER_MILLION), outputPrice = Number(env.AGENTIC_OUTPUT_USD_PER_MILLION)
      const costUsd = tokens && Number.isFinite(inputPrice) && inputPrice >= 0 && Number.isFinite(outputPrice) && outputPrice >= 0
        ? (tokens.input * inputPrice + tokens.output * outputPrice) / 1e6 : undefined
      return { text: out.answer ?? '', tokens, costUsd }
    },
  }
}
function agenticPeriod(input: Record<string, unknown>, enforceQuestion = false) {
  const literal = inferPeriod(String(input.question))
  // An explicit year/range in the question cannot be replaced by an older UI filter.
  if (enforceQuestion && literal.kind === 'window') return literal
  const current = inferPeriod(String(input.question), input.period)
  const previous = Array.isArray(input.context) ? [...input.context].reverse().find(t => ['question', 'user'].includes(String(t.author)) && typeof t.text === 'string')?.text : undefined
  const inferred = current.kind === 'all' && previous && /^(?:and|what about|how about)|\b(?:he|she|they|their|that|those|it)\b/i.test(String(input.question)) ? inferPeriod(previous, input.period) : current
  if (enforceQuestion && (input.since || input.until)) return { kind: 'window' as const, ...(input.since ? { since: String(input.since) } : {}), ...(input.until ? { until: String(input.until) } : {}), label: `Records${input.since ? ` from ${input.since}` : ''}${input.until ? ` to ${input.until}` : ''}.` }
  if (!input.from && !input.to) return inferred
  const since = input.from ? `${input.from}-01-01` : undefined, until = input.to ? `${input.to}-12-31` : undefined
  return { kind: 'window' as const, since, until, label: `Counting speeches${since ? ` from ${since}` : ''}${until ? ` to ${until}` : ' onwards'}.` }
}
function agenticFilters(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(['speaker', 'party', 'state', 'chamber', 'topic'].filter(k => typeof input[k] === 'string' && input[k]).map(k => [k, input[k]]))
}
function monitorAgentic(env: Env, ctx: ExecutionContext, question: string, run: AgenticPayload) {
  if (env.RESEARCH_EVAL) return
  ctx.waitUntil(recordAgenticRun(env.COMMUNITY_DB, question, run).catch(() => {
    // Fixed message only: upstream errors can contain private query strings.
    console.warn('Ask monitoring write unavailable')
  }))
}
async function executeAgentic(input: Record<string, unknown>, env: Env, ctx: ExecutionContext, progress?: Progress, signal?: AbortSignal, budgetMs = AGENTIC_BUDGET_MS, namedScope?: NamedScope, onRun?: (run: AgenticPayload) => void) {
  const question = String(input.question).trim()
  const started = Date.now(), period = agenticPeriod(input, env.RESEARCH_LOOP === 'route')
  let run: AgenticPayload
  let failure: ResearchError | undefined
  const deps = agenticDeps(env, ctx, signal, input), report = deps.onResearchFailure
  if (report) deps.onResearchFailure = async error => { failure = error; await report(error) }
  try {
    // Covers the whole path, including an SSE writer or provider that stalls.
    run = await bounded(signal => runAgentic(question, { ...deps, signal, ...deps.withSignal?.(signal) }, progress, budgetMs, period, agenticFilters(input), namedScope, typeof input.kind === 'string' ? input.kind : undefined), budgetMs, signal)
  } catch (error) {
    if (env.RESEARCH_LOOP === 'route' && !failure) {
      failure = new ResearchError(signal?.aborted ? 'aborted' : error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'error')
      await report?.(failure)
    }
    run = { answered: false, reason: 'declined', answer: '', answer_source: 'none', shape: classifyAgentic(question).shape, period,
      facts: [], notes: [], steps: [], events: [], tokens: { input: 0, output: 0 }, cost_usd: null,
      over_budget: Date.now() - started >= budgetMs,
      timings: { plan_ms: 0, tools_ms: 0, compose_ms: 0, total_ms: Date.now() - started }, version: 'unavailable',
      ...(failure ? { research_failure: failure.reason, research: { mode: 'planner', rounds: failure.stats.rounds, trail: [], sources: [], failure: failure.reason, turns: failure.stats.turns } } : {}) }
  }
  monitorAgentic(env, ctx, question, run)
  onRun?.(run)
  return run
}
/** Same classifier/tool path as readers; bearer-only, mode-gated and always local on staging. */
async function apiAgenticGold(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!await operatorAuthorized(request, env)) return json({ error: 'operator secret required' }, 401)
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
  if (!['route', 'shadow'].includes(String(env.AGENTIC_ASK_MODE))) return json({ error: 'Ask routing is off.' }, 409)
  const body = await readJsonBody(request)
  if (body instanceof Response) return body
  const input = body.value, q = input.question
  if (typeof q !== 'string' || !q.trim() || q.length > MAX_QUESTION_CHARS) return json({ error: 'question is required' }, 400)
  const money=await federalPartyMoneyAnswer(input as AskInput,env.ASSETS)
  if(money&&env.RESEARCH_LOOP!=='route')return federalPartyMoneyResponse(money,request)
  if (classifyAgentic(q).route !== 'agentic') return json({ error: 'question is outside the route classifier' }, 409)
  const bad = validateFilters(k => input[k]); if (bad) return json({ error: bad }, 400)
  const limited = await rateLimited(env.ASK_LIMITER, request); if (limited) return limited
  const run = await executeAgentic(input, env, ctx, undefined, request.signal)
  return json(withMachineNotice(withTranscriptNote(linkAskSources(agenticAskPayload(run, q), run.source_links, SITE_ORIGIN))))
}
/** Requests whose answers apiAsk must not store in the shared cache: fallbacks run within a shortened caller budget. */
const UNSHARED_ASK_REQUESTS = new WeakSet<Request>()
/** `caller` is an internal caller's deadline (voice's ask_opax in this Worker); otherwise only the staging hop's
 * budget header with ASK_INTERNAL_SECRET sets one, counted from now. A public budget header is ignored. */
async function apiAskReply(request: Request, url: URL, env: Env, ctx: ExecutionContext, caller?: AskCaller): Promise<Response> {
  // The one way out for every Ask reply (readers, the app and voice's ask_opax): the transcript line goes on here.
  return transcriptNoteResponse(await apiAskRouted(request, url, env, ctx, caller)).then(machineNoticeResponse) // and the error notice, as `machine_notice` (machine-notice.ts)
}
async function apiAskRouted(request: Request, url: URL, env: Env, ctx: ExecutionContext, caller?: AskCaller): Promise<Response> {
  // When the request arrived. The whole-request wall (ASK_TOTAL_WALL_MS) counts from here: the reader's wait includes
  // the Ask guard's human check, the body read and the identity lookup that run before research starts.
  const arrived = Date.now()
  caller ??= await trustedCaller(request, env.ASK_INTERNAL_SECRET)
  const override = request.headers.get('x-opax-research')
  const usage = (override === 'loop' || override === 'old') && await operatorAuthorized(request, env) ? researchEvalState() : undefined
  // Operator evals may also pick a model from RESEARCH_LOOP_MODEL_ALLOW and a provider sort for this request only.
  const modelOverride = usage ? researchModelOverride(request.headers.get('x-opax-research-model'), request.headers.get('x-opax-research-provider'), env.RESEARCH_LOOP_MODEL_ALLOW) : {}
  const selected = usage ? { ...env, ...modelOverride, RESEARCH_LOOP: override === 'loop' ? 'route' as const : 'off' as const, RESEARCH_EVAL: usage } : env
  // A reader's question passes the Ask guard (src/ask-guard.ts). In-Worker callers (voice's ask_opax, the staging hop)
  // and operator evals are not readers; their model calls still draw on the day's total through kbFetch.
  let pass: string | undefined
  if (!caller && !usage && askGuardOn(env)) {
    const guard = await askGuard(request, env, 'ask')
    if (guard.refused) return guard.refused
    pass = guard.pass
  }
  const passed = (response: Response) => { if (!pass) return response; const out = new Response(response.body, response); out.headers.set(ASK_PASS_HEADER, pass); return out }
  let answerQuestion='',routedInput:Record<string,unknown>|undefined
  const serve = async () => {
    const body = await readJsonBody(request)
    if (body instanceof Response) return body
    const question = body.value.question
    if (typeof question !== 'string' || !question.trim()) return json({ error: 'question is required' }, 400)
    if (question.length > MAX_QUESTION_CHARS) return json({ error: `question must be ${MAX_QUESTION_CHARS} characters or fewer` }, 400)
    answerQuestion=question;routedInput=body.value
    const bad = validateFilters(k => body.value[k])
    if (bad) return json({ error: bad }, 400)
    // A hearing is a hard boundary, including for questions that normally use
    // identity, money, cached answers or the wider research loop. Never fall through.
    if ('hearing' in body.value) {
      const limited = await rateLimited(selected.ASK_LIMITER, request)
      if (limited) return limited
      const record = await readHearing(<T>(path: string) => assetJson<T>(selected,path), body.value.hearing)
      if (!record) return json({ error: 'This hearing transcript is unavailable.' }, 404)
      return json(await askHearing(record.hearing, record.turns, question.trim(), answerOptions(selected, ctx), request.signal))
    }
    const identity = await identityAnswer(body.value as AskInput, agenticToolDeps(selected, request.signal, ctx))
    if (identity) return identityResponse(identity, request)
    const money=await federalPartyMoneyAnswer(body.value as AskInput,selected.ASSETS)
    if(money&&selected.RESEARCH_LOOP!=='route')return federalPartyMoneyResponse(money,request)
    return apiAskRoutedCore(replayPost(request, body.text), url, body.value, selected, ctx, undefined, caller, arrived)
  }
  const served=passed(await serve())
  if (served.headers.has('x-opax-identity-route')) return usage ? withResearchEval(served, () => ({ ...researchEvalUsage(usage), model: 'deterministic-identity' })) : served
  if(served.headers.has('x-opax-money-route'))return usage?withResearchEval(served,()=>({...researchEvalUsage(usage),model:'deterministic-receipts'})):served
  answerQuestion=String(routedInput?.question??answerQuestion)
  const response = await withAnswerLanguage(served,selected.RESEARCH_LOOP==='route'?answerQuestion:undefined,typeof routedInput?.asked_as==='string'?routedInput.asked_as:undefined)
  // Operator evals also see which model and routing the loop used.
  return usage ? withResearchEval(response, () => ({ ...researchEvalUsage(usage), model: researchModelKey(selected.RESEARCH_LOOP_MODEL_ID, selected.RESEARCH_LOOP_PROVIDER, selected.RESEARCH_LOOP_REASONING) })) : response
}
async function apiAskRoutedCore(request: Request, url: URL, input: Record<string, unknown>, env: Env, ctx: ExecutionContext, onRun?: (run: AgenticPayload) => void, caller?: AskCaller, arrived = Date.now()): Promise<Response> {
  const started = Date.now()
  let question = String(input.question).trim()
  let quotaTaken = false
  const unshared = (r: Request) => { if (shortenedCaller(caller)) UNSHARED_ASK_REQUESTS.add(r); return r }
  const fallback = () => apiAsk(unshared(request.clone()), env, ctx, undefined, undefined, quotaTaken)
  const loopRoute = env.RESEARCH_LOOP === 'route'
  if (env.RESEARCH_LOOP === 'shadow') {
    const shadowClient = new AbortController()
    const disconnect = () => shadowClient.abort(request.signal.reason)
    request.signal.addEventListener('abort', disconnect, { once: true })
    if (request.signal.aborted) disconnect()
    let planner: AgenticPayload | undefined
    let readerQuota = false
    const limiter = env.ASK_LIMITER
    const servedEnv = { ...env, RESEARCH_LOOP: 'off' as const, ...(limiter ? { ASK_LIMITER: {
      limit: async (options: Parameters<RateLimit['limit']>[0]) => {
        const result = await limiter.limit(options)
        readerQuota ||= result.success
        return result
      },
    } } : {}) }
    const response = await apiAskRoutedCore(request, url, input, servedEnv, ctx, run => { planner = run }, caller, arrived)
    const rate = env.RESEARCH_LOOP_SHADOW_RATE === undefined ? 0.2 : Number(env.RESEARCH_LOOP_SHADOW_RATE)
    const sampled = response.ok && response.headers.get('x-opax-cache') !== 'HIT' && readerQuota && Number.isFinite(rate) && rate > 0 && Math.random() < Math.min(1, rate)
    if (sampled) {
      const copy = response.clone()
      ctx.waitUntil((async () => {
        const shadow = new AskDeadline(28_000, shadowClient.signal)
        try {
          const prices = researchPrices(env.AGENTIC_INPUT_USD_PER_MILLION, env.AGENTIC_OUTPUT_USD_PER_MILLION)
          // A shadow run can spend at most the per-question cap, whatever its token ceiling would price to.
          const admission = Math.min(ASK_MAX_MODEL_USD, researchReservationUsd(researchLimits({ tokens: env.RESEARCH_LOOP_TOKENS }).tokens, prices.input, prices.output))
          try {
            if (!await shadow.run(() => researchDailyBudget(env.COMMUNITY_DB, env.RESEARCH_LOOP_DAILY_USD).available(admission))) {
              await recordResearchFailure(question, new ResearchError('daily_budget')); return
            }
          } catch { await recordResearchFailure(question, new ResearchError('daily_budget_unavailable')); return }
          const [loop, served] = await Promise.all([
            executeAgentic(input, { ...env, RESEARCH_LOOP: 'route', RESEARCH_SHADOW: true }, ctx, undefined, shadow.signal, shadow.remaining),
            shadow.run(async () => {
              const text = await copy.text()
              if (!(copy.headers.get('content-type') ?? '').includes('text/event-stream')) return JSON.parse(text) as Record<string, unknown>
              const frame = text.split(/\r?\n\r?\n/).find(frame => /^event: done$/m.test(frame))
              return frame ? JSON.parse(frame.split(/\r?\n/).find(line => line.startsWith('data: '))!.slice(6)) as Record<string, unknown> : {}
            }),
          ])
          await recordResearchComparison(question, planner, served, loop)
        } catch { console.warn('Research shadow unavailable') }
        finally { shadow.cancel(); request.signal.removeEventListener('abort', disconnect) }
      })())
    } else request.signal.removeEventListener('abort', disconnect)
    if (!response.body) return response
    const reader = response.body.getReader()
    return new Response(new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { value, done } = await reader.read()
        if (done) { reader.releaseLock(); controller.close() }
        else controller.enqueue(value!)
      },
      async cancel(reason) { shadowClient.abort(reason); await reader.cancel(reason); reader.releaseLock() },
    }), response)
  }
  const mode = loopRoute ? 'route' : env.AGENTIC_ASK_MODE
  if (!loopRoute && (!['route', 'shadow'].includes(String(mode)) || classifyAgentic(question).route !== 'agentic' || input.kind && !['speech', 'all'].includes(String(input.kind)))) return fallback()
  if (mode === 'shadow') {
    const normal = await fallback()
    if (normal.ok) ctx.waitUntil(executeAgentic(input, env, ctx).then(() => {}).catch(() => console.warn('Ask background run unavailable')))
    return normal
  }
  // The loop attempt is bounded separately; failed research must not subtract
  // its wall time from the old path's two 40s attempts plus verification.
  // An internal caller with less time (voice's ask_opax) shortens both allowances, counted from its own deadline.
  const callerEnd = caller?.deadline
  // The research-loop route ends ASK_TOTAL_WALL_MS after the request arrived, whatever ran before research.
  const requestEnd = requestEndMs(arrived, callerEnd, loopRoute)
  let budget = new AskDeadline(Math.max(0, Math.min((loopRoute ? ASK_HARD_WALL_MS : AGENTIC_BUDGET_MS) - (Date.now() - started), requestEnd === undefined ? Infinity : requestEnd - Date.now())), request.signal)
  let lastResearch: ResearchPayload | undefined, failureLogged = false
  const trackRun = (run: AgenticPayload) => { lastResearch = run.research; failureLogged ||= !!run.research_failure; onRun?.(run) }
  const routedFallback = async (research?: ResearchPayload) => {
    // OpenRouter refused the no-train, zero-retention route: a retryable error, never the older engine (which generates on another route).
    if (research?.failure === 'provider_refused') return providerRefusedResponse(research)
    if (loopRoute && !research?.failure) {
      const failure = new ResearchError(request.signal.aborted ? 'aborted' : budget.signal.aborted ? 'timeout' : 'grounding')
      research = { ...research, mode: 'planner', rounds: research?.rounds ?? 0, trail: research?.trail ?? [], sources: research?.sources ?? [], failure: failure.reason }
      if (!failureLogged) { failureLogged = true; await recordResearchFailure(question, failure) }
    }
    if (request.signal.aborted) return json({ error: 'The request was cancelled.', research }, 503)
    // The whole request ends inside ASK_TOTAL_WALL_MS (the shipped apps stop waiting at 120 s), so the fallback
    // gets its usual allowance only while that much of the request is left.
    const allowance = fallbackAllowanceMs(requestEnd)
    // Too little time left to retrieve and write: answer with what research gathered.
    if (requestEnd !== undefined && allowance < ASK_FALLBACK_FLOOR_MS) {
      const gathered = gatheredPayload(research)
      return gathered ? json(gathered) : json({ error: 'The answer took too long. Please try again.', research }, 503)
    }
    if (loopRoute) { budget.dispose(); budget = new AskDeadline(allowance, request.signal) }
    try { return await budget.run(async () => {
      const period = agenticPeriod(input, true)
      const fallbackInput = loopRoute && period.kind !== 'all' ? { ...input, from: period.since?.slice(0, 4), to: period.until?.slice(0, 4), since: period.since, until: period.until } : undefined
      const response = await apiAsk(unshared(new Request(request, { signal: budget.signal })), env, ctx, fallbackInput as AskInput | undefined, budget, quotaTaken, loopRoute)
      const safe = loopRoute && response.status === 504 ? new Response(response.body, { status: 503, headers: response.headers }) : response
      // A fallback that timed out inside the caller's time (504/503) still leaves what research found.
      const gathered = requestEnd !== undefined && (safe.status === 503 || safe.status === 504) ? gatheredPayload(research) : null
      if (gathered) { await safe.body?.cancel().catch(() => {}); return json(gathered) }
      // Ordinary RAG consumption is observed for operator evals. Otherwise,
      // keep total usage unknown; per-turn telemetry still describes the loop.
      const scopedFallback = loopRoute ? await withFallbackPeriod(safe, agenticPeriod(input, true)) : safe
      return loopRoute || research?.trail.length ? withPlannerResearch(scopedFallback, research ? { ...research, ms: Date.now() - started, tokens: null, cost_usd: null } : undefined) : scopedFallback
    }) } catch (error) {
      if (request.signal.aborted) throw error
      // Out of the caller's time: offer what research found rather than nothing.
      const gathered = requestEnd === undefined ? null : gatheredPayload(research)
      if (gathered) return json(gathered)
      if (!loopRoute) throw error
      return json({ error: 'The record is temporarily unavailable. Please try again.', research: { ...research, mode: 'planner', failure: research?.failure ?? 'timeout' } }, 503)
    }
  }
  const expired = () => json({ error: 'The answer took too long. Please try again.' }, 504)
  let streamOwnsBudget = false
  try {
    // Resolve the reader's named scope within the same request deadline.
    const electorateData = !loopRoute && classifyAgentic(question).rule === 'electorate-data'
    let namedScope: NamedScope = { people: [], parties: [], bills: [], ambiguous: false, unresolved: false }
    if (!electorateData) {
      try { namedScope = await resolveNamedScope(question, agenticToolDeps(env, budget.signal), Math.min(4_000, budget.remaining), agenticFilters(input)) }
      catch { namedScope = { people: [], parties: [], bills: [], ambiguous: false, unresolved: true } }
    }
    // Unresolved scopes still use the normal bounded fallback/stream relay,
    // but can neither read nor fill the agentic cache. The numerical path
    // declines unsafe scopes; qualitative research verifies original passages.
    const privateTurn = Array.isArray(input.context) && input.context.length > 0
    const loopLimits = researchLimits({ steps: env.RESEARCH_LOOP_STEPS, tokens: env.RESEARCH_LOOP_TOKENS, wallMs: env.RESEARCH_LOOP_MS })
    // ASK_ANSWER_CACHE_VERSION retires answers stored under earlier answer checks.
    // An agency-head ranking stored while the model's body, position and year filters were removed from its lookups retires too.
    const loopVersion = loopRoute ? `${ASK_ANSWER_CACHE_VERSION}/${AGENTIC_TOOLS_VERSION}/${ANSWER_WRITING_VERSION}/loop/${researchModelKey(env.RESEARCH_LOOP_MODEL_ID, env.RESEARCH_LOOP_PROVIDER, env.RESEARCH_LOOP_REASONING)}/${loopLimits.rounds}/${loopLimits.tokens}/${loopLimits.wallMs}/${String(input.kind ?? 'all')}${agencyHeadRanking(question) ? '/head-filters-v1' : ''}` : `${ASK_ANSWER_CACHE_VERSION}/${AGENTIC_TOOLS_VERSION}`
    const key = namedScope.unresolved || namedScope.ambiguous || namedScope.bills.length || loopRoute && Array.isArray(input.prior_resources) && input.prior_resources.length ? undefined : new Request(await agenticCacheKey(question, env.CACHE_EPOCH, env.ASK_MODEL || 'openai-compatible', agenticPeriod(input, loopRoute), loopVersion, agenticFilters(input), classifyAgentic(question).shape, namedScope))
    const streaming = url.searchParams.get('stream') === '1' || (request.headers.get('accept') ?? '').includes('text/event-stream')
    if (key && !privateTurn && !cacheBypass(request, url)) {
      const hit = await budget.run(() => readGenerationCache(env, ctx, key))
      if (hit) {
        ctx.waitUntil(recordAgenticRun(env.COMMUNITY_DB, question, {
          shape: classifyAgentic(question).shape, cost_usd: 0,
          timings: { plan_ms: 0, tools_ms: 0, compose_ms: 0, total_ms: Date.now() - started },
        }).catch(() => console.warn('Ask monitoring write unavailable')))
        // This versioned key only holds the completed, period-checked written payload.
        return streaming ? replayCachedAsk(hit, ctx) : withCacheStatus(hit, 'HIT', false)
      }
    }
    const limited = await budget.run(() => rateLimited(env.ASK_LIMITER, request)); if (limited) return limited
    quotaTaken = true
    // Resolve chat ellipsis before research, under the original request budget.
    if(loopRoute&&privateTurn){
      const funding=await budget.run(()=>fundingResearchFollowUp(input as AskInput,env.ASSETS))
      if(funding&&'answer' in funding){budget.dispose();return json(funding)}
      const rewrite=funding&&'question' in funding?funding.question:await standaloneQuestion(input as AskInput,env,budget)
      if(rewrite&&typeof rewrite==='object'){budget.dispose();return json(clarifyPayload(question,rewrite.suggestion))}
      if(typeof rewrite==='string'){
        question=rewrite;input.question=rewrite;input.asked_as=rewrite
        const identity = await budget.run(() => identityAnswer(input as AskInput, agenticToolDeps(env, budget.signal, ctx)))
        if (identity) return identityResponse(identity, request)
        namedScope=await resolveNamedScope(question,agenticToolDeps(env,budget.signal),Math.min(4_000,budget.remaining),agenticFilters(input))
      }
    }
    let releasedResearchPrefix=''
    let releasedResearchAnswer:import('./research-types').QualitativeAnswer|undefined
    const finish = (run: AgenticPayload) => {
      const payload=agenticAskPayload(run, question)
      // Source rows are linked last: grounding reads the rows as evidence and re-derives which are cited.
      // The transcript line goes on after linking, so its source numbers are the ones the reader sees.
      const finalPayload=withTranscriptNote(linkAskSources(loopRoute&&!calculatedPayAnswer(payload)?groundAnswerPayload(payload,question,releasedResearchPrefix):payload,run.source_links,SITE_ORIGIN))
      const response = json(finalPayload)
      // An answer with no citation at all is not kept for a week, and a refusal or limitation not at all: the next ask may do better (as cacheableAnswer).
      if (!env.RESEARCH_EVAL && !run.steps.some(s => ['paid_answer', 'ranked_money', 'parliamentary_pay'].includes(s.tool)) && key && run.answered && (run.qualitative?.sources.length ?? run.facts.length) > 0 && !run.over_budget && !privateTurn && !shortenedCaller(caller) && run.qualitative?.answer_status !== 'uncited' && cacheableRoutedAnswer(finalPayload, loopRoute)) storeGenerationCache(env, ctx, key, response.clone(), ASK_CACHE_TTL)
      return response
    }
    if (!streaming) {
      try {
        const run = await executeAgentic(input, env, ctx, undefined, budget.signal, budget.remaining, namedScope, trackRun)
        if (request.signal.aborted) return json(linkAskSources(agenticAskPayload(run, question),run.source_links,SITE_ORIGIN))
        if (!loopRoute || run.answered && !run.over_budget) budget.signal.throwIfAborted()
        return electorateData || run.answered && !run.over_budget ? withCacheStatus(finish(run), 'MISS', false) : await routedFallback(run.research)
      } catch { return loopRoute ? await routedFallback(lastResearch) : expired() }
      finally { budget.dispose() }
    }
    const encoder = new TextEncoder()
    let gone = false
    const readable = new ReadableStream<Uint8Array>({
      start(controller) {
        const send: Progress = async (event, data) => {
          budget.signal.throwIfAborted()
          if (gone) throw new DOMException('Reader disconnected', 'AbortError')
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        }
        let sentenceLane=false
        let closeSentences=()=>{}
        const enableSentences=async()=>{if(!sentenceLane){sentenceLane=true;await send('research_sentences',{})}}
        if(loopRoute){
          const sentences=researchSentenceStream(question,async(text,checked)=>{await enableSentences();await send('research_sentence',{text});releasedResearchPrefix+=text;releasedResearchAnswer=checked})
          send.answer=sentences.preview
          closeSentences=sentences.close
        }
        ctx.waitUntil((async () => {
          try {
            await send('status', { phase: 'searching' })
            const run = await executeAgentic(input, env, ctx, send, budget.signal, budget.remaining, namedScope, trackRun)
            closeSentences()
            if (gone || request.signal.aborted) return
            if(releasedResearchPrefix)budget.signal.throwIfAborted()
            if (!loopRoute || run.answered && !run.over_budget) budget.signal.throwIfAborted()
            if (electorateData || run.answered && !run.over_budget) { const response = finish(run); if(loopRoute)await enableSentences(); await send('done', await response.json()) }
            else {
              const response = await routedFallback(run.research)
              if ((response.headers.get('content-type') ?? '').includes('text/event-stream')) {
                if(releasedResearchPrefix){
                  // Planner deltas remain held by the public checker. A failed fallback must complete
                  // the checked loop checkpoint, rather than forward an error beside that text.
                  const wire=await budget.run(()=>response.text())
                  if(/^event: error\r?$/m.test(wire)||!/^event: done\r?$/m.test(wire))throw Error('Ask fallback stream failed')
                  if(!gone)controller.enqueue(encoder.encode(wire))
                  return
                }
                const reader = response.body!.getReader()
                try { while (true) { const { value, done } = await budget.run(() => reader.read()); if (done || gone) break; controller.enqueue(value!) } }
                finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
              } else if (response.ok) await send('done', await budget.run(() => response.json()))
              else if(releasedResearchPrefix)throw Error('Ask fallback failed')
              else await send('error', { error: 'The record is temporarily unavailable. Please try again.', final: true })
            }
          } catch {
            closeSentences()
            if (!gone && !request.signal.aborted){
              if(releasedResearchPrefix&&releasedResearchAnswer){
                const partial=interruptedResearchAnswer(releasedResearchAnswer,releasedResearchPrefix,budget.signal.aborted)
                const done={...partial,followups:[],research:lastResearch??{mode:'loop',rounds:0,trail:[],sources:[]}}
                console.log(JSON.stringify({kind:'research_loop_stream_cut_short',count:1,reason:budget.signal.aborted?'deadline':'fallback_error',preview_chars:releasedResearchPrefix.length}))
                controller.enqueue(encoder.encode(`event: done\ndata: ${JSON.stringify(done)}\n\n`))
              }else controller.enqueue(encoder.encode('event: error\ndata: {"error":"The answer took too long. Please try again.","final":true}\n\n'))
            }
          } finally { closeSentences(); budget.cancel(); if (!gone) controller.close() }
        })())
      },
      cancel() { gone = true; budget.cancel() },
    })
    streamOwnsBudget = true
    return new Response(readable, { headers: { ...SSE_HEADERS, 'x-opax-cache': 'MISS' } })
  } catch { return loopRoute ? await routedFallback(lastResearch).finally(() => budget.dispose()) : expired() }
  finally { if (!streamOwnsBudget) budget.dispose() }
}

async function route(
  request: Request,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  // The route table keeps the indentation it had inside the old fetch handler,
  // held by this block, so the caching and SEO work landing on these same lines
  // merges line-by-line instead of conflicting on the whole hunk.
  {
      if (url.pathname.startsWith('/bill-texts/')) {
        if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Method not allowed' }, 405)
        const limited = await rateLimited(env.SEARCH_LIMITER, request)
        if (limited) return limited
        return await handleBillText(request, {
          kbFetch: (path, init) => kbFetch(env, path, { ...init, signal: init?.signal ?? AbortSignal.timeout(20_000) }),
          cacheEpoch: env.CACHE_EPOCH,
          waitUntil: promise => ctx.waitUntil(promise),
        }) ?? json({ error: 'This bill text is not available yet.' }, 404)
      }
      if (url.pathname === '/api/search' && request.method === 'GET') {
        return validateSearchQuery(url) ?? (await apiSearch(request, url, env, ctx))
      }
      if (url.pathname === '/api/search-summary' && (request.method === 'GET' || request.method === 'POST')) {
        return await mapAnswerPayload(await apiSearchSummary(request, url, env, ctx, summaryMayGenerate(request.method, request.headers.get('user-agent'))), withSummaryNotice)
      }
      if (url.pathname === '/api/ask' && request.method === 'POST') {
        return await apiAskReply(request, url, env, ctx)
      }
      if (url.pathname === '/api/journey-story' && request.method === 'POST') {
        const body = await readJsonBody(request)
        if (body instanceof Response) return body
        return await mapAnswerPayload(await apiJourneyStory(request,body.value,env,ctx), withStoryNotice)
      }
      if (url.pathname === '/api/followups' && request.method === 'POST') {
        // The answer plus up to eight passages outgrows the 16 KB ask cap (413 on 13 Oct).
        const body = await readJsonBody(request, FOLLOWUPS_MAX_BODY_BYTES)
        if (body instanceof Response) return body
        return await apiFollowups(replayPost(request, body.text), env, ctx)
      }
      // Speech/legal/news ids and composite division ids; apiResource validates the shape.
      const resourceMatch = url.pathname.match(/^\/api\/resource\/([a-z][a-z0-9-]*)$/)
      if (resourceMatch && request.method === 'GET') {
        return await apiResource(request, url, resourceMatch[1], env, ctx)
      }
      if (url.pathname === '/api/person-slugs' && request.method === 'GET') return await apiPersonSlugs(env)
      if (url.pathname === '/api/stats' && request.method === 'GET') {
        return await apiStats(env, ctx)
      }
      if (url.pathname === '/api/recent' && request.method === 'GET') {
        return await apiRecent(env)
      }
      if (url.pathname === '/api/brief' && request.method === 'GET') {
        return await apiBrief(url, env)
      }
      if (url.pathname === '/api/daily-post/status' && request.method === 'GET') {
        const response = json(await socialStatus(env))
        response.headers.set('cache-control', 'no-store')
        return response
      }
      if (url.pathname === '/api/daily-post/engagement' && request.method === 'GET') {
        // An operator's read of what the platforms report for the account and
        // the latest editions (docs/INSIGHTS.md). Bearer-guarded like the run
        // route; cached ten minutes because every platform read is metered.
        if (!await operatorAuthorized(request, env)) return json({ error: 'operator secret required' }, 401)
        const key = 'daily-post:engagement'
        const cached = url.searchParams.has('fresh') ? null : await env.GENERATION_CACHE.get(key)
        const result = cached ? JSON.parse(cached) as unknown : await socialEngagement(env)
        if (!cached) await env.GENERATION_CACHE.put(key, JSON.stringify(result), { expirationTtl: 600 })
        const response = json(result)
        response.headers.set('cache-control', 'no-store')
        return response
      }
      if (url.pathname === '/api/daily-post/run' && request.method === 'POST') {
        // An operator's run: compose a chosen edition (a kind, or a named
        // subject such as grant:GA34203@abn:97694995462) under a journal date
        // and deliver it to chosen channels, or dry-run it. Bearer-guarded by
        // DAILY_POST_OPERATOR_SECRET; the journal prevents double delivery.
        // A posting run takes only today's or yesterday's Melbourne date unless
        // the body carries allow_any_date: true. A dry run reads and composes
        // only (no journal write, no channel call), so it takes any date, like
        // the public preview route.
        if (!await operatorAuthorized(request, env)) return json({ error: 'operator secret required' }, 401)
        const body = await readJsonBody(request)
        if (body instanceof Response) return body
        const v = body.value as Record<string, unknown>
        const date = typeof v.date === 'string' ? v.date : melbourneDate()
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T12:00:00Z')) || new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date) return json({ error: 'bad date' }, 400)
        const kind = (DAILY_POST_KINDS as readonly string[]).includes(String(v.kind ?? '')) ? v.kind as DailyPostKind : undefined
        const subject = typeof v.subject === 'string' && v.subject.length <= 120 ? v.subject : undefined
        const channels = Array.isArray(v.channels) ? v.channels.filter((c): c is Channel => (CHANNELS as readonly string[]).includes(String(c))) : undefined
        if (v.dry_run) {
          const post = await previewPublication(env, date, name => personTopicsFor(name, env, ctx), kind, subject)
          const response = json(post ? { ...post, publication: { x: publicationCopy(post, 'x'), bluesky: publicationCopy(post, 'bluesky'), facebook: publicationCopy(post, 'facebook'), instagram: publicationCopy(post, 'instagram') } } : { error: 'nothing to post' }, post ? 200 : 404)
          response.headers.set('cache-control', 'no-store')
          return response
        }
        const allowedDates = operatorRunDates()
        if (v.allow_any_date !== true && !allowedDates.includes(date)) {
          const response = json({ error: `date ${date} is outside the allowed dates (${allowedDates.join(', ')}); nothing was posted. Send allow_any_date: true to post under another date.`, date, allowed_dates: allowedDates, override: 'allow_any_date' }, 400)
          response.headers.set('cache-control', 'no-store')
          return response
        }
        const result = await runSocialPublication(env, {
          personTopics: name => personTopicsFor(name, env, ctx), date, kind, subject, channels,
          sourceResponse: async (target, method = 'HEAD') => {
            const u = new URL(target)
            const head = new Request(target, { method })
            if (u.pathname.startsWith('/og/')) return serveOgImage(u, head, env, ctx)
            const route = matchSeoRoute(u)
            if (!route) return new Response(null, { status: 404 })
            const meta = await buildMeta(route, u, head, env, ctx)
            return new Response(null, { status: meta.card ? meta.status : 404 })
          },
        })
        console.log('daily-post', JSON.stringify({ operator: true, result }))
        const response = json(result)
        response.headers.set('cache-control', 'no-store')
        return response
      }
      if (url.pathname === '/api/daily-post/preview' && request.method === 'GET') {
        // What the cron would post for a date (default today, Melbourne). Never posts.
        const date = url.searchParams.get('date') ?? melbourneDate()
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T12:00:00Z')) || new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date) return json({ error: 'bad date' }, 400)
        const kindParam = url.searchParams.get('kind')
        const kind = (DAILY_POST_KINDS as readonly string[]).includes(kindParam ?? '') ? kindParam as DailyPostKind : undefined
        const post = await previewPublication(env, date, name => personTopicsFor(name, env, ctx), kind)
        const response = json(post ? { ...post, publication: { x: publicationCopy(post, 'x'), bluesky: publicationCopy(post, 'bluesky'), facebook: publicationCopy(post, 'facebook'), instagram: publicationCopy(post, 'instagram') } } : { error: 'nothing to post' }, post ? 200 : 404)
        response.headers.set('cache-control', 'no-store')
        return response
      }
      if (url.pathname === '/api/topics' && request.method === 'GET') {
        return await apiTopics(env, ctx)
      }
      if (url.pathname === '/api/parties' && request.method === 'GET') {
        return await apiParties(env, ctx)
      }
      const topicMatch = url.pathname.match(/^\/api\/topic\/([a-z][a-z-]*)$/)
      if (topicMatch && request.method === 'GET') {
        return await apiTopic(topicMatch[1], env, ctx)
      }
      if (url.pathname === '/api/tide' && request.method === 'GET') {
        return await apiTide(url, env, ctx)
      }
      if (url.pathname === '/api/person-topics' && request.method === 'GET') {
        return await apiPersonTopics(url, env, ctx)
      }
      if (url.pathname === '/api/matrix' && request.method === 'GET') {
        return await apiMatrix(env, ctx)
      }
      if (url.pathname === '/api/news' && request.method === 'GET') {
        return await apiNews()
      }
      if (url.pathname.startsWith('/api/')) {
        return json({ error: 'not found' }, 404)
      }
      // Real paths for the hash-routed app (see the SEO section): only paths
      // no asset answers reach here, so index.html itself is never rewritten.
      if (request.method === 'GET' || request.method === 'HEAD') {
        if (url.pathname.startsWith('/og/')) return await serveOgImage(url, request, env, ctx)
        if (url.pathname === '/sitemap.xml' || url.pathname.startsWith('/sitemaps/')) return await sitemapXml(env, url.pathname)
        if (url.pathname === '/llms.txt') return await llmsTxt(env)
        if (missingEntitySlug(url.pathname)) return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: { 'x-robots-tag': 'noindex', 'content-type': 'text/plain; charset=utf-8' } })
        if (url.pathname === '/robots.txt') return robotsTxt()
        // The connections directory used to be a file of its own; its old address
        // (linked from evidence panels and corpus.json) forwards to the route.
        if (url.pathname === '/connections.html') return legacyConnectionsRedirect(url)
        const seoRoute = matchSeoRoute(url)
        if (seoRoute?.kind === 'audit') {
          const path = seoRoute.id === null ? '/audit' : AUDIT_ID.test(seoRoute.id) ? `/audit/${seoRoute.id}` : null
          if (path && url.pathname !== path) return Response.redirect(`${SITE_ORIGIN}${path}${url.search}`, 301)
        }
        if (seoRoute) return await serveSeoPage(seoRoute, url, request, env, ctx)
      }
      if (url.pathname.startsWith('/interests/') && url.pathname.endsWith('.json')) return interestAssetResponse(request, env.ASSETS)
      const asset = await env.ASSETS.fetch(pageAssetRequest(request))
      // A page address nothing answers gets the site's own not-found page (noindex,
      // with a way on), not an empty 404; a missing file (a script, an image) stays plain.
      if (asset.status === 404 && (request.method === 'GET' || request.method === 'HEAD') && pageAddress(url.pathname))
        return await serveSeoPage({ kind: 'notfound' }, url, request, env, ctx)
      // The community page wears the site band; its menus read the published sections off the page.
      // Its trail is written here, after the band, as the server writes every other page's.
      if (asset.ok && request.method === 'GET' && url.pathname === '/community')
        return withNavGates(rewritten(communityPage(asset)), env)
      return asset
  }
}

/** The reports' addresses while they are off (src/reports-gate.ts), on staging
 *  too, for every client but the apps' data reads (appReportData). The index
 *  answers in its own shape, empty; a report's data file is gone (never read
 *  from the assets); a page address is the site's not-found page, noindex, like
 *  any address nothing answers. */
async function reportsWithdrawn(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const read = request.method === 'GET' || request.method === 'HEAD'
  // The data files answer the apps differently (REPORTS_APP_DATA): never stored, and varied by client.
  const data = { 'cache-control': 'no-store', 'vary': 'User-Agent', 'x-robots-tag': 'noindex' }
  if (read && url.pathname === REPORTS_INDEX)
    return new Response(request.method === 'HEAD' ? null : JSON.stringify(EMPTY_REPORTS_INDEX), { headers: { 'content-type': 'application/json; charset=utf-8', ...data } })
  if (reportDataPath(url.pathname))
    return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', ...data } })
  if (read && pageAddress(url.pathname) && !missingEntitySlug(url.pathname)) {
    const page = await serveSeoPage({ kind: 'notfound' }, url, request, env, ctx)
    page.headers.set('x-robots-tag', 'noindex')
    page.headers.set('cache-control', 'no-store')
    return page
  }
  return new Response(request.method === 'HEAD' ? null : 'Not found', { status: 404, headers: { 'x-robots-tag': 'noindex', 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' } })
}

/** The apps' copy of a report data file while the reports are off: the asset as
 *  it was served before, never stored by any cache and varied by client, so a
 *  browser or crawler never receives it. Its ETag stays: only an app holds it. */
function appReportData(asset: Response, request: Request): Response {
  const out = new Response(request.method === 'HEAD' ? null : asset.body, asset)
  out.headers.set('x-robots-tag', 'noindex')
  out.headers.set('cache-control', 'no-store')
  out.headers.set('vary', 'User-Agent')
  return out
}

/** The community page: its trail after the band, and the BreadcrumbList that
 *  says the same, as every server-written page has. */
function communityPage(asset: Response): Response {
  const steps = trail('/community')
  const schema = serializeSchemaGraph(buildSchemaGraph({ canonical: `${SITE_ORIGIN}/community`, title: 'The OPAX community', breadcrumbs: breadcrumbList(steps, `${SITE_ORIGIN}/community`) }))
  return new HTMLRewriter()
    .on('header.site-header', { element(el) { el.after(crumbsHTML(steps), { html: true }) } })
    .on('head', { element(el) { el.append(`<script type="application/ld+json" id="ld-page">${schema}</script>`, { html: true }) } })
    .transform(asset)
}

/** Marks the optional sections this deployment publishes on <html>, where the
 *  menus (navigation.js) read them: no request when a menu opens. */
function withNavGates(res: Response, env: Env): Response {
  const gates = navGates(env)
  return gates ? rewritten(new HTMLRewriter().on('html', { element(el) { el.setAttribute('data-nav-gates', gates) } }).transform(res)) : res
}

/** A rewritten body is a new body: the asset's tag and length describe the
 *  file as stored, so they go (as serveSeoPage drops them). */
function rewritten(res: Response): Response {
  const out = new Response(res.body, res)
  out.headers.delete('etag')
  out.headers.delete('content-length')
  return out
}

/** An address a reader would type or follow: no file extension, or .html. */
function pageAddress(pathname: string): boolean {
  const last = pathname.slice(pathname.lastIndexOf('/') + 1)
  return !/\.[a-z0-9]{1,8}$/i.test(last) || /\.html$/i.test(last)
}

/** Shared chrome changes HTML after the asset server reads it. Never let a
 * raw asset's conditional response reuse a page from before that change. */
function pageAssetRequest(request: Request): Request {
  if (!['GET', 'HEAD'].includes(request.method) || !pageAddress(new URL(request.url).pathname)) return request
  const headers = new Headers(request.headers)
  headers.delete('if-none-match')
  headers.delete('if-modified-since')
  return new Request(request, { headers })
}

function personTopicsFor(name: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  return apiPersonTopics(new URL(`${env.COMMUNITY_ORIGIN}/api/person-topics?name=${encodeURIComponent(name)}`), env, ctx)
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    // Every model call this request makes, on any path (voice and MCP included), reserves from the day's total.
    if (askGuardOn(env)) { const guarded = env; env = { ...env, ASK_SPEND: () => reserveAskSpend(guarded) } }
    setAppStoreProvider(env.APP_STORE_PROVIDER)
    const url = new URL(request.url)
    // Universal links (src/app-site-association.ts): answered first, as Apple's fetcher follows no redirect.
    if (url.pathname === APP_SITE_ASSOCIATION_PATH) return withSecurityHeaders(appSiteAssociationResponse(request, env.APPLE_TEAM_ID), url)
    if (url.pathname === '/gov-advertising/ready.json') return withSecurityHeaders(await govAdvertisingReady(request,govAdvertisingReader(env.ASSETS)),url)
    if (url.pathname === '/tax-expenditures/ready.json') return withSecurityHeaders(await taxExpendituresReady(request,taxExpendituresReader(env.ASSETS)),url)
    if (url.pathname === '/api/register/party-money') return withSecurityHeaders(await partyMoneyResponse(request,env.ASSETS),url)
    if (url.pathname === '/api/register/interests') return withSecurityHeaders(await interestRegisterResponse(request,env.ASSETS),url)
    if (url.pathname === '/api/register/vic-gifts') return withSecurityHeaders(await vicGiftsResponse(request,vicGiftsReader(env.ASSETS)),url)
    const display = (response: Response, target = url) => {
      if (!/^\/api\/(?:resource\/[^/]+|search|search-all|search-summary|ask)$/.test(target.pathname) && !/^\/reports\/[^/]+\.json$/.test(target.pathname)) return Promise.resolve(response)
      return Promise.resolve(response).then(safe => saPublicResponse(safe, env.SA_HANSARD_FULL_TEXT, async slug => {
        const sourceUrl = new URL(`/api/resource/${slug}`, url)
        const result = await apiResource(new Request(sourceUrl), sourceUrl, slug, env, ctx)
        return result.ok ? await result.json() as Record<string, unknown> : null
      }, target.searchParams.get('q') || ''))
    }
    if (!vicElectionEnabled(env.VIC_ELECTION_HUB_ENABLED) && vicElectionPublicationPath(url.pathname)) {
      // A retired page moves to a standing record; the hub's data files and sitemap stay not found.
      const moved = await vicElectionRetiredPath(url.pathname, env)
      // One hop from the public hosts; a relative target elsewhere (staging, local) stays on that host.
      if (moved) return withSecurityHeaders(new Response(null, {status:301,headers:{location:(/^(?:www\.)?opax\.com\.au$/.test(url.hostname) ? SITE_ORIGIN : '') + moved,'cache-control':'public, max-age=3600'}}), url)
      return withSecurityHeaders(new Response(request.method === 'HEAD' ? null : 'Not found', {status:404,headers:{'x-robots-tag':'noindex','cache-control':'no-store','content-type':'text/plain; charset=utf-8'}}), url)
    }
    if (!reportsEnabled(env.REPORTS_ENABLED) && reportsPath(url.pathname)) {
      // The installed apps still read the report data, as before (REPORTS_APP_DATA).
      if (reportsAppData(env.REPORTS_APP_DATA) && appUserAgent(request.headers.get('user-agent')) && reportDataPath(url.pathname) && (request.method === 'GET' || request.method === 'HEAD'))
        return withSecurityHeaders(appReportData(await display(await env.ASSETS.fetch(request)), request), url)
      return withSecurityHeaders(await reportsWithdrawn(request, url, env, ctx), url)
    }
    const canonical = await pageAliasRedirect(request, url, env)
    if (canonical) return canonical
    // Scraper fleets (see network-block.ts) are refused before any paid route runs.
    const blocked = networkBlock(request, env, url.pathname)
    if (blocked) return withSecurityHeaders(blocked, url)
    // The Instagram bio link: always the page behind the day's post.
    if (url.pathname === '/today' && (request.method === 'GET' || request.method === 'HEAD')) return withSecurityHeaders(await todayRedirect(env, url), url)
    // Bluesky's domain-handle check: the handle @opax.com.au belongs to this DID.
    if (url.pathname === '/.well-known/atproto-did') return /^did:plc:[a-z2-7]{24}$/.test(env.BSKY_DID ?? '')
      ? new Response(env.BSKY_DID, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' } })
      : new Response('Not found', { status: 404 })
    // The ChatGPT app directory's domain check: the token its portal issued, or 404 while none is set.
    if (url.pathname === OPENAI_APPS_CHALLENGE_PATH) return openaiAppsChallenge(request, env.OPENAI_APPS_CHALLENGE)
    // Demo videos and other large media are served from R2 with byte ranges (src/media.ts).
    if (url.pathname.startsWith('/media/')) return serveMedia(request, env.MEDIA, url.pathname)
    // RFC 9116: where to report a security problem. The same contacts as /security.
    if (url.pathname === '/.well-known/security.txt') return new Response(request.method === 'HEAD' ? null : SECURITY_TXT, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
    const isApi = url.pathname.startsWith('/api/')
    const communityResponse = (response: Response) => { const secured = withSecurityHeaders(response, url); if (env.STAGING_API) secured.headers.set('x-robots-tag', 'noindex, nofollow'); return secured }
    if (url.pathname === '/api/ops/ask-gold') {
      const response = await apiAgenticGold(request, env, ctx)
      response.headers.set('cache-control', 'no-store')
      return communityResponse(response)
    }
    if (url.pathname === '/api/ops/reviewer-login') {
      // Same bearer guard as daily-post engagement/run; always local, including staging.
      const response = !await operatorAuthorized(request, env)
        ? json({ error: 'operator secret required' }, 401)
        : request.method !== 'GET'
          ? json({ error: 'Use GET for reviewer login status.' }, 405)
          : json({ reviewer_login_enabled: reviewerLoginEnabled(env) })
      response.headers.set('cache-control', 'no-store')
      if (response.status === 405) response.headers.set('allow', 'GET')
      return communityResponse(response)
    }
    if (url.pathname === '/api/display-policy' && request.method === 'GET') return communityResponse(new Response(JSON.stringify({SA_HANSARD_FULL_TEXT:saFullText(env.SA_HANSARD_FULL_TEXT) ? 'true' : 'false'}), {headers:{'content-type':'application/json','cache-control':'no-store'}}))
    if (url.pathname === '/table-index' || url.pathname.startsWith('/table-index/')) return communityResponse(new Response(null, {status:404,headers:{'cache-control':'no-store','x-robots-tag':'noindex'}}))
    if (url.pathname.startsWith('/api/table/')) return communityResponse(await tableApi(request, env, ctx))
    if (url.pathname.startsWith('/api/report/') && url.pathname.endsWith('/transcripts')) {
      if (!['GET', 'HEAD'].includes(request.method)) return communityResponse(new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } }))
      let slug: string
      try { slug = decodeURIComponent(url.pathname.slice('/api/report/'.length, -'/transcripts'.length)) }
      catch { return communityResponse(json({ error: 'Report not found' }, 404)) }
      try {
        const record = await readReport(env.ASSETS, slug)
        const page = record ? reportTranscriptPage(record, url.searchParams) : null
        const response = !record ? json({ error: 'Report not found' }, 404) : 'error' in page! ? json(page, 400) : json(page)
        response.headers.set('cache-control', response.status === 200 ? 'public, max-age=300' : 'no-store')
        return communityResponse(request.method === 'HEAD' ? new Response(null, response) : response)
      } catch { return communityResponse(json({ error: 'Report record is temporarily unavailable' }, 503)) }
    }
    if (url.pathname.startsWith('/api/report/')) {
      if (!['GET', 'HEAD'].includes(request.method)) return communityResponse(new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } }))
      let slug: string
      try { slug = decodeURIComponent(url.pathname.slice('/api/report/'.length)) }
      catch { return communityResponse(json({ error: 'Report not found' }, 404)) }
      try {
        const record = await readReport(env.ASSETS, slug)
        const response = record ? json(reportApiBody(record)) : json({ error: 'Report not found' }, 404)
        response.headers.set('cache-control', record ? 'public, max-age=300' : 'no-store')
        return communityResponse(request.method === 'HEAD' ? new Response(null, response) : response)
      } catch { return communityResponse(json({ error: 'Report record is temporarily unavailable' }, 503)) }
    }
    const reportRoute = matchSeoRoute(url)
    if (url.pathname === EDITION_FEED || (reportRoute?.kind === 'hub' && reportRoute.hub === 'editions')) {
      if (!['GET','HEAD'].includes(request.method)) return communityResponse(new Response(null,{status:405,headers:{allow:'GET, HEAD'}}))
      return communityResponse(reportRoute ? await serveSeoPage(reportRoute, url, request, env, ctx) : await editionFeed(request, env))
    }
    if ((reportRoute?.kind === 'source-report' || reportRoute?.kind === 'pay-record' || reportRoute?.kind === 'official-reports' || reportRoute?.kind === 'explainer') && ['GET', 'HEAD'].includes(request.method))
      return communityResponse(await serveSeoPage(reportRoute, url, request, env, ctx))
    // Public app adapters use this Worker's journal/assets, before any staging
    // proxy or general retrieval dispatch. No composition callback is supplied.
    if (url.pathname.startsWith('/api/app/v1/edition/')) return communityResponse(await appEdition(request, env))
    if (url.pathname === '/api/app/v1/widget/today') return communityResponse(await appWidgetToday(request, env))
    if (url.pathname === '/api/app/v1/manifest') return communityResponse(await appManifest(request, env))
    if (url.pathname === '/api/app/v1/vic-election' || url.pathname.startsWith('/api/app/v1/vic-election/')) return communityResponse(await appVicElection(request, env))
    if (url.pathname.startsWith('/api/app/')) return communityResponse(appJson(request, {error:'not_found'}, 404))
    if(url.pathname==='/map' && ['GET','HEAD'].includes(request.method)) {
      const shell=await env.ASSETS.fetch(new Request(`${SITE_ORIGIN}/map.html`))
      const facts=await sharedMoneyAnswer('Money map',<T>(path:string)=>assetJson<T>(env,path))
      // Who the map draws, counted from the file it draws (seo-content.ts mapDonorsPhrase).
      const federal=await assetJson<Parameters<typeof mapDonorsPhrase>[0]>(env,'/graph/money.json').catch(()=>null)
      const donors=federal ? mapDonorsPhrase(federal) : null
      // Its span by the figures' own rule (seo-content.ts mapSpanPhrase).
      const span=federal ? mapSpanPhrase(federal) : null
      const schema=JSON.stringify(buildSchemaGraph({canonical:`${SITE_ORIGIN}/map`,title:'Money map · OPAX'})).replace(/</g,'\\u003c')
      // The drawer sits under the page's own h1: its headings step down a level.
      const out=new HTMLRewriter().on('div#crawl-facts',{element(el){el.setInnerContent(demoteHeadings(facts.html),{html:true})}}).on('span#map-donors',{element(el){if(donors)el.setInnerContent(donors)}}).on('span#map-span',{element(el){if(span)el.setInnerContent(span)}}).on('head',{element(el){el.append(`<script type="application/ld+json" id="ld-page">${schema}</script>`,{html:true})}}).transform(shell)
      const headers=new Headers(out.headers);headers.delete('content-length')
      if(shell.ok){const etag=await htmlValidator([env.CF_VERSION_METADATA?.id ?? '',shell.headers.get('etag'),facts.html,schema,donors,span]);headers.set('etag',etag);const unchanged=notModified(request,etag,headers);if(unchanged)return communityResponse(unchanged)}
      return communityResponse(new Response(request.method==='HEAD' ? null : out.body,{status:out.status,headers}))
    }
    const entry = await pageEntry(request, env.ASSETS)
    if (entry) {
      if (/^\/search\/?$/.test(url.pathname)) entry.headers.set('x-robots-tag', url.search ? 'noindex' : 'all')
      if(entry.status===200 && url.pathname==='/') {
        const schema=JSON.stringify(buildSchemaGraph({canonical:`${SITE_ORIGIN}/`,title:SITE_TITLE,description:SITE_DESCRIPTION})).replace(/</g,'\\u003c')
        // The map card's fallback: the /money answer's federal figures and a link to
        // /money, which carries the full answer (seo-content.ts homeMapFallbackHTML).
        // The lede above the card states the span by the same rule (seo-content.ts homeMapSpan).
        const [[moneyHtml,span],briefing,comparisons]=await Promise.all([
          assetJson<unknown>(env,'/graph/money.json').then(graph=>[homeMapFallbackHTML(graph),homeMapSpan(graph)] as const).catch(()=>[null,null] as const),
          homeBriefing(env),
          assetJson<Parameters<typeof renderComparisons>[0]>(env,'/social/speeches.json').then(file=>renderComparisons(file)).catch(()=>null),
        ])
        // The menus read the published optional sections off the page (navigation.js).
        const gates=navGates(env)
        // The home page's Reports block goes with the reports (src/reports-gate.ts).
        const reports=reportsEnabled(env.REPORTS_ENABLED)
        const home=new HTMLRewriter()
        if(comparisons) home.on('#quote-cards',{element(el){el.setInnerContent(comparisons,{html:true})}})
        if(briefing){
          home.on('#hp-edition-date',{element(el){el.setInnerContent(briefing.date,{html:true})}})
          if(briefing.lead) home.on('#hp-lead',{element(el){el.setInnerContent(briefing.lead!,{html:true})}})
          if(briefing.recent) home.on('#hp-recent',{element(el){el.setInnerContent(briefing.recent,{html:true})}})
          else home.on('.brief-recent',{element(el){el.remove()}})
        }
        const out=home.on('html',{element(el){if(gates)el.setAttribute('data-nav-gates',gates)}}).on('div#hp-money-map',{element(el){if(moneyHtml)el.setInnerContent(moneyHtml,{html:true})}}).on('span#hp-map-span',{element(el){if(span)el.setInnerContent(span)}}).on('[data-reports-only]',{element(el){if(!reports)el.remove()}}).on('head',{element(el){el.append(`<script type="application/ld+json" id="ld-page">${schema}</script>`,{html:true})}}).transform(entry)
        const headers=new Headers(out.headers);headers.delete('content-length')
        const etag=await htmlValidator([env.CF_VERSION_METADATA?.id ?? '',entry.headers.get('etag'),moneyHtml,span,schema,gates,JSON.stringify(briefing),comparisons]);headers.set('etag',etag)
        const unchanged=notModified(request,etag,headers)
        return communityResponse(unchanged || new Response(request.method==='HEAD' ? null : out.body,{status:out.status,headers}))
      }
      return communityResponse(entry)
    }
    if (url.pathname.startsWith('/api/community/')) return communityResponse(await communityRoute(request, env, ctx))
    if (url.pathname.startsWith('/api/voice/')) return communityResponse(await voiceRoute(request, env, ctx, async path => {
      const target = new URL(path, env.COMMUNITY_ORIGIN)
      const local = new Request(target, { headers: { 'cf-connecting-ip': 'voice-tools' } })
      if (target.pathname === '/api/search-all') return display(await apiUnifiedSearch(local, target, env, ctx), target)
      if (env.STAGING_API) return display(await env.STAGING_API.fetch(local), target)
      return display(await route(local, target, env, ctx), target)
    }, voiceAsk(env, (ask, caller) => apiAskReply(ask, new URL(ask.url), env, ctx, caller))))
    // Sign in to connect: metadata, registration, consent, tokens (community-oauth.ts).
    const oauth = await oauthRoute(request, env)
    if (oauth) return communityResponse(oauth)
    // Whether the no-account tier is on and whether its volume has stayed high; the daily watchdog reads this.
    if (url.pathname === '/api/mcp/status' && request.method === 'GET') {
      const limited = await rateLimited(env.SEARCH_LIMITER, request); if (limited) return communityResponse(limited)
      return communityResponse(await anonymousVolume(env).then(status => json(status), () => json({ error: 'unavailable' }, 503)))
    }
    // A plain GET of /mcp is a reader's browser and gets the setup page. An MCP client's GET asks for an
    // event stream (the protocol requires that Accept), and every POST goes to the tools.
    const mcpPage = url.pathname === '/mcp' && (request.method === 'GET' || request.method === 'HEAD') && !request.headers.has('authorization') && !(request.headers.get('accept') ?? '').includes('text/event-stream')
    if (MCP_PATHS.includes(url.pathname) && !mcpPage) return communityResponse(await communityMcp(request, env, async (path, meter, limitKey) => {
      const target = new URL(path, env.COMMUNITY_ORIGIN)
      const local = new Request(target, { headers: { 'cf-connecting-ip': request.headers.get('cf-connecting-ip') || 'mcp' } })
      // The tools' searches and record reads run in this Worker, so kbFetch passes each Progress query to the
      // request's meter. Staging too, with its own reader key: forwarding them to production would hide them.
      // Its search limit counts one person on an assistant's shared address, not everyone behind it (limitKey).
      const scoped: Env = { ...env, STAGING_API: undefined, KB_METER: meter, MCP_LIMIT_KEY: limitKey }
      if (target.pathname === '/api/search-all') return display(await apiUnifiedSearch(local, target, scoped, ctx), target)
      return display(await route(local, target, scoped, ctx), target)
    }))
    if ((url.pathname === '/api/search-all' || url.pathname === '/api/suggest') && request.method === 'GET') {
      try {
        const response = withSecurityHeaders(await storedNoticeResponse(await display(await apiUnifiedSearch(request, url, env, ctx, { suggest: url.pathname === '/api/suggest' })), url.pathname), url)
        if (env.STAGING_API) response.headers.set('x-robots-tag', 'noindex, nofollow')
        return response
      } catch {
        return withSecurityHeaders(json({ error: 'Search is temporarily unavailable. Please try again.' }, 503), url)
      }
    }
    // Staging serves this branch's assets and reuses only the existing public API.
    // It needs no copied KB credentials and every preview response is noindex.
    if (env.STAGING_API) {
      let response: Response
      if (isApi || url.pathname.startsWith('/og/') || url.pathname.startsWith('/bill-texts/')) response = await env.STAGING_API.fetch(request)
      else if (url.pathname === '/robots.txt') response = new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } })
      else if (url.pathname.startsWith('/ingest/')) response = new Response(null, { status: 204 })
      else if (url.pathname === '/connections.html') response = legacyConnectionsRedirect(url)
      else {
        const assetUrl = new URL(request.url)
        if (matchSeoRoute(url)) assetUrl.pathname = '/'
        response = await env.ASSETS.fetch(pageAssetRequest(new Request(assetUrl, request)))
      }
      const preview = withSecurityHeaders(await display(response), url)
      preview.headers.set('x-robots-tag', 'noindex, nofollow')
      return preview
    }
    if (url.pathname.startsWith('/ingest/')) return proxyPostHog(request)
    // Follow-ups, summaries and stories pass the Ask guard here: the day's total, the website's pass for follow-ups
    // and each address's daily quota (src/ask-guard.ts). A question passes it in apiAskRouted, which knows its caller.
    const guardKind = askGuardKind(request.method, url.pathname, request.headers.get('user-agent'))
    if (guardKind && guardKind !== 'ask' && askGuardOn(env)) {
      const guard = await askGuard(request, env, guardKind)
      if (guard.refused) return withSecurityHeaders(guard.refused, url)
    }
    try {
      // A HEAD on a model route would run it as a GET; it has nothing to show, so it is refused.
      if (request.method === 'HEAD' && GENERATION_PATHS.test(url.pathname)) return withSecurityHeaders(new Response(null, { status: 405, headers: { allow: 'POST' } }), url)
      // The route table only matches GET, so a HEAD (curl -I, uptime probes)
      // used to fall through to the 404. Run it as a GET and drop the body.
      if (isApi && request.method === 'HEAD') {
        const got = await route(
          new Request(url.toString(), { method: 'GET', headers: request.headers }),
          url,
          env,
          ctx,
        )
        return withSecurityHeaders(new Response(null, got), url)
      }
      // Stored machine-written text (a record's brief, briefs, a bill summary in a search row) leaves with its
      // error notice, `machine_notice` (machine-notice.ts). Only here, at the reader's exit.
      return withSecurityHeaders(await storedNoticeResponse(await display(await route(request, url, env, ctx)), url.pathname), url)
    } catch (err) {
      // The detail goes to the log, never to the client: upstream error text
      // can carry request echoes and internal identifiers.
      console.error(JSON.stringify({ level: 'error', path: url.pathname, message: String(err) }))
      return withSecurityHeaders(json({ error: 'internal error' }, 500), url)
    }
  },

  // Cron: one daily edition across connected channels. See docs/DAILY-POST.md.
  async scheduled(controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    if (controller.cron === INDEXNOW_CRON) await runIndexNow(env, controller.scheduledTime)
    if (controller.cron === REPLY_EMAIL_CRON) {
      // Expiry and provider-ID cleanup also run while voice/community are paused.
      try {await expireVoiceSessions(env)} catch {console.error(JSON.stringify({event:'voice_housekeeping_failed'}))}
      try {await pruneAskGuard(env.COMMUNITY_DB, controller.scheduledTime)} catch {console.error(JSON.stringify({event:'ask_guard_prune_failed'}))}
      try {console.log('community-reply-emails', JSON.stringify(await deliverReplyEmails(env)))} catch {console.error(JSON.stringify({event:'community_reply_email_dispatch_failed'}))}
      await warmCatalog(env, _ctx)
      return
    }
    const result = await runSocialPublication(env, {
      now: controller.scheduledTime, personTopics: name => personTopicsFor(name, env, _ctx),
      sourceResponse: async (target, method = 'HEAD') => {
        const url = new URL(target)
        const request = new Request(target, { method })
        if (url.pathname.startsWith('/og/')) return serveOgImage(url, request, env, _ctx)
        const route = matchSeoRoute(url)
        if (!route) return new Response(null, { status: 404 })
        const meta = await buildMeta(route, url, request, env, _ctx)
        return new Response(null, { status: meta.card ? meta.status : 404 })
      },
    })
    console.log('daily-post', JSON.stringify({ cron: controller.cron, result }))
  },
} satisfies ExportedHandler<Env>
