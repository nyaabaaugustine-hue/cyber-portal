import { NextResponse } from 'next/server'
import { db, query } from '@/lib/db'
import { normalizeLicenceKey, randomToken, sha256, signToken } from '@/lib/crypto'
import { notify } from '@/lib/notifications'

export const runtime = 'nodejs'

type LicenceRow = {
  id: string
  organisation_id: string
  subscription_id: string
  status: string
  expires_at: string | null
  max_installations: number
  key_prefix: string
  plan_code: string
  plan_name: string
  max_employees: number
  max_users: number
  max_runs_per_month: number
  max_documents: number
  features: unknown
  subscription_status: string
}

export async function POST(request: Request) {
  let body: { key?: string; installationId?: string; label?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const installationId = typeof body.installationId === 'string' ? body.installationId.trim().slice(0, 128) : ''
  if (!body.key || !installationId) {
    return NextResponse.json({ error: 'key_and_installation_required' }, { status: 400 })
  }
  const key = normalizeLicenceKey(body.key)
  const rows = await query<LicenceRow>(
    `select l.id, l.organisation_id, l.subscription_id, l.status, l.expires_at, l.max_installations, l.key_prefix,
            p.code as plan_code, p.name as plan_name, p.max_employees, p.max_users, p.max_runs_per_month,
            p.max_documents, p.features, s.status as subscription_status
       from licenses l
       join subscriptions s on s.id = l.subscription_id
       join plans p on p.id = s.plan_id
      where l.key_hash = $1
      limit 1`,
    [sha256(key)]
  )
  const licence = rows[0]
  if (!licence) return NextResponse.json({ error: 'invalid_license' }, { status: 404 })
  if (licence.status !== 'active' || licence.subscription_status !== 'active') {
    return NextResponse.json({ error: 'license_inactive', status: licence.status }, { status: 403 })
  }
  if (licence.expires_at && new Date(licence.expires_at).getTime() <= Date.now()) {
    await query("update licenses set status = 'expired', updated_at = now() where id = $1", [licence.id])
    return NextResponse.json({ error: 'license_expired' }, { status: 403 })
  }

  const client = await db().connect()
  try {
    await client.query('begin')
    const existing = await client.query<{ id: string; revoked_at: string | null }>(
      'select id, revoked_at from installations where installation_id = $1 for update',
      [installationId]
    )
    let installationRowId: string
    let isNewInstallation = false
    if (existing.rows[0]) {
      if (existing.rows[0].revoked_at) {
        await client.query('rollback')
        return NextResponse.json({ error: 'installation_revoked' }, { status: 403 })
      }
      installationRowId = existing.rows[0].id
      await client.query('update installations set last_seen_at = now() where id = $1', [installationRowId])
    } else {
      const count = await client.query<{ n: string }>(
        'select count(*)::text as n from installations where license_id = $1 and revoked_at is null',
        [licence.id]
      )
      if (Number(count.rows[0]?.n ?? '0') >= licence.max_installations) {
        await client.query('rollback')
        return NextResponse.json({ error: 'installation_limit_reached' }, { status: 409 })
      }
      const inserted = await client.query<{ id: string }>(
        `insert into installations (license_id, installation_id, label)
         values ($1, $2, $3) returning id`,
        [licence.id, installationId, (body.label ?? '').slice(0, 120)]
      )
      installationRowId = inserted.rows[0].id
      isNewInstallation = true
    }

    const refreshToken = randomToken(48)
    const refreshExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    await client.query(
      'insert into refresh_tokens (installation_id, token_hash, expires_at) values ($1, $2, $3)',
      [installationRowId, sha256(refreshToken), refreshExpires]
    )
    await client.query(
      `insert into audit_logs (organisation_id, action, target, metadata)
       values ($1, 'license.activated', $2, $3)`,
      [licence.organisation_id, licence.id, JSON.stringify({ installationId })]
    )
    await client.query('commit')

    if (isNewInstallation) {
      await notify({
        event: 'licence_activated',
        organisationId: licence.organisation_id,
        variables: {
          keyPrefix: licence.key_prefix,
          installationLabel: (body.label ?? '').trim() || installationId
        }
      })
    }

    const now = Math.floor(Date.now() / 1000)
    const base = {
      lic: licence.id,
      org: licence.organisation_id,
      inst: installationId,
      plan: licence.plan_code
    }
    const accessToken = signToken({ ...base, typ: 'access', exp: now + 15 * 60 })
    const leaseToken = signToken({ ...base, typ: 'lease', exp: now + 72 * 60 * 60 })

    return NextResponse.json({
      valid: true,
      accessToken,
      refreshToken,
      leaseToken,
      expiresAt: licence.expires_at,
      plan: {
        code: licence.plan_code,
        name: licence.plan_name,
        maxEmployees: licence.max_employees,
        maxUsers: licence.max_users,
        maxRunsPerMonth: licence.max_runs_per_month,
        maxDocuments: licence.max_documents,
        maxInstallations: licence.max_installations,
        features: licence.features
      }
    })
  } catch (error) {
    try {
      await client.query('rollback')
    } catch {
      // no open transaction
    }
    console.error('license.activate failed', error)
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  } finally {
    client.release()
  }
}
