import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { fetchStaff, grantRole, revokeRole, TeamError } from '@/features/admin/api'
import { useAuth } from '@/features/auth/context'
import { useRoles } from '@/features/auth/useRoles'
import { currentLanguage } from '@/i18n'
import { formatDate } from '@/i18n/format'
import type { AppRole } from '@/lib/database.types'

const field = 'w-full rounded-md border border-input bg-background px-3 py-2 text-sm'
const kindOf = (error: unknown) => (error instanceof TeamError ? error.kind : 'unknown')

/** Admins grant and remove the moderator and admin roles. Every change is checked again and logged by the database. */
export function TeamPage() {
  const { t } = useTranslation()
  const id = useId()
  const me = useAuth().session?.user.id
  const { isAdmin, isPending: rolesPending } = useRoles()
  const client = useQueryClient()
  const staff = useQuery({ queryKey: ['staff'], queryFn: fetchStaff, enabled: isAdmin })
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AppRole>('moderator')
  const [done, setDone] = useState<string | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: ['staff'] })
  const grant = useMutation({
    mutationFn: () => grantRole(email, role),
    onSuccess: () => {
      setDone(t('team.granted', { email: email.trim(), role: t(`team.roles.${role}`) }))
      setEmail('')
      void refresh()
    },
  })
  const revoke = useMutation({
    mutationFn: (v: { userId: string; role: AppRole }) => revokeRole(v.userId, v.role),
    onSuccess: () => {
      setDone(t('team.revoked'))
      void refresh()
    },
  })

  if (rolesPending) return <main id="main" className="p-8"><p role="status">{t('common.loading')}</p></main>
  if (!isAdmin) {
    return (
      <main id="main" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('team.title')}</h1>
        <p className="mt-4">{t('team.adminsOnly')}</p>
      </main>
    )
  }
  return (
    <main id="main" className="m-rise mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('team.title')}</h1>
      <p className="mt-2 max-w-[70ch] text-muted-foreground">{t('team.intro')}</p>

      <form
        className="mt-6 space-y-3 rounded-2xl border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault()
          setDone(null)
          grant.mutate()
        }}
        aria-labelledby={`${id}-h`}
      >
        <h2 id={`${id}-h`} className="text-lg font-semibold">{t('team.addTitle')}</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <div>
            <label htmlFor={`${id}-e`} className="text-sm font-medium">{t('team.email')}</label>
            <input id={`${id}-e`} type="email" required className={field} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </div>
          <div>
            <label htmlFor={`${id}-r`} className="text-sm font-medium">{t('team.role')}</label>
            <select id={`${id}-r`} className={field} value={role} onChange={(e) => setRole(e.target.value as AppRole)}>
              <option value="moderator">{t('team.roles.moderator')}</option>
              <option value="admin">{t('team.roles.admin')}</option>
            </select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t('team.emailHint')}</p>
        {grant.isError && <Notice tone="error">{t(`team.errors.${kindOf(grant.error)}`)}</Notice>}
        <Button type="submit" disabled={grant.isPending || email.trim().length < 3}>{t('team.grant')}</Button>
      </form>

      {done && <div className="mt-4"><Notice tone="success">{done}</Notice></div>}
      {revoke.isError && <div className="mt-4"><Notice tone="error">{t(`team.errors.${kindOf(revoke.error)}`)}</Notice></div>}

      <section className="mt-8" aria-labelledby={`${id}-list`}>
        <h2 id={`${id}-list`} className="text-lg font-semibold">{t('team.listTitle')}</h2>
        {staff.isPending && <p role="status">{t('common.loading')}</p>}
        {staff.isError && <Notice tone="error">{t(`team.errors.${kindOf(staff.error)}`)}</Notice>}
        <ul className="mt-3 space-y-2">
          {staff.data?.map((s) => (
            <li key={s.user_id} className="rounded-xl border bg-card px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{s.display_name ?? t('team.noName')}{s.user_id === me && <span className="text-muted-foreground"> {t('team.you')}</span>}</p>
                  <p className="truncate text-sm text-muted-foreground">{s.email}</p>
                  <p className="text-xs text-muted-foreground">{t('team.since', { date: formatDate(s.since, currentLanguage()) })}</p>
                </div>
                <ul className="flex flex-wrap gap-2">
                  {s.roles.map((r) => (
                    <li key={r} className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm">
                      {t(`team.roles.${r}`)}
                      {!(s.user_id === me && r === 'admin') && (
                        <button
                          type="button"
                          className="text-xs underline"
                          disabled={revoke.isPending}
                          aria-label={t('team.removeLabel', { role: t(`team.roles.${r}`), name: s.display_name ?? s.email })}
                          onClick={() => {
                            setDone(null)
                            revoke.mutate({ userId: s.user_id, role: r })
                          }}
                        >
                          {t('team.remove')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
