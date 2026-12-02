import { renderHook } from '@testing-library/react'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useRunStore } from '@/store/runStore'

import { useRunEvents } from './useRunEvents'

class FakeEventSource {
  static last: FakeEventSource | null = null
  readonly url: string
  closed = false
  private listeners = new Map<string, (e: MessageEvent<string>) => void>()

  constructor(url: string) {
    this.url = url
    FakeEventSource.last = this
  }

  addEventListener(type: string, listener: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, listener)
  }

  removeEventListener(type: string) {
    this.listeners.delete(type)
  }

  close() {
    this.closed = true
  }

  emit(type: string, data: Record<string, unknown>) {
    this.listeners.get(type)?.(new MessageEvent(type, { data: JSON.stringify(data) }))
  }
}

const frame = (seq: number, nodeId: string | null, payload: Record<string, unknown> = {}) => ({
  run_id: 'r1',
  seq,
  ts: '2026-12-05T10:00:00Z',
  node_id: nodeId,
  payload,
})

describe('useRunEvents', () => {
  beforeEach(() => {
    FakeEventSource.last = null
    vi.stubGlobal('EventSource', FakeEventSource)
    useRunStore.getState().newConversation()
    useRunStore.getState().attach('r1', 't1')
  })

  it('subscribes to the run stream and applies named events', () => {
    renderHook(() => {
      useRunEvents('r1')
    })
    const source = FakeEventSource.last!

    act(() => {
      source.emit('node_start', frame(1, 'agent'))
      source.emit('message', frame(2, 'out', { content: 'Bonjour', format: 'markdown' }))
    })

    expect(source.url).toBe('/api/runs/r1/events')
    expect(useRunStore.getState().nodeStatus.agent).toBe('running')
    expect(useRunStore.getState().messages.at(-1)?.content).toBe('Bonjour')
    expect(source.closed).toBe(false)

    act(() => {
      source.emit('end', frame(3, null, { status: 'completed', summary: 's' }))
    })
    expect(source.closed).toBe(true)
    expect(useRunStore.getState().status).toBe('completed')
  })

  it('closes the stream on unmount and does nothing without a run', () => {
    const { unmount, rerender } = renderHook(
      ({ id }: { id: string | null }) => {
        useRunEvents(id)
      },
      { initialProps: { id: null as string | null } },
    )
    expect(FakeEventSource.last).toBeNull()

    rerender({ id: 'r1' })
    const source = FakeEventSource.last!
    unmount()

    expect(source.closed).toBe(true)
  })
})
