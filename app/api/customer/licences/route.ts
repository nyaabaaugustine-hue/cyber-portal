import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'

export const runtime = 'nodejs'

const MANAGE_ROLES = ['owner', 'admin']

/**
 * Licence self-service: deactivate an installation (frees a seat) or request an
 * activation reset. Never exposes or returns the activation secret.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })
  if (!MANAGE_ROLES.includes(membership.role)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: { action?: string; installationId?: string; licenceId?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  if (body.action === 'deactivate') {
    if (!body.installationId) return NextResponse.json({ error: 'installation_required' }, { status: 400 })
    const rows = await query<{ id: string }>(
      `update installations set revoked_at = now()
        where installation_id = $1 and revoked_at is null
          and license_id in (select id from licenses where organisation_id = $2)
        returning id`,
      [body.installationId, membership.organisation_id]
    )
    if (!rows[0]) return NextResponse.json({ error: 'not_found' }, { status: 404 })
    await query(
      `update refresh_tokens set revoked_at = now()
        where installation_id in (select id from installations where installation_id = $1)`,
      [body.installationId]
    )
    await query(
      `insert into audit_logs (organisation_id, actor_id, action, target, metadata)
       values ($1, $2, 'license.deactivation_requested', $3, $4)`,
      [membership.organisation_id, user.id, body.installationId, JSON.stringify({ source: 'portal' })]
    )
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'reset') {
    if (!body.licenceId) return NextResponse.json({ error: 'licence_required' }, { status: 400 })
    const rows = await query<{ id: string }>(
      'select id from licenses where id = $1 and organisation_id = $2',
      [body.licenceId, membership.organisation_id]
    )
    if (!rows[0]) return NextResponse.json({ error: 'not_found' }, { status: 404 })
    await query(
      `insert into support_requests (organisation_id, user_id, subject, body)
       values ($1, $2, 'Licence activation reset request', $3)`,
      [membership.organisation_id, user.id, `Please reset activations for licence ${body.licenceId}.`]
    )
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'unknown_action' }, { status: 400 })
}
