import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { AccountNav } from '@/components/AccountNav'
import { LogoutButton } from '@/components/AccountActions'

export const dynamic = 'force-dynamic'

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)

  return (
    <div className="account-shell">
      <aside className="account-side">
        <div className="card">
          <strong>{membership?.organisation_name || user.name || 'Your account'}</strong>
          <p className="muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
            {user.email}
          </p>
          {membership ? (
            <p className="muted" style={{ fontSize: 13, margin: '2px 0 0' }}>
              Role: {membership.role}
            </p>
          ) : null}
          <div style={{ marginTop: 14 }}>
            <LogoutButton />
          </div>
        </div>
        <AccountNav isAdmin={user.is_admin} />
      </aside>
      <div className="account-content">{children}</div>
    </div>
  )
}
