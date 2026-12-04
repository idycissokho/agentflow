import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { useRunStore } from '@/store/runStore'
import { exampleWorkflow } from '@/test/fixtures'
import { jsonResponse, renderWithClient, routeFetch } from '@/test/utils'

import { ChatPanel } from './ChatPanel'

describe('ChatPanel', () => {
  beforeEach(() => {
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    useRunStore.getState().newConversation()
    useIssuesStore.getState().clear()
  })

  it('shows the welcome message and starts a run', async () => {
    let sent: unknown = null
    routeFetch({
      'POST /workflows/wf-notes/runs': (init) => {
        sent = JSON.parse(init?.body as string)
        return jsonResponse(
          { run_id: 'r1', thread_id: 't1', events_url: '/runs/r1/events' },
          { status: 202 },
        )
      },
    })
    renderWithClient(<ChatPanel />)
    const user = userEvent.setup()

    expect(screen.getByText('Message prêt · bloc Entrée')).toBeInTheDocument()
    expect(screen.getByText(/Calcule la moyenne de chaque étudiant/)).toBeInTheDocument()
    await user.type(screen.getByLabelText("Message pour l'agent"), 'Calcule les moyennes{Enter}')

    expect(await screen.findByText("L'agent travaille…")).toBeInTheDocument()
    expect(sent).toEqual({ message: 'Calcule les moyennes', thread_id: null })
    expect(useRunStore.getState()).toMatchObject({ runId: 'r1', threadId: 't1' })
    expect(screen.getByText('Calcule les moyennes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
  })

  it('saves pending changes first, then reports blocking issues on the canvas', async () => {
    useCanvasStore.getState().setName('Modifié')
    const order: string[] = []
    routeFetch({
      'PUT /workflows/wf-notes': () => {
        order.push('PUT')
        return jsonResponse(exampleWorkflow(), { headers: { ETag: '"2"' } })
      },
      'POST /workflows/wf-notes/runs': () => {
        order.push('RUN')
        return jsonResponse(
          {
            type: 'https://agentflow.local/problems/workflow-invalid',
            title: 'Workflow invalide',
            status: 422,
            detail: 'Corrigez',
            errors: [
              {
                node_id: 'agent',
                edge_id: null,
                code: 'MODEL_MISSING',
                message: 'm',
                severity: 'error',
              },
            ],
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        )
      },
    })
    renderWithClient(<ChatPanel />)
    const user = userEvent.setup()

    await user.type(screen.getByLabelText("Message pour l'agent"), 'Go')
    await user.click(screen.getByRole('button', { name: 'Envoyer' }))

    expect(await screen.findByText(/Workflow invalide : corrigez les blocs/)).toBeInTheDocument()
    expect(order).toEqual(['PUT', 'RUN'])
    expect(useIssuesStore.getState().byNode.agent?.[0]?.code).toBe('MODEL_MISSING')
    expect(useRunStore.getState().status).toBe('failed')
  })

  it('reuses the conversation thread when memory is on', async () => {
    useRunStore.setState({ threadId: 't-prev', status: 'completed' })
    let sent: unknown = null
    routeFetch({
      'POST /workflows/wf-notes/runs': (init) => {
        sent = JSON.parse(init?.body as string)
        return jsonResponse({ run_id: 'r2', thread_id: 't-prev', events_url: '' }, { status: 202 })
      },
    })
    renderWithClient(<ChatPanel />)

    await userEvent
      .setup()
      .type(screen.getByLabelText("Message pour l'agent"), 'Et ensuite ?{Enter}')

    expect(await screen.findByText("L'agent travaille…")).toBeInTheDocument()
    expect(sent).toEqual({ message: 'Et ensuite ?', thread_id: 't-prev' })
  })

  it('renders agent answers as Markdown', () => {
    useRunStore.setState({
      messages: [
        {
          id: 'a',
          role: 'agent',
          content: '| Rang | Nom |\n|---|---|\n| 1 | Sall |',
          format: 'markdown',
        },
      ],
    })
    renderWithClient(<ChatPanel />)

    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Sall' })).toBeInTheDocument()
  })
})
