import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { displayName, localityText } from '@/features/auth/schemas'
import { getProfile, getRoles, updateProfile } from '@/features/profile/api'
import { Contributions } from '@/features/community/Contributions'

const profileSchema = z.object({ displayName, localityText })

/** Rendered only behind RequireAuth. */
export function ProfilePage() {
  const { t } = useTranslation()
  const user = useAuth().session?.user
  const userId = user?.id ?? ''
  const queryClient = useQueryClient()

  const profile = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => getProfile(userId),
    enabled: userId !== '',
  })
  const roles = useQuery({
    queryKey: ['roles', userId],
    queryFn: () => getRoles(userId),
    enabled: userId !== '',
  })
  const save = useMutation({
    mutationFn: (values: z.output<typeof profileSchema>) => updateProfile(userId, values),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['profile', userId] }),
  })
  const { errors, onSubmit } = useZodForm(profileSchema, (values) => save.mutate(values))

  return (
    <PageShell title={t('profile.title')}>
      <p className="text-sm text-muted-foreground">
        {user?.email} · {t('profile.onlyYou')}
      </p>
      {roles.data && roles.data.length > 0 && (
        <p className="text-sm">{t('profile.roles', { roles: roles.data.join(', ') })}</p>
      )}
      {roles.isError && <Notice tone="error">{t('profile.rolesError')}</Notice>}
      {profile.isPending && <p role="status">{t('profile.loading')}</p>}
      {profile.isError && (
        <>
          <Notice tone="error">{t('profile.loadError')}</Notice>
          <Button variant="outline" onClick={() => profile.refetch()}>{t('common.tryAgain')}</Button>
        </>
      )}
      {profile.data && (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field
            label={t('auth.displayName')}
            name="displayName"
            defaultValue={profile.data.display_name}
            error={errors.displayName}
          />
          <Field
            label={t('auth.homeLocality')}
            name="localityText"
            defaultValue={profile.data.home_locality_text ?? ''}
            hint={t('profile.localityHint')}
            error={errors.localityText}
          />
          {save.isSuccess && <Notice tone="success">{t('profile.saved')}</Notice>}
          {save.isError && <Notice tone="error">{t('profile.saveError')}</Notice>}
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t('profile.saving') : t('profile.save')}
          </Button>
        </form>
      )}
      <hr />
      <Contributions />
    </PageShell>
  )
}
