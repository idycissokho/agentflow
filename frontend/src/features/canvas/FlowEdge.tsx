import { BaseEdge, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react'

export type FlowDirection = 'forward' | 'backward'

export interface FlowEdgeData extends Record<string, unknown> {
  /** Particles run along the link while data travels (backward = target → source). */
  flow?: FlowDirection | null
  state?: 'done' | 'error' | null
}

export type FlowEdgeType = Edge<FlowEdgeData, 'flow'>

const RUNNING = '#f5a524'
const DONE = '#1fa155'
const ERROR = '#e11d48'
const PARTICLES = [0, 0.5]
/** Seconds for one particle to travel the whole link (slow enough to follow with the eye). */
const DURATION = 2.6

/** A smooth-step edge that shows a "current" flowing through it while the run uses it. */
export function FlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<FlowEdgeType>) {
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 14,
  })
  const flow = data?.flow ?? null
  const state = data?.state ?? null
  const stroke = state === 'error' ? ERROR : flow ? RUNNING : state === 'done' ? DONE : undefined
  const keyPoints = flow === 'backward' ? '1;0' : '0;1'

  return (
    <>
      {flow ? (
        <path
          d={path}
          fill="none"
          stroke={RUNNING}
          strokeWidth={14}
          strokeOpacity={0.16}
          strokeLinecap="round"
        />
      ) : null}
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: stroke ?? (selected ? DONE : undefined),
          strokeWidth: flow || state ? 3.5 : 2.4,
          transition: 'stroke 0.3s ease',
        }}
      />
      {flow
        ? PARTICLES.map((offset) => (
            <circle
              key={offset}
              r={5.5}
              fill={RUNNING}
              stroke="#ffffff"
              strokeWidth={2}
              data-testid={`flow-${id}`}
            >
              <animateMotion
                dur={`${String(DURATION)}s`}
                begin={`${String(offset * DURATION)}s`}
                repeatCount="indefinite"
                path={path}
                keyPoints={keyPoints}
                keyTimes="0;1"
                calcMode="linear"
              />
            </circle>
          ))
        : null}
    </>
  )
}
