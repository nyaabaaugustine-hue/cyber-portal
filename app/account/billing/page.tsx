import Link from 'next/link'
import { redirect } from 'next/navigation'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { VerifyPayment } from '@/components/AccountActions'

export const dynamic = 'force-dynamic'

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

function refundLabel(refundedMinor: number, status: string): string {
  if (refundedMinor > 0) return 'Refunded'
  if (status === 'refunded') return 'Refunded'
  if (status === 'reversed') return 'Reversed'
  return '—'
}

export default async function BillingPage({
  searchParams
}: {
  searchParams: Promise<{ reference?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/account')
  const { reference } = await searchParams

  const orgId = membership.organisation_id
  const [payments, receipts] = await Promise.all([
    query<{
      id: string
      provider_reference: string
      amount_minor: number
      currency: string
      status: string
      method: string
      channel: string
      refunded_amount_minor: number
      paid_at: string | null
      created_at: string
      plan_name: string | null
    }>(
      `select pay.id, pay.provider_reference, pay.amount_minor, pay.currency, pay.status,
              pay.method, pay.channel, pay.refunded_amount_minor, pay.paid_at, pay.created_at,
              p.name as plan_name
         from payments pay left join plans p on p.id = pay.plan_id
        where pay.organisation_id = $1
        order by pay.created_at desc
        limit 50`,
      [orgId]
    ),
    query<{ id: string; payment_id: string | null; number: string }>(
      `select id, payment_id, number from receipts where organisation_id = $1`,
      [orgId]
    )
  ])

  const receiptByPayment = new Map(
    receipts.filter((receipt) => receipt.payment_id).map((receipt) => [receipt.payment_id as string, receipt])
  )

  return (
    <div className="stack">
      <div>
        <h1>Billing</h1>
        <p className="muted">{membership.organisation_name}</p>
      </div>

      {reference ? <VerifyPayment reference={reference} /> : null}

      <div className="card">
        {payments.length === 0 ? (
          <p className="muted">No payments yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Plan</th>
                <th>Reference</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Status</th>
                <th>Refund</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => {
                const receipt = receiptByPayment.get(payment.id)
                return (
                  <tr key={payment.id}>
                    <td>{new Date(payment.paid_at ?? payment.created_at).toLocaleDateString()}</td>
                    <td>{payment.plan_name ?? '—'}</td>
                    <td>
                      <code style={{ fontSize: 12 }}>{payment.provider_reference}</code>
                    </td>
                    <td>{money(payment.amount_minor, payment.currency)}</td>
                    <td>{payment.method || payment.channel || '—'}</td>
                    <td>{payment.status}</td>
                    <td>
                      {refundLabel(payment.refunded_amount_minor, payment.status)}
                      {payment.refunded_amount_minor > 0
                        ? ` (${money(payment.refunded_amount_minor, payment.currency)})`
                        : ''}
                    </td>
                    <td>
                      {receipt ? (
                        <Link className="text-link" href={`/account/billing/receipt/${receipt.id}`}>
                          {receipt.number}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          Need a refund or an invoice with your business details?{' '}
          <Link className="text-link" href="/account/support">
            Contact support
          </Link>
          .
        </p>
      </div>
    </div>
  )
}
