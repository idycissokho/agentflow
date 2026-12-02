import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { useRunStore } from '@/store/runStore'
import { ev, resetSeq } from '@/test/events'
import { renderWithClient, routeFetch } from '@/test/utils'

import { ReviewDialog } from './ReviewDialog'

const actions = [
  {
    tool_call_id: 'w1',
    tool: 'excel_ecrire_cellules',
    args: { fichier: 'notes_M2GL.xlsx', feuille: 'Moyennes', cellules: { D2: 11.74, D3: null } },
    description: 'Écrit des valeurs dans des cellules.',
  },
  {
    tool_call_id: 'w2',
    tool: 'fs_deplacer',
    args: { source: 'data/notes_M2GL.xlsx', destination: 'archives' },
    description: 'Déplace un fichier.',
  },
]

describe('ReviewDialog', () => {
  beforeEach(() => {
    resetSeq()
    const run = useRunStore.getState()
    run.newConversation()
    run.begin('x')
    run.attach('r1', 't1')
    run.applyEvent(ev('interrupt', 'agent', { actions }))
  })

  it('shows nothing when no decision is awaited', () => {
    useRunStore.getState().clearPending()
    renderWithClient(<ReviewDialog />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the actions with a readable table of cells', () => {
    renderWithClient(<ReviewDialog />)
    const dialog = screen.getByRole('dialog', { name: 'Validation requise — 2 écriture(s)' })

    const table = within(dialog).getByRole('table')
    expect(within(table).getByText('D2')).toBeInTheDocument()
    expect(within(table).getByText('11.74')).toBeInTheDocument()
    expect(within(table).getByText('(effacée)')).toBeInTheDocument()
    expect(within(dialog).getByText('data/notes_M2GL.xlsx')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Envoyer les décisions' })).toHaveFocus()
  })

  it('sends one decision per action, with the refusal comment', async () => {
    let body: unknown = null
    routeFetch({
      'POST /runs/r1/decision': (init) => {
        body = JSON.parse(init?.body as string)
        return new Response(null, { status: 202 })
      },
    })
    renderWithClient(<ReviewDialog />)
    const user = userEvent.setup()

    const second = screen.getAllByRole('group')[1]!
    await user.click(within(second).getByLabelText('Refuser'))
    await user.type(screen.getByLabelText('Motif du refus de fs_deplacer'), 'Pas encore')
    await user.click(screen.getByRole('button', { name: 'Envoyer les décisions' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(body).toEqual({
      decisions: [
        { tool_call_id: 'w1', approve: true, comment: null },
        { tool_call_id: 'w2', approve: false, comment: 'Pas encore' },
      ],
    })
    expect(useRunStore.getState().status).toBe('running')
  })

  it('refuses everything at once and shows server errors', async () => {
    let body: unknown = null
    routeFetch({
      'POST /runs/r1/decision': (init) => {
        body = JSON.parse(init?.body as string)
        return new Response(
          JSON.stringify({
            type: 'x/conflict',
            title: 'Conflit',
            status: 409,
            detail: "L'exécution n'attend aucune décision.",
            errors: [],
          }),
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        )
      },
    })
    renderWithClient(<ReviewDialog />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Tout refuser' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("n'attend aucune décision")
    expect(body).toEqual({
      decisions: [
        { tool_call_id: 'w1', approve: false, comment: null },
        { tool_call_id: 'w2', approve: false, comment: null },
      ],
    })
  })
})
