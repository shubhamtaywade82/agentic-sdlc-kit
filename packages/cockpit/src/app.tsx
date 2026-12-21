import { useCallback, useEffect, useState } from 'react';
import type { DashboardSnapshot } from '@agentic-sdlc-kit/contracts';
import { Box, Text, useApp, useInput, useWindowSize } from '@nemesis-oss/termina-core';
import { ScrollBox, Tabs } from '@nemesis-oss/termina-ui';

const REFRESH_INTERVAL_MS = 5000;
// Header (may wrap to 2 rows) + tab bar + error line + key hints + padding.
const CHROME_ROWS = 7;
const MIN_PANE_ROWS = 3;

export interface CockpitProps {
  load: () => Promise<DashboardSnapshot>;
}

function Header({ snapshot }: { snapshot: DashboardSnapshot }) {
  const { root, branch, headSha } = snapshot.repository;
  return (
    <Box>
      <Text bold>{root ?? 'no repository'}</Text>
      <Text dimColor> {branch ?? 'no branch'} @ {headSha?.slice(0, 7) ?? 'no HEAD'}</Text>
    </Box>
  );
}

function RunsPane({ runs }: { runs: DashboardSnapshot['runs'] }) {
  if (runs.status !== 'ok') return <Text color="yellow">runs: {runs.status} — {runs.reason ?? ''}</Text>;
  if (runs.items.length === 0) return <Text dimColor>runs: none</Text>;
  return (
    <Box flexDirection="column">
      {runs.items.map((run) => {
        const counts = run.tasks.counts;
        const progress = counts === null ? 'tasks unknown' : `${counts.completed}/${counts.total ?? '?'} done`;
        return (
          <Box key={run.featureId} flexDirection="column">
            <Text>
              <Text bold>{run.featureId}</Text> ({run.status}): {run.requiredAction} — {progress}
            </Text>
            <Text dimColor>  next: {run.nextInvocation}</Text>
          </Box>
        );
      })}
    </Box>
  );
}

function ReviewsPane({ reviews }: { reviews: DashboardSnapshot['reviews'] }) {
  if (reviews.status !== 'ok') return <Text color="yellow">reviews: {reviews.status} — {reviews.reason ?? ''}</Text>;
  if (reviews.items.length === 0) return <Text dimColor>reviews: none</Text>;
  return (
    <Box flexDirection="column">
      {reviews.items.map((review) => (
        <Text key={review.runId} color={review.counts.confirmedOpen > 0 ? 'red' : 'green'}>
          review {review.runId} ({review.stage}): {review.counts.confirmedOpen} confirmed open,{' '}
          {review.counts.hypotheses} hypotheses
        </Text>
      ))}
    </Box>
  );
}

/** Pure render of one snapshot state; split from Cockpit so it can be tested without effects. */
export function CockpitView({ snapshot, loadError }: { snapshot: DashboardSnapshot | null; loadError: string | null }) {
  const { rows } = useWindowSize();
  const paneHeight = Math.max(MIN_PANE_ROWS, rows - CHROME_ROWS);
  return (
    <Box flexDirection="column" paddingX={1}>
      {snapshot === null ? <Text dimColor>loading…</Text> : <Header snapshot={snapshot} />}
      {snapshot !== null && (
        <Tabs
          tabs={[
            {
              id: 'runs',
              label: `Runs (${snapshot.runs.items.length})`,
              content: (
                <ScrollBox height={paneHeight}>
                  <RunsPane runs={snapshot.runs} />
                </ScrollBox>
              ),
            },
            {
              id: 'reviews',
              label: `Reviews (${snapshot.reviews.items.length})`,
              content: (
                <ScrollBox height={paneHeight}>
                  <ReviewsPane reviews={snapshot.reviews} />
                </ScrollBox>
              ),
            },
          ]}
        />
      )}
      {loadError !== null && <Text color="red">refresh failed: {loadError}</Text>}
      <Text dimColor>←/→ tab · ↑/↓ scroll · r refresh · q quit</Text>
    </Box>
  );
}

/** Live read-only view of a DashboardSnapshot; `←/→` switches tab, `↑/↓` scrolls, `r` refreshes, `q` quits. */
export function Cockpit({ load }: CockpitProps) {
  const { exit } = useApp();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    load().then(
      (next) => {
        setSnapshot(next);
        setLoadError(null);
      },
      (error: unknown) => setLoadError(error instanceof Error ? error.message : String(error)),
    );
  }, [load]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  useInput((input) => {
    if (input === 'q') exit();
    if (input === 'r') refresh();
  });

  return <CockpitView snapshot={snapshot} loadError={loadError} />;
}
