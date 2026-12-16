import Link from 'next/link'
import { listOrganisations, listPlans, getSalesSummary } from '@/lib/admin'
import { GenerateKeyForm } from '@/components/AdminConsole'

export const dynamic = 'force-dynamic'

function money(minor: number, currency = 'GHS'): string {
  return `${currency} ${(minor / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export default async function AdminSalesPage() {
  const [summary, organisations, plans] = await Promise.all([
    getSalesSummary(),
    listOrganisations(),
    listPlans()
  ])

  return (
    <div className="stack">
      <div>
        <h1>Sales &amp; licence keys</h1>
        <p className="muted">Revenue, transactions and manual licence key generation.</p>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <p className="stat-label">Revenue this month</p>
          <p className="stat-value">{money(summary.revenueThisMonthMinor)}</p>
          <p className="stat-note">Verified payments</p>
        </div>
        <div className="stat">
          <p className="stat-label">Revenue all time</p>
          <p className="stat-value">{money(summary.revenueAllTimeMinor)}</p>
          <p className="stat-note">{summary.successfulPayments} successful</p>
        </div>
        <div className="stat">
          <p className="stat-label">Pending</p>
          <p className="stat-value">{summary.pendingPayments}</p>
          <p className="stat-note">Awaiting payment</p>
        </div>
        <div className="stat">
          <p className="stat-label">Failed / abandoned</p>
          <p className="stat-value">{summary.failedPayments}</p>
          <p className="stat-note">Needs follow-up</p>
        </div>
        <div className="stat">
          <p className="stat-label">Average order</p>
          <p className="stat-value">{money(summary.averageOrderMinor)}</p>
          <p className="stat-note">Per successful payment</p>
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Revenue by plan</h2>
          {summary.byPlan.length === 0 ? (
            <p className="muted">No sales yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Sales</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {summary.byPlan.map((row) => (
                  <tr key={row.plan_name ?? 'unknown'}>
                    <td>{row.plan_name ?? 'Unknown'}</td>
                    <td>{row.count}</td>
                    <td>{money(row.amount_minor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="card">
          <h2>Generate licence key</h2>
          <p className="muted">Issue a new key for an existing or new customer. The key is shown once.</p>
          <GenerateKeyForm
            organisations={organisations.map((o) => ({ id: o.id, name: o.name }))}
            plans={plans.map((p) => ({ code: p.code, name: p.name }))}
          />
        </div>
      </div>

      <div className="card">
        <h2>Recent payments</h2>
        <p className="muted">
          <Link className="text-link" href="/admin/payments">Open full payments view</Link>
        </p>
      </div>
    </div>
  )
}