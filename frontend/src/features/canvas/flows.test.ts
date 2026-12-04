import { describe, expect, it } from 'vitest'

import type { RunStep } from '@/store/runStore'
import { node } from '@/test/fixtures'

import { edgeFlow, type RunView } from './flows'

const nodes = [
  node('in', 'input'),
  node('agent', 'agent'),
  node('excel', 'excel_tool'),
  node('fs', 'fs_tool'),
  node('out', 'output'),
]
const step = (
  id: string,
  kind: RunStep['kind'],
  state: RunStep['state'],
  nodeId: string | null = null,
): RunStep => ({
  id,
  label: id,
  kind,
  state,
  nodeId,
})
const view = (partial: Partial<RunView>): RunView => ({
  status: 'running',
  nodeStatus: {},
  steps: [],
  ...partial,
})
const IN = { source: 'in', target: 'agent' }
const EXCEL = { source: 'excel', target: 'agent' }
const OUT = { source: 'agent', target: 'out' }

describe('edgeFlow', () => {
  it('is idle when nothing runs', () => {
    for (const e of [IN, EXCEL, OUT]) {
      expect(edgeFlow(e, nodes, view({ status: 'idle' }))).toEqual({ flow: null, state: null })
    }
  })

  it('sends the message from the input to the agent first', () => {
    expect(edgeFlow(IN, nodes, view({ status: 'starting' })).flow).toBe('forward')
    const thinking = view({
      steps: [step('m', 'message', 'done'), step('t1', 'think', 'running', 'agent')],
    })
    expect(edgeFlow(IN, nodes, thinking)).toEqual({ flow: 'forward', state: 'done' })
  })

  it('flows from the agent to the tool while the tool works, then back with the result', () => {
    const calling = view({ nodeStatus: { excel: 'running' } })
    expect(edgeFlow(EXCEL, nodes, calling)).toEqual({ flow: 'backward', state: null })

    const back = view({
      nodeStatus: { excel: 'done' },
      steps: [step('c1', 'tool', 'done', 'excel'), step('t2', 'think', 'running', 'agent')],
    })
    expect(edgeFlow(EXCEL, nodes, back)).toEqual({ flow: 'forward', state: 'done' })
    expect(edgeFlow({ source: 'fs', target: 'agent' }, nodes, back).flow).toBeNull()
  })

  it('marks a failing tool link in red', () => {
    expect(edgeFlow(EXCEL, nodes, view({ nodeStatus: { excel: 'error' } })).state).toBe('error')
  })

  it('carries the answer to the output, then stays green', () => {
    expect(edgeFlow(OUT, nodes, view({ nodeStatus: { out: 'running' } })).flow).toBe('forward')
    expect(edgeFlow(OUT, nodes, view({ nodeStatus: { out: 'done' } }))).toEqual({
      flow: null,
      state: 'done',
    })
  })

  it('ignores links between other blocks', () => {
    expect(edgeFlow({ source: 'in', target: 'out' }, nodes, view({}))).toEqual({
      flow: null,
      state: null,
    })
  })
})
