/** One configuration form per block type (react-hook-form + zod, live update of the store). */
import { useCallback } from 'react'

import type { AgentData, ExcelData, FsData, InputData, OutputData } from '@/lib/blocks'
import {
  agentSchema,
  excelSchema,
  fsFormSchema,
  inputSchema,
  outputSchema,
  parseExtensions,
  type AgentForm,
  type ExcelForm,
  type FsForm,
  type InputForm,
  type OutputForm,
} from '@/schemas/blocks'
import type { ServerConfig } from '@/api/client'
import { useServerConfig } from '@/api/queries'
import { useCanvasStore } from '@/store/canvasStore'

import { Checkbox, Field } from './fields'
import { WorkbookUploader } from './WorkbookUploader'
import { inputClass, useLiveForm } from './formKit'

function useUpdate(nodeId: string) {
  const update = useCanvasStore((s) => s.updateNodeData)
  return useCallback(
    (data: Record<string, unknown>) => {
      update(nodeId, data)
    },
    [update, nodeId],
  )
}

export function InputForm({ nodeId, data }: { nodeId: string; data: InputData }) {
  const update = useUpdate(nodeId)
  const { register } = useLiveForm<InputForm>(
    inputSchema,
    { welcome_message: data.welcome_message },
    update,
  )
  return (
    <Field
      label="Message de départ"
      hint="Demande envoyée à l'agent quand vous cliquez sur Exécuter (si la discussion est vide)."
    >
      {(id, d) => (
        <textarea
          id={id}
          aria-describedby={d}
          rows={3}
          className={inputClass}
          {...register('welcome_message')}
        />
      )}
    </Field>
  )
}

export function AgentForm({ nodeId, data }: { nodeId: string; data: AgentData }) {
  const update = useUpdate(nodeId)
  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = useLiveForm<AgentForm>(
    agentSchema,
    {
      provider: data.provider ?? null,
      model: data.model,
      temperature: data.temperature,
      system_prompt: data.system_prompt,
      max_iterations: data.max_iterations,
      memory: data.memory,
    },
    update,
  )
  const server = useServerConfig().data
  const provider = watch('provider')
  const model = watch('model')
  const pick = (value: string) => {
    const [picked, ...rest] = value === '' ? [null] : value.split(SEP)
    const options = { shouldDirty: true, shouldValidate: true }
    setValue('provider', (picked ?? null) as AgentForm['provider'], options)
    setValue('model', rest.join(SEP), options)
  }
  return (
    <div className="space-y-3">
      <Field
        label="Modèle"
        error={errors.model?.message}
        hint="Automatique = le modèle défini sur le serveur (LLM_PROVIDER / LLM_MODEL dans .env). Seuls les modèles gratuits capables d'utiliser des outils sont proposés."
      >
        {(id, d) => (
          <ModelPicker
            id={id}
            describedBy={d}
            server={server}
            provider={provider}
            model={model}
            onPick={pick}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field
          label="Température"
          error={errors.temperature?.message}
          hint="0 = précis et constant · 2 = créatif"
        >
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              aria-invalid={errors.temperature ? true : undefined}
              type="number"
              step="0.1"
              min={0}
              max={2}
              className={inputClass}
              {...register('temperature', { valueAsNumber: true })}
            />
          )}
        </Field>
        <Field
          label="Itérations max"
          error={errors.max_iterations?.message}
          hint="Nombre d'allers-retours maximum"
        >
          {(id, d) => (
            <input
              id={id}
              aria-describedby={d}
              aria-invalid={errors.max_iterations ? true : undefined}
              type="number"
              min={1}
              max={50}
              className={inputClass}
              {...register('max_iterations', { valueAsNumber: true })}
            />
          )}
        </Field>
      </div>
      <p className="rounded-md border border-leaf-200 bg-leaf-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
        <b className="text-leaf-700">La température</b> règle la part de hasard dans les réponses. À{' '}
        <b>0</b>, le modèle choisit toujours la formulation la plus probable : réponses stables,
        idéal pour des calculs et des fichiers. Plus elle monte (jusqu'à 2), plus il varie et «
        invente » : utile pour rédiger, risqué pour compter.
      </p>
      <Field
        label="Prompt système"
        hint="Règles métier, ton, méthode. Ne mettez jamais de clé ici."
      >
        {(id, d) => (
          <textarea
            id={id}
            aria-describedby={d}
            rows={8}
            className={`${inputClass} font-mono text-xs`}
            {...register('system_prompt')}
          />
        )}
      </Field>
      <Checkbox
        label="Mémoire de conversation"
        hint="Réutilise la conversation entre deux messages."
        {...register('memory')}
      />
    </div>
  )
}

const SEP = '::'

const PROVIDER_LABEL: Record<string, string> = {
  groq: 'GroqCloud — gratuit',
  openrouter: 'OpenRouter — modèles :free',
  google: 'Google Gemini',
  ollama: 'Ollama (local)',
}

interface ModelPickerProps {
  id: string
  describedBy: string | undefined
  server: ServerConfig | undefined
  provider: AgentForm['provider']
  model: string
  onPick: (value: string) => void
}

/** One list for provider + model: "automatic" (server default) first, then free models. */
function ModelPicker({ id, describedBy, server, provider, model, onPick }: ModelPickerProps) {
  const models = server?.models ?? []
  const current = model ? `${provider ?? server?.llm_provider ?? ''}${SEP}${model}` : ''
  const known = models.some((m) => `${m.provider}${SEP}${m.model}` === current)
  const groups = [...new Set(models.map((m) => m.provider))]
  return (
    <select
      id={id}
      aria-describedby={describedBy}
      className={inputClass}
      value={current}
      onChange={(e) => {
        onPick(e.target.value)
      }}
    >
      <option value="">
        Automatique
        {server?.llm_model ? ` — ${server.llm_model} (${server.llm_provider})` : ''}
      </option>
      {groups.map((group) => (
        <optgroup key={group} label={PROVIDER_LABEL[group] ?? group}>
          {models
            .filter((m) => m.provider === group)
            .map((m) => (
              <option key={m.model} value={`${m.provider}${SEP}${m.model}`}>
                {m.label}
              </option>
            ))}
        </optgroup>
      ))}
      {current && !known ? <option value={current}>{model} (personnalisé)</option> : null}
    </select>
  )
}

export function ExcelForm({ nodeId, data }: { nodeId: string; data: ExcelData }) {
  const update = useUpdate(nodeId)
  const {
    register,
    formState: { errors },
  } = useLiveForm<ExcelForm>(
    excelSchema,
    {
      root: data.root,
      allow_read: data.allow_read,
      allow_write: data.allow_write,
      human_review: data.human_review,
    },
    update,
  )
  return (
    <div className="space-y-3">
      <Field
        label="Dossier racine"
        error={errors.root?.message}
        hint="Dossier du serveur où l'agent lit et écrit (ex. data). Vos classeurs téléversés y sont rangés."
      >
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={errors.root ? true : undefined}
            className={inputClass}
            {...register('root')}
          />
        )}
      </Field>
      <WorkbookUploader root={data.root} />
      <Checkbox label="Autoriser la lecture" {...register('allow_read')} />
      <Checkbox
        label="Autoriser l'écriture"
        hint="Expose l'écriture de cellules, l'ajout de feuilles et la création de classeurs."
        {...register('allow_write')}
      />
      <Checkbox
        label="Validation humaine avant écriture"
        hint="L'agent se met en pause et attend votre accord."
        {...register('human_review')}
      />
    </div>
  )
}

export function FsForm({ nodeId, data }: { nodeId: string; data: FsData }) {
  const update = useUpdate(nodeId)
  const onValid = useCallback(
    ({ extensions, ...rest }: Partial<FsForm>) => {
      update(extensions === undefined ? rest : { ...rest, extensions: parseExtensions(extensions) })
    },
    [update],
  )
  const {
    register,
    formState: { errors },
  } = useLiveForm<FsForm>(
    fsFormSchema,
    {
      root: data.root,
      extensions: (data.extensions ?? []).join(', '),
      allow_write: data.allow_write,
      allow_delete: data.allow_delete,
      human_review: data.human_review,
    },
    onValid,
  )
  return (
    <div className="space-y-3">
      <Field
        label="Dossier racine"
        error={errors.root?.message}
        hint="« . » = tout le dossier de travail du serveur."
      >
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={errors.root ? true : undefined}
            className={inputClass}
            {...register('root')}
          />
        )}
      </Field>
      <Field
        label="Extensions autorisées"
        error={errors.extensions?.message}
        hint=".xlsx, .csv, .txt"
      >
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            aria-invalid={errors.extensions ? true : undefined}
            className={inputClass}
            {...register('extensions')}
          />
        )}
      </Field>
      <Checkbox
        label="Autoriser l'écriture"
        hint="Écrire des fichiers texte, créer des dossiers, déplacer."
        {...register('allow_write')}
      />
      <Checkbox
        label="Autoriser la suppression"
        hint="Expose fs_supprimer au modèle (désactivé par défaut)."
        {...register('allow_delete')}
      />
      <Checkbox label="Validation humaine avant écriture" {...register('human_review')} />
    </div>
  )
}

export function OutputForm({ nodeId, data }: { nodeId: string; data: OutputData }) {
  const update = useUpdate(nodeId)
  const { register } = useLiveForm<OutputForm>(outputSchema, { format: data.format }, update)
  return (
    <Field label="Format de la réponse">
      {(id, d) => (
        <select id={id} aria-describedby={d} className={inputClass} {...register('format')}>
          <option value="markdown">Markdown</option>
          <option value="text">Texte brut</option>
        </select>
      )}
    </Field>
  )
}
