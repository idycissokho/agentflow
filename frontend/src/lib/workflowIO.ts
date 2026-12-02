/** Conversion between the canvas state and the workflow JSON contract (§5). */
import type { Viewport } from '@xyflow/react'
import { z } from 'zod'

import type { Workflow } from '@/api/client'

import { BLOCK_ORDER, defaultData, type AppEdge, type AppNode, type BlockType } from './blocks'

export interface WorkflowMeta {
  id: string
  name: string
}

/** Canvas -> JSON sent to the API (React Flow UI fields are dropped). */
export function toWorkflow(
  meta: WorkflowMeta,
  nodes: readonly AppNode[],
  edges: readonly AppEdge[],
  viewport: Viewport | null,
): Workflow {
  return {
    schema_version: 1,
    id: meta.id,
    name: meta.name,
    nodes: nodes.map(
      (n) =>
        ({
          id: n.id,
          type: n.type,
          position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
          data: n.data,
        }) as NonNullable<Workflow['nodes']>[number],
    ),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}),
      ...(e.targetHandle ? { targetHandle: e.targetHandle } : {}),
    })),
    viewport: viewport ? { x: viewport.x, y: viewport.y, zoom: viewport.zoom } : null,
  }
}

/** JSON -> canvas state; missing block data is completed with the defaults. */
export function fromWorkflow(wf: Workflow): {
  meta: WorkflowMeta
  nodes: AppNode[]
  edges: AppEdge[]
  viewport: Viewport | null
} {
  const nodes = (wf.nodes ?? []).map(
    (n) =>
      ({
        id: n.id,
        type: n.type,
        position: n.position ?? { x: 0, y: 0 },
        data: { ...defaultData(n.type), ...(n.data ?? {}) },
      }) as AppNode,
  )
  const edges = (wf.edges ?? []).map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
  }))
  const vp = wf.viewport
  return {
    meta: { id: wf.id, name: wf.name },
    nodes,
    edges,
    viewport: vp ? { x: vp.x, y: vp.y, zoom: vp.zoom } : null,
  }
}

const importSchema = z.object({
  schema_version: z.literal(1),
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'identifiant invalide'),
  name: z.string().min(1),
  nodes: z.array(
    z.looseObject({
      id: z.string().min(1),
      type: z.enum(BLOCK_ORDER as [BlockType, ...BlockType[]]),
    }),
  ),
  edges: z.array(z.looseObject({ id: z.string(), source: z.string(), target: z.string() })),
})

/** Parse an imported `.json` file; throws an `Error` with a French message. */
export function parseWorkflowFile(text: string): Workflow {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error("Le fichier n'est pas un JSON valide.")
  }
  const parsed = importSchema.safeParse(raw)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const where = first?.path.join('.') ?? ''
    throw new Error(`Workflow invalide${where ? ` (${where})` : ''} : ${first?.message ?? ''}`)
  }
  return raw as Workflow
}

export function newWorkflowId(): string {
  return `wf-${crypto.randomUUID().slice(0, 8)}`
}
