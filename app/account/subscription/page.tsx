import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { CancelSubscription } from '@/components/AccountActions'
import { CheckoutButton } from '@/components/CheckoutButton'

export const dynamic = 'force-dynamic'

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

export default async function SubscriptionPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgId = membership.organisation_id
  const subs = await query<{
    id: string
    status: string
    current_period_start: string | null
    current_period_end: string | null
    trial_ends_at: string | null
    cancel_at_period_end: boolean
    plan_code: string
    plan_name: string
    price_minor: number
    currency: string
    interval: string
    features: string[] | null
  }>(
    `select s.id, s.status, s.current_period_start, s.current_period_end, s.trial_ends_at,
            s.cancel_at_period_end, p.code as plan_code, p.name as plan_name,
            p.price_minor, p.currency, p.interval, p.features
       from subscriptions s join plans p on p.id = s.plan_id
      where s.organisation_id = $1
      order by s.created_at desc limit 1`,
    [orgId]
  )
  const sub = subs[0] ?? null

  const [plans, invoices, receipts] = await Promise.all([
    query<{ code: string; name: string; price_minor: number; currency: string; interval: string }>(
      'select code, name, price_minor, currency, interval from plans where active = true order by price_minor asc'
    ),
    query<{ id: string; number: string; total_minor: number; currency: string; status: string; issued_at: string }>(
      `select id, number, total_minor, currency, status, issued_at
         from invoices where organisation_id = $1 order by created_at desc limit 12`,
      [orgId]
    ),
    query<{ id: string; number: string; amount_minor: number; currency: string; issued_at: string }>(
      `select id, number, amount_minor, currency, issued_at
         from receipts where organisation_id = $1 order by created_at desc limit 12`,
      [orgId]
    )
  ])

  const renewable = sub ? ['expired', 'cancelled', 'suspended', 'pending'].includes(sub.status) : false

  return (
    <div className="stack">
      <div>
        <h1>Subscription</h1>
        <p className="muted">Manage your plan, billing interval and renewals.</p>
      </div>

      <div className="card">
        {sub ? (
          <>
            <p>
              Current plan: <strong>{sub.plan_name}</strong> <span className={sub.status === 'active' ? 'pill on' : 'pill'}>{sub.status}</span>
            </p>
            <p className="muted">
              {sub.price_minor > 0
                ? `${money(sub.price_minor, sub.currency)} / ${sub.interval}`
                : 'Custom pricing — contact sales'}
            </p>
            {sub.current_period_end ? (
              <p className="muted">
                Current period ends {new Date(sub.current_period_end).toLocaleDateString()}
                {sub.cancel_at_period_end ? ' — set to cancel' : ''}
              </p>
            ) : null}
            {sub.trial_ends_at ? (
              <p className="muted">Trial ends {new Date(sub.trial_ends_at).toLocaleDateString()}</p>
            ) : null}
            <div className="actions">
              {sub.status === 'active' ? <CancelSubscription /> : null}
              {renewable && sub.price_minor > 0 ? (
                <CheckoutButton planCode={sub.plan_code} label="Renew plan" interval={sub.interval === 'annual' ? 'annual' : 'monthly'} />
              ) : null}
              {sub.status === 'active' && sub.interval !== 'annual' && sub.price_minor > 0 ? (
                <CheckoutButton planCode={sub.plan_code} label="Switch to annual" interval="annual" />
              ) : null}
            </div>
          </>
        ) : (
          <p className="muted">No subscription yet. Choose a plan below to get started.</p>
        )}
      </div>

      {sub && (sub.features ?? []).length > 0 ? (
        <div className="card">
          <h2>Plan benefits</h2>
          <ul style={{ paddingLeft: 18, margin: 0 }}>
            {(sub.features ?? []).map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <h2>Change plan</h2>
        <div className="grid">
          {plans
            .filter((plan) => plan.code !== sub?.plan_code && plan.price_minor > 0)
            .map((plan) => (
              <div className="card" key={plan.code}>
                <h3>{plan.name}</h3>
                <p className="muted">
                  {money(plan.price_minor, plan.currency)} / {plan.interval}
                </p>
                <CheckoutButton
                  planCode={plan.code}
                  label={sub && plan.price_minor > (sub.price_minor ?? 0) ? 'Upgrade' : 'Downgrade'}
                />
              </div>
            ))}
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Invoices</h2>
          {invoices.length === 0 ? (
            <p className="muted">No invoices yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <code style={{ fontSize: 12 }}>{invoice.number}</code>
                    </td>
                    <td>{new Date(invoice.issued_at).toLocaleDateString()}</td>
                    <td>{money(invoice.total_minor, invoice.currency)}</td>
                    <td>{invoice.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card">
          <h2>Receipts</h2>
          {receipts.length === 0 ? (
            <p className="muted">No receipts yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {receipts.map((receipt) => (
                  <tr key={receipt.id}>
                    <td>
                      <code style={{ fontSize: 12 }}>{receipt.number}</code>
                    </td>
                    <td>{new Date(receipt.issued_at).toLocaleDateString()}</td>
                    <td>{money(receipt.amount_minor, receipt.currency)}</td>
                    <td>
                      <Link className="text-link" href={`/account/billing/receipt/${receipt.id}`}>
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
