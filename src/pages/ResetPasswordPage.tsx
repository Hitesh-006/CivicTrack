import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { signOutOtherDevices, updatePassword } from '@/features/auth/api'
import { useAuth } from '@/features/auth/context'
import { authErrorKey } from '@/features/auth/errors'
import { isRecovery } from '@/features/auth/recovery'
import { resetSchema } from '@/features/auth/schemas'

export function ResetPasswordPage() {
  const { t } = useTranslation()
  const { loading, session } = useAuth()
  const others = useMutation({ mutationFn: signOutOtherDevices })
  const update = useMutation({ mutationFn: updatePassword, onSuccess: () => others.mutate() })
  const { errors, onSubmit } = useZodForm(resetSchema, ({ password }) => update.mutate(password))

  if (loading) {
    return (
      <PageShell title={t('auth.reset.title')}>
        <p role="status">{t('auth.reset.checking')}</p>
      </PageShell>
    )
  }

  if (!update.isSuccess && (!session || !isRecovery(session.user.id))) {
    return (
      <PageShell title={t('auth.reset.title')}>
        <Notice tone="error">{t('auth.reset.invalid')}</Notice>
        <Link className="underline" to="/forgot-password">{t('auth.reset.requestNew')}</Link>
      </PageShell>
    )
  }

  return (
    <PageShell title={t('auth.reset.title')}>
      {update.isError && <Notice tone="error">{t(authErrorKey(update.error))}</Notice>}
      {update.isSuccess ? (
        <>
          <Notice tone="success">{t('auth.reset.changed')}</Notice>
          {others.isError && (
            <>
              <Notice tone="error">{t('auth.reset.othersMayRemain')}</Notice>
              <Button variant="outline" onClick={() => others.mutate()}>
                {t('auth.reset.signOutOthers')}
              </Button>
            </>
          )}
          <Link className="underline" to="/profile">{t('auth.reset.goProfile')}</Link>
        </>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field label={t('auth.newPassword')} name="password" type="password" autoComplete="new-password" error={errors.password} />
          <Field
            label={t('auth.confirmNewPassword')}
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword}
          />
          <Button type="submit" className="w-full" disabled={update.isPending}>
            {update.isPending ? t('auth.reset.submitting') : t('auth.reset.submit')}
          </Button>
        </form>
      )}
    </PageShell>
  )
}
