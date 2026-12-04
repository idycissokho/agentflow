import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { exampleWorkflow } from '@/test/fixtures'
import { renderWithClient } from '@/test/utils'

import { IssuesList } from './IssuesList'

const setCenter = vi.fn()

vi.mock('@xyflow/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@xyflow/react')>()),
  useReactFlow: () => ({ setCenter }),
}))

describe('IssuesList', () => {
  beforeEach(() => {
    setCenter.mockReset()
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    useIssuesStore.getState().setIssues([
      {
        node_id: 'excel',
        edge_id: null,
        code: 'ROOT_NOT_FOUND',
        message: 'absent',
        severity: 'error',
      },
      {
        node_id: null,
        edge_id: 'e3',
        code: 'INVALID_EDGE',
        message: 'mauvaise poignée',
        severity: 'error',
      },
      {
        node_id: 'agent',
        edge_id: null,
        code: 'PROVIDER_UNAVAILABLE',
        message: 'clé',
        severity: 'warning',
      },
    ])
  })

  it('renders nothing without issues', () => {
    useIssuesStore.getState().clear()
    const { container } = renderWithClient(<IssuesList />)

    expect(container).toBeEmptyDOMElement()
  })

  it('lists issues and centers the block on click', async () => {
    renderWithClient(<IssuesList />)
    const user = userEvent.setup()

    expect(screen.getByText('Validation — 3 problème(s)')).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: /Tool01 · Excel \(excel\) · ROOT_NOT_FOUND/ }),
    )

    expect(useCanvasStore.getState().selectedNodeId).toBe('excel')
    expect(setCenter).toHaveBeenCalledWith(302, 410, { zoom: 1.2, duration: 400 }) // excel at (190, 360) + card centre
  })

  it('centers on the source block of a faulty edge', async () => {
    renderWithClient(<IssuesList />)

    await userEvent.setup().click(screen.getByRole('button', { name: /Arête e3/ }))

    expect(useCanvasStore.getState().selectedNodeId).toBe('fs')
  })
})
