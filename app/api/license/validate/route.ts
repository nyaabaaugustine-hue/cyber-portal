import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { sha256, signToken, verifyToken } from '@/lib/crypto'

export const runtime = 'nodejs'

type StateRow = {
  license_id: string
  organization_id: string
  license_status: string
  license_expires_at: string | null
  subscription_status: string
  plan_code: string
  plan_name: string
  max_employees: number
  max_users: number
  max_runs_per_month: number
  max_documents: number
  max_installations: number
  installation_id: string
  installation_row_id: string
  revoked_at: string | null
  grace_until: string | null
}

async function loadState(licenseId: string, installationId: string): Promise<StateRow | null> {
  const rows = await query<StateRow>(
    `select l.id as license_id, l.organisation_id as organization_id, l.status as license_status,
            l.expires_at as license_expires_at, s.status as subscription_status, p.code as plan_code,
            p.name as plan_name, p.max_employees, p.max_users, p.max_runs_per_month, p.max_documents,
            l.max_installations, i.installation_id, i.id as installation_row_id, i.revoked_at, s.grace_until
       from licenses l
       join subscriptions s on s.id = l.subscription_id
       join plans p on p.id = s.plan_id
       join installations i on i.license_id = l.id
      where l.id = $1 and i.installation_id = $2
      limit 1`,
    [licenseId, installationId]
  )
  return rows[0] ?? null
}

function stateResponse(state: StateRow) {
  const now = Date.now()
  const expired = state.license_expires_at ? new Date(state.license_expires_at).getTime() <= now : false
  const graceOk = state.grace_until ? new Date(state.grace_until).getTime() > now : false
  const revoked = state.revoked_at !== null
  const statusOk = state.license_status === 'active' && state.subscription_status === 'active'
  const valid = !revoked && statusOk && !expired
  return {
    valid,
    reason: revoked
      ? 'installation_revoked'
      : !statusOk
        ? `license_${state.license_status}`
        : expired
          ? graceOk
            ? 'in_grace'
            : 'license_expired'
          : null,
    expiresAt: state.license_expires_at,
    plan: {
      code: state.plan_code,
      name: state.plan_name,
      maxEmployees: state.max_employees,
      maxUsers: state.max_users,
      maxRunsPerMonth: state.max_runs_per_month,
      maxDocuments: state.max_documents,
      maxInstallations: state.max_installations
    }
  }
}

export async function POST(request: Request) {
  let body: { installationId?: string; accessToken?: string; hintLicenseId?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const token = verifyToken(body.accessToken ?? '')
  if (!token || !body.installationId || token.inst !== body.installationId) {
    return NextResponse.json({ valid: false, reason: 'invalid_token' }, { status: 401 })
  }
  const state = await loadState(token.lic, token.inst)
  if (!state) return NextResponse.json({ valid: false, reason: 'not_activated' }, { status: 404 })
  await query('update installations set last_seen_at = now() where id = $1', [state.installation_row_id])
  const result = stateResponse(state)
  // Refresh the short-lived lease while the licence remains valid.
  const leaseToken = result.valid
    ? signToken({
        typ: 'lease',
        lic: state.license_id,
        org: state.organization_id,
        inst: state.installation_id,
        plan: state.plan_code,
        exp: Math.floor(Date.now() / 1000) + 72 * 60 * 60
      })
    : null
  return NextResponse.json({ ...result, leaseToken })
}
