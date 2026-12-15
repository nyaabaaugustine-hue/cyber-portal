import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { canCreateWorkspace } from '@/lib/entitlements'
import { WorkspaceCreate } from '@/components/PortalActions'

export const dynamic = 'force-dynamic'

export default async function WorkspacesPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgId = membership.organisation_id
  const [capability, workspaces] = await Promise.all([
    canCreateWorkspace(orgId),
    query<{ id: string; name: string; slug: string; created_at: string }>(
      `select id, name, slug, created_at from workspaces
        where organisation_id = $1 order by created_at asc`,
      [orgId]
    )
  ])
  const canManage = membership.role === 'owner' || membership.role === 'admin'

  return (
    <div className="stack">
      <div>
        <h1>Workspaces</h1>
        <p className="muted">
          {workspaces.length} workspace{workspaces.length === 1 ? '' : 's'} ·{' '}
          {capability.unlimited
            ? 'unlimited on your plan'
            : capability.limit !== null
              ? `${capability.limit} included`
              : 'included in your plan'}
        </p>
      </div>

      <div className="card">
        {workspaces.length === 0 ? (
          <p className="muted">No workspaces yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Slug</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {workspaces.map((workspace) => (
                <tr key={workspace.id}>
                  <td>{workspace.name}</td>
                  <td>
                    <code style={{ fontSize: 12 }}>{workspace.slug}</code>
                  </td>
                  <td>{new Date(workspace.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {capability.allowed ? (
          canManage ? <WorkspaceCreate /> : <p className="muted">Only owners and admins can add workspaces.</p>
        ) : (
          <p className="muted" style={{ marginTop: 12 }}>
            You have reached your plan&apos;s workspace limit.{' '}
            <Link className="text-link" href="/account/subscription">
              Upgrade to add more
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}
