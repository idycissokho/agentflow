import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { exampleWorkflow } from '@/test/fixtures'
import { jsonResponse, renderWithClient, routeFetch } from '@/test/utils'

import { WorkflowToolbar } from './WorkflowToolbar'

const problem = (status: number, type: string, detail: string) =>
  jsonResponse(
    { type: `https://agentflow.local/problems/${type}`, title: type, status, detail, errors: [] },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

describe('WorkflowToolbar', () => {
  beforeEach(() => {
    useCanvasStore.getState().load(exampleWorkflow(), null)
    useIssuesStore.getState().clear()
  })

  it('saves an unsaved workflow before validating and dispatches the issues', async () => {
    const fetchMock = routeFetch({
      'GET /workflows': () => jsonResponse([]),
      'POST /workflows': () =>
        jsonResponse(exampleWorkflow(), { status: 201, headers: { ETag: '"1"' } }),
      'POST /workflows/wf-notes/validate': () =>
        jsonResponse({
          valid: false,
          issues: [
            {
              node_id: 'agent',
              edge_id: null,
              code: 'MODEL_MISSING',
              message: 'm',
              severity: 'error',
            },
          ],
        }),
    })
    renderWithClient(<WorkflowToolbar />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Valider' }))

    expect(await screen.findByText("1 erreur(s) à corriger avant l'exécution.")).toBeInTheDocument()
    expect(useCanvasStore.getState().version).toBe(1)
    expect(useIssuesStore.getState().byNode.agent).toEqual([
      { code: 'MODEL_MISSING', message: 'm', severity: 'error' },
    ])
    const calls = fetchMock.mock.calls.map(
      ([url, init]) => `${init?.method ?? 'GET'} ${typeof url === 'string' ? url : ''}`,
    )
    expect(calls.indexOf('POST /api/workflows')).toBeLessThan(
      calls.indexOf('POST /api/workflows/wf-notes/validate'),
    )
  })

  it('validates a saved workflow directly and reports warnings', async () => {
    useCanvasStore.getState().load(exampleWorkflow(), 2)
    const fetchMock = routeFetch({
      'GET /workflows': () => jsonResponse([]),
      'POST /workflows/wf-notes/validate': () =>
        jsonResponse({
          valid: true,
          issues: [
            {
              node_id: 'agent',
              edge_id: null,
              code: 'PROVIDER_UNAVAILABLE',
              message: 'k',
              severity: 'warning',
            },
          ],
        }),
    })
    renderWithClient(<WorkflowToolbar />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Valider' }))

    expect(await screen.findByText('Workflow valide ✓ (1 avertissement(s))')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  })

  it('offers to overwrite on 409 and retries with the server version', async () => {
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    useCanvasStore.getState().setName('Modifié')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let puts = 0
    routeFetch({
      'GET /workflows': () => jsonResponse([]),
      'GET /workflows/wf-notes': () =>
        jsonResponse(exampleWorkflow(), { headers: { ETag: '"5"' } }),
      'PUT /workflows/wf-notes': (init) => {
        puts += 1
        const ifMatch = (init?.headers as Record<string, string>)['If-Match']
        return ifMatch === '"5"'
          ? jsonResponse(exampleWorkflow(), { headers: { ETag: '"6"' } })
          : problem(409, 'conflict', 'Version obsolète')
      },
    })
    renderWithClient(<WorkflowToolbar />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Version du serveur remplacée.')).toBeInTheDocument()
    expect(puts).toBe(2)
    expect(useCanvasStore.getState().version).toBe(6)
    expect(useCanvasStore.getState().dirty).toBe(false)
  })

  it('keeps the local version when the overwrite is declined', async () => {
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    routeFetch({
      'GET /workflows': () => jsonResponse([]),
      'PUT /workflows/wf-notes': () => problem(409, 'conflict', 'Version obsolète'),
    })
    renderWithClient(<WorkflowToolbar />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => {
      expect(confirm).toHaveBeenCalled()
    })
    expect(useCanvasStore.getState().version).toBe(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('imports a workflow file and reports invalid ones', async () => {
    routeFetch({ 'GET /workflows': () => jsonResponse([]) })
    useCanvasStore.getState().reset()
    renderWithClient(<WorkflowToolbar />)
    const user = userEvent.setup()
    const input = screen.getByLabelText('Fichier de workflow à importer')

    await user.upload(input, new File([JSON.stringify(exampleWorkflow())], 'wf.json'))
    expect(await screen.findByText(/importé : enregistrez-le/)).toBeInTheDocument()
    expect(useCanvasStore.getState().nodes).toHaveLength(5)
    expect(useCanvasStore.getState().version).toBeNull()

    await user.upload(input, new File(['{oops'], 'bad.json'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Le fichier n'est pas un JSON valide.",
    )
  })
})
