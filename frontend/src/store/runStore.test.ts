import { beforeEach, describe, expect, it } from 'vitest'

import { exampleWorkflow } from '@/test/fixtures'
import { ev, resetSeq } from '@/test/events'

import { useCanvasStore } from './canvasStore'
import { useRunStore } from './runStore'

const run = () => useRunStore.getState()
const WRITE = {
  tool_call_id: 'w1',
  tool: 'excel_ecrire_cellules',
  args: { cellules: { F1: 'Moyenne' } },
}

describe('run store', () => {
  beforeEach(() => {
    resetSeq()
    run().newConversation()
    run().begin('Calcule les moyennes')
    run().attach('r1', 't1')
  })

  it('lights blocks, builds the trace and waits for decisions', () => {
    for (const e of [
      ev('run_start', null, { thread_id: 't1' }),
      ev('node_start', 'agent'),
      ev('node_end', 'agent'),
      ev('tool_call', 'excel', WRITE),
      ev('interrupt', 'agent', { actions: [{ ...WRITE, description: 'Écrit' }] }),
    ]) {
      run().applyEvent(e)
    }

    expect(run().status).toBe('awaiting_decision')
    expect(run().nodeStatus).toEqual({ agent: 'awaiting' })
    expect(run().pending.map((a) => a.tool_call_id)).toEqual(['w1'])
    expect(run().trace).toEqual([
      {
        toolCallId: 'w1',
        tool: 'excel_ecrire_cellules',
        nodeId: 'excel',
        args: { cellules: { F1: 'Moyenne' } },
        result: null,
        durationMs: null,
        isError: false,
      },
    ])

    run().clearPending()
    expect(run().status).toBe('running')

    for (const e of [
      ev('node_start', 'excel'),
      ev('node_end', 'excel'),
      ev('tool_result', 'excel', {
        tool_call_id: 'w1',
        tool: 'excel_ecrire_cellules',
        result: 'ok',
        duration_ms: 12,
        is_error: false,
      }),
      ev('node_start', 'out'),
      ev('message', 'out', { content: '**Fait**', format: 'markdown' }),
      ev('node_end', 'out'),
      ev('end', null, { status: 'completed', summary: 'Fait' }),
    ]) {
      run().applyEvent(e)
    }

    expect(run().status).toBe('completed')
    expect(run().nodeStatus).toEqual({ agent: 'awaiting', excel: 'done', out: 'done' })
    expect(run().trace[0]).toMatchObject({ result: 'ok', durationMs: 12, isError: false })
    expect(run().messages.map((m) => [m.role, m.content])).toEqual([
      ['user', 'Calcule les moyennes'],
      ['agent', '**Fait**'],
    ])
  })

  it('marks failing tools in red and keeps the error after node_end', () => {
    run().applyEvent(ev('node_start', 'fs'))
    run().applyEvent(
      ev('tool_result', 'fs', {
        tool_call_id: 'x',
        tool: 'fs_lire_texte',
        result: 'Refusé',
        is_error: true,
      }),
    )
    run().applyEvent(ev('node_end', 'fs'))

    expect(run().nodeStatus.fs).toBe('error')
    expect(run().trace[0]).toMatchObject({ toolCallId: 'x', isError: true, args: {} })
  })

  it('ignores replayed events and events of another run', () => {
    const first = ev('message', 'out', { content: 'un' })
    run().applyEvent(first)
    run().applyEvent(first)
    run().applyEvent(ev('message', 'out', { content: 'autre run' }, 'r2'))

    expect(run().messages.filter((m) => m.role === 'agent')).toHaveLength(1)
  })

  it('reports errors and start failures in the chat', () => {
    run().applyEvent(ev('error', null, { code: 'run_failed', message: 'Quota dépassé' }))
    run().applyEvent(ev('end', null, { status: 'failed' }))
    run().fail('Workflow invalide')

    expect(run().status).toBe('failed')
    expect(
      run()
        .messages.slice(-2)
        .map((m) => [m.role, m.content]),
    ).toEqual([
      ['system', 'Quota dépassé'],
      ['system', 'Workflow invalide'],
    ])
  })

  it('keeps the thread between messages until a new conversation', () => {
    run().begin('suite')
    expect(run().threadId).toBe('t1')
    expect(run().nodeStatus).toEqual({})

    run().newConversation()
    expect([run().threadId, run().messages]).toEqual([null, []])
  })

  it('builds the processing chain with readable labels', () => {
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    for (const e of [
      ev('node_start', 'agent'),
      ev('node_end', 'agent'),
      ev('tool_call', 'excel', {
        tool_call_id: 'r1',
        tool: 'excel_lire_plage',
        args: { feuille: 'Infos', plage: 'A1:C9' },
      }),
      ev('tool_call', 'excel', WRITE),
      ev('interrupt', 'agent', { actions: [{ ...WRITE, description: 'Écrit' }] }),
    ]) {
      run().applyEvent(e)
    }
    expect(run().steps.map((st) => [st.label, st.state])).toEqual([
      ['Message reçu', 'done'],
      ["L'agent réfléchit", 'done'],
      ['Excel · lire « Infos » A1:C9', 'queued'],
      ['Excel · écrire des cellules', 'waiting'],
    ])

    for (const e of [
      ev('node_start', 'excel'),
      ev('tool_result', 'excel', {
        tool_call_id: 'r1',
        tool: 'excel_lire_plage',
        result: '{}',
        is_error: false,
      }),
      ev('node_end', 'excel'),
      ev('tool_result', 'excel', {
        tool_call_id: 'w1',
        tool: 'excel_ecrire_cellules',
        result: 'refusé',
        is_error: true,
      }),
      ev('node_start', 'out'),
      ev('message', 'out', { content: 'ok' }),
      ev('node_end', 'out'),
      ev('end', null, { status: 'completed' }),
    ]) {
      run().applyEvent(e)
    }
    expect(
      run()
        .steps.slice(2)
        .map((st) => [st.label, st.state]),
    ).toEqual([
      ['Excel · lire « Infos » A1:C9', 'done'],
      ['Excel · écrire des cellules', 'error'],
      ['Réponse rédigée', 'done'],
      ['Terminé', 'done'],
    ])
  })

  it('closes the chain with a failure step', () => {
    run().applyEvent(ev('error', null, { message: 'x' }))
    run().applyEvent(ev('end', null, { status: 'failed' }))

    expect(
      run()
        .steps.slice(-2)
        .map((st) => [st.label, st.state]),
    ).toEqual([
      ['Erreur', 'error'],
      ['Échec', 'error'],
    ])
  })
})
