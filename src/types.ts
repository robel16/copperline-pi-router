export type ReasoningEffort = "off" | "minimal" | "low" | "medium" | "high";

export interface ModelSpec {
  id: string;
  provider: string;
  tier: 1 | 2 | 3;
  label: string;
  defaultEffort: ReasoningEffort;
  inputUsdPer1M: number;
  cachedReadMultiplier: number;
  cacheWriteMultiplier: number;
  outputUsdPer1M: number;
  cacheTtlSeconds: number;
  billedZeroOnFreeTier?: boolean;
}

export interface SensitivePathFloor {
  pattern: string;
  minTier: 1 | 2 | 3;
  reason: string;
}

export interface PolicyConfig {
  version: string;
  name: string;
  pinnedBaselineModel: string;
  cheapestBaselineModel: string;
  costCeilingUsdPerTask: number;
  latencyTargetMs: number;
  switchCooldownTurns: number;
  models: ModelSpec[];
  sensitivePathFloors: SensitivePathFloor[];
  stepUpRules: {
    consecutiveToolFailures: number;
    repeatedFileEdits: number;
    turnsWithoutProgress: number;
  };
  stepDownRules: {
    consecutivePassingTurns: number;
    requireColdCacheOrNetSavings: boolean;
  };
  noSwitchRules: {
    blockWhenWarmCacheCostsMore: boolean;
    blockBelowSensitiveFloor: boolean;
    blockBelowBudgetMarginUsd: number;
  };
}

export interface SessionFeatures {
  level: "turn" | "subtask";
  turnIndex: number;
  promptLengthChars: number;
  estimatedPrefixTokens: number;
  currentModelId: string;
  currentTier: 1 | 2 | 3;
  cacheWarm: boolean;
  msSinceLastCall: number;
  lastLatencyMs?: number;
  compactionCount: number;
  consecutiveToolFailures: number;
  consecutivePassingTurns: number;
  turnsWithoutProgress: number;
  maxEditsToSameFile: number;
  touchedPaths: string[];
  spentUsd: number;
  turnsSinceLastSwitch: number;
}

export interface EngineSuggestion {
  engine: string;
  suggestedModelId: string;
  suggestedTier: 1 | 2 | 3;
  suggestedEffort: ReasoningEffort;
  confidence: number;
  reason: string;
}

export interface DecisionEngine {
  readonly name: string;
  suggest(features: SessionFeatures, policy: PolicyConfig): Promise<EngineSuggestion>;
}

export interface SwitchCostEstimate {
  prefixTokens: number;
  cacheWarm: boolean;
  stayModelId: string;
  targetModelId: string;
  stayEstimateUsd: number;
  switchEstimateUsd: number;
  netSavingsUsd: number;
}

export interface PolicyDecision {
  chosenModelId: string;
  chosenTier: 1 | 2 | 3;
  chosenEffort: ReasoningEffort;
  switched: boolean;
  ruleFired: string;
  floorApplied: number | null;
  estimate: SwitchCostEstimate;
}

export interface ReportedUsage {
  cachedInputTokens: number;
  uncachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  billedCostUsd: number;
  listEquivalentCostUsd: number;
  latencyMs: number;
}

export interface TraceRecord {
  timestamp: string;
  sessionId: string;
  policyVersion: string;
  level: "turn" | "subtask";
  turnIndex: number;
  engineInput: SessionFeatures;
  engineOutput: EngineSuggestion;
  policyRule: string;
  floorApplied: number | null;
  chosenModelId: string;
  chosenEffort: ReasoningEffort;
  switched: boolean;
  stayEstimateUsd: number;
  switchEstimateUsd: number;
  reportedUsage?: ReportedUsage;
  taskOutcome?: "passed" | "failed" | "aborted" | "running" | "completed_unverified";
}
