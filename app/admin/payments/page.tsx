import Link from 'next/link'
import { listPayments } from '@/lib/admin'
import { PaymentExceptionButton } from '@/components/AdminConsole'

export const dynamic = 'force-dynamic'

const STATUSES = ['', 'initiated', 'pending', 'success', 'failed', 'abandoned', 'reversed', 'refunded']

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

/** Module E — Payment administration (spec §11.E). */
export default async function AdminPaymentsPage({
  searchParams
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const { status } = await searchParams
  const filter = status && STATUSES.includes(status) ? status : ''
  const payments = await listPayments(filter)

  return (
    <div className="stack">
      <div>
        <h1>Payments</h1>
        <p className="muted">
          Verified transactions settle automatically. Marking an unverified payment successful records an audited
          exception.
        </p>
      </div>

      <form action="/admin/payments" method="get" className="actions">
        <select name="status" defaultValue={filter} style={{ maxWidth: 220, marginBottom: 0 }}>
          {STATUSES.map((value) => (
            <option key={value || 'all'} value={value}>
              {value || 'All statuses'}
            </option>
          ))}
        </select>
        <button className="btn secondary" type="submit">
          Filter
        </button>
      </form>

      <div className="card">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Business</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Reference</th>
                <th>Exception</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td>{new Date(payment.created_at).toLocaleDateString()}</td>
                  <td>
                    <Link className="text-link" href={`/admin/customers/${payment.organisation_id}`}>
                      {payment.organisation_name}
                    </Link>
                  </td>
                  <td>{payment.plan_name ?? '—'}</td>
                  <td>{money(payment.amount_minor, payment.currency)}</td>
                  <td>{payment.status}</td>
                  <td>
                    <code style={{ fontSize: 12 }}>{payment.provider_reference}</code>
                  </td>
                  <td>{payment.status !== 'success' ? <PaymentExceptionButton paymentId={payment.id} /> : '—'}</td>
                </tr>
              ))}
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted">
                    No payments found.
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
