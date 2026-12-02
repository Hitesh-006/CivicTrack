import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { resendVerification, signIn } from '@/features/auth/api'
import { useAuth } from '@/features/auth/context'
import { authErrorKey, errorCode } from '@/features/auth/errors'
import { safeRedirect } from '@/features/auth/redirect'
import { loginSchema } from '@/features/auth/schemas'
import { useCaptcha } from '@/features/auth/useCaptcha'

export function LoginPage() {
  const { t } = useTranslation()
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
    <PageShell title={t('auth.login.title')}>
      {login.isError && <Notice tone="error">{t(authErrorKey(login.error))}</Notice>}
      {unverified && login.variables && (
        <Button
          variant="outline"
          disabled={resend.isPending || resend.isSuccess || captcha.missing}
          onClick={() => resend.mutate({ email: login.variables.email, captchaToken: captcha.token })}
        >
          {t('auth.login.resend')}
        </Button>
      )}
      {resend.isSuccess && <Notice tone="success">{t('auth.login.resent')}</Notice>}
      {resend.isError && <Notice tone="error">{t(authErrorKey(resend.error))}</Notice>}
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <Field label={t('auth.email')} name="email" type="email" autoComplete="email" error={errors.email} />
        <Field label={t('auth.password')} name="password" type="password" autoComplete="current-password" error={errors.password} />
        {captcha.element}
        {captcha.missing && <p className="text-sm text-muted-foreground">{t('auth.captchaWait')}</p>}
        <Button type="submit" className="w-full" disabled={login.isPending || captcha.missing}>
          {login.isPending ? t('auth.login.submitting') : t('auth.login.submit')}
        </Button>
      </form>
      <p className="flex justify-between text-sm">
        <Link className="underline" to="/forgot-password">{t('auth.login.forgot')}</Link>
        <Link className="underline" to="/register">{t('auth.login.create')}</Link>
      </p>
    </PageShell>
  )
}
