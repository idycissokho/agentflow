/** TanStack Query hooks: the only way components reach the server. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Decision, type Workflow } from './client'

export const keys = {
  health: ['health'] as const,
  config: ['config'] as const,
  workbooks: (root: string) => ['workbooks', root] as const,
  workflows: ['workflows'] as const,
  workflow: (id: string) => ['workflows', id] as const,
  runs: (workflowId: string) => ['workflows', workflowId, 'runs'] as const,
  run: (runId: string) => ['runs', runId] as const,
}

export function useHealth() {
  return useQuery({ queryKey: keys.health, queryFn: () => api.health(), refetchInterval: 15_000 })
}

/** Server defaults (LLM_PROVIDER, LLM_MODEL) shown on an agent block left on "automatic". */
export function useServerConfig() {
  return useQuery({ queryKey: keys.config, queryFn: () => api.serverConfig(), staleTime: 60_000 })
}

/** Workbooks (.xlsx) of a folder of the workspace (Excel block). */
export function useWorkbooks(root: string) {
  return useQuery({
    queryKey: keys.workbooks(root),
    queryFn: () => api.listWorkbooks(root),
    enabled: root.trim() !== '',
    retry: false,
  })
}

export function useUploadWorkbook() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (args: { root: string; file: File; overwrite: boolean }) =>
      api.uploadWorkbook(args.root, args.file, args.overwrite),
    onSuccess: (_saved, args) => {
      void client.invalidateQueries({ queryKey: keys.workbooks(args.root) })
    },
  })
}

export function useWorkflows() {
  return useQuery({ queryKey: keys.workflows, queryFn: () => api.listWorkflows() })
}

export function useWorkflow(id: string | null) {
  return useQuery({
    queryKey: keys.workflow(id ?? ''),
    queryFn: () => api.getWorkflow(id ?? ''),
    enabled: id !== null,
  })
}

/** Create when `version` is null, else replace with optimistic concurrency (`If-Match`). */
export function useSaveWorkflow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ workflow, version }: { workflow: Workflow; version: number | null }) =>
      version === null ? api.createWorkflow(workflow) : api.saveWorkflow(workflow, version),
    onSuccess: (saved) => {
      client.setQueryData(keys.workflow(saved.workflow.id), saved)
      void client.invalidateQueries({ queryKey: keys.workflows, exact: true })
    },
  })
}

export function useValidateWorkflow() {
  return useMutation({ mutationFn: (id: string) => api.validateWorkflow(id) })
}

export function useStartRun() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (args: { workflowId: string; message: string; threadId: string | null }) =>
      api.startRun(args.workflowId, args.message, args.threadId),
    onSuccess: (_created, args) => {
      void client.invalidateQueries({ queryKey: keys.runs(args.workflowId) })
    },
  })
}

export function useDecide() {
  return useMutation({
    mutationFn: (args: { runId: string; decisions: Decision[] }) =>
      api.decide(args.runId, args.decisions),
  })
}

export function useRuns(workflowId: string | null) {
  return useQuery({
    queryKey: keys.runs(workflowId ?? ''),
    queryFn: () => api.listRuns(workflowId ?? ''),
    enabled: workflowId !== null,
  })
}

export function useRun(runId: string | null) {
  return useQuery({
    queryKey: keys.run(runId ?? ''),
    queryFn: () => api.getRun(runId ?? ''),
    enabled: runId !== null,
  })
}

/** Imperative loader (opening a workflow from the toolbar), going through the query cache. */
export function useFetchWorkflow() {
  const client = useQueryClient()
  return (id: string) =>
    client.query({
      queryKey: keys.workflow(id),
      queryFn: () => api.getWorkflow(id),
      staleTime: 0,
    })
}

/** Imperative loader of a past run (history), through the query cache. */
export function useFetchRun() {
  const client = useQueryClient()
  return (runId: string) =>
    client.query({ queryKey: keys.run(runId), queryFn: () => api.getRun(runId), staleTime: 0 })
}
