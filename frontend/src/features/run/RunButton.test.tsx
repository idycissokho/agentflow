import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCanvasStore } from '@/store/canvasStore'
import { useRunStore } from '@/store/runStore'
import { useUiStore } from '@/store/uiStore'
import { exampleWorkflow } from '@/test/fixtures'
import { jsonResponse, renderWithClient, routeFetch } from '@/test/utils'

import { RunButton } from './RunButton'
import { RunTimeline } from './RunTimeline'

describe('RunButton', () => {
  beforeEach(() => {
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    useRunStore.getState().newConversation()
    useUiStore.setState({ draft: '', runPanelTick: 0 })
  })

  it('opens the execution panel when no request is typed yet', async () => {
    renderWithClient(<RunButton />)

    await userEvent.setup().click(screen.getByRole('button', { name: /Exécuter/ }))

    expect(useUiStore.getState().runPanelTick).toBe(1)
    expect(useRunStore.getState().status).toBe('idle')
  })

  it('starts the agent with the typed request and shows the processing chain', async () => {
    let sent: unknown = null
    routeFetch({
      'POST /workflows/wf-notes/runs': (init) => {
        sent = JSON.parse(init?.body as string)
        return jsonResponse({ run_id: 'r1', thread_id: 't1', events_url: '' }, { status: 202 })
      },
    })
    useUiStore.setState({ draft: 'Calcule les moyennes' })
    renderWithClient(
      <>
        <RunButton />
        <RunTimeline />
      </>,
    )

    await userEvent.setup().click(screen.getByRole('button', { name: /Exécuter/ }))

    await waitFor(() => {
      expect(useRunStore.getState().runId).toBe('r1')
    })
    expect(sent).toEqual({ message: 'Calcule les moyennes', thread_id: null })
    expect(useUiStore.getState().draft).toBe('')
    expect(screen.getByRole('region', { name: 'Chaîne de traitement' })).toHaveTextContent(
      'Message reçu',
    )
    expect(screen.getByRole('button', { name: /Exécution…/ })).toBeDisabled()
  })

  it('is disabled without an agent block', () => {
    useCanvasStore.getState().reset()
    renderWithClient(<RunButton />)

    expect(screen.getByRole('button', { name: /Exécuter/ })).toBeDisabled()
  })
})
