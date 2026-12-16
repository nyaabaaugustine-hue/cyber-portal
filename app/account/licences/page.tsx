import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { InstallationDeactivate, LicenceResetRequest, CopyKey } from '@/components/PortalActions'
import { decryptSecret } from '@/lib/crypto'

export const dynamic = 'force-dynamic'

export default async function LicencesPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const orgId = membership.organisation_id
  const licences = await query<{
    id: string
    key_prefix: string
    key_encrypted: string | null
    status: string
    issued_at: string
    expires_at: string | null
    max_installations: number
    last_validation_at: string | null
    revoked_at: string | null
  }>(
    `select id, key_prefix, key_encrypted, status, issued_at, expires_at, max_installations, last_validation_at, revoked_at
       from licenses where organisation_id = $1
      order by created_at desc limit 1`,
    [orgId]
  )
  const licence = licences[0] ?? null

  const installs = licence
    ? await query<{
        installation_id: string
        label: string
        activated_at: string
        last_seen_at: string
        revoked_at: string | null
      }>(
        `select installation_id, label, activated_at, last_seen_at, revoked_at
           from installations where license_id = $1 order by activated_at desc`,
        [licence.id]
      )
    : []

  const activeInstalls = installs.filter((install) => !install.revoked_at)
  const canManage = membership.role === 'owner' || membership.role === 'admin'
  const fullKey = canManage && licence?.key_encrypted ? decryptSecret(licence.key_encrypted) : null

  return (
    <div className="stack">
      <div>
        <h1>Licences</h1>
        <p className="muted">Activation status and installations for your Cyber AI desktop app.</p>
      </div>

      {!licence ? (
        <div className="card">
          <p className="muted">No licence yet. Subscribe to a plan and your key appears here after a verified payment.</p>
          <p style={{ marginTop: 12 }}>
            <Link className="btn" href="/account">
              Choose a plan
            </Link>
          </p>
        </div>
      ) : (
        <>
          {fullKey ? (
            <div className="card licence-key-card">
              <p className="eyebrow">Licence key</p>
              <code className="licence-key">{fullKey}</code>
              <div style={{ marginTop: 12 }}>
                <CopyKey value={fullKey} />
              </div>
              <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>
                Enter this key in the Cyber AI desktop app to activate it.
              </p>
            </div>
          ) : null}
          <div className="stat-grid">
            <div className="stat">
              <p className="stat-label">Activation status</p>
              <p className="stat-value">
                <span className={licence.status === 'active' ? 'pill on' : 'pill'}>{licence.status}</span>
              </p>
            </div>
            <div className="stat">
              <p className="stat-label">Licence ID</p>
              <p className="stat-value" style={{ fontSize: 18 }}>
                <code>{`${licence.key_prefix}••••••••`}</code>
              </p>
              <p className="stat-note">{canManage ? 'Shown above' : 'Ask an owner or admin for the full key'}</p>
            </div>
            <div className="stat">
              <p className="stat-label">Expiration</p>
              <p className="stat-value">
                {licence.expires_at ? new Date(licence.expires_at).toLocaleDateString() : '—'}
              </p>
            </div>
            <div className="stat">
              <p className="stat-label">Activations</p>
              <p className="stat-value">
                {activeInstalls.length}
                <span className="muted" style={{ fontSize: 16 }}> / {licence.max_installations}</span>
              </p>
              <p className="stat-note">
                {Math.max(0, licence.max_installations - activeInstalls.length)} installation(s) available
              </p>
            </div>
          </div>

          <div className="card">
            <h2>Installations</h2>
            {installs.length === 0 ? (
              <p className="muted">No devices have been activated yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Installation</th>
                    <th>Label</th>
                    <th>Activated</th>
                    <th>Last seen</th>
                    <th>Status</th>
                    {canManage ? <th /> : null}
                  </tr>
                </thead>
                <tbody>
                  {installs.map((install) => (
                    <tr key={install.installation_id}>
                      <td>
                        <code style={{ fontSize: 12 }}>{install.installation_id.slice(0, 12)}</code>
                      </td>
                      <td>{install.label || '—'}</td>
                      <td>{new Date(install.activated_at).toLocaleDateString()}</td>
                      <td>{new Date(install.last_seen_at).toLocaleString()}</td>
                      <td>
                        <span className={install.revoked_at ? 'pill' : 'pill on'}>
                          {install.revoked_at ? 'Revoked' : 'Active'}
                        </span>
                      </td>
                      {canManage ? (
                        <td>
                          {install.revoked_at ? null : (
                            <InstallationDeactivate installationId={install.installation_id} />
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>
              Deactivating a device frees its seat so you can activate Cyber AI elsewhere.
            </p>
          </div>

          {canManage ? (
            <div className="card">
              <h2>Activation reset</h2>
              <p className="muted">
                Lost access to an old device and cannot deactivate it? Request a reset and our team will
                clear stale activations on your licence.
              </p>
              <LicenceResetRequest licenceId={licence.id} />
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
