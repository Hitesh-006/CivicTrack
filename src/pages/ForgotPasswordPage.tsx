import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { requestPasswordReset } from '@/features/auth/api'
import { authErrorKey } from '@/features/auth/errors'
import { emailSchema } from '@/features/auth/schemas'
import { useCaptcha } from '@/features/auth/useCaptcha'

export function ForgotPasswordPage() {
  const { t } = useTranslation()
  const captcha = useCaptcha()
  const request = useMutation({ mutationFn: requestPasswordReset, onSettled: captcha.reset })
  const { errors, onSubmit } = useZodForm(emailSchema, ({ email }) =>
    request.mutate({ email, captchaToken: captcha.token }),
  )

  return (
    <PageShell title={t('auth.forgot.title')}>
      {request.isError && <Notice tone="error">{t(authErrorKey(request.error))}</Notice>}
      {request.isSuccess ? (
        <Notice tone="success">{t('auth.forgot.sent')}</Notice>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field label={t('auth.email')} name="email" type="email" autoComplete="email" error={errors.email} />
          {captcha.element}
          {captcha.missing && <p className="text-sm text-muted-foreground">{t('auth.captchaWait')}</p>}
          <Button type="submit" className="w-full" disabled={request.isPending || captcha.missing}>
            {request.isPending ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
          </Button>
        </form>
      )}
      <p className="text-sm">
        <Link className="underline" to="/login">{t('auth.forgot.back')}</Link>
      </p>
    </PageShell>
  )
}
