import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'

/** Render inside a fresh QueryClient (no retries). */
export function renderWithClient(ui: ReactElement): RenderResult {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

/** JSON `Response` helper for mocked `fetch`. */
export function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
}

/** Replace `fetch` by a mock answering with `responses` in order. */
export function mockFetch(...responses: Response[]) {
  const fn = vi.fn<typeof fetch>()
  for (const r of responses) fn.mockResolvedValueOnce(r)
  vi.stubGlobal('fetch', fn)
  return fn
}

type Handler = (init: RequestInit | undefined) => Response

/** Replace `fetch` by a router: `{ 'GET /workflows': () => jsonResponse([...]) }` (path without /api). */
export function routeFetch(routes: Record<string, Handler>) {
  const fn = vi.fn<typeof fetch>((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const path = url.replace(/^\/api/, '').split('?')[0] ?? ''
    const key = `${init?.method ?? 'GET'} ${path}`
    const handler = routes[key]
    if (!handler) return Promise.reject(new Error(`Route non simulée : ${key}`))
    return Promise.resolve(handler(init))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}
