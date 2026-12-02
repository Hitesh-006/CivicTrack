import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { postgis } from '@electric-sql/pglite-postgis'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const dir = import.meta.dirname
const migrations = path.join(dir, '../migrations')
const ASHA = '00000000-0000-0000-0000-00000000000a'
const BALA = '00000000-0000-0000-0000-00000000000b'
const ADMIN = '00000000-0000-0000-0000-00000000000c'
const EARLY = '00000000-0000-0000-0000-00000000000e'

let db: PGlite

/** Runs a statement as an API role, the way a signed-in or anonymous request would. */
async function as(user: string | null, sql: string) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`)
  try {
    return await db.query<Record<string, unknown>>(sql)
  } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}

const addUser = (id: string, meta: object) =>
  db.query('insert into auth.users (id, raw_user_meta_data) values ($1, $2)', [
    id,
    JSON.stringify(meta),
  ])

beforeAll(async () => {
  db = await PGlite.create({ extensions: { postgis } })
  await db.exec(readFileSync(path.join(dir, 'supabase-stub.sql'), 'utf8'))
  await addUser(EARLY, {})
  for (const file of readdirSync(migrations).sort()) {
    await db.exec(readFileSync(path.join(migrations, file), 'utf8'))
  }
  await addUser(ASHA, { display_name: '  Asha  ', home_locality_text: 'Jayanagar' })
  await addUser(BALA, { display_name: 'x'.repeat(200), role: 'admin' })
  await addUser(ADMIN, { display_name: 'A' })
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [ADMIN])
}, 60_000)

afterAll(() => db?.close())

describe('new accounts', () => {
  it('get a trimmed profile from sign-up details', async () => {
    const { rows } = await as(ASHA, 'select display_name, home_locality_text from profiles')
    expect(rows).toEqual([{ display_name: 'Asha', home_locality_text: 'Jayanagar' }])
  })

  it('bound over-long names and ignore a role in sign-up details', async () => {
    const profile = await as(BALA, 'select display_name from profiles')
    expect(profile.rows[0]?.display_name).toHaveLength(50)
    expect((await as(BALA, 'select * from user_roles')).rows).toEqual([])
  })

  it('still register when sign-up details are padded with tabs and newlines', async () => {
    const id = '00000000-0000-0000-0000-00000000000f'
    await addUser(id, { display_name: `\t\n${'a'.repeat(49)}\tz`, home_locality_text: '\n\n' })
    const { rows } = await as(id, 'select display_name, home_locality_text from profiles')
    expect(rows).toEqual([{ display_name: 'a'.repeat(49), home_locality_text: null }])
  })

  it('fall back to a default name, including accounts older than the migration', async () => {
    for (const id of [ADMIN, EARLY]) {
      const { rows } = await as(id, 'select display_name from profiles')
      expect(rows).toEqual([{ display_name: 'Resident' }])
    }
  })
})

describe('profile privacy', () => {
  it('hides every profile from anonymous visitors', async () => {
    await expect(as(null, 'select * from profiles')).rejects.toThrow(/permission denied/)
  })

  it("hides another user's profile, even from an admin", async () => {
    for (const id of [BALA, ADMIN]) {
      const { rows } = await as(id, `select * from profiles where id = '${ASHA}'`)
      expect(rows).toEqual([])
    }
  })

  it('lets users edit their own profile', async () => {
    const { rows } = await as(ASHA, `update profiles set display_name = 'Asha R' returning id`)
    expect(rows).toEqual([{ id: ASHA }])
  })

  it("does not let users edit another user's profile", async () => {
    // No WHERE or RETURNING, so only the UPDATE policy can protect other rows.
    await as(BALA, `update profiles set display_name = 'Hacked'`)
    const { rows } = await db.query(`select id from profiles where display_name = 'Hacked'`)
    expect(rows).toEqual([{ id: BALA }])
  })

  it.each([
    `update profiles set id = '${BALA}'`,
    `update profiles set created_at = now()`,
    `insert into profiles (id, display_name) values ('${ASHA}', 'Again')`,
    `delete from profiles`,
    `truncate profiles`,
  ])('blocks: %s', async (sql) => {
    await expect(as(ASHA, sql)).rejects.toThrow(/permission denied/)
  })

  it.each([
    `display_name = 'a'`,
    `display_name = 'ab' || repeat(' ', 1000)`,
    `display_name = repeat('a', 51)`,
    `home_locality_text = E'\\n\\n'`,
    `home_locality_text = E'\\tJayanagar'`,
  ])('rejects invalid text: %s', async (change) => {
    await expect(as(ASHA, `update profiles set ${change}`)).rejects.toThrow(/check constraint/)
  })
})

describe('role escalation', () => {
  it.each([
    `insert into user_roles (user_id, role) values ('${ASHA}', 'admin')`,
    `update user_roles set user_id = '${ASHA}'`,
    `delete from user_roles`,
  ])('blocks: %s', async (sql) => {
    await expect(as(ASHA, sql)).rejects.toThrow(/permission denied/)
  })

  it("hides other users' roles", async () => {
    expect((await as(ASHA, 'select * from user_roles')).rows).toEqual([])
    expect((await as(ADMIN, 'select role from user_roles')).rows).toEqual([{ role: 'admin' }])
  })

  it('does not expose internal trigger functions', async () => {
    const { rows } = await db.query(`
      select proname from pg_proc
      where pronamespace = 'private'::regnamespace
        and has_function_privilege('authenticated', oid, 'execute')`)
    expect(rows).toEqual([{ proname: 'has_role' }])
  })
})

describe('audit log', () => {
  it('records role grants and removals', async () => {
    await db.exec(`insert into user_roles (user_id, role) values ('${BALA}', 'moderator')`)
    await db.exec(`update user_roles set role = 'admin' where user_id = '${BALA}'`)
    await db.exec(`delete from user_roles where user_id = '${BALA}'`)
    const { rows } = await as(
      ADMIN,
      `select action from audit_logs where target_user_id = '${BALA}' order by id`,
    )
    expect(rows.map((row) => row.action)).toEqual([
      'role_granted',
      'role_revoked',
      'role_granted',
      'role_revoked',
    ])
  })

  it('is visible to admins only', async () => {
    expect((await as(ASHA, 'select * from audit_logs')).rows).toEqual([])
  })

  it('cannot be written or erased, even by an admin', async () => {
    for (const sql of [
      `insert into audit_logs (action) values ('fake')`,
      `update audit_logs set action = 'x'`,
      'delete from audit_logs',
    ]) {
      await expect(as(ADMIN, sql)).rejects.toThrow(/permission denied/)
    }
  })
})

describe('server key', () => {
  it.each(['update audit_logs set action = action', 'delete from audit_logs'])(
    'cannot rewrite history: %s',
    async (sql) => {
      await db.exec('set role service_role')
      try {
        await expect(db.query(sql)).rejects.toThrow(/permission denied/)
      } finally {
        await db.exec('reset role')
      }
    },
  )
})

describe('localities', () => {
  it('are readable by anyone and start empty', async () => {
    expect((await as(null, 'select * from localities')).rows).toEqual([])
  })

  it('cannot be created by users', async () => {
    const sql = `insert into localities (country_code, city, name, source)
                 values ('IN', 'X', 'Y', 'made up')`
    await expect(as(ASHA, sql)).rejects.toThrow(/permission denied/)
    await expect(as(null, sql)).rejects.toThrow(/permission denied/)
  })
})
