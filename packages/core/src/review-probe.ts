export interface ProbeSummary {
  confirmed?: string[];
  limitations?: string[];
}

/** Returns every limitation across the summaries, followed by the count of confirmed items. */
export function collectLimitations(summaries: ProbeSummary[]): { limitations: string[]; confirmedCount: number } {
  const limitations: string[] = [];
  let confirmedCount = 0;
  for (const summary of summaries) {
    limitations.push(...summary.limitations);
    confirmedCount += summary.confirmed.length;
  }
  return { limitations, confirmedCount };
}
