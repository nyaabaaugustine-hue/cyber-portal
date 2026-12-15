import Link from 'next/link'
import { notFound } from 'next/navigation'
import { query } from '@/lib/db'
import { getOrganisation, listOrganisationNotes } from '@/lib/admin'
import { getPlanEntitlements } from '@/lib/entitlements'
import { getUsageOverview } from '@/lib/usage'
import { CustomerStatusActions, OrganisationNoteForm, PlanChangeForm } from '@/components/AdminConsole'
import { LicenceActions } from '@/components/AdminActions'

export const dynamic = 'force-dynamic'

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

type SubscriptionRow = {
  id: string
  status: string
  billing_interval: string
  current_period_end: string | null
  trial_ends_at: string | null
  amount_minor: number
  discount_minor: number
  plan_code: string
  plan_name: string
  currency: string
}

type LicenceRow = {
  id: string
  key_prefix: string
  status: string
  expires_at: string | null
  max_installations: number
  active_installations: number
}

/** Module B — Customer detail (spec §11.B). */
export default async function AdminCustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const organisation = await getOrganisation(id)
  if (!organisation) notFound()

  const [subscriptions, licences, payments, notes, plans, entitlements] = await Promise.all([
    query<SubscriptionRow>(
      `select s.id, s.status, s.billing_interval, s.current_period_end, s.trial_ends_at,
              s.amount_minor, s.discount_minor, p.code as plan_code, p.name as plan_name, p.currency
         from subscriptions s join plans p on p.id = s.plan_id
        where s.organisation_id = $1 order by s.created_at desc limit 1`,
      [id]
    ),
    query<LicenceRow>(
      `select l.id, l.key_prefix, l.status, l.expires_at, l.max_installations,
              (select count(*)::int from installations i where i.license_id = l.id and i.revoked_at is null) as active_installations
         from licenses l where l.organisation_id = $1 order by l.created_at desc limit 20`,
      [id]
    ),
    query<{ id: string; provider_reference: string; amount_minor: number; currency: string; status: string; created_at: string }>(
      `select id, provider_reference, amount_minor, currency, status, created_at
         from payments where organisation_id = $1 order by created_at desc limit 20`,
      [id]
    ),
    listOrganisationNotes(id),
    query<{ code: string; name: string }>('select code, name from plans where active = true order by sort_order asc'),
    getPlanEntitlements(id)
  ])

  const subscription = subscriptions[0] ?? null
  const usage = await getUsageOverview(id, { planCode: subscription?.plan_code ?? null })

  return (
    <div className="stack">
      <div>
        <Link className="text-link" href="/admin/customers">
          ← All customers
        </Link>
        <h1>{organisation.name}</h1>
        <p className="muted">
          {organisation.industry || 'No industry set'} · {organisation.country || 'No country set'} ·{' '}
          {organisation.billing_email || 'No billing email'}
        </p>
        <div className="actions" style={{ marginTop: 12 }}>
          <span className={organisation.status === 'active' ? 'pill on' : 'pill danger'}>{organisation.status}</span>
          <CustomerStatusActions organisationId={organisation.id} status={organisation.status} />
        </div>
      </div>

      <div className="grid">
        <div className="card">
          <h2>Subscription</h2>
          {subscription ? (
            <>
              <p>
                <strong>{subscription.plan_name}</strong>{' '}
                <span className={subscription.status === 'active' ? 'pill on' : 'pill warn'}>{subscription.status}</span>
              </p>
              <p className="muted">
                {subscription.amount_minor > 0
                  ? `${money(subscription.amount_minor, subscription.currency)} / ${subscription.billing_interval}`
                  : 'Custom pricing'}
              </p>
              {subscription.current_period_end ? (
                <p className="muted">Period ends {new Date(subscription.current_period_end).toLocaleDateString()}</p>
              ) : null}
            </>
          ) : (
            <p className="muted">No subscription.</p>
          )}
          <div style={{ marginTop: 12 }}>
            <PlanChangeForm
              organisationId={organisation.id}
              plans={plans}
              currentCode={subscription?.plan_code ?? null}
            />
          </div>
        </div>

        <div className="card">
          <h2>Usage this month</h2>
          <ul className="plan-limits">
            <li>
              AI runs: <strong>{usage.totals.runs}</strong>
            </li>
            <li>
              Tokens: <strong>{(usage.totals.inputTokens + usage.totals.outputTokens).toLocaleString()}</strong>
            </li>
            <li>
              Estimated cost: <strong>{money(usage.totals.estimatedCostMinor, 'GHS')}</strong>
            </li>
          </ul>
        </div>

        <div className="card">
          <h2>Entitlements</h2>
          <ul className="plan-limits">
            <li>
              AI employees: <strong>{entitlements.limits.maxEmployees === -1 ? 'Unlimited' : entitlements.limits.maxEmployees}</strong>
            </li>
            <li>
              Workspaces: <strong>{entitlements.limits.maxWorkspaces === -1 ? 'Unlimited' : entitlements.limits.maxWorkspaces}</strong>
            </li>
            <li>
              Team members: <strong>{entitlements.limits.maxTeamMembers === -1 ? 'Unlimited' : entitlements.limits.maxTeamMembers}</strong>
            </li>
            <li>
              Channels: <strong>{entitlements.limits.maxChannels === -1 ? 'Unlimited' : entitlements.limits.maxChannels}</strong>
            </li>
          </ul>
        </div>
      </div>

      <div className="card">
        <h2>Licences</h2>
        {licences.length === 0 ? (
          <p className="muted">No licences issued.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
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
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Recent payments</h2>
        {payments.length === 0 ? (
          <p className="muted">No payments recorded.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Reference</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>{new Date(payment.created_at).toLocaleDateString()}</td>
                    <td>{money(payment.amount_minor, payment.currency)}</td>
                    <td>{payment.status}</td>
                    <td>
                      <code style={{ fontSize: 12 }}>{payment.provider_reference}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Internal notes</h2>
        <OrganisationNoteForm organisationId={organisation.id} />
        {notes.length > 0 ? (
          <ul className="stack" style={{ listStyle: 'none', padding: 0, marginTop: 16 }}>
            {notes.map((note) => (
              <li key={note.id}>
                <p style={{ margin: 0 }}>{note.body}</p>
                <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>
                  {note.author_email ?? 'unknown'} · {new Date(note.created_at).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
