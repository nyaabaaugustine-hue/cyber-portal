import type { PoolClient } from 'pg'
import { query } from './db'

/**
 * AI usage and cost accounting (spec §6).
 *
 * Records every unit of AI work (tokens, tool calls, durations, external
 * charges), attributes it to a workspace / AI employee / user / task, tracks
 * estimated versus provider-reported cost, and rolls usage up for reporting.
 *
 * Allowances and thresholds are configuration — never invented here. Until a
 * Super Admin sets values, allowances resolve to `null` (no enforced cap) and
 * usage is recorded regardless. All money is integer minor units.
 */

/** Half-open reporting period: [start, end). */
export type UsagePeriod = { start: string; end: string }

/** Dimensions the usage page can group by. */
export type UsageDimension = 'employee' | 'model' | 'provider' | 'type' | 'workspace' | 'day'

export type RecordUsageInput = {
  organisationId: string
  usageType: string
  workspaceId?: string | null
  employeeCode?: string | null
  userId?: string | null
  taskId?: string | null
  quantity?: number
  inputTokens?: number
  outputTokens?: number
  provider?: string
  model?: string
  toolCalls?: number
  apiCalls?: number
  durationMs?: number
  estimatedCostMinor?: number
  actualCostMinor?: number | null
  currency?: string
  recordedAt?: Date | string | null
}

export type RecordAiCostInput = {
  organisationId: string
  usageRecordId?: string | null
  provider?: string
  model?: string
  amountMinor: number
  currency?: string
  source?: 'estimated' | 'provider_reported' | 'external_api' | 'infrastructure'
  recordedAt?: Date | string | null
}

export type ModelPrice = {
  provider: string
  model: string
  /** Minor units per 1,000 input tokens. */
  inputPer1kMinor: number
  /** Minor units per 1,000 output tokens. */
  outputPer1kMinor: number
  currency: string
}

export type UsageAllowances = {
  planCode: string | null
  /** null = no configured cap (unlimited or not yet set by Super Admin). */
  monthlyTokens: number | null
  monthlyCredits: number | null
  dailyTokens: number | null
  maxTaskExecutionSeconds: number | null
  maxConcurrentJobs: number | null
  maxToolCallsPerTask: number | null
  integrationLimit: number | null
  overageEnabled: boolean
  thresholds: { warn: number; high: number; critical: number }
}

export type UsageTotals = {
  runs: number
  quantity: number
  inputTokens: number
  outputTokens: number
  toolCalls: number
  apiCalls: number
  estimatedCostMinor: number
  actualCostMinor: number
}

export type UsageBreakdownRow = {
  key: string
  runs: number
  quantity: number
  inputTokens: number
  outputTokens: number
  estimatedCostMinor: number
  actualCostMinor: number
}

export type CostBreakdownRow = {
  source: string
  provider: string
  model: string
  currency: string
  amountMinor: number
  entries: number
}

export type ThresholdLevel = 'unknown' | 'ok' | 'warn' | 'high' | 'critical'

export type UsageOverview = {
  period: UsagePeriod
  totals: UsageTotals
  allowances: UsageAllowances
  /** Percent of the monthly token allowance consumed, or null when uncapped. */
  tokenAllowancePercent: number | null
  thresholdLevel: ThresholdLevel
}

const DEFAULT_THRESHOLDS = { warn: 70, high: 85, critical: 100 }

const BREAKDOWN_EXPR: Record<UsageDimension, string> = {
  employee: "coalesce(nullif(employee_code, ''), '(unassigned)')",
  model: "coalesce(nullif(model, ''), '(unset)')",
  provider: "coalesce(nullif(provider, ''), '(unset)')",
  type: 'usage_type',
  workspace: "coalesce(workspace_id::text, '(none)')",
  day: "to_char(date_trunc('day', recorded_at), 'YYYY-MM-DD')"
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** -1 is the unlimited sentinel; both null and -1 mean "no enforced cap". */
function normalizeCap(value: number | null): number | null {
  if (value === null || value === -1) return null
  return value
}

/** Current calendar month as a half-open period. */
export function currentMonthBounds(ref: Date = new Date()): UsagePeriod {
  const start = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1))
  const end = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 1))
  return { start: start.toISOString(), end: end.toISOString() }
}

function normalizePeriod(period?: Partial<UsagePeriod>): UsagePeriod {
  const fallback = currentMonthBounds()
  return { start: period?.start ?? fallback.start, end: period?.end ?? fallback.end }
}

/** Records one unit of AI work. Returns the usage record id. */
export async function recordUsage(client: PoolClient, input: RecordUsageInput): Promise<string> {
  const res = await client.query<{ id: string }>(
    `insert into usage_records
       (organisation_id, workspace_id, employee_code, user_id, task_id, usage_type,
        quantity, input_tokens, output_tokens, provider, model,
        tool_calls, api_calls, duration_ms, estimated_cost_minor, actual_cost_minor, currency, recorded_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
             coalesce($18::timestamptz, now()))
     returning id`,
    [
      input.organisationId,
      input.workspaceId ?? null,
      input.employeeCode ?? '',
      input.userId ?? null,
      input.taskId ?? null,
      input.usageType,
      input.quantity ?? 0,
      input.inputTokens ?? 0,
      input.outputTokens ?? 0,
      input.provider ?? '',
      input.model ?? '',
      input.toolCalls ?? 0,
      input.apiCalls ?? 0,
      input.durationMs ?? 0,
      input.estimatedCostMinor ?? 0,
      input.actualCostMinor ?? null,
      input.currency ?? 'GHS',
      input.recordedAt ?? null
    ]
  )
  return res.rows[0].id
}

/** Records an AI / external / infrastructure cost line. Returns the cost id. */
export async function recordAiCost(client: PoolClient, input: RecordAiCostInput): Promise<string> {
  const res = await client.query<{ id: string }>(
    `insert into ai_cost_records
       (organisation_id, usage_record_id, provider, model, amount_minor, currency, source, recorded_at)
     values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::timestamptz, now()))
     returning id`,
    [
      input.organisationId,
      input.usageRecordId ?? null,
      input.provider ?? '',
      input.model ?? '',
      input.amountMinor,
      input.currency ?? 'USD',
      input.source ?? 'estimated',
      input.recordedAt ?? null
    ]
  )
  return res.rows[0].id
}

/** Configured model token prices (Super Admin managed). Empty until set. */
export async function getModelPrices(): Promise<ModelPrice[]> {
  const rows = await query<{ value: { models?: ModelPrice[] } }>(
    "select value from system_settings where key = 'ai_prices'"
  )
  const models = rows[0]?.value?.models
  return Array.isArray(models) ? models : []
}

/** Pure cost calculation from tokens and a price. */
export function computeCostMinor(input: {
  inputTokens?: number
  outputTokens?: number
  price: Pick<ModelPrice, 'inputPer1kMinor' | 'outputPer1kMinor'>
}): number {
  const inTokens = Math.max(0, input.inputTokens ?? 0)
  const outTokens = Math.max(0, input.outputTokens ?? 0)
  return Math.round(
    (inTokens / 1000) * input.price.inputPer1kMinor + (outTokens / 1000) * input.price.outputPer1kMinor
  )
}

/**
 * Estimates cost from tokens using configured prices. Returns 0 when the model
 * has no configured price (never guesses), so callers can record token usage
 * without inventing a cost.
 */
export async function estimateUsageCostMinor(input: {
  provider?: string
  model?: string
  inputTokens?: number
  outputTokens?: number
}): Promise<number> {
  if (!input.model) return 0
  const prices = await getModelPrices()
  const price = prices.find(
    (p) => p.model === input.model && (!input.provider || p.provider === input.provider)
  )
  if (!price) return 0
  return computeCostMinor({ inputTokens: input.inputTokens, outputTokens: input.outputTokens, price })
}

/** Resolves the effective usage allowances for a plan plus global limits. */
export async function resolveUsageAllowances(planCode: string | null): Promise<UsageAllowances> {
  let monthlyTokens: number | null = null
  let monthlyCredits: number | null = null

  if (planCode) {
    const rows = await query<{ feature_key: string; limit_value: number | null }>(
      `select pe.feature_key, pe.limit_value
         from plan_entitlements pe
         join plans p on p.id = pe.plan_id
        where p.code = $1 and pe.feature_key in ('ai_tokens_monthly', 'ai_credits_monthly')`,
      [planCode]
    )
    for (const row of rows) {
      const cap = normalizeCap(row.limit_value)
      if (row.feature_key === 'ai_tokens_monthly') monthlyTokens = cap
      if (row.feature_key === 'ai_credits_monthly') monthlyCredits = cap
    }
  }

  const settings = await query<{ key: string; value: Record<string, unknown> }>(
    "select key, value from system_settings where key in ('usage_limits', 'usage_thresholds')"
  )
  const limits = settings.find((s) => s.key === 'usage_limits')?.value ?? {}
  const thresholds = settings.find((s) => s.key === 'usage_thresholds')?.value ?? {}

  return {
    planCode,
    monthlyTokens,
    monthlyCredits,
    dailyTokens: normalizeCap(asNumber(limits.dailyTokens)),
    maxTaskExecutionSeconds: normalizeCap(asNumber(limits.maxTaskExecutionSeconds)),
    maxConcurrentJobs: normalizeCap(asNumber(limits.maxConcurrentJobs)),
    maxToolCallsPerTask: normalizeCap(asNumber(limits.maxToolCallsPerTask)),
    integrationLimit: normalizeCap(asNumber(limits.integrationLimit)),
    overageEnabled: thresholds.overageEnabled === true,
    thresholds: {
      warn: asNumber(thresholds.warn) ?? DEFAULT_THRESHOLDS.warn,
      high: asNumber(thresholds.high) ?? DEFAULT_THRESHOLDS.high,
      critical: asNumber(thresholds.critical) ?? DEFAULT_THRESHOLDS.critical
    }
  }
}

/** Maps a usage percentage to a warning level. */
export function thresholdLevel(
  percent: number | null,
  thresholds: UsageAllowances['thresholds']
): ThresholdLevel {
  if (percent === null) return 'unknown'
  if (percent >= thresholds.critical) return 'critical'
  if (percent >= thresholds.high) return 'high'
  if (percent >= thresholds.warn) return 'warn'
  return 'ok'
}

/** Aggregate usage totals for an organisation over a period. */
export async function getUsageTotals(
  organisationId: string,
  period: UsagePeriod
): Promise<UsageTotals> {
  const rows = await query<{
    runs: number
    quantity: number
    input_tokens: number
    output_tokens: number
    tool_calls: number
    api_calls: number
    estimated_cost_minor: number
    actual_cost_minor: number
  }>(
    `select count(*)::int as runs,
            coalesce(sum(quantity), 0)::float8 as quantity,
            coalesce(sum(input_tokens), 0)::int as input_tokens,
            coalesce(sum(output_tokens), 0)::int as output_tokens,
            coalesce(sum(tool_calls), 0)::int as tool_calls,
            coalesce(sum(api_calls), 0)::int as api_calls,
            coalesce(sum(estimated_cost_minor), 0)::int as estimated_cost_minor,
            coalesce(sum(coalesce(actual_cost_minor, 0)), 0)::int as actual_cost_minor
       from usage_records
      where organisation_id = $1 and recorded_at >= $2 and recorded_at < $3`,
    [organisationId, period.start, period.end]
  )
  const row = rows[0]
  return {
    runs: row?.runs ?? 0,
    quantity: Number(row?.quantity ?? 0),
    inputTokens: row?.input_tokens ?? 0,
    outputTokens: row?.output_tokens ?? 0,
    toolCalls: row?.tool_calls ?? 0,
    apiCalls: row?.api_calls ?? 0,
    estimatedCostMinor: row?.estimated_cost_minor ?? 0,
    actualCostMinor: row?.actual_cost_minor ?? 0
  }
}

/** Usage grouped by a single dimension, busiest first. */
export async function getUsageBreakdown(
  organisationId: string,
  period: UsagePeriod,
  dimension: UsageDimension
): Promise<UsageBreakdownRow[]> {
  const expr = BREAKDOWN_EXPR[dimension]
  const rows = await query<{
    key: string
    runs: number
    quantity: number
    input_tokens: number
    output_tokens: number
    estimated_cost_minor: number
    actual_cost_minor: number
  }>(
    `select ${expr} as key,
            count(*)::int as runs,
            coalesce(sum(quantity), 0)::float8 as quantity,
            coalesce(sum(input_tokens), 0)::int as input_tokens,
            coalesce(sum(output_tokens), 0)::int as output_tokens,
            coalesce(sum(estimated_cost_minor), 0)::int as estimated_cost_minor,
            coalesce(sum(coalesce(actual_cost_minor, 0)), 0)::int as actual_cost_minor
       from usage_records
      where organisation_id = $1 and recorded_at >= $2 and recorded_at < $3
      group by 1
      order by 2 desc`,
    [organisationId, period.start, period.end]
  )
  return rows.map((row) => ({
    key: row.key,
    runs: row.runs,
    quantity: Number(row.quantity),
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    estimatedCostMinor: row.estimated_cost_minor,
    actualCostMinor: row.actual_cost_minor
  }))
}

/** Recorded costs (estimated vs provider-reported) grouped by source/provider/model. */
export async function getCostBreakdown(
  organisationId: string,
  period: UsagePeriod
): Promise<CostBreakdownRow[]> {
  const rows = await query<{
    source: string
    provider: string
    model: string
    currency: string
    amount_minor: number
    entries: number
  }>(
    `select source,
            coalesce(nullif(provider, ''), '(unset)') as provider,
            coalesce(nullif(model, ''), '(unset)') as model,
            currency,
            coalesce(sum(amount_minor), 0)::int as amount_minor,
            count(*)::int as entries
       from ai_cost_records
      where organisation_id = $1 and recorded_at >= $2 and recorded_at < $3
      group by source, provider, model, currency
      order by amount_minor desc`,
    [organisationId, period.start, period.end]
  )
  return rows.map((row) => ({
    source: row.source,
    provider: row.provider,
    model: row.model,
    currency: row.currency,
    amountMinor: row.amount_minor,
    entries: row.entries
  }))
}

/** Combined usage totals + allowances + warning level for dashboards. */
export async function getUsageOverview(
  organisationId: string,
  options?: { planCode?: string | null; period?: Partial<UsagePeriod> }
): Promise<UsageOverview> {
  const period = normalizePeriod(options?.period)
  const [totals, allowances] = await Promise.all([
    getUsageTotals(organisationId, period),
    resolveUsageAllowances(options?.planCode ?? null)
  ])

  const totalTokens = totals.inputTokens + totals.outputTokens
  const tokenAllowancePercent =
    allowances.monthlyTokens && allowances.monthlyTokens > 0
      ? Math.round((totalTokens / allowances.monthlyTokens) * 1000) / 10
      : null

  return {
    period,
    totals,
    allowances,
    tokenAllowancePercent,
    thresholdLevel: thresholdLevel(tokenAllowancePercent, allowances.thresholds)
  }
}

/**
 * Materialises usage_records into usage_summaries for a period (idempotent
 * upsert). Safe to re-run; the caller owns the surrounding transaction.
 * Returns the number of summary rows written.
 */
export async function rollupUsageSummary(
  client: PoolClient,
  input: { organisationId: string; periodStart: string; periodEnd: string }
): Promise<number> {
  const res = await client.query(
    `insert into usage_summaries
       (organisation_id, period_start, period_end, usage_type,
        quantity, input_tokens, output_tokens, estimated_cost_minor, actual_cost_minor, updated_at)
     select organisation_id, $2::date, $3::date, usage_type,
            coalesce(sum(quantity), 0),
            coalesce(sum(input_tokens), 0),
            coalesce(sum(output_tokens), 0),
            coalesce(sum(estimated_cost_minor), 0),
            coalesce(sum(coalesce(actual_cost_minor, 0)), 0),
            now()
       from usage_records
      where organisation_id = $1 and recorded_at >= $2::date and recorded_at < $3::date
      group by organisation_id, usage_type
     on conflict (organisation_id, period_start, usage_type) do update set
       period_end = excluded.period_end,
       quantity = excluded.quantity,
       input_tokens = excluded.input_tokens,
       output_tokens = excluded.output_tokens,
       estimated_cost_minor = excluded.estimated_cost_minor,
       actual_cost_minor = excluded.actual_cost_minor,
       updated_at = now()`,
    [input.organisationId, input.periodStart, input.periodEnd]
  )
  return res.rowCount ?? 0
}
