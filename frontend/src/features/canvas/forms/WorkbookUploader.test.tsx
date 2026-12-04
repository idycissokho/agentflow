import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderWithClient, routeFetch } from '@/test/utils'

import { WorkbookUploader } from './WorkbookUploader'

const listing = (names: string[]) =>
  jsonResponse({
    root: 'data',
    classeurs: names.map((nom) => ({ nom, taille: 16530, modifie: '2026-12-05T10:00:00+00:00' })),
  })

describe('WorkbookUploader', () => {
  it('lists the workbooks and uploads a new one', async () => {
    const names = ['notes_M2GL.xlsx']
    const uploads: string[] = []
    routeFetch({
      'GET /workspace/workbooks': () => listing(names),
      'POST /workspace/workbooks': (init) => {
        const file = (init?.body as FormData).get('file') as File
        uploads.push(file.name)
        names.push(file.name)
        return jsonResponse({ nom: file.name, taille: file.size, remplace: false }, { status: 201 })
      },
    })
    renderWithClient(<WorkbookUploader root="data" />)

    expect(await screen.findByText('notes_M2GL.xlsx')).toBeInTheDocument()
    await userEvent
      .setup()
      .upload(screen.getByLabelText('Classeur Excel à téléverser'), new File(['x'], 'budget.xlsx'))

    expect(await screen.findByText(/budget.xlsx ajouté/)).toBeInTheDocument()
    expect(uploads).toEqual(['budget.xlsx'])
    await waitFor(() => {
      expect(screen.getByText('budget.xlsx')).toBeInTheDocument()
    })
  })

  it('asks before replacing an existing workbook', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const calls: string[] = []
    routeFetch({
      'GET /workspace/workbooks': () => listing(['notes_M2GL.xlsx']),
      'POST /workspace/workbooks': () => {
        calls.push('POST')
        return calls.length === 1
          ? jsonResponse(
              {
                type: 'x/conflict',
                title: 'Conflit',
                status: 409,
                detail: 'Existe déjà',
                errors: [],
              },
              { status: 409 },
            )
          : jsonResponse({ nom: 'notes_M2GL.xlsx', taille: 1, remplace: true }, { status: 201 })
      },
    })
    const fetchMock = vi.mocked(fetch)
    renderWithClient(<WorkbookUploader root="data" />)

    await userEvent
      .setup()
      .upload(
        screen.getByLabelText('Classeur Excel à téléverser'),
        new File(['x'], 'notes_M2GL.xlsx'),
      )

    expect(await screen.findByText(/notes_M2GL.xlsx remplacé/)).toBeInTheDocument()
    expect(confirm).toHaveBeenCalled()
    const urls = fetchMock.mock.calls.map(([url]) => (typeof url === 'string' ? url : ''))
    expect(urls.some((u) => u.includes('overwrite=true'))).toBe(true)
  })

  it('shows server errors', async () => {
    routeFetch({
      'GET /workspace/workbooks': () => listing([]),
      'POST /workspace/workbooks': () =>
        jsonResponse(
          {
            type: 'x/unprocessable',
            title: 'Invalide',
            status: 422,
            detail: "« a.xlsx » n'est pas un classeur Excel valide.",
            errors: [],
          },
          { status: 422 },
        ),
    })
    renderWithClient(<WorkbookUploader root="data" />)

    expect(await screen.findByText(/Aucun classeur/)).toBeInTheDocument()
    await userEvent
      .setup()
      .upload(screen.getByLabelText('Classeur Excel à téléverser'), new File(['x'], 'a.xlsx'))

    expect(await screen.findByRole('alert')).toHaveTextContent("n'est pas un classeur Excel valide")
  })
})
