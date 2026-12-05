/**
 * Request ceilings shared by research, orchestration and answer writing. Awaited I/O is wall time, not CPU time.
 *
 * These are ceilings, not targets. The research model decides how deep a question goes: a lookup finishes in a
 * round or two, an investigation keeps reading and joining sources until it calls finish. Nothing here classifies
 * a question as hard; the ceilings only stop a run that has not stopped itself.
 *
 * Time is set by the shipped apps, not by cost. Every app build in the stores (1.1.4, 1.1.5, 1.1.7) gives up
 * 120 s after the question is sent unless answer text has arrived, and the research route sends its answer at the
 * end. So research and writing share ASK_HARD_WALL_MS, and the whole request, the routed fallback included, ends
 * inside ASK_TOTAL_WALL_MS. The apps' 85 s stall timer is reset by the "reading" status each model turn sends.
 */
export const ASK_HARD_WALL_MS = 100_000
/** One request from arrival to its last byte: under the apps' 120 s deadline, with room for the network. */
export const ASK_TOTAL_WALL_MS = 112_000
/** What a lookup should take. Told to the model as a guide; nothing is cut off at it. */
export const ASK_ANSWER_TARGET_MS = 30_000
export const ASK_MAX_TOOL_CALLS = 40
export const ASK_MAX_ROUNDS = 20
/** The older planner writes its whole plan in one call; its plan length and its 60 s allowance are unchanged. */
export const ASK_PLANNER_MAX_STEPS = 16
export const ASK_PLANNER_WALL_MS = 60_000
export const ASK_MAX_MODEL_USD = 1
/** Keep a conservative allowance for the legacy answer path when research cannot return checked evidence. */
export const ASK_FALLBACK_RESERVE_USD = 0.05
/** Tokens across every turn of one question. Each turn resends the conversation, so twenty rounds add up to far more than eight did. */
export const ASK_DEFAULT_TOKENS = 2_000_000
export const ASK_MAX_TOKENS = 2_400_000
export const ASK_TURN_OUTPUT_TOKENS = 1_800
export const ASK_RESULT_BYTES = 16_384
export const ASK_TOOL_WALL_MS = 20_000
export const ASK_WRITING_RESERVE_MS = 4_000
/** A long run keeps more of its time for the writer: the writer's own cap is 8 s, and a run that researches to its
 *  wall with 4 s left would fall back to record lines instead of a written answer. A tenth of the wall, up to this. */
export const ASK_WRITING_RESERVE_MAX_MS = 10_000

/** Unknown billing keeps the reserved ceiling charged against this question as well as the daily ledger. */
export async function reserveQuestionTurn(
  stats: { reservedCostUsd?: number }, amount: number,
  budget: import('./research-budget').ResearchDailyBudget,
): Promise<import('./research-budget').ResearchReservation | null> {
  if (!Number.isFinite(amount) || amount <= 0 || (stats.reservedCostUsd ?? 0) + amount > ASK_MAX_MODEL_USD) throw new Error('question_spend')
  const reservation = await budget.reserve(amount)
  if (!reservation) return null
  stats.reservedCostUsd = (stats.reservedCostUsd ?? 0) + amount
  let settled = false
  return { async settle(actual) {
    if (settled) return
    settled = true
    await reservation.settle(actual)
    if (actual !== undefined && Number.isFinite(actual) && actual >= 0) stats.reservedCostUsd = Math.max(0, (stats.reservedCostUsd ?? 0) - amount + actual)
  } }
}
