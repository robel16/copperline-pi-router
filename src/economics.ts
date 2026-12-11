import type { ModelSpec, PolicyConfig, ReportedUsage, SwitchCostEstimate } from "./types.ts";

const EXPECTED_OUTPUT_TOKENS = 600;

export function findModel(policy: PolicyConfig, modelId: string): ModelSpec {
  const found = policy.models.find((m) => m.id === modelId || modelId.endsWith(`/${m.id}`));
  if (found) return found;
  return policy.models[policy.models.length - 1];
}

export function isCacheWarm(
  lastModelId: string | null,
  lastCallAtMs: number | null,
  nowMs: number,
  cacheTtlSeconds: number,
  compactedSinceLastCall: boolean,
): boolean {
  if (!lastModelId || !lastCallAtMs || compactedSinceLastCall) return false;
  return nowMs - lastCallAtMs < cacheTtlSeconds * 1000;
}

export function estimateCallCostUsd(
  model: ModelSpec,
  prefixTokens: number,
  warmForThisModel: boolean,
  isSwitchToNewModel: boolean,
): number {
  const perM = 1_000_000;
  let inputMultiplier = 1.0;
  if (warmForThisModel && !isSwitchToNewModel) {
    inputMultiplier = model.cachedReadMultiplier;
  } else if (isSwitchToNewModel && prefixTokens > 0) {
    inputMultiplier = model.cacheWriteMultiplier;
  }
  const inputCost = (prefixTokens / perM) * model.inputUsdPer1M * inputMultiplier;
  const outputCost = (EXPECTED_OUTPUT_TOKENS / perM) * model.outputUsdPer1M;
  return Number((inputCost + outputCost).toFixed(6));
}

export function estimateStayAndSwitch(
  policy: PolicyConfig,
  stayModelId: string,
  targetModelId: string,
  prefixTokens: number,
  cacheWarm: boolean,
): SwitchCostEstimate {
  const stayModel = findModel(policy, stayModelId);
  const targetModel = findModel(policy, targetModelId);
  const stayEstimateUsd = estimateCallCostUsd(stayModel, prefixTokens, cacheWarm, false);
  const switching = stayModel.id !== targetModel.id;
  const switchEstimateUsd = switching
    ? estimateCallCostUsd(targetModel, prefixTokens, false, true)
    : stayEstimateUsd;

  return {
    prefixTokens,
    cacheWarm,
    stayModelId: stayModel.id,
    targetModelId: targetModel.id,
    stayEstimateUsd,
    switchEstimateUsd,
    netSavingsUsd: Number((stayEstimateUsd - switchEstimateUsd).toFixed(6)),
  };
}

export function computeActualUsageCost(
  model: ModelSpec,
  cachedInputTokens: number,
  uncachedInputTokens: number,
  outputTokens: number,
  reasoningTokens: number,
  latencyMs: number,
  providerReportedCost?: number,
): ReportedUsage {
  const perM = 1_000_000;
  const listEquivalentCostUsd = Number(
    (
      (cachedInputTokens / perM) * model.inputUsdPer1M * model.cachedReadMultiplier +
      (uncachedInputTokens / perM) * model.inputUsdPer1M +
      (outputTokens / perM) * model.outputUsdPer1M
    ).toFixed(6),
  );
  const billedCostUsd = model.billedZeroOnFreeTier
    ? 0
    : typeof providerReportedCost === "number"
      ? providerReportedCost
      : listEquivalentCostUsd;

  return {
    cachedInputTokens,
    uncachedInputTokens,
    outputTokens,
    reasoningTokens,
    billedCostUsd,
    listEquivalentCostUsd,
    latencyMs,
  };
}

export function estimatePinnedConfigACost(
  policy: PolicyConfig,
  totalCachedInput: number,
  totalUncachedInput: number,
  totalOutput: number,
): number {
  const baseline = findModel(policy, policy.pinnedBaselineModel);
  const perM = 1_000_000;
  return Number(
    (
      (totalCachedInput / perM) * baseline.inputUsdPer1M * baseline.cachedReadMultiplier +
      (totalUncachedInput / perM) * baseline.inputUsdPer1M +
      (totalOutput / perM) * baseline.outputUsdPer1M
    ).toFixed(6),
  );
}
