import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { jsonResponse, mockFetch, renderWithClient } from '@/test/utils'

import App from './App'

describe('App layout', () => {
  it('shows palette, canvas and side panel with the API status', async () => {
    mockFetch(jsonResponse({ status: 'ok' }))

    renderWithClient(<App />)

    expect(screen.getByRole('complementary', { name: 'Palette de blocs' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Canevas' })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Panneau latéral' })).toBeInTheDocument()
    expect(await screen.findByText('API connectée')).toBeInTheDocument()
  })
})
