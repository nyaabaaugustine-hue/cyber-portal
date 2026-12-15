import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { canConnectIntegration } from '@/lib/entitlements'

export const dynamic = 'force-dynamic'

export default async function IntegrationsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgId = membership.organisation_id
  const [capability, rows] = await Promise.all([
    canConnectIntegration(orgId),
    query<{ provider_key: string; status: string; updated_at: string }>(
      `select provider_key, status, updated_at from integrations
        where organisation_id = $1 order by provider_key asc`,
      [orgId]
    )
  ])

  const connected = rows.filter((row) => row.status === 'connected').length

  return (
    <div className="stack">
      <div>
        <h1>Integrations</h1>
        <p className="muted">
          {connected} connected
          {capability.limit !== null && capability.limit >= 0 ? ` of ${capability.limit}` : ''} ·{' '}
          {capability.unlimited ? 'unlimited channels on your plan' : 'channels included in your plan'}
        </p>
      </div>

      <div className="card">
        {rows.length === 0 ? (
          <p className="muted">
            No integrations are connected yet. Connections are set up from the Cyber AI desktop app.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Provider</th>
                <th>Status</th>
                <th>Last updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.provider_key}>
                  <td>{row.provider_key}</td>
                  <td>
                    <span className={row.status === 'connected' ? 'pill on' : 'pill'}>{row.status}</span>
                  </td>
                  <td>{new Date(row.updated_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          Need a connector that is not listed here?{' '}
          <Link className="text-link" href="/account/support">
            Contact support
          </Link>{' '}
          about custom integrations on higher plans.
        </p>
      </div>
    </div>
  )
}
