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

describe('home place', () => {
  const set = (change: string) => as(ASHA, `update profiles set ${change}`)

  it('can be saved by its owner', async () => {
    await set(
      `home_place_ref = 'p1', home_lat = 12.925, home_lng = 77.593, home_city = 'Bengaluru', home_country_code = 'IN'`,
    )
    const { rows } = await as(ASHA, 'select home_lat, home_lng from profiles')
    expect(rows).toEqual([{ home_lat: 12.925, home_lng: 77.593 }])
  })

  it.each([
    'home_lat = 91, home_lng = 0',
    'home_lat = 0, home_lng = 181',
    'home_lat = 10, home_lng = null',
    `home_country_code = 'india'`,
    `home_city = '   '`,
  ])('rejects: %s', async (change) => {
    await expect(set(change)).rejects.toThrow(/check constraint/)
  })

  it("cannot be changed on another user's profile", async () => {
    await as(BALA, `update profiles set home_lat = 1, home_lng = 1`)
    const { rows } = await db.query(`select id from profiles where home_lat = 1`)
    expect(rows).toEqual([{ id: BALA }])
  })
})

describe('issues and spatial queries', () => {
  // Latitude 0.0045 degrees is about 500 m; longitude offsets are small enough to ignore here.
  const C = { lat: 12.9716, lng: 77.5946 }
  const seed = (name: string, dLat: number, status: string, category = 'pothole', severity = 3, lng = C.lng) =>
    db.query(
      `insert into public.issues (category, title, location, severity, status, reporter_id)
       values ($1, $2, extensions.st_setsrid(extensions.st_makepoint($3, $4), 4326)::extensions.geography, $5, $6, $7)`,
      [category, name, lng, C.lat + dLat, severity, status, ASHA],
    )

  beforeAll(async () => {
    await seed('Near approved 500m', 0.0045, 'APPROVED')
    await seed('Mid recurring 1.5km', 0.0135, 'RECURRING', 'garbage', 5)
    await seed('Pending 200m hidden', 0.0018, 'PENDING_REVIEW')
    await seed('Rejected 300m hidden', 0.0027, 'REJECTED')
    await seed('Mumbai approved far away', 6.1044, 'APPROVED', 'pothole', 3, 72.8777)
  })

  const nearby = (radius: number, extra = '') =>
    `select title, round(distance_m)::int as d from issues_nearby(${C.lat}, ${C.lng}, ${radius}${extra})`

  it('returns approved issues within the radius, nearest first', async () => {
    const { rows } = await as(null, nearby(2000))
    expect(rows.map((r) => r.title)).toEqual(['Near approved 500m', 'Mid recurring 1.5km'])
    expect(rows[0]?.d as number).toBeGreaterThan(480)
    expect(rows[0]?.d as number).toBeLessThan(520)
  })

  it('respects a smaller radius', async () => {
    expect((await as(null, nearby(1000))).rows.map((r) => r.title)).toEqual(['Near approved 500m'])
  })

  it('never shows pending or rejected issues, however close', async () => {
    const { rows } = await as(ASHA, nearby(25000))
    expect(rows.map((r) => r.title).join()).not.toMatch(/hidden/)
    expect((await as(ASHA, `select title from issues where status in ('PENDING_REVIEW', 'REJECTED')`)).rows).toEqual([])
  })

  it('applies category and severity filters', async () => {
    const byCategory = await as(null, nearby(2000, `, array['garbage']::issue_category[]`))
    expect(byCategory.rows.map((r) => r.title)).toEqual(['Mid recurring 1.5km'])
    const bySeverity = await as(null, nearby(2000, `, null, 4::smallint`))
    expect(bySeverity.rows.map((r) => r.title)).toEqual(['Mid recurring 1.5km'])
  })

  it('finds issues inside a map window and excludes those outside it', async () => {
    const { rows } = await as(
      null,
      `select title from issues_in_bounds(77.58, 12.96, 77.61, 12.99) order by title`,
    )
    expect(rows.map((r) => r.title)).toEqual(['Mid recurring 1.5km', 'Near approved 500m'])
    const mumbai = await as(null, `select title from issues_in_bounds(72.8, 18.9, 72.9, 19.1)`)
    expect(mumbai.rows).toEqual([{ title: 'Mumbai approved far away' }])
  })

  it('reports coordinates as plain numbers', async () => {
    const { rows } = await as(null, `select lat, lng from issues_in_bounds(77.58, 12.96, 77.61, 12.99) limit 1`)
    expect(rows[0]?.lng as number).toBeCloseTo(C.lng, 4)
  })

  it('shows every public status and no other', async () => {
    for (const status of ['IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'PENDING_REVIEW', 'REJECTED']) {
      await seed(`Status ${status}`, 0, status, 'pothole', 3, 79.0)
    }
    const { rows } = await as(null, `select status from issues_in_bounds(78.9, 12.9, 79.1, 13.1) order by status`)
    expect(rows.map((r) => r.status)).toEqual(['IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED'])
  })

  it('never returns more than 500 rows, whatever the caller asks for', async () => {
    await db.exec(`
      insert into public.issues (category, title, location, status)
      select 'other', 'Bulk issue ' || n, extensions.st_setsrid(extensions.st_makepoint(81 + n * 0.0001, 22), 4326)::extensions.geography, 'APPROVED'
      from generate_series(1, 520) n`)
    const { rows } = await as(null, `select id from issues_in_bounds(80.9, 21.9, 81.2, 22.1, null, null, 100000)`)
    expect(rows).toHaveLength(500)
  })

  it('refuses callers who were not granted the functions', async () => {
    await db.exec('create role stranger nologin')
    const { rows } = await db.query(`
      select proname, has_function_privilege('stranger', oid, 'execute') as allowed,
             has_function_privilege('anon', oid, 'execute') as anon_allowed
      from pg_proc where pronamespace = 'public'::regnamespace and proname like 'issues\_%' order by proname`)
    expect(rows).toEqual([
      { proname: 'issues_in_bounds', allowed: false, anon_allowed: true },
      { proname: 'issues_nearby', allowed: false, anon_allowed: true },
    ])
  })

  it('limits the number of rows returned', async () => {
    const { rows } = await as(null, `select id from issues_in_bounds(70, 10, 80, 20, null, null, 1)`)
    expect(rows).toHaveLength(1)
  })

  it.each([
    'select * from issues_in_bounds(77.6, 12.9, 77.5, 13.0)',
    'select * from issues_in_bounds(0, 0, 181, 10)',
    'select * from issues_in_bounds(-180, -90, 180, 90)',
    'select * from issues_in_bounds(70, 10, 90, 20)',
    'select * from issues_nearby(95, 77, 1000)',
  ])('rejects invalid input: %s', async (sql) => {
    await expect(as(null, sql)).rejects.toThrow(/invalid|too large/)
  })

  it('keeps the reporter private', async () => {
    await expect(as(ASHA, 'select reporter_id from issues')).rejects.toThrow(/permission denied/)
    await expect(as(null, 'select reporter_id from issues')).rejects.toThrow(/permission denied/)
    await expect(as(null, 'select * from issues')).rejects.toThrow(/permission denied/)
  })

  it.each([
    `insert into issues (category, title, location) values ('pothole', 'Forged report', extensions.st_makepoint(1,1)::extensions.geography)`,
    `update issues set status = 'RESOLVED'`,
    `update issues set title = 'Defaced title'`,
    'delete from issues',
  ])('cannot be changed by users: %s', async (sql) => {
    await expect(as(ASHA, sql)).rejects.toThrow(/permission denied/)
    await expect(as(null, sql)).rejects.toThrow(/permission denied/)
  })
})
