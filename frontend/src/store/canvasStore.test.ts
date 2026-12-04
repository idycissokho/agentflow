import { EdgeChangeset, NodeChangeset } from '@xyflow/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { exampleWithDefaults, exampleWorkflow } from '@/test/fixtures'

import { useCanvasStore } from './canvasStore'

const store = () => useCanvasStore.getState()

describe('canvas store', () => {
  beforeEach(() => {
    store().reset()
  })

  it('adds blocks with readable unique ids and selects them', () => {
    expect(store().addNode('excel_tool', { x: 1, y: 2 })).toBe('excel')
    expect(store().addNode('excel_tool', { x: 1, y: 2 })).toBe('excel-2')
    expect(store().selectedNodeId).toBe('excel-2')
    expect(store().nodes[0]!.data).toMatchObject({ root: 'data', allow_write: false })
    expect(store().dirty).toBe(true)
  })

  it('connects only valid pairs', () => {
    store().addNode('input', { x: 0, y: 0 })
    store().addNode('agent', { x: 0, y: 0 })
    store().addNode('fs_tool', { x: 0, y: 0 })

    store().onConnect({ source: 'in', target: 'agent', sourceHandle: 'out', targetHandle: 'in' })
    store().onConnect({ source: 'fs', target: 'agent', sourceHandle: 'out', targetHandle: 'in' })
    store().onConnect({ source: 'fs', target: 'agent', sourceHandle: 'out', targetHandle: 'tools' })

    expect(store().edges.map((e) => [e.source, e.targetHandle])).toEqual([
      ['in', 'in'],
      ['fs', 'tools'],
    ])
  })

  it('updates block data and removes blocks with their edges', () => {
    store().load(exampleWorkflow(), 2)

    store().updateNodeData('agent', { model: 'gemini-2.5-flash' })
    store().selectNode('fs')
    store().removeNode('fs')

    const agent = store().nodes.find((n) => n.id === 'agent')!
    expect(agent.data).toMatchObject({ model: 'gemini-2.5-flash', max_iterations: 50 })
    expect(store().nodes.map((n) => n.id)).not.toContain('fs')
    expect(store().edges.some((e) => e.source === 'fs')).toBe(false)
    expect(store().selectedNodeId).toBeNull()
  })

  it('loads, exports and tracks the saved state', () => {
    const before = store().revision
    store().load(exampleWorkflow(), 3)

    expect(store().revision).toBe(before + 1)
    expect(store().dirty).toBe(false)
    expect(store().version).toBe(3)
    expect(store().toWorkflow()).toEqual({ ...exampleWithDefaults(), viewport: null })

    store().setName('Autre nom')
    expect(store().dirty).toBe(true)
    store().markSaved(4)
    expect([store().dirty, store().version]).toEqual([false, 4])
  })

  it('applies React Flow changesets; selection alone does not dirty the workflow', () => {
    store().load(exampleWorkflow(), 1)

    store().onNodesChange(new NodeChangeset([{ type: 'select', id: 'agent', selected: true }]))
    expect(store().dirty).toBe(false)

    store().onNodesChange(
      new NodeChangeset([{ type: 'position', id: 'agent', position: { x: 9, y: 9 } }]),
    )
    expect(store().nodes.find((n) => n.id === 'agent')!.position).toEqual({ x: 9, y: 9 })
    expect(store().dirty).toBe(true)

    store().selectNode('out')
    store().onNodesChange(new NodeChangeset([{ type: 'remove', id: 'out' }]))
    store().onEdgesChange(new EdgeChangeset([{ type: 'remove', id: 'e4' }]))
    expect(store().selectedNodeId).toBeNull()
    expect(store().edges.map((e) => e.id)).toEqual(['e1', 'e2', 'e3'])
  })

  it('keeps the viewport for the next save', () => {
    store().setViewport({ x: 1, y: 2, zoom: 1.5 })

    expect(store().toWorkflow().viewport).toEqual({ x: 1, y: 2, zoom: 1.5 })
  })
})
