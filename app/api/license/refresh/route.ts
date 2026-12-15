import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { sha256, signToken } from '@/lib/crypto'

export const runtime = 'nodejs'

type RefreshRow = {
  token_id: string
  token_expires_at: string
  token_revoked_at: string | null
  installation_id: string
  installation_revoked_at: string | null
  license_id: string
  organization_id: string
  license_status: string
  license_expires_at: string | null
  subscription_status: string
  grace_until: string | null
  plan_code: string
  plan_name: string
  max_employees: number
  max_users: number
  max_runs_per_month: number
  max_documents: number
  max_installations: number
}

export async function POST(request: Request) {
  let body: { refreshToken?: string; installationId?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken : ''
  const installationId = typeof body.installationId === 'string' ? body.installationId.trim() : ''
  if (!refreshToken || !installationId) {
    return NextResponse.json({ error: 'refresh_token_and_installation_required' }, { status: 400 })
  }
  const rows = await query<RefreshRow>(
    `select rt.id as token_id, rt.expires_at as token_expires_at, rt.revoked_at as token_revoked_at,
            i.installation_id, i.revoked_at as installation_revoked_at,
            l.id as license_id, l.organisation_id as organization_id, l.status as license_status,
            l.expires_at as license_expires_at, s.status as subscription_status, s.grace_until,
            p.code as plan_code, p.name as plan_name, p.max_employees, p.max_users,
            p.max_runs_per_month, p.max_documents, l.max_installations
       from refresh_tokens rt
       join installations i on i.id = rt.installation_id
       join licenses l on l.id = i.license_id
       join subscriptions s on s.id = l.subscription_id
       join plans p on p.id = s.plan_id
      where rt.token_hash = $1
      limit 1`,
    [sha256(refreshToken)]
  )
  const row = rows[0]
  if (
    !row ||
    row.installation_id !== installationId ||
    row.token_revoked_at !== null ||
    row.installation_revoked_at !== null ||
    new Date(row.token_expires_at).getTime() <= Date.now()
  ) {
    return NextResponse.json(
      {
        valid: false,
        reason: row?.installation_revoked_at ? 'installation_revoked' : 'invalid_refresh_token'
      },
      { status: 401 }
    )
  }
  const now = Date.now()
  const expired = row.license_expires_at ? new Date(row.license_expires_at).getTime() <= now : false
  const graceOk = row.grace_until ? new Date(row.grace_until).getTime() > now : false
  const statusOk = row.license_status === 'active' && row.subscription_status === 'active'
  const valid = statusOk && (!expired || graceOk)
  if (!valid) {
    return NextResponse.json({
      valid: false,
      reason: expired && !graceOk ? 'license_expired' : 'license_inactive'
    })
  }
  const tokenNow = Math.floor(now / 1000)
  const base = {
    lic: row.license_id,
    org: row.organization_id,
    inst: row.installation_id,
    plan: row.plan_code
  }
  return NextResponse.json({
    valid: true,
    accessToken: signToken({ ...base, typ: 'access', exp: tokenNow + 15 * 60 }),
    leaseToken: signToken({ ...base, typ: 'lease', exp: tokenNow + 72 * 60 * 60 }),
    expiresAt: row.license_expires_at,
    plan: {
      code: row.plan_code,
      name: row.plan_name,
      maxEmployees: row.max_employees,
      maxUsers: row.max_users,
      maxRunsPerMonth: row.max_runs_per_month,
      maxDocuments: row.max_documents,
      maxInstallations: row.max_installations
    }
  })
}
