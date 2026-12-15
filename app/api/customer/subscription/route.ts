import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'

export const runtime = 'nodejs'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })
  const rows = await query(
    `select s.id, s.status, s.current_period_start, s.current_period_end, s.grace_until,
            s.cancel_at_period_end, p.code as plan_code, p.name as plan_name, p.price_minor,
            p.currency, p.interval, p.max_employees, p.max_users, p.max_runs_per_month,
            p.max_documents, p.max_installations
       from subscriptions s join plans p on p.id = s.plan_id
      where s.organisation_id = $1
      order by s.created_at desc
      limit 1`,
    [membership.organisation_id]
  )
  return NextResponse.json({ subscription: rows[0] ?? null })
}
