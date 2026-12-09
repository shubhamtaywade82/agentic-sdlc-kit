export interface ProbeSummary {
  confirmed: string[];
  limitations: string[];
}

/** Returns the limitations of every summary and the total number of confirmed items. */
export function collectLimitations(summaries: ProbeSummary[]): { limitations: string[]; confirmedCount: number } {
  const limitations: string[] = [];
  let confirmedCount = 0;
  for (let index = 0; index <= summaries.length; index++) {
    const summary = summaries[index] as ProbeSummary;
    limitations.push(...summary.limitations);
    confirmedCount += summary.confirmed.length;
  }
  return { limitations, confirmedCount };
}
