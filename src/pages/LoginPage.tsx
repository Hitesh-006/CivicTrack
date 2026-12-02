import { useMutation } from '@tanstack/react-query'
import { Link, Navigate, useLocation } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { resendVerification, signIn } from '@/features/auth/api'
import { useAuth } from '@/features/auth/context'
import { authErrorMessage, errorCode } from '@/features/auth/errors'
import { safeRedirect } from '@/features/auth/redirect'
import { useCaptcha } from '@/features/auth/useCaptcha'
import { loginSchema } from '@/features/auth/schemas'

export function LoginPage() {
  const { session } = useAuth()
  const state = useLocation().state as { from?: unknown } | null
  const captcha = useCaptcha()
  const login = useMutation({ mutationFn: signIn, onSettled: captcha.reset })
  const resend = useMutation({ mutationFn: resendVerification, onSettled: captcha.reset })
  const { errors, onSubmit } = useZodForm(loginSchema, (values) => {
    resend.reset()
    login.mutate({ ...values, captchaToken: captcha.token })
  })

  if (session) return <Navigate to={safeRedirect(state?.from)} replace />

  const unverified = login.isError && errorCode(login.error) === 'email_not_confirmed'

  return (
    <PageShell title="Log in">
      {login.isError && <Notice tone="error">{authErrorMessage(login.error)}</Notice>}
      {unverified && login.variables && (
        <Button
          variant="outline"
          disabled={resend.isPending || resend.isSuccess || captcha.missing}
          onClick={() => resend.mutate({ email: login.variables.email, captchaToken: captcha.token })}
        >
          Resend confirmation email
        </Button>
      )}
      {resend.isSuccess && <Notice tone="success">Confirmation email requested.</Notice>}
      {resend.isError && <Notice tone="error">{authErrorMessage(resend.error)}</Notice>}
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <Field label="Email" name="email" type="email" autoComplete="email" error={errors.email} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" error={errors.password} />
        {captcha.element}
        {captcha.missing && <p className="text-sm text-muted-foreground">Complete the security check to continue.</p>}
        <Button type="submit" className="w-full" disabled={login.isPending || captcha.missing}>
          {login.isPending ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="flex justify-between text-sm">
        <Link className="underline" to="/forgot-password">Forgot password?</Link>
        <Link className="underline" to="/register">Create an account</Link>
      </p>
    </PageShell>
  )
}
