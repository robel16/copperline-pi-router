import type { DecisionEngine, EngineSuggestion, PolicyConfig, SessionFeatures } from "../types.ts";
import { HeuristicEngine } from "./heuristic.ts";

const CLASSIFIER_MODEL = "nvidia/nemotron-3.5-lightning:free";

export class ClassifierEngine implements DecisionEngine {
  readonly name = "classifier";
  private readonly fallback = new HeuristicEngine();

  async suggest(features: SessionFeatures, policy: PolicyConfig): Promise<EngineSuggestion> {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      const fb = await this.fallback.suggest(features, policy);
      return { ...fb, engine: this.name, reason: `Fallback(no OPENROUTER_API_KEY): ${fb.reason}` };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    try {
      const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: CLASSIFIER_MODEL,
          max_tokens: 120,
          temperature: 0,
          messages: [
            {
              role: "system",
              content:
                "You are a model routing classifier. Reply ONLY with JSON: {\"tier\":1|2|3,\"confidence\":0..1,\"reason\":\"...\"}. Tier 1=simple/subtask, 2=standard coding, 3=hard debugging or failures.",
            },
            {
              role: "user",
              content: JSON.stringify({
                level: features.level,
                turnIndex: features.turnIndex,
                promptLengthChars: features.promptLengthChars,
                estimatedPrefixTokens: features.estimatedPrefixTokens,
                consecutiveToolFailures: features.consecutiveToolFailures,
                maxEditsToSameFile: features.maxEditsToSameFile,
                turnsWithoutProgress: features.turnsWithoutProgress,
              }),
            },
          ],
        }),
      });

      if (!resp.ok) {
        const fb = await this.fallback.suggest(features, policy);
        return { ...fb, engine: this.name, reason: `Fallback(HTTP ${resp.status}): ${fb.reason}` };
      }

      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content ?? "";
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) {
        const fb = await this.fallback.suggest(features, policy);
        return { ...fb, engine: this.name, reason: `Fallback(unparsed classifier output): ${fb.reason}` };
      }

      const parsed = JSON.parse(match[0]) as { tier?: number; confidence?: number; reason?: string };
      const tier = parsed.tier === 1 || parsed.tier === 2 || parsed.tier === 3 ? parsed.tier : 2;
      const model = policy.models.find((m) => m.tier === tier) ?? policy.models[0];

      return {
        engine: this.name,
        suggestedModelId: model.id,
        suggestedTier: model.tier,
        suggestedEffort: model.defaultEffort,
        confidence: typeof parsed.confidence === "number" ? Math.min(1, Math.max(0, parsed.confidence)) : 0.7,
        reason: parsed.reason || "Hosted classifier recommendation.",
      };
    } catch {
      const fb = await this.fallback.suggest(features, policy);
      return { ...fb, engine: this.name, reason: `Fallback(timeout/error): ${fb.reason}` };
    } finally {
      clearTimeout(timer);
    }
  }
}
