import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { getPlanEntitlements } from '@/lib/entitlements'
import { getUsageOverview, getUsageBreakdown, getCostBreakdown, type UsagePeriod } from '@/lib/usage'

export const dynamic = 'force-dynamic'

function periodFromMonth(month: string | undefined): Partial<UsagePeriod> | undefined {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return undefined
  const [year, monthIndex] = month.split('-').map(Number)
  return {
    start: new Date(Date.UTC(year, monthIndex - 1, 1)).toISOString(),
    end: new Date(Date.UTC(year, monthIndex, 1)).toISOString()
  }
}

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

export default async function UsagePage({
  searchParams
}: {
  searchParams: Promise<{ month?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgId = membership.organisation_id
  const { month } = await searchParams
  const period = periodFromMonth(month)

  const entitlements = await getPlanEntitlements(orgId)
  const overview = await getUsageOverview(orgId, { planCode: entitlements.planCode, period })

  const [modelUsage, employeeUsage, history, costs, upgrades] = await Promise.all([
    getUsageBreakdown(orgId, overview.period, 'model'),
    getUsageBreakdown(orgId, overview.period, 'employee'),
    getUsageBreakdown(orgId, overview.period, 'day'),
    getCostBreakdown(orgId, overview.period),
    query<{ code: string; name: string; price_minor: number; currency: string; interval: string }>(
      `select code, name, price_minor, currency, interval from plans
        where active = true and price_minor > 0
          and price_minor > coalesce((select price_minor from plans where code = $1), 0)
        order by price_minor asc`,
      [entitlements.planCode ?? '']
    )
  ])

  const totalTokens = overview.totals.inputTokens + overview.totals.outputTokens
  const allowance = overview.allowances.monthlyTokens
  const percent = overview.tokenAllowancePercent
  const periodLabel = `${new Date(overview.period.start).toLocaleDateString()} – ${new Date(
    new Date(overview.period.end).getTime() - 86400000
  ).toLocaleDateString()}`

  return (
    <div className="stack">
      <div>
        <h1>Usage</h1>
        <p className="muted">AI consumption for {periodLabel}</p>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <p className="stat-label">Allowance used</p>
            <p className="stat-value" style={{ fontSize: 34 }}>
              {percent === null ? '—' : `${percent}%`}
            </p>
          </div>
          <div>
            <p className="stat-label">Tokens used</p>
            <p className="stat-value">{totalTokens.toLocaleString()}</p>
          </div>
          <div>
            <p className="stat-label">Remaining allowance</p>
            <p className="stat-value">
              {allowance ? Math.max(0, allowance - totalTokens).toLocaleString() : 'Not configured'}
            </p>
          </div>
          <div>
            <p className="stat-label">Runs</p>
            <p className="stat-value">{overview.totals.runs}</p>
          </div>
        </div>
        <div className="meter" style={{ marginTop: 18 }}>
          <span style={{ width: `${Math.min(100, percent ?? 0)}%` }} />
        </div>
        <p className="muted" style={{ marginTop: 8, fontSize: 13 }}>
          Warning level: {overview.thresholdLevel}.{' '}
          {allowance
            ? `Monthly allowance ${allowance.toLocaleString()} tokens.`
            : 'Your monthly allowance has not been configured by an administrator yet.'}
        </p>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Model usage</h2>
          {modelUsage.length === 0 ? (
            <p className="muted">No model usage recorded in this period.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Runs</th>
                  <th>Tokens</th>
                </tr>
              </thead>
              <tbody>
                {modelUsage.map((row) => (
                  <tr key={row.key}>
                    <td>{row.key}</td>
                    <td>{row.runs}</td>
                    <td>{(row.inputTokens + row.outputTokens).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card">
          <h2>AI employee usage</h2>
          {employeeUsage.length === 0 ? (
            <p className="muted">No employee usage recorded in this period.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Runs</th>
                  <th>Tokens</th>
                </tr>
              </thead>
              <tbody>
                {employeeUsage.map((row) => (
                  <tr key={row.key}>
                    <td>{row.key}</td>
                    <td>{row.runs}</td>
                    <td>{(row.inputTokens + row.outputTokens).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card">
        <h2>Historical usage</h2>
        {history.length === 0 ? (
          <p className="muted">No usage recorded in this period.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Day</th>
                <th>Runs</th>
                <th>Input tokens</th>
                <th>Output tokens</th>
              </tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <tr key={row.key}>
                  <td>{row.key}</td>
                  <td>{row.runs}</td>
                  <td>{row.inputTokens.toLocaleString()}</td>
                  <td>{row.outputTokens.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Cost estimates</h2>
        {costs.length === 0 ? (
          <p className="muted">No cost records for this period.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Provider</th>
                <th>Model</th>
                <th>Entries</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {costs.map((row) => (
                <tr key={`${row.source}-${row.provider}-${row.model}-${row.currency}`}>
                  <td>{row.source}</td>
                  <td>{row.provider}</td>
                  <td>{row.model}</td>
                  <td>{row.entries}</td>
                  <td>{money(row.amountMinor, row.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Upgrade suggestions</h2>
        {upgrades.length === 0 ? (
          <p className="muted">You are on the highest available plan.</p>
        ) : (
          <ul style={{ paddingLeft: 18 }}>
            {upgrades.map((plan) => (
              <li key={plan.code}>
                <strong>{plan.name}</strong> — {money(plan.price_minor, plan.currency)} / {plan.interval}
              </li>
            ))}
          </ul>
        )}
        <p style={{ marginTop: 12 }}>
          <Link className="text-link" href="/account/subscription">
            Compare plans
          </Link>
        </p>
      </div>
    </div>
  )
}
