import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { PrintButton } from '@/components/PortalActions'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')

  const { id } = await params
  if (!UUID_RE.test(id)) notFound()

  const rows = await query<{
    number: string
    amount_minor: number
    currency: string
    issued_at: string
    provider_reference: string | null
    method: string | null
    payment_status: string | null
    organisation_name: string
    billing_email: string
  }>(
    `select r.number, r.amount_minor, r.currency, r.issued_at,
            pay.provider_reference, pay.method, pay.status as payment_status,
            o.name as organisation_name, o.billing_email
       from receipts r
       left join payments pay on pay.id = r.payment_id
       join organisations o on o.id = r.organisation_id
      where r.id = $1 and r.organisation_id = $2`,
    [id, membership.organisation_id]
  )
  const receipt = rows[0]
  if (!receipt) notFound()

  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <div>
        <Link className="text-link" href="/account/billing">
          Back to billing
        </Link>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1 style={{ margin: 0 }}>Receipt</h1>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {receipt.number}
            </p>
          </div>
          <PrintButton />
        </div>

        <table style={{ marginTop: 24 }}>
          <tbody>
            <tr>
              <th>Business</th>
              <td>{receipt.organisation_name}</td>
            </tr>
            {receipt.billing_email ? (
              <tr>
                <th>Billing email</th>
                <td>{receipt.billing_email}</td>
              </tr>
            ) : null}
            <tr>
              <th>Date</th>
              <td>{new Date(receipt.issued_at).toLocaleString()}</td>
            </tr>
            <tr>
              <th>Reference</th>
              <td>
                <code style={{ fontSize: 12 }}>{receipt.provider_reference ?? '—'}</code>
              </td>
            </tr>
            <tr>
              <th>Method</th>
              <td>{receipt.method || '—'}</td>
            </tr>
            <tr>
              <th>Status</th>
              <td>{receipt.payment_status ?? '—'}</td>
            </tr>
            <tr>
              <th>Amount paid</th>
              <td>
                <strong>{money(receipt.amount_minor, receipt.currency)}</strong>
              </td>
            </tr>
          </tbody>
        </table>

        <p className="muted" style={{ marginTop: 20, fontSize: 13 }}>
          This receipt confirms payment received for your Cyber AI subscription.
        </p>
      </div>
    </div>
  )
}
