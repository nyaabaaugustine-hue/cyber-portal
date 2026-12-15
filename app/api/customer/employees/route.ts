import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { requireCapability, EntitlementError } from '@/lib/entitlements'
import { employees } from '@/lib/employees'

export const runtime = 'nodejs'

const MANAGE_ROLES = ['owner', 'admin']

/** Activates or deactivates one AI employee, enforcing the plan quota. */
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })
  if (!MANAGE_ROLES.includes(membership.role)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: { code?: string; active?: boolean }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  const employee = employees.find((item) => item.name === body.code)
  if (!employee) return NextResponse.json({ error: 'unknown_employee' }, { status: 400 })
  const active = body.active !== false

  if (active) {
    try {
      await requireCapability(membership.organisation_id, 'ai_workforce')
    } catch (error) {
      if (error instanceof EntitlementError) {
        return NextResponse.json({ error: 'limit_reached', reason: error.code }, { status: 403 })
      }
      throw error
    }
  }

  await query(
    `insert into ai_employees (organisation_id, code, name, role, active)
     values ($1, $2, $3, $4, $5)
     on conflict (organisation_id, code) do update set
       active = excluded.active, name = excluded.name, role = excluded.role, updated_at = now()`,
    [membership.organisation_id, employee.name, employee.name, employee.role, active]
  )
  await query(
    `insert into audit_logs (organisation_id, actor_id, action, target, metadata)
     values ($1, $2, $3, $4, $5)`,
    [
      membership.organisation_id,
      user.id,
      active ? 'employee.activated' : 'employee.deactivated',
      employee.name,
      JSON.stringify({ code: employee.name })
    ]
  )
  return NextResponse.json({ ok: true, active })
}
