import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { requestPasswordReset } from '@/features/auth/api'
import { authErrorMessage } from '@/features/auth/errors'
import { emailSchema } from '@/features/auth/schemas'

export function ForgotPasswordPage() {
  const request = useMutation({ mutationFn: requestPasswordReset })
  const { errors, onSubmit } = useZodForm(emailSchema, ({ email }) => request.mutate(email))

  return (
    <PageShell title="Reset your password">
      {request.isError && <Notice tone="error">{authErrorMessage(request.error)}</Notice>}
      {request.isSuccess ? (
        <Notice tone="success">
          If an account exists for that address, a reset link is on its way. Open it in this browser.
        </Notice>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field label="Email" name="email" type="email" autoComplete="email" error={errors.email} />
          <Button type="submit" className="w-full" disabled={request.isPending}>
            {request.isPending ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}
      <p className="text-sm">
        <Link className="underline" to="/login">Back to log in</Link>
      </p>
    </PageShell>
  )
}
