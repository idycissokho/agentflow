import type { NodeTypes } from '@xyflow/react'

import { AgentNode, ExcelToolNode, FsToolNode, InputNode, OutputNode } from './nodes'

/** Canvas node type -> component (React Flow `nodeTypes`). */
export const nodeTypes: NodeTypes = {
  input: InputNode,
  agent: AgentNode,
  excel_tool: ExcelToolNode,
  fs_tool: FsToolNode,
  output: OutputNode,
}
