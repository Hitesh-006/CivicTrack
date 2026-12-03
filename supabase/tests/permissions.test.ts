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
        and has_function_privilege('authenticated', oid, 'execute')
      order by proname`)
    expect(rows).toEqual([
      { proname: 'has_role' },
      { proname: 'is_attached_image' },
      { proname: 'is_moderator' },
      { proname: 'is_public_issue_image' },
      { proname: 'user_upload_count' },
    ])
    const anon = await db.query(`
      select proname from pg_proc
      where pronamespace = 'private'::regnamespace
        and has_function_privilege('anon', oid, 'execute')`)
    expect(anon.rows).toEqual([{ proname: 'is_public_issue_image' }])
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

describe('issue reporting', () => {
  const U1 = '00000000-0000-0000-0000-000000000101'
  const U2 = '00000000-0000-0000-0000-000000000102'
  const U3 = '00000000-0000-0000-0000-000000000103'
  const U4 = '00000000-0000-0000-0000-000000000104'
  const U5 = '00000000-0000-0000-0000-000000000105'
  // Paths never contain the user id: approved photos are public.
  const img = (uid: string, n: number, ext = 'jpg') =>
    `00000000-0000-4000-9000-${uid.slice(-12)}/00000000-0000-4000-8000-${String(n).padStart(12, '0')}.${ext}`
  const upload = (uid: string, name: string, bucket = 'issue-images') =>
    as(uid, `insert into storage.objects (bucket_id, name) values ('${bucket}', '${name}')`)
  const submit = (uid: string, args = '', title = 'Deep pothole near school') =>
    as(
      uid,
      `select public.submit_issue(p_category => 'pothole', p_title => '${title}', p_description => 'Wide',
        p_lat => 12.97, p_lng => 77.59 ${args}) as id`,
    )

  beforeAll(async () => {
    for (const u of [U1, U2, U3, U4, U5]) await addUser(u, {})
  })

  it('stores a report as pending, owned by the caller, and hidden from everyone else', async () => {
    const { rows } = await as(
      U1,
      `select public.submit_issue('garbage', '  Overflowing bin  ', '  ', 12.97, 77.59, 4::smallint, 'Near the park') as id`,
    )
    const id = rows[0]?.id as string
    const stored = await db.query(
      'select status, reporter_id, title, description, place_label, severity from public.issues where id = $1',
      [id],
    )
    expect(stored.rows).toEqual([
      { status: 'PENDING_REVIEW', reporter_id: U1, title: 'Overflowing bin', description: null, place_label: 'Near the park', severity: 4 },
    ])
    expect((await as(null, `select id from issues where id = '${id}'`)).rows).toEqual([])
    expect((await as(U2, `select id from issues where id = '${id}'`)).rows).toEqual([])
    expect((await as(U1, `select id from issues where id = '${id}'`)).rows).toEqual([])
  })

  it('shows my_issues only to the author, with photos', async () => {
    const a = img(U2, 1)
    await upload(U2, a)
    await submit(U2, `, p_image_paths => array['${a}']`)
    const mine = await as(U2, 'select title, status, image_paths, lat, lng from my_issues()')
    expect(mine.rows).toEqual([
      { title: 'Deep pothole near school', status: 'PENDING_REVIEW', image_paths: [a], lat: 12.97, lng: 77.59 },
    ])
    expect((await as(U3, 'select * from my_issues()')).rows).toEqual([])
    await expect(as(null, 'select * from my_issues()')).rejects.toThrow()
  })

  it('refuses anonymous submissions and direct writes', async () => {
    await expect(as(null, `select public.submit_issue('pothole','Valid title',null,1,1)`)).rejects.toThrow()
    await expect(
      as(U3, `insert into public.issues (category, title, location) values ('pothole','Direct insert', 'POINT(1 1)')`),
    ).rejects.toThrow()
    await expect(as(U3, `insert into public.issue_images (issue_id, storage_path) values (gen_random_uuid(), 'x')`)).rejects.toThrow()
    await expect(as(U3, `select reporter_id from public.issues`)).rejects.toThrow()
    await expect(as(U3, `select place_label from public.issues`)).rejects.toThrow()
  })

  it.each([
    ['short title', `select public.submit_issue('pothole','abc',null,12,77)`],
    ['long title', `select public.submit_issue('pothole','${'x'.repeat(121)}',null,12,77)`],
    ['long description', `select public.submit_issue('pothole','Valid title','${'x'.repeat(2001)}',12,77)`],
    ['latitude out of range', `select public.submit_issue('pothole','Valid title',null,91,77)`],
    ['longitude out of range', `select public.submit_issue('pothole','Valid title',null,12,181)`],
    ['NaN latitude', `select public.submit_issue('pothole','Valid title',null,'NaN'::float8,77)`],
    ['null location', `select public.submit_issue('pothole','Valid title',null,null,77)`],
    ['bad severity', `select public.submit_issue('pothole','Valid title',null,12,77,9::smallint)`],
    ['short place label', `select public.submit_issue('pothole','Valid title',null,12,77,null,'a')`],
    ['bad category', `select public.submit_issue('sinkhole','Valid title',null,12,77)`],
  ])('rejects %s', async (_name, sql) => {
    await expect(as(U4, sql)).rejects.toThrow(/invalid_input|invalid input value for enum/)
    expect((await as(U4, 'select * from my_issues()')).rows).toEqual([])
  })

  it('rejects photos that are foreign, missing, malformed, duplicated or too many', async () => {
    const mine = img(U4, 1)
    const theirs = img(U5, 2)
    await upload(U4, mine)
    await upload(U5, theirs)
    const attempts = [
      `array['${theirs}']`,
      `array['${img(U4, 99)}']`,
      `array['../${theirs}']`,
      `array['${U4}/not-a-uuid.jpg']`,
      `array['${mine}','${mine}']`,
      `array[null]::text[]`,
      `array['${mine}','${img(U4, 2)}','${img(U4, 3)}','${img(U4, 4)}','${img(U4, 5)}']`,
    ]
    for (const n of [2, 3, 4, 5]) await upload(U4, img(U4, n))
    for (const a of attempts) {
      await expect(submit(U4, `, p_image_paths => ${a}`)).rejects.toThrow(/invalid_image/)
    }
    expect((await as(U4, 'select * from my_issues()')).rows).toEqual([])
  })

  it('accepts opaque paths that do not contain the user id, and ties ownership to the uploader', async () => {
    const random = 'f47ac10b-58cc-4372-a567-0e02b2c3d479/6ba7b810-9dad-11d1-80b4-00c04fd430c8.webp'
    await upload(U5, random)
    const owner = await db.query(`select owner_id from storage.objects where name = $1`, [random])
    expect(owner.rows).toEqual([{ owner_id: U5 }])
    expect((await as(U2, `select name from storage.objects where name = '${random}'`)).rows).toEqual([])
    await expect(submit(U2, `, p_image_paths => array['${random}']`)).rejects.toThrow(/invalid_image/)
  })

  it('refuses anonymous-sign-in accounts', async () => {
    await db.query(`select set_config('request.jwt.claims', '{"is_anonymous":true}', false)`)
    try {
      await expect(submit(U5, '', 'Anonymous account report')).rejects.toThrow(/not_authenticated/)
    } finally {
      await db.query(`select set_config('request.jwt.claims', '', false)`)
    }
  })

  it('refuses to attach the same photo twice', async () => {
    const p = img(U4, 10)
    await upload(U4, p)
    await submit(U4, `, p_image_paths => array['${p}']`)
    await expect(submit(U4, `, p_image_paths => array['${p}']`)).rejects.toThrow(/invalid_image/)
  })

  it('limits users to 5 reports a day and 10 pending', async () => {
    const R = '00000000-0000-0000-0000-000000000201'
    await addUser(R, {})
    for (let i = 0; i < 5; i++) await submit(R, '', `Report number ${i}`)
    await expect(submit(R, '', 'Report number 6')).rejects.toThrow(/rate_limit/)
    // Another user is unaffected.
    await submit(U5, '', 'Different reporter')

    const P = '00000000-0000-0000-0000-000000000202'
    await addUser(P, {})
    for (let i = 0; i < 4; i++) {
      await db.query(
        `insert into public.issues (category, title, location, status, reporter_id, created_at)
         select 'pothole', 'Old pending ' || g, 'POINT(77 12)', 'PENDING_REVIEW', $1, now() - interval '3 days'
         from generate_series(1, 3) g`,
        [P],
      )
    }
    await expect(submit(P, '', 'One too many')).rejects.toThrow(/too_many_pending/)
  })

  it('stores photos only in the caller own folder, with a valid name', async () => {
    const U = '00000000-0000-0000-0000-000000000301'
    await addUser(U, {})
    await upload(U, img(U, 1))
    await upload(U, img(U, 2, 'webp'))
    await expect(upload(U, `${U}/photo.jpg`)).rejects.toThrow()
    await expect(upload(U, 'photo.jpg')).rejects.toThrow()
    // Claiming another user as owner is refused.
    await expect(
      as(U, `insert into storage.objects (bucket_id, name, owner_id) values ('issue-images', '${img(U, 7)}', '${U3}')`),
    ).rejects.toThrow()
    await expect(upload(U, `${U}/00000000-0000-4000-8000-000000000009.gif`)).rejects.toThrow()
    await expect(upload(U, img(U, 4), 'avatars')).rejects.toThrow()
    await expect(upload(null as unknown as string, img(U, 5))).rejects.toThrow()
  })

  it('caps uploads at 30 a day', async () => {
    const U = '00000000-0000-0000-0000-000000000302'
    await addUser(U, {})
    for (let i = 1; i <= 30; i++) await upload(U, img(U, i))
    await expect(upload(U, img(U, 31))).rejects.toThrow()
  })

  it('keeps photos private until the report is approved', async () => {
    const p = img(U1, 50)
    await upload(U1, p)
    const id = (await submit(U1, `, p_image_paths => array['${p}']`)).rows[0]?.id as string
    const readable = (user: string | null) =>
      as(user, `select name from storage.objects where name = '${p}'`)
    expect((await readable(U1)).rows).toHaveLength(1)
    expect((await readable(U2)).rows).toEqual([])
    expect((await readable(null)).rows).toEqual([])
    expect((await as(null, 'select * from issue_images')).rows).toEqual([])

    await db.query(`update public.issues set status = 'APPROVED' where id = $1`, [id])
    expect((await readable(U2)).rows).toHaveLength(1)
    expect((await readable(null)).rows).toHaveLength(1)
    expect((await as(null, 'select storage_path from issue_images')).rows).toEqual([{ storage_path: p }])

    await db.query(`update public.issues set status = 'REJECTED' where id = $1`, [id])
    expect((await readable(null)).rows).toEqual([])
  })

  it('lets owners delete only photos that are not attached to a report', async () => {
    const U = '00000000-0000-0000-0000-000000000303'
    await addUser(U, {})
    const free = img(U, 1)
    const used = img(U, 2)
    await upload(U, free)
    await upload(U, used)
    await submit(U, `, p_image_paths => array['${used}']`)
    const del = (user: string, name: string) =>
      as(user, `delete from storage.objects where name = '${name}' returning name`)
    expect((await del(U2, free)).rows).toEqual([])
    expect((await del(U, used)).rows).toEqual([])
    expect((await del(U, free)).rows).toEqual([{ name: free }])
  })

  it('does not let users replace or rename stored photos', async () => {
    const U = '00000000-0000-0000-0000-000000000304'
    await addUser(U, {})
    await upload(U, img(U, 1))
    const res = await as(U, `update storage.objects set name = '${img(U, 2)}' where name = '${img(U, 1)}' returning name`)
    expect(res.rows).toEqual([])
    const left = await db.query(`select name from storage.objects where name = $1`, [img(U, 1)])
    expect(left.rows).toHaveLength(1)
  })

  it('configures the bucket as private, small and image-only', async () => {
    const { rows } = await db.query(
      `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'issue-images'`,
    )
    expect(rows).toEqual([
      { public: false, file_size_limit: 2097152, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] },
    ])
  })

  it('exposes only the reporting functions, and only to signed-in users', async () => {
    const { rows } = await db.query(`
      select proname, has_function_privilege('anon', oid, 'execute') as anon,
             has_function_privilege('authenticated', oid, 'execute') as auth
      from pg_proc where pronamespace = 'public'::regnamespace and proname in ('submit_issue', 'my_issues')
      order by proname`)
    expect(rows).toEqual([
      { proname: 'my_issues', anon: false, auth: true },
      { proname: 'submit_issue', anon: false, auth: true },
    ])
  })
})

describe('moderation', () => {
  const R = '00000000-0000-0000-0000-000000000401' // reporter
  const M = '00000000-0000-0000-0000-000000000402' // moderator
  const O = '00000000-0000-0000-0000-000000000403' // ordinary user
  const photo = '00000000-0000-4000-9000-000000000401/00000000-0000-4000-8000-000000000001.jpg'

  // Through submit_issue when photos matter; otherwise inserted directly, so the daily limit does not interfere.
  const submit = async (title: string, lat = 12.95, lng = 77.6, extra = '') => {
    if (extra.includes('p_image_paths')) {
      const { rows } = await as(
        R,
        `select public.submit_issue(p_category => 'pothole', p_title => '${title}', p_description => null,
          p_lat => ${lat}, p_lng => ${lng}${extra}) as id`,
      )
      return rows[0]?.id as string
    }
    const severity = /p_severity => (\d)/.exec(extra)?.[1] ?? null
    const { rows } = await db.query<{ id: string }>(
      `insert into public.issues (category, title, location, severity, reporter_id)
       values ('pothole', $1, extensions.st_point($3, $2)::extensions.geography, $4, $5) returning id`,
      [title, lat, lng, severity, R],
    )
    return rows[0]!.id
  }
  const decide = (user: string, id: string, args: string) =>
    as(user, `select public.moderate_issue(p_issue => '${id}', ${args}) as status`)

  beforeAll(async () => {
    await addUser(R, { display_name: 'Ravi' })
    await addUser(M, { display_name: 'Meera' })
    await addUser(O, {})
    await db.query(`insert into public.user_roles (user_id, role) values ($1, 'moderator')`, [M])
  })

  it('shows the queue only to moderators and admins', async () => {
    await submit('Pothole by the temple')
    for (const user of [R, O]) {
      await expect(as(user, 'select * from moderation_queue()')).rejects.toThrow(/forbidden/)
      await expect(as(user, 'select * from moderation_history()')).rejects.toThrow(/forbidden/)
    }
    await expect(as(null, 'select * from moderation_queue()')).rejects.toThrow(/permission denied/)
    const mod = await as(M, `select title, reporter_name, place_label from moderation_queue() where title = 'Pothole by the temple'`)
    expect(mod.rows).toEqual([{ title: 'Pothole by the temple', reporter_name: 'Ravi', place_label: null }])
    const admin = await as(ADMIN, `select count(*)::int as n from moderation_queue() where title = 'Pothole by the temple'`)
    expect(admin.rows).toEqual([{ n: 1 }])
  })

  it('puts reports rated 4 or 5 at the front of the queue', async () => {
    await submit('Minor crack early', 12.95, 77.6, ', p_severity => 1::smallint')
    await submit('Open manhole later', 12.95, 77.6, ', p_severity => 5::smallint')
    const { rows } = await as(M, `select title from moderation_queue() where title in ('Minor crack early', 'Open manhole later')`)
    expect(rows.map((r) => r.title)).toEqual(['Open manhole later', 'Minor crack early'])
  })

  it('lets a moderator see the photos of a pending report, but not ordinary users', async () => {
    await as(R, `insert into storage.objects (bucket_id, name) values ('issue-images', '${photo}')`)
    await submit('Pothole with photo', 12.95, 77.6, `, p_image_paths => array['${photo}']`)
    const read = (user: string) => as(user, `select name from storage.objects where name = '${photo}'`)
    expect((await read(M)).rows).toHaveLength(1)
    expect((await read(O)).rows).toEqual([])
  })

  it('approves a report, applies corrections, publishes it and logs the decision', async () => {
    const id = await submit('Pothole to approve')
    const res = await decide(M, id, `p_decision => 'approve', p_category => 'damaged_road', p_severity => 3::smallint`)
    expect(res.rows).toEqual([{ status: 'APPROVED' }])
    const stored = await db.query('select status, category, severity, reviewed_by from public.issues where id = $1', [id])
    expect(stored.rows).toEqual([{ status: 'APPROVED', category: 'damaged_road', severity: 3, reviewed_by: M }])
    expect((await as(null, `select id from issues where id = '${id}'`)).rows).toHaveLength(1)
    const log = await db.query(`select actor_id, target_user_id from audit_logs where action = 'issue_approved' and details->>'issue_id' = $1`, [id])
    expect(log.rows).toEqual([{ actor_id: M, target_user_id: R }])
  })

  it('requires a reason to reject, and shows it only to the reporter', async () => {
    const id = await submit('Pothole to reject')
    await expect(decide(M, id, `p_decision => 'reject'`)).rejects.toThrow(/reason_required/)
    await expect(decide(M, id, `p_decision => 'reject', p_note => '  '`)).rejects.toThrow(/reason_required/)
    await expect(decide(M, id, `p_decision => 'reject', p_note => 'x'`)).rejects.toThrow(/invalid_input/)
    await decide(M, id, `p_decision => 'reject', p_note => 'Photo does not show the problem'`)
    const mine = await as(R, `select status, moderation_note from my_issues() where id = '${id}'`)
    expect(mine.rows).toEqual([{ status: 'REJECTED', moderation_note: 'Photo does not show the problem' }])
    expect((await as(null, `select id from issues where id = '${id}'`)).rows).toEqual([])
    await expect(as(O, `select moderation_note from issues`)).rejects.toThrow(/permission denied/)
    await expect(as(null, `select reviewed_by from issues`)).rejects.toThrow(/permission denied/)
  })

  it('decides a report only once', async () => {
    const id = await submit('Pothole decided once')
    await decide(M, id, `p_decision => 'approve'`)
    await expect(decide(ADMIN, id, `p_decision => 'reject', p_note => 'Changed my mind'`)).rejects.toThrow(/not_pending/)
  })

  it('does not let moderators judge their own reports', async () => {
    const { rows } = await as(M, `select public.submit_issue('garbage', 'Bin overflowing again', null, 12.95, 77.6) as id`)
    await expect(decide(M, rows[0]?.id as string, `p_decision => 'approve'`)).rejects.toThrow(/own_report/)
  })

  it('refuses decisions from users who are not moderators', async () => {
    const id = await submit('Pothole for a stranger')
    await expect(decide(O, id, `p_decision => 'approve'`)).rejects.toThrow(/forbidden/)
    await expect(decide(R, id, `p_decision => 'approve'`)).rejects.toThrow(/forbidden/)
    await expect(as(O, `update issues set status = 'APPROVED'`)).rejects.toThrow(/permission denied/)
  })

  it('rejects invalid input', async () => {
    const id = await submit('Pothole invalid input')
    await expect(decide(M, id, `p_decision => 'delete'`)).rejects.toThrow(/invalid_input/)
    await expect(decide(M, id, `p_decision => null, p_note => 'Some reason'`)).rejects.toThrow(/invalid_input/)
    await expect(decide(M, id, `p_decision => 'approve', p_severity => 9::smallint`)).rejects.toThrow(/invalid_input/)
    await expect(decide(M, id, `p_decision => 'reject', p_note => 'Bad', p_severity => 2::smallint`)).rejects.toThrow(/invalid_input/)
    await expect(decide(M, '00000000-0000-0000-0000-000000009999', `p_decision => 'approve'`)).rejects.toThrow(/not_found/)
  })

  it('suggests nearby public reports as duplicates and links a duplicate to its original', async () => {
    const original = await submit('Original pothole on 5th Main', 13.1, 77.7)
    await decide(M, original, `p_decision => 'approve'`)
    const far = await submit('Far away pothole', 13.2, 77.7)
    await decide(M, far, `p_decision => 'approve'`)
    const copy = await submit('Same pothole again', 13.1003, 77.7)
    const cands = await as(M, `select title, round(distance_m)::int as d from duplicate_candidates('${copy}')`)
    expect(cands.rows).toEqual([{ title: 'Original pothole on 5th Main', d: 33 }])
    await expect(as(O, `select * from duplicate_candidates('${copy}')`)).rejects.toThrow(/forbidden/)

    await expect(decide(M, copy, `p_decision => 'reject', p_note => 'Duplicate', p_duplicate_of => '${far}'`)).rejects.toThrow(/invalid_duplicate/)
    await expect(decide(M, copy, `p_decision => 'reject', p_note => 'Duplicate', p_duplicate_of => '${copy}'`)).rejects.toThrow(/invalid_duplicate/)
    await decide(M, copy, `p_decision => 'reject', p_note => 'Already reported', p_duplicate_of => '${original}'`)
    const mine = await as(R, `select duplicate_of from my_issues() where id = '${copy}'`)
    expect(mine.rows).toEqual([{ duplicate_of: original }])
  })

  it('shows recent decisions to moderators', async () => {
    const { rows } = await as(M, 'select title, reviewer_name from moderation_history() limit 1')
    expect(rows).toEqual([{ title: 'Same pothole again', reviewer_name: 'Meera' }])
  })

  it('exposes the moderation functions to signed-in users only (they check the role inside)', async () => {
    const { rows } = await db.query(`
      select proname, has_function_privilege('anon', oid, 'execute') as anon,
             has_function_privilege('authenticated', oid, 'execute') as auth
      from pg_proc where pronamespace = 'public'::regnamespace
        and proname in ('moderation_queue', 'moderation_history', 'duplicate_candidates', 'moderate_issue')
      order by proname`)
    expect(rows).toEqual([
      { proname: 'duplicate_candidates', anon: false, auth: true },
      { proname: 'moderate_issue', anon: false, auth: true },
      { proname: 'moderation_history', anon: false, auth: true },
      { proname: 'moderation_queue', anon: false, auth: true },
    ])
  })
})
