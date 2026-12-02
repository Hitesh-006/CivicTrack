import { useState, type FormEvent } from 'react'
import type { z } from 'zod'

/** Validates a native form on submit and collects the first error for each field. */
export function useZodForm<T extends z.ZodType>(schema: T, onValid: (values: z.output<T>) => void) {
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = schema.safeParse(Object.fromEntries(new FormData(event.currentTarget)))
    const found: Record<string, string> = {}
    for (const issue of result.error?.issues ?? []) found[String(issue.path[0])] ??= issue.message
    setErrors(found)
    if (result.success) onValid(result.data)
  }

  return { errors, onSubmit }
}
