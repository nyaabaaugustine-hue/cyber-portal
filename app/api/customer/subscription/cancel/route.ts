import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { notify } from '@/lib/notifications'

export const runtime = 'nodejs'

export async function POST() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership || membership.role !== 'owner') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }
  const rows = await query<{ id: string; current_period_end: string | null }>(
    `update subscriptions
        set cancel_at_period_end = true, updated_at = now()
      where organisation_id = $1 and status = 'active'
      returning id, current_period_end`,
    [membership.organisation_id]
  )
  if (!rows[0]) return NextResponse.json({ error: 'no_active_subscription' }, { status: 404 })
  await query(
    `insert into audit_logs (organisation_id, actor_id, action, target)
     values ($1, $2, 'subscription.cancel_requested', $3)`,
    [membership.organisation_id, user.id, rows[0].id]
  )
  await notify({
    event: 'subscription_cancelled',
    organisationId: membership.organisation_id,
    variables: {
      periodEnd: rows[0].current_period_end
        ? new Date(rows[0].current_period_end).toLocaleDateString()
        : 'the end of your current period'
    }
  })
  return NextResponse.json({ ok: true })
}
