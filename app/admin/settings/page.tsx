import { SETTINGS_KEYS, getSystemSettings } from '@/lib/admin'
import { SettingForm } from '@/components/AdminConsole'

export const dynamic = 'force-dynamic'

/** Module H — System configuration (spec §11.H). Sensitive changes are audited. */
export default async function AdminSettingsPage() {
  const settings = await getSystemSettings()

  return (
    <div className="stack">
      <div>
        <h1>System configuration</h1>
        <p className="muted">
          Platform parameters. Every save is written to the audit trail. Never invent values your providers do not
          support.
        </p>
      </div>

      {SETTINGS_KEYS.map((key) => (
        <div className="card" key={key}>
          <SettingForm settingKey={key} initialValue={settings[key] ?? {}} />
        </div>
      ))}
    </div>
  )
}
