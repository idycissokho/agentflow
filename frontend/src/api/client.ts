/**
 * Typed HTTP client of the AgentFlow API.
 * Types come from `schema.d.ts`, generated from FastAPI's OpenAPI (`make types`).
 * Every error response is turned into an `ApiError` carrying the Problem Details (RFC 9457).
 */
import type { components } from './schema'

export type Schemas = components['schemas']
export type Workflow = Schemas['Workflow']
export type WorkflowSummary = Schemas['WorkflowSummary']
export type ValidationIssue = Schemas['ValidationIssue']
export type ValidationResult = Schemas['ValidationResult']
export type RunCreated = Schemas['RunCreated']
export type RunSummary = Schemas['RunSummary']
export type RunDetail = Schemas['RunDetail']
export type RunEvent = Schemas['RunEvent']
export type Decision = Schemas['Decision']
export type ServerConfig = Schemas['ServerConfig']
export type WorkbookList = Schemas['WorkbookList']
export type UploadedWorkbook = Schemas['UploadedWorkbook']

export interface ProblemDetails {
  type: string
  title: string
  status: number
  detail: string
  instance?: string
  errors: unknown[]
}

export class ApiError extends Error {
  readonly status: number
  readonly problem: ProblemDetails

  constructor(problem: ProblemDetails) {
    super(problem.detail || problem.title)
    this.name = 'ApiError'
    this.status = problem.status
    this.problem = problem
  }

  /** Validation issues attached to a `422 workflow-invalid` response. */
  get issues(): ValidationIssue[] {
    return this.problem.type.endsWith('/workflow-invalid')
      ? (this.problem.errors as ValidationIssue[])
      : []
  }
}

export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api'

function isProblem(value: unknown): value is ProblemDetails {
  return typeof value === 'object' && value !== null && 'status' in value && 'title' in value
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)
  if (isProblem(body)) {
    return new ApiError({ ...body, errors: Array.isArray(body.errors) ? body.errors : [] })
  }
  return new ApiError({
    type: 'about:blank',
    title: response.statusText || 'Erreur',
    status: response.status,
    detail: `Le serveur a répondu ${response.status}.`,
    errors: [],
  })
}

function unreachable(): ApiError {
  return new ApiError({
    type: 'about:blank',
    title: 'Serveur injoignable',
    status: 0,
    detail: "Impossible de joindre l'API AgentFlow. Le serveur est-il démarré ?",
    errors: [],
  })
}

interface RequestOptions {
  body?: unknown
  headers?: Record<string, string>
}

interface ApiResponse<T> {
  data: T
  headers: Headers
}

async function request<T>(
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponse<T>> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw unreachable()
  }
  if (!response.ok) throw await toApiError(response)
  const text = await response.text()
  return { data: (text ? JSON.parse(text) : undefined) as T, headers: response.headers }
}

/** Version of a workflow, read from its `ETag` header (`"3"` -> 3). */
export function versionFrom(headers: Headers): number | null {
  const raw = headers.get('ETag')?.replace(/^W\//, '').replaceAll('"', '')
  return raw && /^\d+$/.test(raw) ? Number(raw) : null
}

export interface VersionedWorkflow {
  workflow: Workflow
  version: number | null
}

const enc = encodeURIComponent

export const api = {
  async health(): Promise<{ status: string }> {
    return (await request<{ status: string }>('GET', '/health')).data
  },
  async serverConfig(): Promise<ServerConfig> {
    return (await request<ServerConfig>('GET', '/config')).data
  },
  async listWorkflows(): Promise<WorkflowSummary[]> {
    return (await request<WorkflowSummary[]>('GET', '/workflows?limit=100')).data
  },
  async getWorkflow(id: string): Promise<VersionedWorkflow> {
    const { data, headers } = await request<Workflow>('GET', `/workflows/${enc(id)}`)
    return { workflow: data, version: versionFrom(headers) }
  },
  async createWorkflow(workflow: Workflow): Promise<VersionedWorkflow> {
    const { data, headers } = await request<Workflow>('POST', '/workflows', { body: workflow })
    return { workflow: data, version: versionFrom(headers) }
  },
  async saveWorkflow(workflow: Workflow, version: number | null): Promise<VersionedWorkflow> {
    const { data, headers } = await request<Workflow>('PUT', `/workflows/${enc(workflow.id)}`, {
      body: workflow,
      headers: version === null ? {} : { 'If-Match': `"${version}"` },
    })
    return { workflow: data, version: versionFrom(headers) }
  },
  async validateWorkflow(id: string): Promise<ValidationResult> {
    return (await request<ValidationResult>('POST', `/workflows/${enc(id)}/validate`)).data
  },
  async startRun(id: string, message: string, threadId: string | null): Promise<RunCreated> {
    const body = { message, thread_id: threadId }
    return (await request<RunCreated>('POST', `/workflows/${enc(id)}/runs`, { body })).data
  },
  async decide(runId: string, decisions: Decision[]): Promise<void> {
    await request('POST', `/runs/${enc(runId)}/decision`, { body: { decisions } })
  },
  async listRuns(id: string): Promise<RunSummary[]> {
    return (await request<RunSummary[]>('GET', `/workflows/${enc(id)}/runs?limit=50`)).data
  },
  async getRun(runId: string): Promise<RunDetail> {
    return (await request<RunDetail>('GET', `/runs/${enc(runId)}`)).data
  },
  async listWorkbooks(root: string): Promise<WorkbookList> {
    return (await request<WorkbookList>('GET', `/workspace/workbooks?root=${enc(root)}`)).data
  },
  /** Upload a workbook from the user's computer (multipart, not JSON). */
  async uploadWorkbook(root: string, file: File, overwrite: boolean): Promise<UploadedWorkbook> {
    const form = new FormData()
    form.append('file', file)
    const query = `root=${enc(root)}&overwrite=${String(overwrite)}`
    let response: Response
    try {
      response = await fetch(`${API_BASE}/workspace/workbooks?${query}`, {
        method: 'POST',
        body: form,
      })
    } catch {
      throw unreachable()
    }
    if (!response.ok) throw await toApiError(response)
    return (await response.json()) as UploadedWorkbook
  },
  eventsUrl(runId: string): string {
    return `${API_BASE}/runs/${enc(runId)}/events`
  },
}
