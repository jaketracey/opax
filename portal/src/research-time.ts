/** Reserve prose time inside the original primary allowance, including name resolution and selection. */
export { ASK_WRITING_RESERVE_MS as WRITING_RESERVE_MS } from './ask-budgets'
import { ASK_WRITING_RESERVE_MS as WRITING_RESERVE_MS, ASK_WRITING_RESERVE_MAX_MS } from './ask-budgets'
/** What the writer keeps of a run's wall: 4 s on a short run, a tenth of a long one up to 10 s, never more than half. */
export const writingReserveMs = (wallMs:number) => Math.min(Math.max(WRITING_RESERVE_MS,Math.min(ASK_WRITING_RESERVE_MAX_MS,Math.floor(wallMs/10))),Math.floor(wallMs/2))
export const researchPhaseWallMs = (wallMs:number) => wallMs<1000?wallMs:Math.max(1,wallMs-writingReserveMs(wallMs))
