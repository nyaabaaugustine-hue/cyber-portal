import type { PoolClient } from 'pg'
import { encryptSecret, generateLicenceKey, normalizeLicenceKey, sha256 } from './crypto'

export type LicenceIssueResult = { licenceId: string; alreadyActive: boolean }

/**
 * Issues a new licence key for a subscription, or refreshes the expiry on the
 * existing active licence. Reuses the portal's key generation + at-rest
 * encryption. The caller owns the surrounding transaction.
 */
export async function issueOrRefreshLicence(
  client: PoolClient,
  input: {
    organisationId: string
    subscriptionId: string
    expiresAt: string | Date | null
    maxInstallations: number
  }
): Promise<LicenceIssueResult> {
  const existing = await client.query<{ id: string }>(
    "select id from licenses where subscription_id = $1 and status = 'active' limit 1",
    [input.subscriptionId]
  )
  if (existing.rows[0]) {
    await client.query(
      "update licenses set status = 'active', expires_at = $2, updated_at = now() where id = $1",
      [existing.rows[0].id, input.expiresAt]
    )
    return { licenceId: existing.rows[0].id, alreadyActive: true }
  }

  const key = normalizeLicenceKey(generateLicenceKey())
  const inserted = await client.query<{ id: string }>(
    `insert into licenses (organisation_id, subscription_id, key_prefix, key_hash, key_encrypted, status, expires_at, max_installations)
     values ($1, $2, $3, $4, $5, 'active', $6, $7)
     returning id`,
    [
      input.organisationId,
      input.subscriptionId,
      key.slice(0, 9),
      sha256(key),
      encryptSecret(key),
      input.expiresAt,
      input.maxInstallations
    ]
  )
  return { licenceId: inserted.rows[0].id, alreadyActive: false }
}
