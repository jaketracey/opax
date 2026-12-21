export const PARTY_MONEY_BUCKETS: number;
export function partyFold(s: string): string;
export function partyMoneyBucket(folded: string): number;
export function partyMoneyBucketPath(graphPath: string, bucket: number): string;
export function partyOverviewPath(graphPath: string): string;
export function partyOverview(data: {rows: Record<string,unknown>[]; label: string; scope?: string}): {
  label:string; scope?:string; sources:number; value:number; largest:{label:string;href?:string;total:number}[]
};
