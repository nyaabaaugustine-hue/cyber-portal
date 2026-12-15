import Link from 'next/link'
import { getAdminCostOverview } from '@/lib/admin'

export const dynamic = 'force-dynamic'

function amount(minor: number): string {
  return (minor / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Module G — AI operating costs (spec §11.G). */
export default async function AdminCostsPage() {
  const overview = await getAdminCostOverview()

  return (
    <div className="stack">
      <div>
        <h1>AI operating costs</h1>
        <p className="muted">
          Recorded AI costs this calendar month. Amounts are in minor units; currency varies by source.
        </p>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <p className="stat-label">Total cost this month</p>
          <p className="stat-value">{amount(overview.totalMinor)}</p>
          <p className="stat-note">{overview.entries} recorded entries</p>
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>By source</h2>
          {overview.bySource.length === 0 ? (
            <p className="muted">No cost records yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Amount</th>
                  <th>Entries</th>
                </tr>
              </thead>
              <tbody>
                {overview.bySource.map((row) => (
                  <tr key={row.source}>
                    <td>{row.source}</td>
                    <td>{amount(row.amount_minor)}</td>
                    <td>{row.entries}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card">
          <h2>By provider / model</h2>
          {overview.byProviderModel.length === 0 ? (
            <p className="muted">No cost records yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Model</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {overview.byProviderModel.map((row) => (
                  <tr key={`${row.provider}-${row.model}`}>
                    <td>{row.provider}</td>
                    <td>{row.model}</td>
                    <td>{amount(row.amount_minor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card">
        <h2>By customer</h2>
        {overview.byOrganisation.length === 0 ? (
          <p className="muted">No cost records yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Entries</th>
                </tr>
              </thead>
              <tbody>
                {overview.byOrganisation.map((row) => (
                  <tr key={row.organisation_id}>
                    <td>
                      <Link className="text-link" href={`/admin/customers/${row.organisation_id}`}>
                        {row.organisation_name}
                      </Link>
                    </td>
                    <td>{amount(row.amount_minor)}</td>
                    <td>{row.entries}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
