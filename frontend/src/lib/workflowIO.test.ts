import { describe, expect, it } from 'vitest'

import { exampleWithDefaults, exampleWorkflow } from '@/test/fixtures'

import { fromWorkflow, newWorkflowId, parseWorkflowFile, toWorkflow } from './workflowIO'

describe('workflow JSON', () => {
  it('round-trips the demo workflow', () => {
    const wf = exampleWorkflow()
    wf.viewport = { x: 5, y: 6, zoom: 0.9 }

    const { meta, nodes, edges, viewport } = fromWorkflow(wf)
    const back = toWorkflow(meta, nodes, edges, viewport)

    expect(back).toEqual({ ...exampleWithDefaults(), viewport: wf.viewport })
  })

  it('completes missing block data with defaults and drops UI fields', () => {
    const { nodes, edges } = fromWorkflow({
      schema_version: 1,
      id: 'w',
      name: 'W',
      nodes: [{ id: 'a', type: 'agent' }],
      edges: [{ id: 'e', source: 'a', target: 'b' }],
    })
    const selected = { ...nodes[0]!, selected: true, measured: { width: 10, height: 10 } }

    const out = toWorkflow({ id: 'w', name: 'W' }, [selected], edges, null)

    expect(out.nodes?.[0]).toEqual({
      id: 'a',
      type: 'agent',
      position: { x: 0, y: 0 },
      data: {
        provider: null,
        model: '',
        temperature: 0,
        system_prompt: '',
        max_iterations: 50,
        memory: true,
      },
    })
    expect(out.edges).toEqual([{ id: 'e', source: 'a', target: 'b' }])
    expect(out.viewport).toBeNull()
  })

  it('parses a valid file', () => {
    expect(parseWorkflowFile(JSON.stringify(exampleWorkflow())).id).toBe('wf-notes')
  })

  it.each([
    ['not json', "Le fichier n'est pas un JSON valide."],
    [
      JSON.stringify({ ...exampleWorkflow(), schema_version: 2 }),
      'Workflow invalide (schema_version)',
    ],
    [JSON.stringify({ ...exampleWorkflow(), id: 'bad id' }), 'identifiant invalide'],
    [
      JSON.stringify({ ...exampleWorkflow(), nodes: [{ id: 'x', type: 'python' }] }),
      'Workflow invalide (nodes.0.type)',
    ],
  ])('rejects invalid files with a readable message', (text, message) => {
    expect(() => parseWorkflowFile(text)).toThrow(message)
  })

  it('generates short workflow ids', () => {
    expect(newWorkflowId()).toMatch(/^wf-[0-9a-f]{8}$/)
  })
})
