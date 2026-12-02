/**
 * Connection rules applied while drawing (immediate feedback).
 * Same rules as `validate_workflow` on the server, which stays the only authority:
 *   input → agent.in · tool → agent.tools · agent.out → output · no duplicate, no loop.
 */
import type { Edge } from '@xyflow/react'

import { HANDLES, isToolType, type AppNode } from './blocks'

export interface ConnectionLike {
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
}

const isDefault = (handle: string | null | undefined, name: string) =>
  handle === null || handle === undefined || handle === name

/** Why a connection is refused, or `null` when it is allowed. */
export function connectionError(
  connection: ConnectionLike,
  nodes: readonly AppNode[],
  edges: readonly Edge[],
): string | null {
  const source = nodes.find((n) => n.id === connection.source)
  const target = nodes.find((n) => n.id === connection.target)
  if (!source || !target) return 'Bloc introuvable.'
  if (source.id === target.id) return 'Un bloc ne peut pas être relié à lui-même.'

  const duplicate = edges.some(
    (e) =>
      e.source === connection.source &&
      e.target === connection.target &&
      (e.sourceHandle ?? null) === (connection.sourceHandle ?? null) &&
      (e.targetHandle ?? null) === (connection.targetHandle ?? null),
  )
  if (duplicate) return 'Cette connexion existe déjà.'

  if (isToolType(source.type)) {
    return target.type === 'agent' && connection.targetHandle === HANDLES.agentTools
      ? null
      : "Un outil se branche uniquement sur la poignée « tools » de l'agent."
  }
  if (source.type === 'input') {
    return target.type === 'agent' && isDefault(connection.targetHandle, HANDLES.agentIn)
      ? null
      : "L'entrée se relie à l'entrée de l'agent."
  }
  if (source.type === 'agent') {
    return target.type === 'output' &&
      isDefault(connection.sourceHandle, HANDLES.agentOut) &&
      isDefault(connection.targetHandle, HANDLES.in)
      ? null
      : "L'agent se relie à un bloc Sortie."
  }
  return "Ce bloc n'a pas de sortie."
}

export function isValidConnection(
  connection: ConnectionLike,
  nodes: readonly AppNode[],
  edges: readonly Edge[],
): boolean {
  return connectionError(connection, nodes, edges) === null
}
