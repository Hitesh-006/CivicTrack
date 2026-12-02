import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { signOutOtherDevices, updatePassword } from '@/features/auth/api'
import { useAuth } from '@/features/auth/context'
import { authErrorMessage } from '@/features/auth/errors'
import { isRecovery } from '@/features/auth/recovery'
import { resetSchema } from '@/features/auth/schemas'

export function ResetPasswordPage() {
  const { loading, session } = useAuth()
  const others = useMutation({ mutationFn: signOutOtherDevices })
  const update = useMutation({ mutationFn: updatePassword, onSuccess: () => others.mutate() })
  const { errors, onSubmit } = useZodForm(resetSchema, ({ password }) => update.mutate(password))

  if (loading) {
    return (
      <PageShell title="Set a new password">
        <p role="status">Checking your link…</p>
      </PageShell>
    )
  }

  if (!update.isSuccess && (!session || !isRecovery(session.user.id))) {
    return (
      <PageShell title="Set a new password">
        <Notice tone="error">
          This reset link is invalid or expired, or was opened in a different browser.
        </Notice>
        <Link className="underline" to="/forgot-password">Request a new link</Link>
      </PageShell>
    )
  }

  return (
    <PageShell title="Set a new password">
      {update.isError && <Notice tone="error">{authErrorMessage(update.error)}</Notice>}
      {update.isSuccess ? (
        <>
          <Notice tone="success">Your password has been changed.</Notice>
          {others.isError && (
            <>
              <Notice tone="error">Other devices may still be signed in.</Notice>
              <Button variant="outline" onClick={() => others.mutate()}>
                Sign out other devices
              </Button>
            </>
          )}
          <Link className="underline" to="/profile">Go to your profile</Link>
        </>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field label="New password" name="password" type="password" autoComplete="new-password" error={errors.password} />
          <Field
            label="Confirm new password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword}
          />
          <Button type="submit" className="w-full" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Change password'}
          </Button>
        </form>
      )}
    </PageShell>
  )
}
