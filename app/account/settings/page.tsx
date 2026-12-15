import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { OrganisationSettingsForm } from '@/components/PortalActions'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgs = await query<{
    name: string
    billing_email: string
    industry: string
    country: string
    status: string
    created_at: string
  }>(
    `select name, billing_email, industry, country, status, created_at
       from organisations where id = $1`,
    [membership.organisation_id]
  )
  const org = orgs[0] ?? null
  const canManage = membership.role === 'owner' || membership.role === 'admin'

  return (
    <div className="stack">
      <div>
        <h1>Settings</h1>
        <p className="muted">Business details and your account.</p>
      </div>

      <div className="card">
        <h2>Business details</h2>
        {!org ? (
          <p className="muted">No organisation linked to your account.</p>
        ) : canManage ? (
          <OrganisationSettingsForm
            name={org.name}
            billingEmail={org.billing_email}
            industry={org.industry}
            country={org.country}
          />
        ) : (
          <>
            <p>
              <strong>{org.name}</strong>
            </p>
            <p className="muted">Billing email: {org.billing_email || '—'}</p>
            <p className="muted">Industry: {org.industry || '—'}</p>
            <p className="muted">Country: {org.country || '—'}</p>
            <p className="muted">Only owners and admins can edit these details.</p>
          </>
        )}
      </div>

      <div className="card">
        <h2>Your account</h2>
        <p>
          <strong>{user.name || '—'}</strong>
        </p>
        <p className="muted">{user.email}</p>
        <p className="muted">Role: {membership.role}</p>
        {org ? (
          <p className="muted">
            Business status: <span className="pill">{org.status}</span>
          </p>
        ) : null}
      </div>
    </div>
  )
}
