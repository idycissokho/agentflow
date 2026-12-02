import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore } from '@/store/runStore'
import { exampleWorkflow } from '@/test/fixtures'
import { jsonResponse, renderWithClient, routeFetch } from '@/test/utils'

import { RunHistory } from './RunHistory'

const summary = (id: string, status: string, message: string) => ({
  run_id: id,
  workflow_id: 'wf-notes',
  thread_id: 't1',
  status,
  message,
  summary: status === 'completed' ? 'Moyennes calculées.' : null,
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:01:00Z',
})

const frame = (seq: number, event: string, nodeId: string | null, payload = {}) => ({
  run_id: 'r1',
  seq,
  ts: '2026-12-05T10:00:00Z',
  event,
  node_id: nodeId,
  payload,
})

describe('RunHistory', () => {
  beforeEach(() => {
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    useRunStore.getState().newConversation()
  })

  it('asks to save an unsaved workflow first', () => {
    useCanvasStore.getState().load(exampleWorkflow(), null)
    renderWithClient(<RunHistory onOpen={vi.fn()} />)

    expect(screen.getByText(/Enregistrez le workflow/)).toBeInTheDocument()
  })

  it('lists runs and replays one on the canvas and in the chat', async () => {
    routeFetch({
      'GET /workflows/wf-notes/runs': () =>
        jsonResponse([
          summary('r1', 'completed', 'Calcule les moyennes'),
          summary('r0', 'failed', 'Essai'),
        ]),
      'GET /runs/r1': () =>
        jsonResponse({
          ...summary('r1', 'completed', 'Calcule les moyennes'),
          events: [
            frame(1, 'run_start', null, { thread_id: 't1' }),
            frame(2, 'node_start', 'agent'),
            frame(3, 'node_end', 'agent'),
            frame(4, 'tool_call', 'excel', {
              tool_call_id: 'c1',
              tool: 'excel_lister_feuilles',
              args: { fichier: 'notes_M2GL.xlsx' },
            }),
            frame(5, 'tool_result', 'excel', {
              tool_call_id: 'c1',
              tool: 'excel_lister_feuilles',
              result: '{}',
              duration_ms: 3,
              is_error: false,
            }),
            frame(6, 'message', 'out', { content: 'Moyennes calculées.', format: 'markdown' }),
            frame(7, 'end', null, { status: 'completed', summary: 'Moyennes calculées.' }),
          ],
        }),
    })
    const onOpen = vi.fn()
    renderWithClient(<RunHistory onOpen={onOpen} />)
    const user = userEvent.setup()

    expect(await screen.findByText('Calcule les moyennes')).toBeInTheDocument()
    expect(screen.getByText('terminé')).toBeInTheDocument()
    expect(screen.getByText('échec')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Calcule les moyennes/ }))

    expect(onOpen).toHaveBeenCalled()
    const run = useRunStore.getState()
    expect(run).toMatchObject({ runId: 'r1', threadId: 't1', status: 'completed', lastSeq: 7 })
    expect(run.nodeStatus).toEqual({ agent: 'done' })
    expect(run.trace).toHaveLength(1)
    expect(run.messages.map((m) => [m.role, m.content])).toEqual([
      ['user', 'Calcule les moyennes'],
      ['agent', 'Moyennes calculées.'],
    ])
  })

  it('shows an empty state and load errors', async () => {
    routeFetch({
      'GET /workflows/wf-notes/runs': () => jsonResponse([summary('gone', 'completed', 'Ancien')]),
      'GET /runs/gone': () =>
        jsonResponse(
          {
            type: 'x/not-found',
            title: 'Introuvable',
            status: 404,
            detail: 'Exécution introuvable : gone',
            errors: [],
          },
          { status: 404 },
        ),
    })
    renderWithClient(<RunHistory onOpen={vi.fn()} />)

    await userEvent.setup().click(await screen.findByRole('button', { name: /Ancien/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Exécution introuvable : gone')
  })
})
