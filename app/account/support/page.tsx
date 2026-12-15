import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { SupportRequestForm } from '@/components/PortalActions'

export const dynamic = 'force-dynamic'

export default async function AccountSupportPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const requests = await query<{
    id: string
    subject: string
    status: string
    created_at: string
  }>(
    `select id, subject, status, created_at
       from support_requests
      where organisation_id = $1
      order by created_at desc limit 20`,
    [membership.organisation_id]
  )

  return (
    <div className="stack">
      <div>
        <h1>Support</h1>
        <p className="muted">
          Send us a request and we will follow up by email. You can also email{' '}
          <a className="text-link" href="mailto:nyaaba@tgnesolutions.com">
            nyaaba@tgnesolutions.com
          </a>
          .
        </p>
      </div>

      <div className="card">
        <h2>New request</h2>
        <SupportRequestForm />
        <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>
          Please do not include your full licence key or password in a request.
        </p>
      </div>

      <div className="card">
        <h2>Your requests</h2>
        {requests.length === 0 ? (
          <p className="muted">No requests yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Subject</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id}>
                  <td>{new Date(request.created_at).toLocaleString()}</td>
                  <td>{request.subject}</td>
                  <td>{request.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
