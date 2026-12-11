import type { DecisionEngine, EngineSuggestion, PolicyConfig, SessionFeatures } from "../types.ts";

function modelByTier(policy: PolicyConfig, tier: 1 | 2 | 3): string {
  return policy.models.find((m) => m.tier === tier)?.id ?? policy.pinnedBaselineModel;
}

export class HeuristicEngine implements DecisionEngine {
  readonly name = "heuristic";

  async suggest(features: SessionFeatures, policy: PolicyConfig): Promise<EngineSuggestion> {
    let tier: 1 | 2 | 3 = features.level === "subtask" ? 1 : 2;
    let confidence = 0.78;
    let reason = "Default standard tier for interactive coding turn.";

    if (features.level === "subtask" && features.promptLengthChars < 800) {
      tier = 1;
      confidence = 0.85;
      reason = "Short fresh-context sub-task suited for economy tier.";
    } else if (features.turnIndex === 0 && features.promptLengthChars < 400) {
      tier = 1;
      confidence = 0.75;
      reason = "Short initial lookup prompt.";
    }

    if (
      features.consecutiveToolFailures >= policy.stepUpRules.consecutiveToolFailures ||
      features.maxEditsToSameFile >= policy.stepUpRules.repeatedFileEdits ||
      features.turnsWithoutProgress >= policy.stepUpRules.turnsWithoutProgress
    ) {
      tier = 3;
      confidence = 0.92;
      reason = "Session shows failure/stall signals; recommending frontier tier.";
    } else if (features.estimatedPrefixTokens > 25000 && features.currentTier >= 2) {
      tier = features.currentTier;
      confidence = 0.82;
      reason = "Long context prefix; keeping current tier.";
    }

    const modelId = modelByTier(policy, tier);
    const model = policy.models.find((m) => m.id === modelId);

    return {
      engine: this.name,
      suggestedModelId: modelId,
      suggestedTier: tier,
      suggestedEffort: model?.defaultEffort ?? "medium",
      confidence,
      reason,
    };
  }
}
