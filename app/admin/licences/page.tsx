import Link from 'next/link'
import { listLicences } from '@/lib/admin'
import { LicenceActions } from '@/components/AdminActions'

export const dynamic = 'force-dynamic'

/** Module D — Licence administration (spec §11.D). */
export default async function AdminLicencesPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const { q } = await searchParams
  const licences = await listLicences(q)

  return (
    <div className="stack">
      <div>
        <h1>Licences</h1>
        <p className="muted">{licences.length} licences. Activate, extend, suspend or revoke, and reset installations.</p>
      </div>

      <form action="/admin/licences" method="get" className="actions">
        <input
          name="q"
          defaultValue={q ?? ''}
          placeholder="Search by business or key prefix"
          style={{ maxWidth: 320, marginBottom: 0 }}
        />
        <button className="btn secondary" type="submit">
          Search
        </button>
        {q ? (
          <Link className="text-link" href="/admin/licences">
            Clear
          </Link>
        ) : null}
      </form>

      <div className="card">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Business</th>
                <th>Key prefix</th>
                <th>Status</th>
                <th>Expires</th>
                <th>Installs</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {licences.map((licence) => (
                <tr key={licence.id}>
                  <td>
                    <Link className="text-link" href={`/admin/customers/${licence.organisation_id}`}>
                      {licence.organisation_name}
                    </Link>
                  </td>
                  <td>
                    <code>{licence.key_prefix}</code>
                  </td>
                  <td>{licence.status}</td>
                  <td>{licence.expires_at ? new Date(licence.expires_at).toLocaleDateString() : '—'}</td>
                  <td>
                    {licence.active_installations}/{licence.max_installations}
                  </td>
                  <td>
                    <LicenceActions licenceId={licence.id} />
                  </td>
                </tr>
              ))}
              {licences.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No licences match this search.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
