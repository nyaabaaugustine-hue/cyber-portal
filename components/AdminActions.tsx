'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

function ActionButton({
  label,
  payload
}: {
  label: string
  payload: Record<string, unknown>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    await fetch('/api/admin/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    setBusy(false)
    router.refresh()
  }

  return (
    <button type="button" className="btn secondary" disabled={busy} onClick={run} style={{ padding: '6px 10px', marginRight: 6 }}>
      {label}
    </button>
  )
}

export function LicenceActions({ licenceId }: { licenceId: string }) {
  return (
    <div>
      <ActionButton label="Activate" payload={{ action: 'activateLicence', licenceId }} />
      <ActionButton label="Extend 30d" payload={{ action: 'extendLicence', licenceId, days: 30 }} />
      <ActionButton label="Suspend" payload={{ action: 'suspendLicence', licenceId }} />
      <ActionButton label="Revoke" payload={{ action: 'revokeLicence', licenceId }} />
      <ActionButton label="Reset installs" payload={{ action: 'resetInstallations', licenceId }} />
    </div>
  )
}
