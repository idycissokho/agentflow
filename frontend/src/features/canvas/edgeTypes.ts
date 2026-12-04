import type { EdgeTypes } from '@xyflow/react'

import { FlowEdge } from './FlowEdge'

/** Every link of the canvas is a FlowEdge (it can show the current of a run). */
export const edgeTypes: EdgeTypes = { flow: FlowEdge }
