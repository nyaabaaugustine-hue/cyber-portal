'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/** Activates or deactivates one AI employee. Quota is enforced server-side. */
export function EmployeeToggle({ code, active }: { code: string; active: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggle() {
    setBusy(true)
    setError('')
    const res = await fetch('/api/customer/employees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, active: !active })
    })
    const json = (await res.json()) as { ok?: boolean; error?: string; reason?: string }
    if (!res.ok || !json.ok) {
      setError(json.reason ?? json.error ?? 'Could not update employee')
      setBusy(false)
      return
    }
    router.refresh()
    setBusy(false)
  }

  return (
    <div>
      <button type="button" className="btn secondary" onClick={toggle} disabled={busy}>
        {busy ? 'Working...' : active ? 'Deactivate' : 'Activate'}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </div>
  )
}

/** Creates a business workspace. Quota is enforced server-side. */
export function WorkspaceCreate() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const res = await fetch('/api/customer/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    })
    const json = (await res.json()) as { ok?: boolean; error?: string; reason?: string }
    if (!res.ok || !json.ok) {
      setError(json.reason ?? json.error ?? 'Could not create workspace')
      setBusy(false)
      return
    }
    setName('')
    setBusy(false)
    router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ marginTop: 16, maxWidth: 360 }}>
      <label>New workspace name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
      {error ? <p className="error">{error}</p> : null}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Creating...' : 'Create workspace'}
      </button>
    </form>
  )
}

/** Raises a support request stored against the organisation. */
export function SupportRequestForm() {
  const router = useRouter()
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setOk('')
    const res = await fetch('/api/customer/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, body })
    })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    if (!res.ok || !json.ok) {
      setError(json.error ?? 'Could not send your request')
      setBusy(false)
      return
    }
    setSubject('')
    setBody('')
    setOk('Your request has been recorded. Our team will follow up by email.')
    setBusy(false)
    router.refresh()
  }

  return (
    <form onSubmit={submit}>
      <label>Subject</label>
      <input value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={160} />
      <label>How can we help?</label>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        required
        rows={5}
        maxLength={4000}
        style={{ width: '100%', padding: '12px 14px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--fg)', marginBottom: 16, fontFamily: 'inherit', fontSize: 14 }}
      />
      {error ? <p className="error">{error}</p> : null}
      {ok ? <p className="ok">{ok}</p> : null}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Sending...' : 'Send request'}
      </button>
    </form>
  )
}

export function OrganisationSettingsForm({
  name,
  billingEmail,
  industry,
  country
}: {
  name: string
  billingEmail: string
  industry: string
  country: string
}) {
  const router = useRouter()
  const [form, setForm] = useState({ name, billingEmail, industry, country })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  function set(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setOk('')
    const res = await fetch('/api/customer/organisation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    if (!res.ok || !json.ok) {
      setError(json.error ?? 'Could not save changes')
      setBusy(false)
      return
    }
    setOk('Business details updated.')
    setBusy(false)
    router.refresh()
  }

  return (
    <form onSubmit={submit} style={{ maxWidth: 480 }}>
      <label>Business name</label>
      <input value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={160} />
      <label>Billing email</label>
      <input type="email" value={form.billingEmail} onChange={(e) => set('billingEmail', e.target.value)} />
      <label>Industry</label>
      <input value={form.industry} onChange={(e) => set('industry', e.target.value)} maxLength={80} />
      <label>Country</label>
      <input value={form.country} onChange={(e) => set('country', e.target.value)} maxLength={80} />
      {error ? <p className="error">{error}</p> : null}
      {ok ? <p className="ok">{ok}</p> : null}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Saving...' : 'Save changes'}
      </button>
    </form>
  )
}

export function PrintButton() {
  return (
    <button type="button" className="btn secondary" onClick={() => window.print()}>
      Print / save as PDF
    </button>
  )
}

/** Deactivates one installation so its seat can be reused elsewhere. */
export function InstallationDeactivate({ installationId }: { installationId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function deactivate() {
    if (!window.confirm('Deactivate this installation? Its seat will be freed for another device.')) return
    setBusy(true)
    setError('')
    const res = await fetch('/api/customer/licences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'deactivate', installationId })
    })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    if (!res.ok || !json.ok) {
      setError(json.error ?? 'Could not deactivate')
      setBusy(false)
      return
    }
    router.refresh()
    setBusy(false)
  }

  return (
    <div>
      <button type="button" className="btn secondary" onClick={deactivate} disabled={busy}>
        {busy ? 'Working...' : 'Deactivate'}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </div>
  )
}

/** Files a request to reset activations on a licence. */
export function LicenceResetRequest({ licenceId }: { licenceId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function request() {
    setBusy(true)
    const res = await fetch('/api/customer/licences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset', licenceId })
    })
    const json = (await res.json()) as { ok?: boolean; error?: string }
    setMessage(json.ok ? 'Reset request submitted. Support will follow up.' : (json.error ?? 'Failed'))
    setBusy(false)
    router.refresh()
  }

  return (
    <div>
      <button type="button" className="btn secondary" onClick={request} disabled={busy}>
        {busy ? 'Submitting...' : 'Request activation reset'}
      </button>
      {message ? <p className="muted">{message}</p> : null}
    </div>
  )
}

/** Copies the licence key to the clipboard. */
export function CopyKey({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <button type="button" className="btn secondary" onClick={copy}>
      {copied ? 'Copied' : 'Copy key'}
    </button>
  )
}
