import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { getPlanEntitlements } from '@/lib/entitlements'
import { getUsageOverview } from '@/lib/usage'
import { SubscribePanel } from '@/components/SubscribePanel'

export const dynamic = 'force-dynamic'

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

function fmt(value: string | null): string {
  return value ? new Date(value).toLocaleDateString() : '—'
}

export default async function AccountOverviewPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) {
    return (
      <div className="card">
        <h1>Overview</h1>
        <p>No business workspace is linked to your account yet.</p>
      </div>
    )
  }

  const orgId = membership.organisation_id
  const entitlements = await getPlanEntitlements(orgId)
  const usage = await getUsageOverview(orgId, { planCode: entitlements.planCode })

  const subs = await query<{
    id: string
    status: string
    current_period_end: string | null
    cancel_at_period_end: boolean
    plan_name: string
    plan_code: string
    price_minor: number
    currency: string
  }>(
    `select s.id, s.status, s.current_period_end, s.cancel_at_period_end,
            p.name as plan_name, p.code as plan_code, p.price_minor, p.currency
       from subscriptions s join plans p on p.id = s.plan_id
      where s.organisation_id = $1
      order by s.created_at desc limit 1`,
    [orgId]
  )
  const subscription = subs[0] ?? null

  const [licences, plans] = await Promise.all([
    query<{ status: string; expires_at: string | null; key_prefix: string }>(
      `select status, expires_at, key_prefix from licenses
        where organisation_id = $1 order by created_at desc limit 1`,
      [orgId]
    ),
    query<{
      code: string
      name: string
      description: string
      currency: string
      monthly_price_minor: number
      annual_price_minor: number
      max_employees: number
      max_installations: number
    }>(
      `select code, name, description, currency, monthly_price_minor, annual_price_minor,
              max_employees, max_installations
         from plans where active = true and monthly_price_minor > 0
        order by sort_order asc, monthly_price_minor asc`
    )
  ])
  const licence = licences[0] ?? null
  const licenceActive =
    !!licence &&
    licence.status === 'active' &&
    (!licence.expires_at || new Date(licence.expires_at).getTime() > Date.now())
  const subscribePlans = plans.map((plan) => ({
    code: plan.code,
    name: plan.name,
    description: plan.description,
    currency: plan.currency,
    monthlyPriceMinor: plan.monthly_price_minor,
    annualPriceMinor: plan.annual_price_minor,
    maxEmployees: plan.max_employees,
    maxInstallations: plan.max_installations
  }))

  const [activeEmployees, payments, tasks, approvals, upgrades] = await Promise.all([
    query<{ n: number }>(
      "select count(*)::int as n from ai_employees where organisation_id = $1 and active = true",
      [orgId]
    ),
    query<{
      id: string
      provider_reference: string
      amount_minor: number
      currency: string
      status: string
      paid_at: string | null
      created_at: string
    }>(
      `select id, provider_reference, amount_minor, currency, status, paid_at, created_at
         from payments where organisation_id = $1 order by created_at desc limit 3`,
      [orgId]
    ),
    query<{ id: string; title: string; employee_code: string; status: string; created_at: string }>(
      `select id, title, employee_code, status, created_at
         from tasks where organisation_id = $1 order by created_at desc limit 5`,
      [orgId]
    ),
    query<{ n: number }>(
      `select count(*)::int as n from tasks
        where organisation_id = $1 and requires_approval = true and approved_by is null`,
      [orgId]
    ),
    query<{ code: string; name: string; price_minor: number; currency: string; interval: string }>(
      `select code, name, price_minor, currency, interval from plans
        where active = true and price_minor > coalesce($1, 0) order by price_minor asc`,
      [subscription?.price_minor ?? 0]
    )
  ])

  const totalTokens = usage.totals.inputTokens + usage.totals.outputTokens
  const employeeLimit = entitlements.limits.maxEmployees
  const employeeCount = activeEmployees[0]?.n ?? 0

  return (
    <div className="stack">
      <div>
        <h1>Overview</h1>
        <p className="muted">A snapshot of your plan, usage and AI workforce.</p>
      </div>

      {licenceActive ? (
        <div className="card licence-status-card">
          <p style={{ margin: 0 }}>
            Your licence is <span className="pill on">active</span>{' '}
            <span className="muted">({licence?.key_prefix ?? ''}••••••••)</span>
          </p>
          <p style={{ margin: '10px 0 0' }}>
            <Link className="text-link" href="/account/licences">
              View and copy your licence key
            </Link>
          </p>
        </div>
      ) : (
        <div className="card subscribe-hero">
          <p className="eyebrow">Step 1 of 3</p>
          <h2>Get your licence key</h2>
          <ol className="subscribe-steps">
            <li>Pick a plan below.</li>
            <li>Pay securely with Paystack.</li>
            <li>Copy your key on the Licences page and activate Cyber AI.</li>
          </ol>
          <SubscribePanel plans={subscribePlans} />
        </div>
      )}

      <div className="stat-grid">
        <div className="stat">
          <p className="stat-label">Current plan</p>
          <p className="stat-value">{entitlements.planName ?? subscription?.plan_name ?? 'No plan'}</p>
          <p className="stat-note">
            {subscription
              ? money(subscription.price_minor, subscription.currency) + ` / ${entitlements.billingInterval ?? 'monthly'}`
              : 'Choose a plan to activate your workforce.'}
          </p>
        </div>
        <div className="stat">
          <p className="stat-label">Subscription status</p>
          <p className="stat-value">
            <span className={entitlements.hasPlan ? 'pill on' : 'pill'}>
              {entitlements.subscriptionStatus ?? 'none'}
            </span>
          </p>
          <p className="stat-note">
            {subscription?.cancel_at_period_end ? 'Set to cancel at period end' : 'Auto-renews unless cancelled'}
          </p>
        </div>
        <div className="stat">
          <p className="stat-label">Renewal date</p>
          <p className="stat-value">{fmt(entitlements.currentPeriodEnd ?? subscription?.current_period_end ?? null)}</p>
          <p className="stat-note">{entitlements.isTrialing ? 'Trial period' : 'Current billing period'}</p>
        </div>
        <div className="stat">
          <p className="stat-label">AI usage this month</p>
          <p className="stat-value">
            {usage.tokenAllowancePercent === null ? '—' : `${usage.tokenAllowancePercent}%`}
          </p>
          <p className="stat-note">
            {usage.allowances.monthlyTokens
              ? `${totalTokens.toLocaleString()} of ${usage.allowances.monthlyTokens.toLocaleString()} tokens`
              : 'Monthly allowance not configured'}
          </p>
        </div>
        <div className="stat">
          <p className="stat-label">Active AI employees</p>
          <p className="stat-value">
            {employeeCount}
            {employeeLimit >= 0 ? <span className="muted" style={{ fontSize: 16 }}> / {employeeLimit}</span> : null}
          </p>
          <p className="stat-note">
            {employeeLimit < 0 ? 'Unlimited on your plan' : `Plan allows ${employeeLimit} active employees`}
          </p>
        </div>
        <div className="stat">
          <p className="stat-label">Pending approvals</p>
          <p className="stat-value">{approvals[0]?.n ?? 0}</p>
          <p className="stat-note">Tasks awaiting your decision</p>
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Recent payments</h2>
          {payments.length === 0 ? (
            <p className="muted">No payments yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>{fmt(payment.paid_at ?? payment.created_at)}</td>
                    <td>{money(payment.amount_minor, payment.currency)}</td>
                    <td>{payment.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p style={{ marginTop: 12 }}>
            <Link className="text-link" href="/account/billing">
              View all billing
            </Link>
          </p>
        </div>

        <div className="card">
          <h2>Recent tasks</h2>
          {tasks.length === 0 ? (
            <p className="muted">No tasks recorded yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Employee</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => (
                  <tr key={task.id}>
                    <td>{task.title || 'Untitled'}</td>
                    <td>{task.employee_code || '—'}</td>
                    <td>{task.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card">
        <h2>Available upgrades</h2>
        {upgrades.length === 0 ? (
          <p className="muted">You are on the highest available plan.</p>
        ) : (
          <div className="grid">
            {upgrades.map((plan) => (
              <div key={plan.code}>
                <strong>{plan.name}</strong>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  {plan.price_minor > 0 ? `${money(plan.price_minor, plan.currency)} / ${plan.interval}` : 'Custom pricing'}
                </p>
              </div>
            ))}
          </div>
        )}
        <p style={{ marginTop: 12 }}>
          <Link className="text-link" href="/account/subscription">
            Manage subscription
          </Link>
        </p>
      </div>
    </div>
  )
}
