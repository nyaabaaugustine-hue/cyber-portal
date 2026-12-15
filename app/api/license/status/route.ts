import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { verifyToken } from '@/lib/crypto'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const header = request.headers.get('authorization') ?? ''
  const tokenValue = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const token = verifyToken(tokenValue)
  if (!token) return NextResponse.json({ error: 'invalid_token' }, { status: 401 })

  const rows = await query<{
    license_status: string
    expires_at: string | null
    plan_code: string
    plan_name: string
    subscription_status: string
    grace_until: string | null
  }>(
    `select l.status as license_status, l.expires_at, p.code as plan_code, p.name as plan_name,
            s.status as subscription_status, s.grace_until
       from licenses l
       join subscriptions s on s.id = l.subscription_id
       join plans p on p.id = s.plan_id
      where l.id = $1 limit 1`,
    [token.lic]
  )
  const row = rows[0]
  if (!row) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const expired = row.expires_at ? new Date(row.expires_at).getTime() <= Date.now() : false
  const graceOk = row.grace_until ? new Date(row.grace_until).getTime() > Date.now() : false
  const valid =
    row.license_status === 'active' && row.subscription_status === 'active' && (!expired || graceOk)
  return NextResponse.json({
    valid,
    licenseStatus: row.license_status,
    subscriptionStatus: row.subscription_status,
    expiresAt: row.expires_at,
    plan: { code: row.plan_code, name: row.plan_name }
  })
}
