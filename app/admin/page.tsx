import Link from 'next/link'
import { getAdminOverview } from '@/lib/admin'
import { getSubscriptionRules } from '@/lib/lifecycle'

export const dynamic = 'force-dynamic'

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Module A — Executive overview (spec §11.A). */
export default async function AdminOverviewPage() {
  const [overview, rules] = await Promise.all([getAdminOverview(), getSubscriptionRules()])

  const stats = [
    { label: 'Monthly recurring revenue', value: money(overview.mrrMinor, overview.currency), note: 'Normalised to monthly' },
    { label: 'Revenue this month', value: money(overview.revenueThisMonthMinor, overview.currency), note: 'Verified payments' },
    { label: 'AI operating cost', value: money(overview.aiCostThisMonthMinor, overview.currency), note: 'This month' },
    { label: 'Customers', value: String(overview.totalCustomers), note: `${overview.suspendedOrganisations} suspended` },
    { label: 'Active subscriptions', value: String(overview.activeSubscriptions), note: `${overview.trialingSubscriptions} trialing` },
    { label: 'At risk', value: String(overview.atRiskSubscriptions), note: 'Past due / grace period' },
    { label: 'Active licences', value: String(overview.activeLicences), note: `${overview.activeInstallations} installations` },
    { label: 'Support requests', value: String(overview.openSupportRequests), note: 'Open or pending' }
  ]

  const marginMinor = overview.revenueThisMonthMinor - overview.aiCostThisMonthMinor

  return (
    <div className="stack">
      <div>
        <h1>Executive overview</h1>
        <p className="muted">Platform health across customers, revenue, licences and AI operating cost.</p>
      </div>

      <div className="stat-grid">
        {stats.map((stat) => (
          <div className="stat" key={stat.label}>
            <p className="stat-label">{stat.label}</p>
            <p className="stat-value">{stat.value}</p>
            <p className="stat-note">{stat.note}</p>
          </div>
        ))}
      </div>

      <div className="grid">
        <div className="card">
          <h2>Contribution</h2>
          <p className="muted">
            Revenue this month minus AI operating cost.
          </p>
          <p className="stat-value">{money(marginMinor, overview.currency)}</p>
        </div>
        <div className="card">
          <h2>Subscription rules</h2>
          <ul className="plan-limits">
            <li>
              Trial length: <strong>{rules.trialDays} days</strong>
            </li>
            <li>
              Grace period: <strong>{rules.gracePeriodDays} days</strong>
            </li>
            <li>
              One trial per organisation:{' '}
              <strong>{rules.oneTrialPerOrganisation ? 'Yes' : 'No'}</strong>
            </li>
          </ul>
          <Link className="text-link" href="/admin/settings">
            Edit configuration
          </Link>
        </div>
      </div>
    </div>
  )
}
