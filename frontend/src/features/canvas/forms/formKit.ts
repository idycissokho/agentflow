/** Live-sync form hook and shared input styling of the block forms. */
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm, type DefaultValues, type FieldValues, type UseFormReturn } from 'react-hook-form'
import type { z } from 'zod'

type ObjectSchema<T extends FieldValues> = z.ZodObject<{ [K in keyof T]: z.ZodType<T[K]> }>

/** Fields of `values` that are individually valid (an invalid field never blocks the others). */
export function validFields<T extends FieldValues>(
  schema: ObjectSchema<T>,
  values: Partial<T>,
): Partial<T> {
  const result: Partial<T> = {}
  for (const key of Object.keys(schema.shape) as (keyof T & string)[]) {
    const parsed = schema.shape[key].safeParse(values[key])
    if (parsed.success) result[key] = parsed.data
  }
  return result
}

/**
 * A react-hook-form bound to a zod object schema that pushes every valid field to `onValid`
 * (the canvas store), so the block on the canvas updates while typing.
 */
export function useLiveForm<T extends FieldValues>(
  schema: ObjectSchema<T>,
  defaults: DefaultValues<T>,
  onValid: (values: Partial<T>) => void,
): UseFormReturn<T> {
  const form = useForm<T>({
    resolver: zodResolver(schema as unknown as z.ZodType<T, T>),
    defaultValues: defaults,
    mode: 'onChange',
  })
  const { watch } = form
  useEffect(() => {
    const subscription = watch((values) => {
      const valid = validFields(schema, values as Partial<T>)
      if (Object.keys(valid).length > 0) onValid(valid)
    })
    return () => {
      subscription.unsubscribe()
    }
  }, [watch, schema, onValid])
  return form
}

export const inputClass =
  'w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none aria-[invalid=true]:border-rose-500'
