import { estimateStayAndSwitch, findModel } from "./economics.ts";
import type {
  EngineSuggestion,
  ModelSpec,
  PolicyConfig,
  PolicyDecision,
  SessionFeatures,
} from "./types.ts";

function modelForTier(policy: PolicyConfig, tier: 1 | 2 | 3): ModelSpec {
  return policy.models.find((m) => m.tier === tier) ?? findModel(policy, policy.pinnedBaselineModel);
}

export function requiredFloorForPaths(policy: PolicyConfig, paths: string[]): 1 | 2 | 3 | null {
  let highest: 1 | 2 | 3 | null = null;
  for (const p of paths) {
    const norm = p.replace(/\\/g, "/").toLowerCase();
    for (const rule of policy.sensitivePathFloors) {
      if (norm.includes(rule.pattern.toLowerCase())) {
        if (!highest || rule.minTier > highest) {
          highest = rule.minTier;
        }
      }
    }
  }
  return highest;
}

export function evaluatePolicy(
  policy: PolicyConfig,
  features: SessionFeatures,
  suggestion: EngineSuggestion,
): PolicyDecision {
  const currentModel = findModel(policy, features.currentModelId);
  let targetModel = findModel(policy, suggestion.suggestedModelId);
  let targetTier: 1 | 2 | 3 = targetModel.tier;
  let ruleFired = "engine_advice_accepted";

  // 1. Apply step-up signals from the run itself
  const stepUpTriggered =
    features.consecutiveToolFailures >= policy.stepUpRules.consecutiveToolFailures ||
    features.maxEditsToSameFile >= policy.stepUpRules.repeatedFileEdits ||
    features.turnsWithoutProgress >= policy.stepUpRules.turnsWithoutProgress;

  if (stepUpTriggered && targetTier < 3) {
    targetTier = Math.min(3, currentModel.tier + 1) as 1 | 2 | 3;
    targetModel = modelForTier(policy, targetTier);
    ruleFired = "step_up_on_run_signals";
  }

  // 2. Apply sensitive-path floors AFTER engine advice (engine can never push below floor)
  const floor = requiredFloorForPaths(policy, features.touchedPaths);
  if (policy.noSwitchRules.blockBelowSensitiveFloor && floor && targetTier < floor) {
    targetTier = floor;
    targetModel = modelForTier(policy, floor);
    ruleFired = `floor_enforced_tier_${floor}`;
  }

  // 3. Enforce cost ceiling margin (unless sensitive floor requires tier)
  const remainingBudget = policy.costCeilingUsdPerTask - features.spentUsd;
  if (
    remainingBudget <= policy.noSwitchRules.blockBelowBudgetMarginUsd &&
    targetTier > (floor ?? 1)
  ) {
    targetTier = (floor ?? 1) as 1 | 2 | 3;
    targetModel = modelForTier(policy, targetTier);
    ruleFired = "cost_ceiling_cap";
  }

  // 4. Enforce step-down discipline (require passing turns before stepping down)
  if (
    targetTier < currentModel.tier &&
    features.level === "turn" &&
    features.consecutivePassingTurns < policy.stepDownRules.consecutivePassingTurns
  ) {
    targetModel = currentModel;
    targetTier = currentModel.tier;
    ruleFired = "no_switch_step_down_requires_passing_turns";
  }

  // 4b. Enforce latency target step-down if previous turn exceeded latencyTargetMs
  if (
    features.level === "turn" &&
    !stepUpTriggered &&
    typeof features.lastLatencyMs === "number" &&
    features.lastLatencyMs > policy.latencyTargetMs &&
    targetTier > (floor ?? 1)
  ) {
    targetTier = Math.max(floor ?? 1, targetTier - 1) as 1 | 2 | 3;
    targetModel = modelForTier(policy, targetTier);
    ruleFired = "latency_target_step_down";
  }

  // 5. Price the switch against the warm cache
  const estimate = estimateStayAndSwitch(
    policy,
    currentModel.id,
    targetModel.id,
    features.estimatedPrefixTokens,
    features.cacheWarm,
  );

  // 6. No-switch gates: cooldown & warm-cache penalty (unless floor or step-up forces it)
  const mustUpgrade = Boolean(floor && currentModel.tier < floor) || stepUpTriggered;
  if (targetModel.id !== currentModel.id && !mustUpgrade && features.level === "turn") {
    if (features.turnsSinceLastSwitch < policy.switchCooldownTurns) {
      targetModel = currentModel;
      targetTier = currentModel.tier;
      ruleFired = "no_switch_cooldown_active";
    } else if (
      (policy.noSwitchRules.blockWhenWarmCacheCostsMore ||
        policy.stepDownRules.requireColdCacheOrNetSavings) &&
      features.cacheWarm &&
      estimate.switchEstimateUsd >= estimate.stayEstimateUsd
    ) {
      targetModel = currentModel;
      targetTier = currentModel.tier;
      ruleFired = "no_switch_warm_cache_penalty";
    }
  }

  // Prefer switching when the cache is already cold (idle gap, compaction, or sub-task start)
  if (
    targetModel.id !== currentModel.id &&
    !features.cacheWarm &&
    !mustUpgrade &&
    estimate.switchEstimateUsd < estimate.stayEstimateUsd &&
    ruleFired === "engine_advice_accepted"
  ) {
    ruleFired = "cold_cache_switch_preferred";
  }

  return {
    chosenModelId: targetModel.id,
    chosenTier: targetTier,
    chosenEffort: targetModel.defaultEffort,
    switched: targetModel.id !== currentModel.id,
    ruleFired,
    floorApplied: floor,
    estimate,
  };
}
