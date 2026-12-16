'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

async function postAction(payload: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/admin/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
  if (!res.ok || json.ok === false) return { ok: false, error: json.error ?? 'Action failed' }
  return { ok: true }
}

/** Generic audited admin action button. */
export function AdminActionButton({
  label,
  payload,
  confirmText
}: {
  label: string
  payload: Record<string, unknown>
  confirmText?: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true)
    setError('')
    const result = await postAction(payload)
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    router.refresh()
  }

  return (
    <span>
      <button type="button" className="btn secondary" disabled={busy} onClick={run} style={{ marginRight: 6 }}>
        {busy ? 'Working...' : label}
      </button>
      {error ? <span className="error">{error}</span> : null}
    </span>
  )
}

/** Suspend / reactivate / close a customer account (spec §11.B). */
export function CustomerStatusActions({
  organisationId,
  status
}: {
  organisationId: string
  status: string
}) {
  return (
    <div>
      {status === 'active' ? (
        <AdminActionButton
          label="Suspend"
          confirmText="Suspend this customer account?"
          payload={{ action: 'setOrganisationStatus', organisationId, status: 'suspended' }}
        />
      ) : (
        <AdminActionButton
          label="Reactivate"
          payload={{ action: 'setOrganisationStatus', organisationId, status: 'active' }}
        />
      )}
      {status !== 'closed' ? (
        <AdminActionButton
          label="Close"
          confirmText="Close this customer account?"
          payload={{ action: 'setOrganisationStatus', organisationId, status: 'closed' }}
        />
      ) : null}
    </div>
  )
}

/** Change a customer's active subscription plan (spec §11.B). */
export function PlanChangeForm({
  organisationId,
  plans,
  currentCode
}: {
  organisationId: string
  plans: Array<{ code: string; name: string }>
  currentCode: string | null
}) {
  const router = useRouter()
  const [planCode, setPlanCode] = useState(plans[0]?.code ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    const result = await postAction({ action: 'changeSubscriptionPlan', organisationId, planCode })
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    setMessage('Plan changed.')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="admin-form">
      <label>New plan</label>
      <select value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
        {plans.map((plan) => (
          <option key={plan.code} value={plan.code}>
            {plan.name}
            {plan.code === currentCode ? ' (current)' : ''}
          </option>
        ))}
      </select>
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="ok">{message}</p> : null}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Applying...' : 'Apply plan change'}
      </button>
    </form>
  )
}

/** Internal note about a customer (spec §11.B). */
export function OrganisationNoteForm({ organisationId }: { organisationId: string }) {
  const router = useRouter()
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const result = await postAction({ action: 'addOrganisationNote', organisationId, body })
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    setBody('')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="admin-form">
      <label>Add internal note</label>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        required
        rows={3}
        maxLength={4000}
        style={{
          width: '100%',
          padding: '12px 14px',
          borderRadius: 6,
          border: '1px solid var(--border)',
          background: 'var(--bg)',
          color: 'var(--fg)',
          marginBottom: 16,
          fontFamily: 'inherit',
          fontSize: 14
        }}
      />
      {error ? <p className="error">{error}</p> : null}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Saving...' : 'Add note'}
      </button>
    </form>
  )
}

/** Edit a plan's prices. Price changes create an immutable version snapshot (spec §11.C). */
export function PlanPricingForm({
  planId,
  monthlyPriceMinor,
  annualPriceMinor
}: {
  planId: string
  monthlyPriceMinor: number
  annualPriceMinor: number
}) {
  const router = useRouter()
  const [monthly, setMonthly] = useState((monthlyPriceMinor / 100).toFixed(2))
  const [annual, setAnnual] = useState((annualPriceMinor / 100).toFixed(2))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    const result = await postAction({
      action: 'savePlanPricing',
      planId,
      monthlyPriceMinor: Math.round(Number(monthly) * 100),
      annualPriceMinor: Math.round(Number(annual) * 100)
    })
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    setMessage('Pricing saved. Existing invoices are unaffected.')
    router.refresh()
  }

  return (
    <form onSubmit={submit}>
      <div className="admin-form-row">
        <div>
          <label>Monthly (GH₵)</label>
          <input type="number" min="0" step="0.01" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
        </div>
        <div>
          <label>Annual (GH₵)</label>
          <input type="number" min="0" step="0.01" value={annual} onChange={(e) => setAnnual(e.target.value)} />
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="ok">{message}</p> : null}
      <button className="btn secondary" type="submit" disabled={busy}>
        {busy ? 'Saving...' : 'Save pricing'}
      </button>
    </form>
  )
}

type EntitlementDraft = { feature_key: string; enabled: boolean; limit_value: number | null }

/** Edit a plan's feature entitlements (spec §11.C). -1 = unlimited, blank = unset. */
export function PlanEntitlementsForm({
  planId,
  entitlements
}: {
  planId: string
  entitlements: EntitlementDraft[]
}) {
  const router = useRouter()
  const [draft, setDraft] = useState<EntitlementDraft[]>(entitlements)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function toggle(key: string) {
    setDraft((prev) => prev.map((e) => (e.feature_key === key ? { ...e, enabled: !e.enabled } : e)))
  }
  function setLimit(key: string, value: string) {
    const trimmed = value.trim()
    const limit = trimmed === '' ? null : Math.round(Number(trimmed))
    setDraft((prev) =>
      prev.map((e) => (e.feature_key === key ? { ...e, limit_value: Number.isFinite(limit as number) ? limit : null } : e))
    )
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    const result = await postAction({ action: 'savePlanEntitlements', planId, entitlements: draft })
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    setMessage('Entitlements saved.')
    router.refresh()
  }

  return (
    <form onSubmit={submit}>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Feature</th>
              <th>Enabled</th>
              <th>Limit (-1 = unlimited)</th>
            </tr>
          </thead>
          <tbody>
            {draft.map((entitlement) => (
              <tr key={entitlement.feature_key}>
                <td>
                  <code style={{ fontSize: 12 }}>{entitlement.feature_key}</code>
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={entitlement.enabled}
                    onChange={() => toggle(entitlement.feature_key)}
                    style={{ width: 18, height: 18, margin: 0, padding: 0 }}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    value={entitlement.limit_value ?? ''}
                    onChange={(e) => setLimit(entitlement.feature_key, e.target.value)}
                    style={{ width: 120, margin: 0 }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="ok">{message}</p> : null}
      <button className="btn" type="submit" disabled={busy} style={{ marginTop: 16 }}>
        {busy ? 'Saving...' : 'Save entitlements'}
      </button>
    </form>
  )
}

/** Create or update a promotion coupon (spec §11.F). */
export function CouponForm() {
  const router = useRouter()
  const [form, setForm] = useState({
    code: '',
    description: '',
    discountType: 'percent',
    discountValue: '10',
    maxRedemptions: '',
    maxPerOrganisation: '1'
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function set(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    const result = await postAction({
      action: 'saveCoupon',
      coupon: {
        code: form.code,
        description: form.description,
        discountType: form.discountType,
        discountValue: Math.round(Number(form.discountValue || 0)),
        maxRedemptions: form.maxRedemptions.trim() === '' ? null : Math.round(Number(form.maxRedemptions)),
        maxPerOrganisation: Math.round(Number(form.maxPerOrganisation || 1)),
        active: true
      }
    })
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    setMessage(`Coupon ${form.code.toUpperCase()} saved.`)
    setForm({ ...form, code: '', description: '' })
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="admin-form">
      <div className="admin-form-row">
        <div>
          <label>Code</label>
          <input value={form.code} onChange={(e) => set('code', e.target.value)} required maxLength={40} />
        </div>
        <div>
          <label>Type</label>
          <select value={form.discountType} onChange={(e) => set('discountType', e.target.value)}>
            <option value="percent">Percent off</option>
            <option value="fixed">Fixed amount (pesewas)</option>
          </select>
        </div>
      </div>
      <label>Description</label>
      <input value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={240} />
      <div className="admin-form-row">
        <div>
          <label>Discount value {form.discountType === 'percent' ? '(%)' : '(pesewas)'}</label>
          <input
            type="number"
            min="0"
            value={form.discountValue}
            onChange={(e) => set('discountValue', e.target.value)}
          />
        </div>
        <div>
          <label>Max redemptions (blank = unlimited)</label>
          <input
            type="number"
            min="0"
            value={form.maxRedemptions}
            onChange={(e) => set('maxRedemptions', e.target.value)}
          />
        </div>
      </div>
      <label>Max per organisation</label>
      <input
        type="number"
        min="1"
        value={form.maxPerOrganisation}
        onChange={(e) => set('maxPerOrganisation', e.target.value)}
      />
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="ok">{message}</p> : null}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Saving...' : 'Save coupon'}
      </button>
    </form>
  )
}

/** Toggle a coupon on or off. */
export function CouponToggle({ couponId, active }: { couponId: string; active: boolean }) {
  return (
    <AdminActionButton
      label={active ? 'Disable' : 'Enable'}
      payload={{ action: 'setCouponActive', couponId, active: !active }}
    />
  )
}

/** Edit a JSON system setting (spec §11.H). Protected + audited. */
export function SettingForm({ settingKey, initialValue }: { settingKey: string; initialValue: unknown }) {
  const router = useRouter()
  const [text, setText] = useState(JSON.stringify(initialValue, null, 2))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      setError('Invalid JSON')
      setBusy(false)
      return
    }
    const result = await postAction({ action: 'saveSetting', key: settingKey, value })
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    setMessage('Saved.')
    router.refresh()
  }

  return (
    <form onSubmit={submit}>
      <label>
        <code style={{ fontSize: 12 }}>{settingKey}</code>
      </label>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        spellCheck={false}
        style={{
          width: '100%',
          padding: '12px 14px',
          borderRadius: 6,
          border: '1px solid var(--border)',
          background: 'var(--bg)',
          color: 'var(--fg)',
          marginBottom: 12,
          fontFamily: 'monospace',
          fontSize: 13
        }}
      />
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="ok">{message}</p> : null}
      <button className="btn secondary" type="submit" disabled={busy}>
        {busy ? 'Saving...' : 'Save'}
      </button>
    </form>
  )
}

/** Audited manual exceptional payment confirmation (spec §11.E). */
export function PaymentExceptionButton({ paymentId }: { paymentId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run() {
    const reason = window.prompt(
      'This marks an unverified payment as successful through an audited exception. Enter a reason:'
    )
    if (!reason || reason.trim().length < 5) return
    setBusy(true)
    setError('')
    const result = await postAction({ action: 'markPaymentExceptional', paymentId, reason: reason.trim() })
    setBusy(false)
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    router.refresh()
  }

  return (
    <span>
      <button type="button" className="btn secondary" disabled={busy} onClick={run}>
        {busy ? 'Working...' : 'Mark successful (exception)'}
      </button>
      {error ? <span className="error">{error}</span> : null}
    </span>
  )
}

/** Generate a new licence key manually (admin). Shows the plain key once. */
export function GenerateKeyForm({ organisations, plans }: { organisations: Array<{ id: string; name: string }>; plans: Array<{ code: string; name: string }> }) {
  const router = useRouter()
  const [organisationId, setOrganisationId] = useState(organisations[0]?.id ?? '')
  const [newOrgName, setNewOrgName] = useState('')
  const [newOrgEmail, setNewOrgEmail] = useState('')
  const [useNewOrg, setUseNewOrg] = useState(organisations.length === 0)
  const [planCode, setPlanCode] = useState(plans[0]?.code ?? '')
  const [interval, setInterval] = useState('monthly')
  const [validityDays, setValidityDays] = useState('365')
  const [maxInstallations, setMaxInstallations] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [generatedKey, setGeneratedKey] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setGeneratedKey('')
    const payload: Record<string, unknown> = {
      action: 'generateLicenceKey',
      planCode,
      interval,
      validityDays: Math.round(Number(validityDays || 365))
    }
    if (maxInstallations.trim()) payload.maxInstallations = Math.round(Number(maxInstallations))
    if (useNewOrg) {
      payload.organisationName = newOrgName.trim()
      payload.billingEmail = newOrgEmail.trim()
    } else {
      payload.organisationId = organisationId
    }
    const res = await fetch('/api/admin/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    const json = (await res.json().catch(() => ({}))) as { key?: string; error?: string; ok?: boolean }
    setBusy(false)
    if (!res.ok || !json.key) {
      setError(json.error ?? 'Failed to generate key')
      return
    }
    setGeneratedKey(json.key)
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="admin-form">
      <div className="admin-form-row">
        <div>
          <label>Organisation</label>
          <select value={useNewOrg ? '__new__' : organisationId} onChange={(e) => {
            if (e.target.value === '__new__') setUseNewOrg(true)
            else { setUseNewOrg(false); setOrganisationId(e.target.value) }
          }}>
            {organisations.map((org) => (
              <option key={org.id} value={org.id}>{org.name}</option>
            ))}
            <option value="__new__">+ Create new organisation</option>
          </select>
        </div>
        <div>
          <label>Plan</label>
          <select value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
            {plans.map((plan) => (
              <option key={plan.code} value={plan.code}>{plan.name}</option>
            ))}
          </select>
        </div>
      </div>
      {useNewOrg ? (
        <div className="admin-form-row">
          <div>
            <label>New organisation name</label>
            <input value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} required />
          </div>
          <div>
            <label>Billing email</label>
            <input type="email" value={newOrgEmail} onChange={(e) => setNewOrgEmail(e.target.value)} />
          </div>
        </div>
      ) : null}
      <div className="admin-form-row">
        <div>
          <label>Interval</label>
          <select value={interval} onChange={(e) => setInterval(e.target.value)}>
            <option value="monthly">Monthly</option>
            <option value="annual">Annual</option>
          </select>
        </div>
        <div>
          <label>Validity (days)</label>
          <input type="number" min="1" value={validityDays} onChange={(e) => setValidityDays(e.target.value)} />
        </div>
      </div>
      <div>
        <label>Max installations (blank = plan default)</label>
        <input type="number" min="1" value={maxInstallations} onChange={(e) => setMaxInstallations(e.target.value)} />
      </div>
      {error ? <p className="error">{error}</p> : null}
      {generatedKey ? (
        <div className="card" style={{ marginTop: 12 }}>
          <p className="muted" style={{ margin: 0 }}>Generated key (copy now — it will not be shown again):</p>
          <code style={{ display: 'block', marginTop: 8, fontSize: 16, wordBreak: 'break-all' }}>{generatedKey}</code>
        </div>
      ) : null}
      <button className="btn" type="submit" disabled={busy} style={{ marginTop: 12 }}>
        {busy ? 'Generating...' : 'Generate licence key'}
      </button>
    </form>
  )
}

/** Promote or demote a portal user. Buttons depend on the target's type and the actor's role. */
export function UserRoleForm({
  userId,
  role,
  actorRole,
  isSelf
}: {
  userId: string
  role: string
  actorRole: string
  isSelf: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const actorIsSuper = actorRole === 'super_admin'

  if (isSelf) return <span className="muted" style={{ fontSize: 12 }}>You</span>

  type Choice = { label: string; next: string; confirm?: string }
  const choices: Choice[] = []
  if (role === 'user') {
    choices.push({ label: 'Promote to admin', next: 'admin' })
    if (actorIsSuper) choices.push({ label: 'Make super admin', next: 'super_admin' })
  } else if (role === 'admin') {
    if (actorIsSuper) {
      choices.push({ label: 'Make super admin', next: 'super_admin' })
      choices.push({ label: 'Demote to user', next: 'user', confirm: 'Remove admin access from this user?' })
    }
  } else if (role === 'super_admin') {
    if (actorIsSuper) {
      choices.push({ label: 'Demote to admin', next: 'admin', confirm: 'Change this user from super admin to admin?' })
      choices.push({ label: 'Demote to user', next: 'user', confirm: 'Remove all admin access from this user?' })
    }
  }

  if (choices.length === 0) {
    return <span className="muted" style={{ fontSize: 12 }}>Only a super admin can change this user.</span>
  }

  async function change(choice: Choice) {
    if (choice.confirm && !window.confirm(choice.confirm)) return
    setBusy(choice.next)
    setError('')
    const result = await postAction({ action: 'setUserRole', userId, role: choice.next })
    setBusy('')
    if (!result.ok) {
      setError(result.error ?? 'Failed')
      return
    }
    router.refresh()
  }

  return (
    <span className="actions" style={{ marginBottom: 0 }}>
      {choices.map((choice) => (
        <button
          key={choice.next}
          type="button"
          className="btn secondary"
          disabled={busy !== ''}
          onClick={() => change(choice)}
        >
          {busy === choice.next ? 'Saving...' : choice.label}
        </button>
      ))}
      {error ? <span className="error">{error}</span> : null}
    </span>
  )
}
