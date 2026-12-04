import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCanvasStore } from '@/store/canvasStore'
import { useIssuesStore } from '@/store/issuesStore'
import { exampleWorkflow } from '@/test/fixtures'
import { jsonResponse, renderWithClient, routeFetch } from '@/test/utils'

import { ConfigPanel } from './ConfigPanel'

const agentData = () => useCanvasStore.getState().nodes.find((n) => n.id === 'agent')!.data

describe('ConfigPanel', () => {
  beforeEach(() => {
    useCanvasStore.getState().load(exampleWorkflow(), 1)
    useIssuesStore.getState().clear()
  })

  it('asks to select a block when none is selected', () => {
    renderWithClient(<ConfigPanel />)

    expect(screen.getByText(/Sélectionnez un bloc/)).toBeInTheDocument()
  })

  it('offers the automatic server model first, then the free models', async () => {
    routeFetch({
      'GET /config': () =>
        jsonResponse({
          llm_provider: 'groq',
          llm_model: 'openai/gpt-oss-120b',
          available_providers: ['groq', 'openrouter'],
          models: [
            {
              provider: 'groq',
              model: 'openai/gpt-oss-120b',
              label: 'openai/gpt-oss-120b',
              free: true,
            },
            { provider: 'groq', model: 'qwen/qwen3.8-27b', label: 'qwen/qwen3.8-27b', free: true },
            {
              provider: 'openrouter',
              model: 'google/gemma-4-31b-it:free',
              label: 'Gemma 4 31B (free)',
              free: true,
            },
          ],
        }),
    })
    useCanvasStore.getState().updateNodeData('agent', { model: '', provider: null })
    useCanvasStore.getState().selectNode('agent')
    renderWithClient(<ConfigPanel />)
    const user = userEvent.setup()

    const picker = screen.getByLabelText('Modèle')
    expect(
      await screen.findByRole('option', {
        name: 'Automatique — openai/gpt-oss-120b (groq)',
        selected: true,
      }),
    ).toBeInTheDocument()

    await user.selectOptions(picker, 'Gemma 4 31B (free)')
    expect(agentData()).toMatchObject({
      provider: 'openrouter',
      model: 'google/gemma-4-31b-it:free',
    })

    await user.selectOptions(picker, 'Automatique — openai/gpt-oss-120b (groq)')
    expect(agentData()).toMatchObject({ provider: null, model: '' })
  })

  it('keeps a custom model and refuses an out-of-range temperature', async () => {
    useCanvasStore.getState().updateNodeData('agent', { provider: 'ollama', model: 'llama3.2:3b' })
    useCanvasStore.getState().selectNode('agent')
    renderWithClient(<ConfigPanel />)
    const user = userEvent.setup()

    expect(
      screen.getByRole('option', { name: 'llama3.2:3b (personnalisé)', selected: true }),
    ).toBeInTheDocument()

    const temperature = screen.getByLabelText('Température')
    await user.clear(temperature)
    await user.type(temperature, '5')
    expect(await screen.findByText('Entre 0 et 2.')).toBeInTheDocument()
    expect(agentData()).toMatchObject({ temperature: 0 }) // invalid value not pushed
  })

  it('edits file-system extensions as text and refuses absolute roots', async () => {
    useCanvasStore.getState().selectNode('fs')
    renderWithClient(<ConfigPanel />)
    const user = userEvent.setup()

    const extensions = screen.getByLabelText('Extensions autorisées')
    await user.clear(extensions)
    await user.type(extensions, '.txt, .md')
    const fs = useCanvasStore.getState().nodes.find((n) => n.id === 'fs')!.data
    expect(fs).toMatchObject({ extensions: ['.txt', '.md'] })

    const root = screen.getByLabelText('Dossier racine')
    await user.clear(root)
    await user.type(root, '/etc')
    expect(
      await screen.findByText('Chemin relatif au dossier de travail du serveur.'),
    ).toBeInTheDocument()
  })

  it('shows server issues of the block and deletes it', async () => {
    useIssuesStore.getState().setIssues([
      {
        node_id: 'excel',
        edge_id: null,
        code: 'ROOT_NOT_FOUND',
        message: 'absent',
        severity: 'error',
      },
    ])
    useCanvasStore.getState().selectNode('excel')
    renderWithClient(<ConfigPanel />)

    expect(screen.getByText('ROOT_NOT_FOUND')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Supprimer ce bloc' }))
    expect(useCanvasStore.getState().nodes.some((n) => n.id === 'excel')).toBe(false)
  })
})
