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
import { useServerConfig } from '@/api/queries'
import { useCanvasStore } from '@/store/canvasStore'

import { Checkbox, Field } from './fields'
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
    <Field label="Message d'accueil" hint="Affiché en haut du panneau de discussion.">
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
  const serverModel = server?.llm_model ?? ''
  return (
    <div className="space-y-3">
      <Field
        label="Fournisseur"
        hint={`Automatique : celui du serveur (${server?.llm_provider ?? '…'}), ou déduit du nom du modèle.`}
      >
        {(id, d) => (
          <select
            id={id}
            aria-describedby={d}
            className={inputClass}
            {...register('provider', { setValueAs: (v: string) => (v === '' ? null : v) })}
          >
            <option value="">Automatique{server ? ` (${server.llm_provider})` : ''}</option>
            <option value="google">Google (Gemini)</option>
            <option value="groq">GroqCloud</option>
            <option value="ollama">Ollama (local)</option>
          </select>
        )}
      </Field>
      <Field
        label="Modèle"
        error={errors.model?.message}
        hint={
          serverModel
            ? `Laissez vide pour utiliser le modèle du serveur : ${serverModel} (LLM_MODEL dans .env).`
            : 'Aucun modèle par défaut sur le serveur : renseignez-en un (ex. gemini-2.5-flash).'
        }
      >
        {(id, d) => (
          <input
            id={id}
            aria-describedby={d}
            className={inputClass}
            placeholder={serverModel ? `${serverModel} (automatique)` : 'gemini-2.5-flash'}
            {...register('model')}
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
        hint="Relatif au dossier de travail du serveur (ex. data)."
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
