import { getCurrentUser } from '@/lib/auth'
import { listPlatformUsers } from '@/lib/admin'
import { UserRoleForm } from '@/components/AdminConsole'

export const dynamic = 'force-dynamic'

/** Module — platform users and roles (admin access control). */
export default async function AdminUsersPage() {
  const [me, users] = await Promise.all([getCurrentUser(), listPlatformUsers()])

  return (
    <div className="stack">
      <div>
        <h1>Users &amp; Roles</h1>
        <p className="muted">
          {users.length} portal users. Promote a user to admin to give them access to this dashboard.
        </p>
      </div>

      <div className="card">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Last sign-in</th>
                <th>Change role</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>{user.name || '—'}</td>
                  <td className="muted">{user.email}</td>
                  <td>
                    <span className={user.platform_role === 'user' ? 'pill' : 'pill on'}>{user.platform_role}</span>
                  </td>
                  <td className="muted">
                    {user.last_login_at ? new Date(user.last_login_at).toLocaleDateString() : '—'}
                  </td>
                  <td>
                    <UserRoleForm
                      userId={user.id}
                      role={user.platform_role}
                      actorRole={me?.platform_role ?? 'admin'}
                      isSelf={me?.id === user.id}
                    />
                  </td>
                </tr>
              ))}
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    No users found.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h2>Command line</h2>
        <p className="muted">
          You can also promote or demote a user from the portal folder:
        </p>
        <p>
          <code>node scripts/set-admin.mjs user@example.com super_admin</code>
        </p>
      </div>
    </div>
  )
}
