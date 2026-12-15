import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { verifyToken } from '@/lib/crypto'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  let body: { installationId?: string; accessToken?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const token = verifyToken(body.accessToken ?? '')
  if (!token || !body.installationId || token.inst !== body.installationId) {
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 })
  }
  await query(
    `update installations set revoked_at = now()
      where installation_id = $1 and license_id = $2 and revoked_at is null`,
    [body.installationId, token.lic]
  )
  await query(
    `update refresh_tokens set revoked_at = now()
      where installation_id in (select id from installations where installation_id = $1 and license_id = $2)`,
    [body.installationId, token.lic]
  )
  await query(
    `insert into audit_logs (organisation_id, action, target, metadata)
     values ($1, 'license.deactivated', $2, $3)`,
    [token.org, token.lic, JSON.stringify({ installationId: body.installationId })]
  )
  return NextResponse.json({ ok: true })
}
