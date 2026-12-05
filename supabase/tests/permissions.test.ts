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

describe('community participation', () => {
  const R = '00000000-0000-0000-0000-000000000501' // reporter
  const N = '00000000-0000-0000-0000-000000000502' // neighbour
  const M = '00000000-0000-0000-0000-000000000503' // moderator
  let pub = ''
  let pending = ''

  const newIssue = async (status: string, reporter = R) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.issues (category, title, location, status, reporter_id)
       values ('pothole', 'Community test issue', extensions.st_point(77.6, 12.95)::extensions.geography, $1, $2) returning id`,
      [status, reporter],
    )
    return rows[0]!.id
  }

  beforeAll(async () => {
    await addUser(R, { display_name: 'Ravi' })
    await addUser(N, { display_name: 'Nisha' })
    await addUser(M, { display_name: 'Meera' })
    await db.query(`insert into public.user_roles (user_id, role) values ($1, 'moderator')`, [M])
    pub = await newIssue('APPROVED')
    pending = await newIssue('PENDING_REVIEW')
  })

  it('keeps the new tables closed to direct access', async () => {
    for (const table of ['issue_supports', 'issue_comments', 'comment_flags', 'notifications']) {
      await expect(as(N, `select * from ${table}`)).rejects.toThrow(/permission denied/)
      await expect(as(null, `select * from ${table}`)).rejects.toThrow(/permission denied/)
    }
  })

  it('shows public issue details to anyone, without the reporter, and hides pending ones', async () => {
    const anon = await as(null, `select title, support_count, comment_count, supported_by_me, is_mine from issue_detail('${pub}')`)
    expect(anon.rows).toEqual([{ title: 'Community test issue', support_count: 0, comment_count: 0, supported_by_me: false, is_mine: false }])
    expect((await as(R, `select is_mine from issue_detail('${pub}')`)).rows).toEqual([{ is_mine: true }])
    expect((await as(null, `select * from issue_detail('${pending}')`)).rows).toEqual([])
    expect((await as(R, `select * from issue_detail('${pending}')`)).rows).toEqual([])
  })

  it('lets each account support a public issue once, and toggle it off', async () => {
    expect((await as(N, `select * from toggle_support('${pub}')`)).rows).toEqual([{ supported: true, support_count: 1 }])
    expect((await as(M, `select * from toggle_support('${pub}')`)).rows).toEqual([{ supported: true, support_count: 2 }])
    expect((await as(N, `select supported_by_me, support_count from issue_detail('${pub}')`)).rows).toEqual([{ supported_by_me: true, support_count: 2 }])
    expect((await as(N, `select * from toggle_support('${pub}')`)).rows).toEqual([{ supported: false, support_count: 1 }])
    expect((await as(N, `select * from toggle_support('${pub}')`)).rows).toEqual([{ supported: true, support_count: 2 }])
  })

  it('refuses supports on your own report, on pending reports and from signed-out visitors', async () => {
    await expect(as(R, `select * from toggle_support('${pub}')`)).rejects.toThrow(/own_report/)
    await expect(as(N, `select * from toggle_support('${pending}')`)).rejects.toThrow(/not_found/)
    await expect(as(null, `select * from toggle_support('${pub}')`)).rejects.toThrow(/permission denied/)
  })

  it('refuses anonymous-auth accounts', async () => {
    await db.query(`select set_config('request.jwt.claims', '{"is_anonymous":true}', false)`)
    try {
      await expect(as(N, `select * from toggle_support('${pub}')`)).rejects.toThrow(/not_authenticated/)
      await expect(as(N, `select add_comment('${pub}', 'Hello there')`)).rejects.toThrow(/not_authenticated/)
    } finally {
      await db.query(`select set_config('request.jwt.claims', '', false)`)
    }
  })

  it('posts comments on public issues, shows author names, and notifies the reporter once', async () => {
    const { rows } = await as(N, `select add_comment('${pub}', '  Still there this morning.  ') as id`)
    const id = rows[0]?.id as string
    await as(M, `select add_comment('${pub}', 'Confirmed, two-wheelers swerve.')`)
    await as(R, `select add_comment('${pub}', 'Thanks for checking.')`)
    // Coarse clocks (e.g. Windows) can give comments the same timestamp; posting order must still hold.
    await db.query(`update issue_comments set created_at = '2026-12-01T10:00:00Z' where issue_id = '${pub}'`)
    const list = await as(null, `select body, author_name, is_mine, is_reporter from comments_for_issue('${pub}')`)
    expect(list.rows).toEqual([
      { body: 'Still there this morning.', author_name: 'Nisha', is_mine: false, is_reporter: false },
      { body: 'Confirmed, two-wheelers swerve.', author_name: 'Meera', is_mine: false, is_reporter: false },
      { body: 'Thanks for checking.', author_name: 'Ravi', is_mine: false, is_reporter: true },
    ])
    expect((await as(N, `select is_mine from comments_for_issue('${pub}') where id = '${id}'`)).rows).toEqual([{ is_mine: true }])
    const notes = await as(R, `select kind from my_notifications() where issue_id = '${pub}'`)
    expect(notes.rows).toEqual([{ kind: 'new_comment' }])
    expect((await as(N, 'select count(*)::int as n from my_notifications()')).rows).toEqual([{ n: 0 }])
  })

  it('validates comments and refuses them on pending issues', async () => {
    await expect(as(N, `select add_comment('${pub}', ' x ')`)).rejects.toThrow(/invalid_input/)
    await expect(as(N, `select add_comment('${pub}', repeat('a', 1001))`)).rejects.toThrow(/invalid_input/)
    await expect(as(N, `select add_comment('${pending}', 'Hello there')`)).rejects.toThrow(/not_found/)
    expect((await as(null, `select * from comments_for_issue('${pending}')`)).rows).toEqual([])
  })

  it('limits comments to 20 a day per account', async () => {
    const issue = await newIssue('APPROVED')
    const spammer = '00000000-0000-0000-0000-000000000504'
    await addUser(spammer, {})
    for (let i = 0; i < 20; i++) await as(spammer, `select add_comment('${issue}', 'Comment number ${i}')`)
    await expect(as(spammer, `select add_comment('${issue}', 'One too many')`)).rejects.toThrow(/rate_limit/)
  })

  it('lets authors delete only their own comments', async () => {
    const { rows } = await as(N, `select add_comment('${pub}', 'Posted by mistake') as id`)
    const id = rows[0]?.id as string
    await expect(as(M, `select delete_comment('${id}')`)).rejects.toThrow(/not_found/)
    await as(N, `select delete_comment('${id}')`)
    expect((await as(null, `select * from comments_for_issue('${pub}') where id = '${id}'`)).rows).toEqual([])
  })

  it('flags comments, lets moderators hide them, tells the author, and logs it', async () => {
    const { rows } = await as(R, `select add_comment('${pub}', 'Call 9876543210 for the contractor') as id`)
    const id = rows[0]?.id as string
    await expect(as(R, `select flag_comment('${id}', 'personal_info')`)).rejects.toThrow(/own_comment/)
    await expect(as(N, `select flag_comment('${id}', 'boring')`)).rejects.toThrow(/invalid_input/)
    await as(N, `select flag_comment('${id}', 'personal_info')`)
    await as(N, `select flag_comment('${id}', 'personal_info')`)
    await expect(as(N, 'select * from flagged_comments()')).rejects.toThrow(/forbidden/)
    const flagged = await as(M, `select body, flag_count, reasons, issue_title from flagged_comments() where id = '${id}'`)
    expect(flagged.rows).toEqual([{ body: 'Call 9876543210 for the contractor', flag_count: 1, reasons: ['personal_info'], issue_title: 'Community test issue' }])

    await expect(as(N, `select moderate_comment('${id}', 'hide')`)).rejects.toThrow(/forbidden/)
    await expect(as(M, `select moderate_comment('${id}', 'delete')`)).rejects.toThrow(/invalid_input/)
    await as(M, `select moderate_comment('${id}', 'hide')`)
    expect((await as(null, `select * from comments_for_issue('${pub}') where id = '${id}'`)).rows).toEqual([])
    expect((await as(M, `select * from flagged_comments() where id = '${id}'`)).rows).toEqual([])
    await expect(as(M, `select moderate_comment('${id}', 'hide')`)).rejects.toThrow(/not_found/)
    expect((await as(R, `select kind from my_notifications() where kind = 'comment_hidden'`)).rows).toEqual([{ kind: 'comment_hidden' }])
    const log = await db.query(`select actor_id from audit_logs where action = 'comment_hidden' and details->>'comment_id' = $1`, [id])
    expect(log.rows).toEqual([{ actor_id: M }])
  })

  it('keeping a flagged comment clears its flags', async () => {
    const { rows } = await as(R, `select add_comment('${pub}', 'Ward office was informed today') as id`)
    const id = rows[0]?.id as string
    await as(N, `select flag_comment('${id}', 'spam')`)
    await as(M, `select moderate_comment('${id}', 'keep')`)
    expect((await as(M, `select * from flagged_comments() where id = '${id}'`)).rows).toEqual([])
    expect((await as(null, `select count(*)::int as n from comments_for_issue('${pub}') where id = '${id}'`)).rows).toEqual([{ n: 1 }])
  })

  it('notifies reporters of moderation decisions and marks notices read', async () => {
    const a = await newIssue('PENDING_REVIEW')
    const b = await newIssue('PENDING_REVIEW')
    await as(M, `select moderate_issue(p_issue => '${a}', p_decision => 'approve')`)
    await as(M, `select moderate_issue(p_issue => '${b}', p_decision => 'reject', p_note => 'Photo is unclear')`)
    const kinds = await as(R, `select kind from my_notifications() where issue_id in ('${a}', '${b}') order by kind`)
    expect(kinds.rows).toEqual([{ kind: 'report_approved' }, { kind: 'report_rejected' }])
    expect((await as(R, 'select unread_notification_count() as n')).rows[0]?.n).toBeGreaterThan(0)
    expect((await as(N, 'select unread_notification_count() as n')).rows).toEqual([{ n: 0 }])
    await as(R, 'select mark_notifications_read()')
    expect((await as(R, 'select unread_notification_count() as n')).rows).toEqual([{ n: 0 }])
  })

  it('counts only verified contributions', async () => {
    const { rows } = await as(R, 'select * from my_contributions()')
    // Three of Ravi's issues are public (pub, the comment-limit one and the approved one); pending and rejected do not count.
    expect(rows[0]).toMatchObject({ approved_reports: 3, supports_received: 2 })
    expect((await as(N, 'select supports_given from my_contributions()')).rows).toEqual([{ supports_given: 1 }])
  })

  it('exposes only the read functions to signed-out visitors', async () => {
    const { rows } = await db.query(`
      select proname from pg_proc
      where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')
        and proname in ('issue_detail', 'comments_for_issue', 'toggle_support', 'add_comment', 'delete_comment',
          'flag_comment', 'flagged_comments', 'moderate_comment', 'my_notifications', 'unread_notification_count',
          'mark_notifications_read', 'my_contributions')
      order by proname`)
    expect(rows).toEqual([{ proname: 'comments_for_issue' }, { proname: 'issue_detail' }])
  })
})

describe('verified resolution and recurrence', () => {
  const R = '00000000-0000-0000-0000-000000000601' // reporter
  const M = '00000000-0000-0000-0000-000000000602' // moderator
  const C = '00000000-0000-0000-0000-000000000603' // resident who says it is fixed
  const V = ['00000000-0000-0000-0000-000000000604', '00000000-0000-0000-0000-000000000605',
    '00000000-0000-0000-0000-000000000606', '00000000-0000-0000-0000-000000000607'] // neighbours
  let photoNo = 0
  const photo = async (uid: string) => {
    photoNo += 1
    const name = `00000000-0000-4000-9000-${uid.slice(-12)}/00000000-0000-4000-8000-${String(photoNo).padStart(12, '0')}.jpg`
    await as(uid, `insert into storage.objects (bucket_id, name) values ('issue-images', '${name}')`)
    return name
  }
  // Inserted directly (approved, as a moderator would), so daily report limits do not interfere.
  const issue = async (status = 'APPROVED', lat = 12.91, lng = 77.61, category = 'pothole') => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.issues (category, title, location, status, reporter_id, reviewed_at)
       values ($1, 'Resolution test issue', extensions.st_point($3, $2)::extensions.geography, $4, $5, now()) returning id`,
      [category, lat, lng, status, R],
    )
    return rows[0]!.id
  }
  const claim = async (uid: string, id: string, note = 'Patched yesterday') =>
    (await as(uid, `select claim_resolution('${id}', '${note}', array['${await photo(uid)}']) as id`)).rows[0]?.id as string
  const vote = (uid: string, id: string, fixed: boolean) =>
    as(uid, `select * from vote_resolution('${id}', ${fixed})`)
  const statusOf = async (id: string) =>
    (await db.query<{ status: string }>('select status from public.issues where id = $1', [id])).rows[0]?.status
  const notes = async (uid: string, id: string) =>
    (await as(uid, `select kind from my_notifications() where issue_id = '${id}' order by id`)).rows.map((r) => r.kind)
  const kinds = async (id: string) =>
    (await as(null, `select kind from issue_timeline('${id}')`)).rows.map((r) => r.kind)

  beforeAll(async () => {
    for (const [id, name] of [[R, 'Ravi'], [M, 'Meera'], [C, 'Chetan'], [V[0], 'Vani'], [V[1], 'Vikram'], [V[2], 'Veda'], [V[3], 'Vijay']] as const) {
      await addUser(id!, { display_name: name })
    }
    await db.query(`insert into public.user_roles (user_id, role) values ($1, 'moderator')`, [M])
  })

  it('keeps the new tables closed to direct access', async () => {
    for (const table of ['resolution_claims', 'resolution_photos', 'resolution_votes', 'issue_events']) {
      await expect(as(C, `select * from ${table}`)).rejects.toThrow(/permission denied/)
      await expect(as(null, `select * from ${table}`)).rejects.toThrow(/permission denied/)
    }
    await expect(as(M, `update issues set status = 'RESOLVED'`)).rejects.toThrow(/permission denied/)
  })

  it('starts the public timeline with the report and its approval, and hides pending issues', async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.issues (category, title, location, reporter_id)
       values ('garbage', 'Garbage pile at the corner', extensions.st_point(77.7, 12.8)::extensions.geography, $1) returning id`,
      [R],
    )
    const id = rows[0]!.id
    expect((await as(null, `select * from issue_timeline('${id}')`)).rows).toEqual([])
    await as(M, `select moderate_issue('${id}', 'approve')`)
    const timeline = await as(null, `select kind, actor_role from issue_timeline('${id}')`)
    expect(timeline.rows).toEqual([
      { kind: 'reported', actor_role: 'reporter' },
      { kind: 'approved', actor_role: 'moderator' },
    ])
  })

  it('lets a resident say an issue is fixed, with a photo, and asks the followers to check', async () => {
    const id = await issue()
    await as(V[0]!, `select * from toggle_support('${id}')`)
    await as(C, `select * from toggle_support('${id}')`) // supporters who claim are not told about their own claim
    await expect(as(null, `select claim_resolution('${id}', null, '{}')`)).rejects.toThrow(/permission denied/)
    await expect(as(C, `select claim_resolution('${id}', null, '{}')`)).rejects.toThrow(/invalid_image/)
    await expect(as(C, `select claim_resolution('${id}', null, array['${await photo(V[1]!)}'])`)).rejects.toThrow(/invalid_image/)
    await expect(as(C, `select claim_resolution('${id}', 'x', array['${await photo(C)}'])`)).rejects.toThrow(/invalid_input/)

    const claimId = await claim(C, id)
    expect(claimId).toMatch(/^[0-9a-f-]{36}$/)
    expect(await statusOf(id)).toBe('RESOLUTION_PENDING_VERIFICATION')
    await expect(claim(V[1]!, id)).rejects.toThrow(/already_claimed/)

    const state = await as(null, `select claimant_role, note, fixed_votes, not_fixed_votes, needed, my_vote, is_my_claim, cardinality(image_paths) as photos from resolution_state('${id}')`)
    expect(state.rows).toEqual([{ claimant_role: 'resident', note: 'Patched yesterday', fixed_votes: 0, not_fixed_votes: 0, needed: 3, my_vote: null, is_my_claim: false, photos: 1 }])
    expect((await as(C, `select is_my_claim from resolution_state('${id}')`)).rows).toEqual([{ is_my_claim: true }])

    const timeline = await as(null, `select kind, actor_role, note, cardinality(image_paths) as photos from issue_timeline('${id}') where kind = 'resolution_claimed'`)
    expect(timeline.rows).toEqual([{ kind: 'resolution_claimed', actor_role: 'resident', note: 'Patched yesterday', photos: 1 }])
    const [path] = (await as(null, `select image_paths from resolution_state('${id}')`)).rows[0]!.image_paths as string[]
    expect((await as(null, `select name from storage.objects where name = '${path}'`)).rows).toHaveLength(1)
    // A photo cannot be reused for another claim.
    const other = await issue()
    await expect(as(C, `select claim_resolution('${other}', null, array['${path}'])`)).rejects.toThrow(/invalid_image/)

    expect(await notes(R, id)).toEqual(['resolution_claimed'])
    expect(await notes(V[0]!, id)).toEqual(['resolution_claimed'])
    expect(await notes(C, id)).toEqual([])
  })

  it('resolves an issue after three neighbours confirm, and credits them', async () => {
    const id = await issue()
    await as(V[3]!, `select * from toggle_support('${id}')`)
    await claim(C, id)
    await expect(vote(C, id, true)).rejects.toThrow(/own_claim/)
    await expect(as(null, `select * from vote_resolution('${id}', true)`)).rejects.toThrow(/permission denied/)

    expect((await vote(V[0]!, id, true)).rows).toEqual([{ status: 'RESOLUTION_PENDING_VERIFICATION', fixed_votes: 1, not_fixed_votes: 0 }])
    // Changing an answer replaces it.
    expect((await vote(V[1]!, id, false)).rows).toEqual([{ status: 'RESOLUTION_PENDING_VERIFICATION', fixed_votes: 1, not_fixed_votes: 1 }])
    expect((await vote(V[1]!, id, true)).rows).toEqual([{ status: 'RESOLUTION_PENDING_VERIFICATION', fixed_votes: 2, not_fixed_votes: 0 }])
    expect((await as(V[1]!, `select my_vote from resolution_state('${id}')`)).rows).toEqual([{ my_vote: true }])
    expect((await vote(V[2]!, id, true)).rows).toEqual([{ status: 'RESOLVED', fixed_votes: 3, not_fixed_votes: 0 }])

    const row = await db.query('select resolved_at is not null as done from public.issues where id = $1', [id])
    expect(row.rows).toEqual([{ done: true }])
    expect((await as(null, `select * from resolution_state('${id}')`)).rows).toEqual([])
    expect((await kinds(id)).slice(-2)).toEqual(['resolution_claimed', 'resolution_confirmed'])
    await expect(vote(V[3]!, id, true)).rejects.toThrow(/not_pending/)
    await expect(claim(V[3]!, id)).rejects.toThrow(/not_open/)
    expect(await notes(R, id)).toEqual(['resolution_claimed', 'issue_resolved'])
    expect(await notes(V[3]!, id)).toEqual(['resolution_claimed', 'issue_resolved'])
    expect(await notes(C, id)).toEqual(['issue_resolved'])
    expect((await as(C, 'select fixes_confirmed from my_contributions()')).rows).toEqual([{ fixes_confirmed: 1 }])
    expect((await as(V[2]!, 'select verifications from my_contributions()')).rows).toEqual([{ verifications: 1 }])
  })

  it('needs twice as many "fixed" as "still there" answers', async () => {
    const id = await issue()
    await claim(C, id)
    await vote(V[0]!, id, false)
    await vote(V[1]!, id, false)
    await vote(V[2]!, id, true)
    await vote(V[3]!, id, true)
    expect((await vote(M, id, true)).rows).toEqual([{ status: 'RESOLUTION_PENDING_VERIFICATION', fixed_votes: 3, not_fixed_votes: 2 }])
  })

  it("lets the reporter's answer decide, and sends a disputed issue back to where it was", async () => {
    const id = await issue('APPROVED')
    await as(M, `select mark_in_progress('${id}', 'Crew seen on site')`)
    await claim(C, id)
    await vote(V[0]!, id, true)
    expect((await vote(R, id, false)).rows).toEqual([{ status: 'IN_PROGRESS', fixed_votes: 1, not_fixed_votes: 1 }])
    expect((await kinds(id)).slice(-1)).toEqual(['resolution_disputed'])
    expect(await notes(C, id)).toEqual(['resolution_disputed'])
    // The claimant waits a week before claiming this issue again; others need not.
    await expect(claim(C, id)).rejects.toThrow(/cooldown/)
    await claim(V[1]!, id)
    expect((await vote(R, id, true)).rows[0]?.status).toBe('RESOLVED')
  })

  it('sends a claim back after three "still there" answers', async () => {
    const id = await issue('RECURRING')
    await claim(C, id)
    await vote(V[0]!, id, false)
    await vote(V[1]!, id, false)
    expect((await vote(V[2]!, id, false)).rows).toEqual([{ status: 'RECURRING', fixed_votes: 0, not_fixed_votes: 3 }])
    expect((await as(V[0]!, 'select verifications from my_contributions()')).rows[0]?.verifications).toBeGreaterThanOrEqual(1)
  })

  it('needs one confirmation when the reporter or a moderator says it is fixed', async () => {
    const mine = await issue()
    await claim(R, mine)
    expect((await as(null, `select claimant_role, needed from resolution_state('${mine}')`)).rows).toEqual([{ claimant_role: 'reporter', needed: 1 }])
    expect((await vote(V[0]!, mine, true)).rows[0]?.status).toBe('RESOLVED')
    const modClaim = await issue()
    await claim(M, modClaim)
    expect((await as(null, `select claimant_role from resolution_state('${modClaim}')`)).rows).toEqual([{ claimant_role: 'moderator' }])
  })

  it('lets moderators settle or remove a claim, with a reason; removed photos stop being public', async () => {
    const id = await issue()
    await claim(V[2]!, id)
    const [path] = (await as(null, `select image_paths from resolution_state('${id}')`)).rows[0]!.image_paths as string[]
    await expect(as(V[0]!, `select decide_resolution('${id}', 'remove', 'Unrelated photo')`)).rejects.toThrow(/forbidden/)
    await expect(as(M, `select decide_resolution('${id}', 'remove', null)`)).rejects.toThrow(/reason_required/)
    await expect(as(M, `select decide_resolution('${id}', 'delete', 'Unrelated photo')`)).rejects.toThrow(/invalid_input/)
    expect((await as(M, `select decide_resolution('${id}', 'remove', 'Unrelated photo') as s`)).rows).toEqual([{ s: 'APPROVED' }])
    expect((await as(null, `select name from storage.objects where name = '${path}'`)).rows).toEqual([])
    const removed = await as(null, `select kind, actor_role, note, image_paths from issue_timeline('${id}') where kind in ('resolution_claimed', 'resolution_removed')`)
    expect(removed.rows).toEqual([
      { kind: 'resolution_claimed', actor_role: 'resident', note: 'Patched yesterday', image_paths: [] },
      { kind: 'resolution_removed', actor_role: 'moderator', note: 'Unrelated photo', image_paths: [] },
    ])
    // The uploader cannot delete a photo that is part of the record.
    await as(V[2]!, `delete from storage.objects where name = '${path}'`)
    expect((await db.query('select 1 from storage.objects where name = $1', [path])).rows).toHaveLength(1)

    await claim(V[0]!, id)
    expect((await as(M, `select decide_resolution('${id}', 'confirm', 'Checked on site') as s`)).rows).toEqual([{ s: 'RESOLVED' }])
    const own = await issue()
    await claim(M, own)
    await expect(as(M, `select decide_resolution('${own}', 'confirm', 'Looks fine')`)).rejects.toThrow(/own_claim/)
    await expect(as(M, `select decide_resolution('${await issue()}', 'confirm', 'Looks fine')`)).rejects.toThrow(/not_pending/)
  })

  it('records work started and escalations, for moderators only, and tells followers', async () => {
    const id = await issue()
    await as(V[0]!, `select * from toggle_support('${id}')`)
    await expect(as(C, `select mark_in_progress('${id}')`)).rejects.toThrow(/forbidden/)
    await expect(as(C, `select record_escalation('${id}', 'BBMP ward office')`)).rejects.toThrow(/forbidden/)
    await expect(as(M, `select record_escalation('${id}', 'B')`)).rejects.toThrow(/invalid_input/)
    await expect(as(M, `select record_escalation('${id}', 'BBMP', repeat('1', 61))`)).rejects.toThrow(/invalid_input/)
    await as(M, `select record_escalation('${id}', 'BBMP Sahaaya', 'SAH-2026-1234', 'Filed with photos')`)
    await as(M, `select mark_in_progress('${id}')`)
    await expect(as(M, `select mark_in_progress('${id}')`)).rejects.toThrow(/not_open/)
    const timeline = await as(null, `select kind, actor_role, authority, reference, note from issue_timeline('${id}') where kind in ('escalated', 'in_progress')`)
    expect(timeline.rows).toEqual([
      { kind: 'escalated', actor_role: 'moderator', authority: 'BBMP Sahaaya', reference: 'SAH-2026-1234', note: 'Filed with photos' },
      { kind: 'in_progress', actor_role: 'moderator', authority: null, reference: null, note: null },
    ])
    expect(await notes(R, id)).toEqual(['issue_escalated', 'issue_in_progress'])
    expect(await notes(V[0]!, id)).toEqual(['issue_escalated', 'issue_in_progress'])
    expect(await notes(M, id)).toEqual([])
    const logs = await db.query(`select action from public.audit_logs where details ->> 'issue_id' = $1 order by id`, [id])
    expect(logs.rows).toEqual([{ action: 'issue_escalated' }, { action: 'issue_in_progress' }])
  })

  it('approves a report near a recently fixed problem as a recurrence and links both', async () => {
    const old = await issue('APPROVED', 13.1, 77.5)
    await as(V[0]!, `select * from toggle_support('${old}')`)
    await claim(R, old)
    await vote(V[1]!, old, true)
    expect(await statusOf(old)).toBe('RESOLVED')

    const report = async (lat: number, category = 'pothole') => {
      const { rows } = await db.query<{ id: string }>(
        `insert into public.issues (category, title, location, reporter_id)
         values ($1, 'Pothole is back again', extensions.st_point(77.5, $2)::extensions.geography, $3) returning id`,
        [category, lat, C],
      )
      return rows[0]!.id
    }
    const near = await report(13.1002) // about 22 m away
    await as(M, `select moderate_issue('${near}', 'approve')`)
    expect(await statusOf(near)).toBe('RECURRING')
    expect((await db.query('select recurrence_of from public.issues where id = $1', [near])).rows).toEqual([{ recurrence_of: old }])
    expect((await as(null, `select kind, related_issue from issue_timeline('${near}') where kind = 'recurrence_of'`)).rows).toEqual([{ kind: 'recurrence_of', related_issue: old }])
    expect((await as(null, `select kind, related_issue from issue_timeline('${old}') where kind = 'recurred'`)).rows).toEqual([{ kind: 'recurred', related_issue: near }])
    expect(await notes(C, near)).toEqual(['report_approved'])
    expect((await notes(R, old)).slice(-1)).toEqual(['issue_recurred'])
    expect((await notes(V[0]!, old)).slice(-1)).toEqual(['issue_recurred'])

    const far = await report(13.1008) // about 90 m away
    await as(M, `select moderate_issue('${far}', 'approve')`)
    expect(await statusOf(far)).toBe('APPROVED')
    const otherKind = await report(13.1001, 'garbage')
    await as(M, `select moderate_issue('${otherKind}', 'approve')`)
    expect(await statusOf(otherKind)).toBe('APPROVED')

    // A problem that came back is never hidden as a duplicate of the fixed one.
    const dup = await report(13.1001)
    await expect(as(M, `select moderate_issue('${dup}', 'reject', 'Same pothole', p_duplicate_of => '${old}')`)).rejects.toThrow(/invalid_duplicate/)
  })

  it('limits claims to 5 a day per account', async () => {
    const U = V[3]!
    const before = (await db.query<{ n: number }>(
      `select count(*)::int as n from public.resolution_claims where claimant_id = $1 and created_at > now() - interval '24 hours'`, [U])).rows[0]!.n
    for (let i = before; i < 5; i++) await claim(U, await issue())
    await expect(claim(U, await issue())).rejects.toThrow(/rate_limit/)
  })

  it('lists unresolved issues for follow-up, to moderators only', async () => {
    await expect(as(C, 'select * from followup_queue()')).rejects.toThrow(/forbidden/)
    await expect(as(null, 'select * from followup_queue()')).rejects.toThrow(/permission denied/)
    const { rows } = await as(M, 'select status, open_since <= last_action_at as ordered from followup_queue(200)')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => ['APPROVED', 'IN_PROGRESS', 'RECURRING', 'RESOLUTION_PENDING_VERIFICATION'].includes(r.status as string) && r.ordered)).toBe(true)
  })

  it('exposes only the timeline and claim state to signed-out visitors', async () => {
    const { rows } = await db.query(`
      select proname from pg_proc
      where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')
        and proname in ('claim_resolution', 'vote_resolution', 'mark_in_progress', 'record_escalation',
          'decide_resolution', 'followup_queue', 'issue_timeline', 'resolution_state', 'my_contributions')
      order by proname`)
    expect(rows).toEqual([{ proname: 'issue_timeline' }, { proname: 'resolution_state' }])
  })
})

describe('neighbourhood health', () => {
  const here = { lat: 20.0, lng: 80.0 }
  const at = (dLat: number) => `extensions.st_point(${here.lng}, ${here.lat + dLat})::extensions.geography`
  const add = async (values: { status: string; pubDays: number; resolvedDays?: number; category?: string; dLat?: number; recurrenceOf?: string }) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.issues (category, title, location, status, reviewed_at, resolved_at, recurrence_of)
       values ($1, 'Health test issue', ${at(values.dLat ?? 0.001)}, $2, now() - make_interval(days => $3),
               case when $4::int is null then null else now() - make_interval(days => $4::int) end, $5) returning id`,
      [values.category ?? 'pothole', values.status, values.pubDays, values.resolvedDays ?? null, values.recurrenceOf ?? null],
    )
    return rows[0]!.id
  }
  const health = async (radius = 1000) =>
    (await as(null, `select * from area_health(${here.lat}, ${here.lng}, ${radius})`)).rows[0]!

  it('gives no score until 5 issues were published in the last 180 days, but shows the parts', async () => {
    const a = await add({ status: 'RESOLVED', pubDays: 20, resolvedDays: 16 })
    await add({ status: 'RESOLVED', pubDays: 20, resolvedDays: 6 })
    await add({ status: 'APPROVED', pubDays: 40 })
    await add({ status: 'IN_PROGRESS', pubDays: 5, category: 'garbage' })
    await add({ status: 'RESOLVED', pubDays: 200, resolvedDays: 190 }) // outside the window
    await add({ status: 'APPROVED', pubDays: 3, dLat: 0.02 }) // about 2.2 km away
    await db.query(`insert into public.issues (category, title, location) values ('pothole', 'Pending health issue', ${at(0.001)})`)

    expect(await health()).toMatchObject({
      published: 4, resolved: 2, open_now: 2, overdue_now: 1, recurrences: 0,
      fix_rate_score: 50, speed_score: 98, backlog_score: 50, recurrence_score: 100, score: null,
    })
    expect(Number((await health()).median_fix_days)).toBe(9)

    await add({ status: 'RECURRING', pubDays: 2, recurrenceOf: a })
    const h = await health()
    expect(h).toMatchObject({
      published: 5, resolved: 2, open_now: 3, overdue_now: 1, recurrences: 1,
      fix_rate_score: 40, speed_score: 98, backlog_score: 67, recurrence_score: 80,
      // (40×40 + 20×98 + 25×67 + 15×80) / 100 = 64.35
      score: 64,
      open_by_category: { pothole: 2, garbage: 1 },
    })
    expect((h.oldest_open as { status: string }[]).map((o) => o.status)).toEqual(['APPROVED', 'IN_PROGRESS', 'RECURRING'])
    expect((await health(5000)).published).toBe(6)
  })

  it('leaves out parts with no data and scales the other weights', async () => {
    const lat = 21.0
    for (let i = 0; i < 5; i++) {
      await db.query(`insert into public.issues (category, title, location, status, reviewed_at)
        values ('streetlight', 'Dark street test', extensions.st_point(80, ${lat})::extensions.geography, 'APPROVED', now() - interval '3 days')`)
    }
    const { rows } = await as(null, `select score, fix_rate_score, speed_score, backlog_score, recurrence_score from area_health(${lat}, 80, 500)`)
    // No fixes yet: speed has no data. (40×0 + 25×100 + 15×100) / 80 = 50
    expect(rows[0]).toEqual({ score: 50, fix_rate_score: 0, speed_score: null, backlog_score: 100, recurrence_score: 100 })
  })

  it('counts reports and fixes per month for six months', async () => {
    const { rows } = await as(null, `select reported, resolved from area_trend(${here.lat}, ${here.lng}, 1000)`)
    expect(rows).toHaveLength(6)
    expect(rows.reduce((n, r) => n + (r.reported as number), 0)).toBe(5)
    expect(rows.reduce((n, r) => n + (r.resolved as number), 0)).toBe(2)
  })

  it('accepts only the offered radii and valid places', async () => {
    for (const call of [
      `area_health(${here.lat}, ${here.lng}, 750)`, `area_health(91, 80, 1000)`, `area_health(null, 80, 1000)`,
      `area_health('NaN', 80, 1000)`, `area_trend(${here.lat}, ${here.lng}, 100000)`,
    ]) {
      await expect(as(null, `select * from ${call}`)).rejects.toThrow(/invalid_input/)
    }
  })
})

describe('surveys', () => {
  const MOD = '00000000-0000-0000-0000-000000000701'
  const H = ['702', '703', '704', '705', '706', '707'].map((n) => `00000000-0000-0000-0000-000000000${n}`)
  const FAR = '00000000-0000-0000-0000-000000000708'
  const NOHOME = '00000000-0000-0000-0000-000000000709'
  const center = { lat: 22.0, lng: 78.0 }
  const questions = JSON.stringify([
    { prompt: 'How safe do you feel walking at night?', kind: 'rating' },
    { prompt: 'What needs fixing first?', kind: 'choice', options: ['Streetlights', 'Footpaths', 'Garbage'] },
  ])
  const create = (uid: string, overrides: Record<string, string> = {}) => {
    const v = { title: `'Evening safety check'`, description: `'Two quick questions.'`, label: `'Test Nagar'`,
      lat: String(center.lat), lng: String(center.lng), radius: '1000', days: '14', questions: `'${questions}'::jsonb`, ...overrides }
    return as(uid, `select create_survey(${v.title}, ${v.description}, ${v.label}, ${v.lat}, ${v.lng}, ${v.radius}, ${v.days}, ${v.questions}) as id`)
  }
  let survey = ''
  let qs: { id: string; kind: string }[] = []
  const answer = (uid: string, values: Record<string, unknown>) =>
    as(uid, `select answer_survey('${survey}', '${JSON.stringify(values)}'::jsonb)`)
  const good = () => ({ [qs[0]!.id]: 4, [qs[1]!.id]: 0 })

  beforeAll(async () => {
    await addUser(MOD, { display_name: 'Mod' })
    await db.query(`insert into public.user_roles (user_id, role) values ($1, 'moderator')`, [MOD])
    for (const [i, id] of H.entries()) {
      await addUser(id, { display_name: `Home ${i}` })
      await db.query('update public.profiles set home_lat = $2, home_lng = $3 where id = $1', [id, center.lat + 0.002, center.lng])
    }
    await addUser(FAR, { display_name: 'Far' })
    await db.query('update public.profiles set home_lat = $2, home_lng = $3 where id = $1', [FAR, center.lat + 0.05, center.lng])
    await addUser(NOHOME, { display_name: 'No home' })
  })

  it('keeps the survey tables closed and stores answers without a person', async () => {
    for (const table of ['surveys', 'survey_questions', 'survey_responses', 'survey_answers']) {
      await expect(as(H[0]!, `select * from ${table}`)).rejects.toThrow(/permission denied/)
      await expect(as(MOD, `select * from ${table}`)).rejects.toThrow(/permission denied/)
    }
    const { rows } = await db.query(`select column_name from information_schema.columns where table_name = 'survey_answers' order by ordinal_position`)
    expect(rows.map((r) => (r as { column_name: string }).column_name)).toEqual(['survey_id', 'question_id', 'value'])
  })

  it('lets only moderators create surveys, with valid questions', async () => {
    await expect(create(H[0]!)).rejects.toThrow(/forbidden/)
    await expect(as(null, `select create_survey('x','x','x',1,1,1000,1,'[]')`)).rejects.toThrow(/permission denied/)
    const bad = (q: unknown) => `'${JSON.stringify(q)}'::jsonb`
    const cases: Record<string, string>[] = [
      { questions: bad([]) },
      { questions: bad(Array.from({ length: 6 }, () => ({ prompt: 'Is it fine here?', kind: 'rating' }))) },
      { questions: bad([{ prompt: 'Pick one please', kind: 'choice', options: ['Only one'] }]) },
      { questions: bad([{ prompt: 'Pick one please', kind: 'choice', options: ['Same', 'same'] }]) },
      { questions: bad([{ prompt: 'Pick one please', kind: 'choice', options: ['A', ''] }]) },
      { questions: bad([{ prompt: 'Hi', kind: 'rating' }]) },
      { questions: bad([{ prompt: 'Is it fine here?', kind: 'essay' }]) },
      { title: `'Hey'` }, { label: `''` }, { days: '61' }, { radius: '100' }, { lat: '95' },
    ]
    for (const overrides of cases) {
      await expect(create(MOD, overrides)).rejects.toThrow(/invalid_input/)
    }
    survey = (await create(MOD)).rows[0]!.id as string
    expect(survey).toMatch(/^[0-9a-f-]{36}$/)
    const logs = await db.query(`select action from public.audit_logs where details ->> 'survey_id' = $1`, [survey])
    expect(logs.rows).toEqual([{ action: 'survey_created' }])
  })

  it('shows a survey only to residents whose home place is in its area, and to moderators', async () => {
    const mine = await as(H[0]!, 'select id, is_open, in_my_area, answered, response_count, questions from surveys_for_me()')
    expect(mine.rows).toHaveLength(1)
    expect(mine.rows[0]).toMatchObject({ id: survey, is_open: true, in_my_area: true, answered: false, response_count: 0 })
    qs = mine.rows[0]!.questions as { id: string; kind: string }[]
    expect(qs.map((q) => q.kind)).toEqual(['rating', 'choice'])
    expect((await as(FAR, 'select id from surveys_for_me()')).rows).toEqual([])
    expect((await as(NOHOME, 'select id from surveys_for_me()')).rows).toEqual([])
    expect((await as(MOD, 'select id, in_my_area from surveys_for_me()')).rows).toContainEqual({ id: survey, in_my_area: false })
    await expect(as(null, 'select * from surveys_for_me()')).rejects.toThrow(/permission denied/)
  })

  it('accepts one complete, valid answer per resident in the area', async () => {
    await expect(answer(FAR, good())).rejects.toThrow(/not_found/)
    await expect(answer(NOHOME, good())).rejects.toThrow(/not_found/)
    await expect(answer(H[0]!, { [qs[0]!.id]: 4 })).rejects.toThrow(/invalid_input/)
    await expect(answer(H[0]!, { [qs[0]!.id]: 6, [qs[1]!.id]: 0 })).rejects.toThrow(/invalid_input/)
    await expect(answer(H[0]!, { [qs[0]!.id]: 0, [qs[1]!.id]: 0 })).rejects.toThrow(/invalid_input/)
    await expect(answer(H[0]!, { [qs[0]!.id]: 4, [qs[1]!.id]: 3 })).rejects.toThrow(/invalid_input/)
    await expect(answer(H[0]!, { [qs[0]!.id]: 2.5, [qs[1]!.id]: 0 })).rejects.toThrow(/invalid_input/)
    await expect(answer(H[0]!, { [qs[0]!.id]: '4', [qs[1]!.id]: 0 })).rejects.toThrow(/invalid_input/)
    await expect(answer(H[0]!, { ...good(), [crypto.randomUUID()]: 1 })).rejects.toThrow(/invalid_input/)
    await answer(H[0]!, good())
    await expect(answer(H[0]!, good())).rejects.toThrow(/already_answered/)
    await expect(as(null, `select answer_survey('${survey}', '{}')`)).rejects.toThrow(/permission denied/)
    expect((await as(H[0]!, 'select answered, response_count from surveys_for_me()')).rows).toEqual([{ answered: true, response_count: 1 }])
    await db.query(`select set_config('request.jwt.claims', '{"is_anonymous":true}', false)`)
    try {
      await expect(answer(H[5]!, good())).rejects.toThrow(/not_authenticated/)
    } finally {
      await db.query(`select set_config('request.jwt.claims', '', false)`)
    }
  })

  it('shows totals only after 5 answers, and only to people who answered or after closing', async () => {
    await expect(as(H[0]!, `select * from survey_results('${survey}')`)).rejects.toThrow(/too_few/)
    await expect(as(MOD, `select * from survey_results('${survey}')`)).rejects.toThrow(/too_few/)
    await answer(H[1]!, { [qs[0]!.id]: 2, [qs[1]!.id]: 1 })
    await answer(H[2]!, { [qs[0]!.id]: 4, [qs[1]!.id]: 0 })
    await answer(H[3]!, { [qs[0]!.id]: 5, [qs[1]!.id]: 2 })
    await answer(H[4]!, { [qs[0]!.id]: 1, [qs[1]!.id]: 0 })
    await expect(as(H[5]!, `select * from survey_results('${survey}')`)).rejects.toThrow(/answer_first/)
    await expect(as(FAR, `select * from survey_results('${survey}')`)).rejects.toThrow(/not_found/)
    const { rows } = await as(H[0]!, `select kind, counts, average from survey_results('${survey}')`)
    expect(rows).toEqual([
      { kind: 'rating', counts: [1, 1, 0, 2, 1], average: '3.2' },
      { kind: 'choice', counts: [3, 1, 1], average: null },
    ])
  })

  it('lets moderators close a survey early; then everyone in the area sees results and nobody can answer', async () => {
    await expect(as(H[0]!, `select close_survey('${survey}')`)).rejects.toThrow(/forbidden/)
    await as(MOD, `select close_survey('${survey}')`)
    await expect(as(MOD, `select close_survey('${survey}')`)).rejects.toThrow(/not_open/)
    await expect(answer(H[5]!, good())).rejects.toThrow(/closed/)
    expect((await as(H[5]!, `select count(*)::int as n from survey_results('${survey}')`)).rows).toEqual([{ n: 2 }])
    expect((await as(H[5]!, 'select is_open from surveys_for_me()')).rows).toEqual([{ is_open: false }])
  })

  it('limits moderators to 10 new surveys a day', async () => {
    const before = (await db.query<{ n: number }>(`select count(*)::int as n from public.surveys where created_by = $1`, [MOD])).rows[0]!.n
    for (let i = before; i < 10; i++) await create(MOD)
    await expect(create(MOD)).rejects.toThrow(/rate_limit/)
  })

  it('exposes only the health functions to signed-out visitors', async () => {
    const { rows } = await db.query(`
      select proname from pg_proc
      where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')
        and proname in ('area_health', 'area_trend', 'create_survey', 'close_survey', 'surveys_for_me', 'answer_survey', 'survey_results')
      order by proname`)
    expect(rows).toEqual([{ proname: 'area_health' }, { proname: 'area_trend' }])
  })
})
