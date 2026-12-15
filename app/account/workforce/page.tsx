import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { getPlanEntitlements, canActivateEmployee } from '@/lib/entitlements'
import { employees } from '@/lib/employees'
import { EmployeeToggle } from '@/components/PortalActions'

export const dynamic = 'force-dynamic'

export default async function WorkforcePage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgId = membership.organisation_id
  const [entitlements, capability, activeRows] = await Promise.all([
    getPlanEntitlements(orgId),
    canActivateEmployee(orgId),
    query<{ code: string; active: boolean }>(
      'select code, active from ai_employees where organisation_id = $1',
      [orgId]
    )
  ])

  const activeByCode = new Map(activeRows.map((row) => [row.code, row.active]))
  const canManage = membership.role === 'owner' || membership.role === 'admin'

  return (
    <div className="stack">
      <div>
        <h1>AI Workforce</h1>
        <p className="muted">
          Your plan includes{' '}
          {entitlements.limits.maxEmployees < 0
            ? 'an unlimited number of AI employees'
            : `${entitlements.limits.maxEmployees} active AI employees`}
          . {capability.used} currently active
          {capability.remaining !== null ? `, ${capability.remaining} remaining` : ''}.
        </p>
      </div>

      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          {entitlements.hasPlan
            ? `Plan: ${entitlements.planName} (${entitlements.subscriptionStatus}).`
            : 'You do not have an active plan yet.'}
          {!canManage ? ' Only owners and admins can change the workforce.' : ''}
        </p>
        {entitlements.planCode !== 'business' &&
        entitlements.planCode !== 'business_plus' &&
        entitlements.planCode !== 'enterprise' ? (
          <p style={{ marginTop: 12 }}>
            <Link className="text-link" href="/account/subscription">
              Upgrade for more employees
            </Link>
          </p>
        ) : null}
      </div>

      <div className="grid">
        {employees.map((employee) => {
          const active = activeByCode.get(employee.name) === true
          return (
            <div className="card" key={employee.name}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <h3 style={{ margin: 0 }}>{employee.name}</h3>
                <span className={active ? 'pill on' : 'pill'}>{active ? 'Active' : 'Available'}</span>
              </div>
              <p className="muted" style={{ margin: '6px 0 10px' }}>
                {employee.role}
              </p>
              <p style={{ margin: '0 0 14px' }}>{employee.summary}</p>
              <ul className="muted" style={{ margin: '0 0 16px', paddingLeft: 18, fontSize: 13 }}>
                {employee.features.slice(0, 3).map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              {canManage ? <EmployeeToggle code={employee.name} active={active} /> : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
