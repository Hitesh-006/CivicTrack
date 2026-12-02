import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { requestPasswordReset } from '@/features/auth/api'
import { authErrorMessage } from '@/features/auth/errors'
import { useCaptcha } from '@/features/auth/useCaptcha'
import { emailSchema } from '@/features/auth/schemas'

export function ForgotPasswordPage() {
  const captcha = useCaptcha()
  const request = useMutation({ mutationFn: requestPasswordReset, onSettled: captcha.reset })
  const { errors, onSubmit } = useZodForm(emailSchema, ({ email }) =>
    request.mutate({ email, captchaToken: captcha.token }),
  )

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
          {captcha.element}
          {captcha.missing && <p className="text-sm text-muted-foreground">Complete the security check to continue.</p>}
          <Button type="submit" className="w-full" disabled={request.isPending || captcha.missing}>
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
