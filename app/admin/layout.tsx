import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { AdminNav } from '@/components/AdminNav'
import { LogoutButton } from '@/components/AccountActions'

export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  if (!user.is_admin) {
    return (
      <div className="account-content">
        <div className="card">
          <h1>Super Admin</h1>
          <p className="muted">You do not have admin access.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="account-shell">
      <aside className="account-side">
        <div className="card">
          <strong>Super Admin</strong>
          <p className="muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
            {user.email}
          </p>
          <div style={{ marginTop: 14 }}>
            <LogoutButton />
          </div>
        </div>
        <AdminNav />
      </aside>
      <div className="account-content">{children}</div>
    </div>
  )
}
