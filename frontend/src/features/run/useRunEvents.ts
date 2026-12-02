import { useEffect } from 'react'

import { api, type RunEvent } from '@/api/client'
import { useRunStore } from '@/store/runStore'

export const EVENT_TYPES = [
  'run_start',
  'node_start',
  'node_end',
  'tool_call',
  'tool_result',
  'interrupt',
  'message',
  'error',
  'end',
] as const satisfies readonly RunEvent['event'][]

/**
 * Subscribe to the SSE stream of a run. The browser reconnects by itself and sends
 * `Last-Event-ID`; already applied events are ignored by `seq`. Closed on `end` and on unmount.
 */
export function useRunEvents(runId: string | null): void {
  const applyEvent = useRunStore((s) => s.applyEvent)

  useEffect(() => {
    if (!runId) return
    const source = new EventSource(api.eventsUrl(runId))
    const listeners = EVENT_TYPES.map((type) => {
      const listener = (message: MessageEvent<string>) => {
        const data = JSON.parse(message.data) as Omit<RunEvent, 'event'>
        applyEvent({ ...data, event: type })
        if (type === 'end') source.close()
      }
      source.addEventListener(type, listener)
      return [type, listener] as const
    })
    return () => {
      for (const [type, listener] of listeners) source.removeEventListener(type, listener)
      source.close()
    }
  }, [runId, applyEvent])
}
