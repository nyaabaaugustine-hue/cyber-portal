import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'

export const runtime = 'nodejs'

const MANAGE_ROLES = ['owner', 'admin']

/** Updates the organisation's business details. */
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })
  if (!MANAGE_ROLES.includes(membership.role)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: { name?: string; billingEmail?: string; industry?: string; country?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const name = (body.name ?? '').trim()
  if (!name) return NextResponse.json({ error: 'name_required' }, { status: 400 })

  await query(
    `update organisations
        set name = $2, billing_email = $3, industry = $4, country = $5, updated_at = now()
      where id = $1`,
    [
      membership.organisation_id,
      name.slice(0, 160),
      (body.billingEmail ?? '').trim().slice(0, 160),
      (body.industry ?? '').trim().slice(0, 80),
      (body.country ?? '').trim().slice(0, 80)
    ]
  )
  await query(
    `insert into audit_logs (organisation_id, actor_id, action) values ($1, $2, 'organisation.updated')`,
    [membership.organisation_id, user.id]
  )
  return NextResponse.json({ ok: true })
}
