import type { DonorDisclosureRecord, ReceiptSplit } from './donor-disclosure.js';
export function matchedGiftGuide(record: DonorDisclosureRecord | null): { question: string; answer: string; evidence: string } | null;

interface AnnualFlow extends DonorDisclosureRecord { target?: string }
export function annualReceipts(flows: readonly AnnualFlow[]): {
  period: string; total: number; donations: number; rows: {party: string; split: ReceiptSplit}[];
}[];
export function mountDonorAnnual(sections: HTMLElement, flows: readonly AnnualFlow[]): void;
