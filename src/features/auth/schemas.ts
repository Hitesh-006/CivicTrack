import { z } from 'zod'

const email = z.string().trim().pipe(z.email('validation.email'))
/** Messages here are translation keys, translated where they are shown. */
// 72 bytes is the most the password hash uses.
const newPassword = z
  .string()
  .min(8, 'validation.passwordShort')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'validation.passwordLong')

export const displayName = z
  .string()
  .trim()
  .min(2, 'validation.nameShort')
  .max(50, 'validation.nameLong')

export const localityText = z
  .string()
  .trim()
  .min(2, 'validation.localityShort')
  .max(100, 'validation.localityLong')

const matching = {
  check: (v: { password: string; confirmPassword: string }) => v.password === v.confirmPassword,
  options: { message: 'validation.passwordMismatch', path: ['confirmPassword'] },
}

export const registerSchema = z
  .object({
    displayName,
    email,
    localityText,
    password: newPassword,
    confirmPassword: z.string(),
  })
  .refine(matching.check, matching.options)

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'validation.passwordRequired'),
})

export const emailSchema = z.object({ email })

export const resetSchema = z
  .object({ password: newPassword, confirmPassword: z.string() })
  .refine(matching.check, matching.options)
