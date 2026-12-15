import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export default async function NotificationsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const rows = await query<{
    id: string
    kind: string
    title: string
    body: string
    channel: string
    status: string
    created_at: string
  }>(
    `select id, kind, title, body, channel, status, created_at
       from notifications
      where organisation_id = $1
      order by created_at desc limit 50`,
    [membership.organisation_id]
  )

  return (
    <div className="stack">
      <div>
        <h1>Notifications</h1>
        <p className="muted">Billing, licence and account messages for your business.</p>
      </div>

      <div className="card">
        {rows.length === 0 ? (
          <p className="muted">You have no notifications yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Title</th>
                <th>Channel</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.created_at).toLocaleString()}</td>
                  <td>{row.kind}</td>
                  <td>
                    <strong>{row.title || '—'}</strong>
                    {row.body ? (
                      <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                        {row.body}
                      </p>
                    ) : null}
                  </td>
                  <td>{row.channel}</td>
                  <td>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
