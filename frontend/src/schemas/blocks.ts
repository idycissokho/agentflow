/** Zod schemas of the block configuration forms (same constraints as the back-end). */
import { z } from 'zod'

export const rootSchema = z
  .string()
  .trim()
  .min(1, 'Dossier requis (« . » pour le dossier de travail).')
  .refine(
    (v) => !v.startsWith('/') && !v.startsWith('\\') && !/^[A-Za-z]:/.test(v),
    'Chemin relatif au dossier de travail du serveur.',
  )
  .refine((v) => !v.split(/[\\/]/).includes('..'), '« .. » est interdit.')

export const inputSchema = z.object({ welcome_message: z.string() })

export const agentSchema = z.object({
  provider: z.enum(['google', 'groq', 'ollama', 'openrouter']).nullable(),
  model: z.string().trim(),
  temperature: z
    .number({ error: 'Nombre attendu.' })
    .min(0, 'Entre 0 et 2.')
    .max(2, 'Entre 0 et 2.'),
  system_prompt: z.string(),
  max_iterations: z
    .number({ error: 'Nombre attendu.' })
    .int('Nombre entier.')
    .min(1, 'Entre 1 et 50.')
    .max(50, 'Entre 1 et 50.'),
  memory: z.boolean(),
})

export const excelSchema = z.object({
  root: rootSchema,
  allow_read: z.boolean(),
  allow_write: z.boolean(),
  human_review: z.boolean(),
})

export const fsFormSchema = z.object({
  root: rootSchema,
  extensions: z.string().refine(
    (v) =>
      v
        .split(/[\s,]+/)
        .filter(Boolean)
        .every((e) => /^\.[a-z0-9]+$/.test(e)),
    'Extensions en minuscules, avec le point : .xlsx, .csv, .txt',
  ),
  allow_write: z.boolean(),
  allow_delete: z.boolean(),
  human_review: z.boolean(),
})

export const outputSchema = z.object({ format: z.enum(['markdown', 'text']) })

export type AgentForm = z.infer<typeof agentSchema>
export type ExcelForm = z.infer<typeof excelSchema>
export type FsForm = z.infer<typeof fsFormSchema>
export type InputForm = z.infer<typeof inputSchema>
export type OutputForm = z.infer<typeof outputSchema>

export function parseExtensions(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))]
}
