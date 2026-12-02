import { describe, expect, it, vi } from 'vitest'

import { jsonResponse, mockFetch } from '@/test/utils'

import { api, ApiError, versionFrom } from './client'

describe('api client', () => {
  it('reads the workflow version from ETag', async () => {
    const fetchMock = mockFetch(
      jsonResponse({ id: 'wf', name: 'W', nodes: [], edges: [] }, { headers: { ETag: '"3"' } }),
    )

    const result = await api.getWorkflow('wf')

    expect(result.version).toBe(3)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workflows/wf',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('sends If-Match when saving a known version', async () => {
    const fetchMock = mockFetch(jsonResponse({ id: 'wf' }, { headers: { ETag: 'W/"4"' } }))

    const saved = await api.saveWorkflow({ id: 'wf', name: 'W' } as never, 3)

    const init = fetchMock.mock.calls[0]![1]!
    expect(init.method).toBe('PUT')
    expect(init.headers).toMatchObject({ 'If-Match': '"3"', 'Content-Type': 'application/json' })
    expect(saved.version).toBe(4)
  })

  it('turns Problem Details into ApiError with validation issues', async () => {
    const issue = { node_id: 'agent', code: 'MODEL_MISSING', message: 'm', severity: 'error' }
    mockFetch(
      jsonResponse(
        {
          type: 'https://agentflow.local/problems/workflow-invalid',
          title: 'Workflow invalide',
          status: 422,
          detail: 'Corrigez',
          errors: [issue],
        },
        { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    )

    const error = await api.startRun('wf', 'x', null).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(422)
    expect((error as ApiError).message).toBe('Corrigez')
    expect((error as ApiError).issues).toEqual([issue])
  })

  it('handles non-JSON errors and unreachable server', async () => {
    mockFetch(new Response('oops', { status: 502, statusText: 'Bad Gateway' }))
    const bad = (await api.health().catch((e: unknown) => e)) as ApiError
    expect(bad.status).toBe(502)
    expect(bad.issues).toEqual([])

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')))
    const down = (await api.health().catch((e: unknown) => e)) as ApiError
    expect(down.status).toBe(0)
    expect(down.message).toContain('Le serveur est-il démarré')
  })

  it('accepts empty bodies (202)', async () => {
    mockFetch(new Response(null, { status: 202 }))

    await expect(api.decide('r', [{ tool_call_id: 'w1', approve: true }])).resolves.toBeUndefined()
  })

  it('parses only numeric ETags', () => {
    expect(versionFrom(new Headers({ ETag: '"12"' }))).toBe(12)
    expect(versionFrom(new Headers({ ETag: '"abc"' }))).toBeNull()
    expect(versionFrom(new Headers())).toBeNull()
  })
})
