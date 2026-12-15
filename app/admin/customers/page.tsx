import Link from 'next/link'
import { listOrganisations } from '@/lib/admin'

export const dynamic = 'force-dynamic'

function statusPillClass(status: string | null): string {
  if (!status) return 'pill'
  if (status === 'active') return 'pill on'
  if (status === 'suspended' || status === 'closed' || status === 'revoked' || status === 'cancelled') return 'pill danger'
  return 'pill warn'
}

/** Module B — Customer management list (spec §11.B). */
export default async function AdminCustomersPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q } = await searchParams
  const organisations = await listOrganisations(q)

  return (
    <div className="stack">
      <div>
        <h1>Customers</h1>
        <p className="muted">{organisations.length} organisations. Open a customer to manage their account.</p>
      </div>

      <form action="/admin/customers" method="get" className="actions">
        <input name="q" defaultValue={q ?? ''} placeholder="Search by business name" style={{ maxWidth: 320, marginBottom: 0 }} />
        <button className="btn secondary" type="submit">
          Search
        </button>
        {q ? (
          <Link className="text-link" href="/admin/customers">
            Clear
          </Link>
        ) : null}
      </form>

      <div className="card">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Business</th>
                <th>Owner</th>
                <th>Plan</th>
                <th>Subscription</th>
                <th>Account</th>
                <th>Licences</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {organisations.map((org) => (
                <tr key={org.id}>
                  <td>{org.name}</td>
                  <td className="muted">{org.owner_email ?? '—'}</td>
                  <td>{org.plan_name ?? '—'}</td>
                  <td>
                    <span className={statusPillClass(org.subscription_status)}>{org.subscription_status ?? 'none'}</span>
                  </td>
                  <td>
                    <span className={statusPillClass(org.status)}>{org.status}</span>
                  </td>
                  <td>{org.licence_count}</td>
                  <td>
                    <Link className="text-link" href={`/admin/customers/${org.id}`}>
                      Manage
                    </Link>
                  </td>
                </tr>
              ))}
              {organisations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted">
                    No customers match this search.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
