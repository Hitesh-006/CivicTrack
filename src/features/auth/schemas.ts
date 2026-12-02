import { z } from 'zod'

const email = z.string().trim().pipe(z.email('Enter a valid email address'))
// 72 bytes is the most the password hash uses.
const newPassword = z
  .string()
  .min(8, 'Use at least 8 characters')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password is too long')

export const displayName = z
  .string()
  .trim()
  .min(2, 'Display name needs at least 2 characters')
  .max(50, 'Display name can be at most 50 characters')

export const localityText = z
  .string()
  .trim()
  .min(2, 'Enter your home locality')
  .max(100, 'Locality can be at most 100 characters')

const matching = {
  check: (v: { password: string; confirmPassword: string }) => v.password === v.confirmPassword,
  options: { message: 'Passwords do not match', path: ['confirmPassword'] },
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
  password: z.string().min(1, 'Enter your password'),
})

export const emailSchema = z.object({ email })

export const resetSchema = z
  .object({ password: newPassword, confirmPassword: z.string() })
  .refine(matching.check, matching.options)
