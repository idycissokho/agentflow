import type { RunEvent } from '@/api/client'

let seq = 0

/** Build a run event with an increasing `seq` (call `resetSeq()` between tests). */
export function ev(
  event: RunEvent['event'],
  nodeId: string | null = null,
  payload: Record<string, unknown> = {},
  runId = 'r1',
): RunEvent {
  seq += 1
  return { run_id: runId, seq, ts: '2026-12-05T10:00:00Z', event, node_id: nodeId, payload }
}

export function resetSeq(): void {
  seq = 0
}
