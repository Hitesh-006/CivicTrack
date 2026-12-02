import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Field } from '@/components/forms/Field'
import { useZodForm } from '@/components/forms/useZodForm'
import { Notice } from '@/components/Notice'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { displayName, localityText } from '@/features/auth/schemas'
import { getProfile, getRoles, updateProfile } from '@/features/profile/api'

const profileSchema = z.object({ displayName, localityText })

/** Rendered only behind RequireAuth. */
export function ProfilePage() {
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
    <PageShell title="Your profile">
      <p className="text-sm text-muted-foreground">
        {user?.email} · Only you can see this page.
      </p>
      {roles.data && roles.data.length > 0 && (
        <p className="text-sm">Roles: {roles.data.join(', ')}</p>
      )}
      {roles.isError && <Notice tone="error">Could not load your roles.</Notice>}
      {profile.isPending && <p role="status">Loading profile…</p>}
      {profile.isError && (
        <>
          <Notice tone="error">Could not load your profile.</Notice>
          <Button variant="outline" onClick={() => profile.refetch()}>Try again</Button>
        </>
      )}
      {profile.data && (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field
            label="Display name"
            name="displayName"
            defaultValue={profile.data.display_name}
            error={errors.displayName}
          />
          <Field
            label="Home locality"
            name="localityText"
            defaultValue={profile.data.home_locality_text ?? ''}
            hint="Neighbourhood and city only. To set a place from search results, use the map page."
            error={errors.localityText}
          />
          {save.isSuccess && <Notice tone="success">Profile saved.</Notice>}
          {save.isError && <Notice tone="error">Could not save your profile.</Notice>}
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </form>
      )}
    </PageShell>
  )
}
