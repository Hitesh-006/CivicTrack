import { useMutation } from '@tanstack/react-query'
import { Link, Navigate } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { signUp } from '@/features/auth/api'
import { useAuth } from '@/features/auth/context'
import { authErrorMessage } from '@/features/auth/errors'
import { useCaptcha } from '@/features/auth/useCaptcha'
import { registerSchema } from '@/features/auth/schemas'

export function RegisterPage() {
  const { session } = useAuth()
  const captcha = useCaptcha()
  const register = useMutation({ mutationFn: signUp, onSettled: captcha.reset })
  const { errors, onSubmit } = useZodForm(registerSchema, (values) =>
    register.mutate({ ...values, captchaToken: captcha.token }),
  )

  if (session) return <Navigate to="/dashboard" replace />

  if (register.isSuccess && !register.data.signedIn) {
    return (
      <PageShell title="Check your email">
        <Notice tone="success">
          If this address can be registered, we sent a confirmation link to{' '}
          <strong>{register.variables.email}</strong>. Open it in this browser.
        </Notice>
        <p className="text-sm">
          Already have an account? <Link className="underline" to="/login">Log in</Link>
        </p>
      </PageShell>
    )
  }

  return (
    <PageShell title="Create your account">
      {register.isError && <Notice tone="error">{authErrorMessage(register.error)}</Notice>}
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <Field label="Display name" name="displayName" autoComplete="nickname" error={errors.displayName} />
        <Field label="Email" name="email" type="email" autoComplete="email" error={errors.email} />
        <Field
          label="Home locality"
          name="localityText"
          hint="Neighbourhood and city only. Do not enter your street address."
          error={errors.localityText}
        />
        <Field label="Password" name="password" type="password" autoComplete="new-password" error={errors.password} />
        <Field
          label="Confirm password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword}
        />
        {captcha.element}
        {captcha.missing && <p className="text-sm text-muted-foreground">Complete the security check to continue.</p>}
        <Button type="submit" className="w-full" disabled={register.isPending || captcha.missing}>
          {register.isPending ? 'Creating account…' : 'Register'}
        </Button>
      </form>
      <p className="text-sm">
        Already have an account? <Link className="underline" to="/login">Log in</Link>
      </p>
    </PageShell>
  )
}
