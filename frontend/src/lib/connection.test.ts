import type { Edge } from '@xyflow/react'
import { describe, expect, it } from 'vitest'

import { node } from '@/test/fixtures'

import { connectionError, isValidConnection } from './connection'

const nodes = [
  node('in', 'input'),
  node('agent', 'agent'),
  node('excel', 'excel_tool'),
  node('fs', 'fs_tool'),
  node('out', 'output'),
]

const c = (
  source: string,
  target: string,
  targetHandle?: string | null,
  sourceHandle?: string | null,
) => ({
  source,
  target,
  sourceHandle: sourceHandle ?? null,
  targetHandle: targetHandle ?? null,
})

describe('connection rules', () => {
  it.each([
    ['input → agent.in', c('in', 'agent', 'in', 'out')],
    ['input → agent (default handle)', c('in', 'agent')],
    ['excel → agent.tools', c('excel', 'agent', 'tools', 'out')],
    ['fs → agent.tools', c('fs', 'agent', 'tools')],
    ['agent.out → output.in', c('agent', 'out', 'in', 'out')],
  ])('accepts %s', (_label, connection) => {
    expect(connectionError(connection, nodes, [])).toBeNull()
  })

  it.each([
    ['tool on agent.in', c('excel', 'agent', 'in'), 'poignée « tools »'],
    ['tool on output', c('fs', 'out', 'in'), 'poignée « tools »'],
    ['input on agent.tools', c('in', 'agent', 'tools'), "entrée de l'agent"],
    ['input → output', c('in', 'out'), "entrée de l'agent"],
    ['agent → input (loop)', c('agent', 'in'), 'bloc Sortie'],
    ['agent.tools as source', c('agent', 'out', 'in', 'tools'), 'bloc Sortie'],
    ['output as source', c('out', 'agent', 'in'), 'pas de sortie'],
    ['self loop', c('agent', 'agent', 'in'), 'lui-même'],
    ['unknown block', c('ghost', 'agent', 'in'), 'introuvable'],
  ])('refuses %s', (_label, connection, reason) => {
    expect(connectionError(connection, nodes, [])).toContain(reason)
    expect(isValidConnection(connection, nodes, [])).toBe(false)
  })

  it('refuses duplicates, even with an implicit default handle', () => {
    const edges: Edge[] = [{ id: 'e1', source: 'excel', target: 'agent', targetHandle: 'tools' }]

    expect(connectionError(c('excel', 'agent', 'tools'), nodes, edges)).toContain('existe déjà')
    expect(
      connectionError({ source: 'in', target: 'agent' }, nodes, [
        { id: 'e', source: 'in', target: 'agent' },
      ]),
    ).toContain('existe déjà')
  })
})
