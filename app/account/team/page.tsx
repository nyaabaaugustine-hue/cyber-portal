import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { canAddTeamMember } from '@/lib/entitlements'

export const dynamic = 'force-dynamic'

export default async function TeamPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgId = membership.organisation_id
  const [capability, members] = await Promise.all([
    canAddTeamMember(orgId),
    query<{ name: string; email: string; role: string; created_at: string }>(
      `select u.name, u.email, m.role, m.created_at
         from memberships m join users u on u.id = m.user_id
        where m.organisation_id = $1
        order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.created_at asc`,
      [orgId]
    )
  ])

  return (
    <div className="stack">
      <div>
        <h1>Team Members</h1>
        <p className="muted">
          {members.length} member{members.length === 1 ? '' : 's'} ·{' '}
          {capability.unlimited
            ? 'unlimited seats on your plan'
            : capability.limit !== null
              ? `${capability.limit} seats included`
              : 'seats included in your plan'}
        </p>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Joined</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.email}>
                <td>{member.name || '—'}</td>
                <td>{member.email}</td>
                <td>
                  <span className={member.role === 'owner' ? 'pill on' : 'pill'}>{member.role}</span>
                </td>
                <td>{new Date(member.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Roles</h2>
        <p className="muted" style={{ margin: 0 }}>
          Owner and Admin manage the business and billing. Manager supervises work. Member and Employee
          carry out tasks. Viewer has read-only access. Seat limits are enforced when inviting new members.
        </p>
        <p style={{ marginTop: 12 }}>
          <Link className="text-link" href="/account/subscription">
            Add more seats
          </Link>
        </p>
      </div>
    </div>
  )
}
