import { readFileSync } from "node:fs";
import { GATES } from "../config/gates.config.js";
import type { QualityMetrics } from "../types.js";
import type { BlindAbPairArtifact } from "./png-exporter.js";

export type VlmProvider = "gemini" | "openai" | "anthropic";

export interface VlmConfig {
  provider: VlmProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface VisualDefect {
  severity: "high" | "medium" | "low";
  area: "edges" | "alignment" | "spacing" | "ports" | "labels" | "groups" | "balance";
  entities: string[];
  description: string;
  algorithmicSuggestion: string;
}

export interface RubricScores {
  readability: number;
  hierarchyClarity: number;
  edgeClarity: number;
  spatialBalance: number;
  portAndLabelLegibility: number;
  aestheticPolish: number;
  overallScore: number;
  summary: string;
  defects: VisualDefect[];
}

export type BlindChoice = "A" | "B" | "TIE";

export interface BlindPassVerdict {
  choice: BlindChoice;
  confidence: "high" | "medium" | "low";
  reason: string;
}

export type DebiasedWinner = "orthel" | "elkjs" | "tie" | "tie-inconsistent";

export interface DebiasedAbResult {
  caseId: string;
  title: string;
  pass1: BlindPassVerdict;
  pass2: BlindPassVerdict;
  winner: DebiasedWinner;
  positionConsistent: boolean;
}

export interface CaseVlmEvaluation {
  caseId: string;
  title: string;
  category: string;
  rubric: RubricScores;
  blindAb: DebiasedAbResult;
}

/**
 * Auto-detect VLM provider credentials from environment variables.
 * Supports Gemini (`GEMINI_API_KEY`), OpenAI-compatible (`OPENAI_API_KEY`),
 * and Anthropic (`ANTHROPIC_API_KEY`). Returns `null` if no key is configured.
 */
export function detectVlmConfigFromEnv(): VlmConfig | null {
  const forced = process.env.VLM_PROVIDER as VlmProvider | undefined;
  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  if ((forced === "gemini" || !forced) && geminiKey) {
    return {
      provider: "gemini",
      apiKey: geminiKey,
      model: process.env.VLM_MODEL ?? "gemini-2.5-flash",
      baseUrl: process.env.GEMINI_BASE_URL,
    };
  }
  if ((forced === "openai" || !forced) && openaiKey) {
    return {
      provider: "openai",
      apiKey: openaiKey,
      model: process.env.VLM_MODEL ?? "gpt-4o",
      baseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
    };
  }
  if ((forced === "anthropic" || !forced) && anthropicKey) {
    return {
      provider: "anthropic",
      apiKey: anthropicKey,
      model: process.env.VLM_MODEL ?? "claude-sonnet-4-20250514",
      baseUrl: process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com/v1",
    };
  }
  return null;
}

/**
 * Pure position-swap debiasing reconciler:
 *   Pass 1 shows A = orthel, B = elkjs
 *   Pass 2 shows A = elkjs,  B = orthel
 * Only declares a winner when BOTH passes independently agree on the same underlying layout!
 */
export function reconcileSwappedAbVerdict(
  pass1: BlindChoice,
  pass2: BlindChoice,
): { winner: DebiasedWinner; positionConsistent: boolean } {
  if (pass1 === "A" && pass2 === "B") {
    return { winner: "orthel", positionConsistent: true };
  }
  if (pass1 === "B" && pass2 === "A") {
    return { winner: "elkjs", positionConsistent: true };
  }
  if (pass1 === "TIE" && pass2 === "TIE") {
    return { winner: "tie", positionConsistent: true };
  }
  return { winner: "tie-inconsistent", positionConsistent: false };
}

export function buildRubricPrompt(
  caseTitle: string,
  metrics?: QualityMetrics,
): string {
  const metricHint = metrics
    ? `Exact deterministic code metrics (do NOT try to recount these manually—trust them):
- Nodes: ${metrics.nodeCount}, Edges: ${metrics.edgeCount}, Ports: ${metrics.portCount}, Groups: ${metrics.groupCount}
- Exact Edge Crossings: ${metrics.edgeCrossings}
- Total 90-degree Bends: ${metrics.totalBends} (max per edge: ${metrics.maxBendsPerEdge})
- Canvas Area: ${Math.round(metrics.area)} px² (aspect ratio ${metrics.aspectRatio.toFixed(2)})
- Hard Overlaps: ${metrics.nodeOverlapCount}, Edge-Thru-Node: ${metrics.edgeThroughNodeCount}, Label-Node Overlaps: ${metrics.labelNodeOverlapCount}`
    : "";

  return `You are a senior Graph Drawing & Visual Design reviewer evaluating an orthogonal layered diagram ("${caseTitle}").
${metricHint}

Focus strictly on MACRO VISUAL AESTHETICS and ACTIONABLE GEOMETRIC DEFECTS visible in the rendered image (subtle background grid & multi-bend edge ID tags are diagnostic overlays).

Score each of the 6 dimensions from 1 (very poor) to 10 (publication-quality designer diagram):
1. readability: How quickly a human scans the workflow flow from entry to exit.
2. hierarchyClarity: Clean layer progression, alignment of parallel branches, clarity of group containers.
3. edgeClarity: Clean orthogonal channels, minimal tangled bundles, no awkward unnecessary detours or jagged stairs.
4. spatialBalance: Balanced whitespace, harmonious aspect ratio, no huge empty voids paired with cramped clusters.
5. portAndLabelLegibility: Clean spacing of ports and edge labels without crowding or obscuring nearby shapes.
6. aestheticPolish: Overall professional visual polish as if hand-tuned in a modern workflow editor.

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "readability": 1-10,
  "hierarchyClarity": 1-10,
  "edgeClarity": 1-10,
  "spatialBalance": 1-10,
  "portAndLabelLegibility": 1-10,
  "aestheticPolish": 1-10,
  "overallScore": 1-10,
  "summary": "1-2 concise sentences summarizing visual strengths and weaknesses",
  "defects": [
    {
      "severity": "high" | "medium" | "low",
      "area": "edges" | "alignment" | "spacing" | "ports" | "labels" | "groups" | "balance",
      "entities": ["node_or_edge_id_visible_in_image"],
      "description": "Concrete visual problem observed",
      "algorithmicSuggestion": "First-principles geometric/graph-drawing heuristic to fix this"
    }
  ]
}`;
}

export function buildBlindAbPrompt(caseTitle: string): string {
  return `You are a blind aesthetic judge comparing two orthogonal graph layouts of the EXACT SAME diagram ("${caseTitle}"): Layout A (left) and Layout B (right).
Both use identical neutral styling. Judge PURELY on visual clarity, readability, clean orthogonal routing, balanced proportions, and minimal visual clutter.

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "choice": "A" | "B" | "TIE",
  "confidence": "high" | "medium" | "low",
  "reason": "1-2 concise sentences explaining why the chosen layout is visually clearer or why they tie"
}`;
}

export function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error(`VLM response did not contain JSON object: ${rawText.slice(0, 200)}`);
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

function clampScore(v: unknown, fallback = 5): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(10, Math.round(n * 10) / 10));
}

export function parseRubricJson(rawText: string): RubricScores {
  const obj = extractJsonObject(rawText);
  const readability = clampScore(obj.readability);
  const hierarchyClarity = clampScore(obj.hierarchyClarity);
  const edgeClarity = clampScore(obj.edgeClarity);
  const spatialBalance = clampScore(obj.spatialBalance);
  const portAndLabelLegibility = clampScore(obj.portAndLabelLegibility);
  const aestheticPolish = clampScore(obj.aestheticPolish);
  const computedAvg =
    (readability +
      hierarchyClarity +
      edgeClarity +
      spatialBalance +
      portAndLabelLegibility +
      aestheticPolish) /
    6;
  const overallScore = clampScore(obj.overallScore, Math.round(computedAvg * 10) / 10);

  const rawDefects = Array.isArray(obj.defects) ? obj.defects : [];
  const defects: VisualDefect[] = rawDefects.slice(0, 8).map((d) => {
    const rec = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
    return {
      severity:
        rec.severity === "high" || rec.severity === "medium" || rec.severity === "low"
          ? rec.severity
          : "medium",
      area:
        rec.area === "edges" ||
        rec.area === "alignment" ||
        rec.area === "spacing" ||
        rec.area === "ports" ||
        rec.area === "labels" ||
        rec.area === "groups" ||
        rec.area === "balance"
          ? rec.area
          : "edges",
      entities: Array.isArray(rec.entities) ? rec.entities.map(String) : [],
      description: String(rec.description ?? ""),
      algorithmicSuggestion: String(rec.algorithmicSuggestion ?? ""),
    };
  });

  return {
    readability,
    hierarchyClarity,
    edgeClarity,
    spatialBalance,
    portAndLabelLegibility,
    aestheticPolish,
    overallScore,
    summary: String(obj.summary ?? ""),
    defects,
  };
}

export function parseBlindAbJson(rawText: string): BlindPassVerdict {
  const obj = extractJsonObject(rawText);
  const rawChoice = String(obj.choice ?? "TIE").toUpperCase();
  const choice: BlindChoice =
    rawChoice === "A" || rawChoice === "B" || rawChoice === "TIE" ? rawChoice : "TIE";
  const rawConf = String(obj.confidence ?? "medium").toLowerCase();
  const confidence: "high" | "medium" | "low" =
    rawConf === "high" || rawConf === "medium" || rawConf === "low" ? rawConf : "medium";
  return {
    choice,
    confidence,
    reason: String(obj.reason ?? ""),
  };
}

export class VlmHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "VlmHttpError";
  }
}

export function isRetryableVlmError(err: unknown): boolean {
  if (err instanceof VlmHttpError) return err.status === 429 || err.status >= 500;
  // network-level failures (fetch TypeError, ECONNRESET, timeouts)
  return err instanceof TypeError || (err instanceof Error && /ECONN|ETIMEDOUT|fetch failed/i.test(err.message));
}

/** Retry transient VLM failures (HTTP 429 / 5xx / network) with exponential backoff + jitter. */
export async function withVlmRetry<T>(
  fn: () => Promise<T>,
  opts: { maxRetries: number; baseMs: number; sleep?: (ms: number) => Promise<void> },
): Promise<T> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= opts.maxRetries || !isRetryableVlmError(err)) throw err;
      const delay = opts.baseMs * 2 ** attempt + Math.floor(Math.random() * opts.baseMs * 0.25);
      attempt++;
      await sleep(delay);
    }
  }
}

async function callVlmWithPngOnce(
  config: VlmConfig,
  pngPath: string,
  prompt: string,
): Promise<string> {
  const b64 = readFileSync(pngPath).toString("base64");

  if (config.provider === "gemini") {
    const base = (config.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta").replace(
      /\/$/,
      "",
    );
    const url = `${base}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: "image/png", data: b64 } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!resp.ok) {
      throw new VlmHttpError(resp.status, `Gemini API HTTP ${resp.status}: ${await resp.text()}`);
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  }

  if (config.provider === "openai") {
    const base = (config.baseUrl ?? "https://api.openai.com/v1").replace(/\/$/, "");
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:image/png;base64,${b64}` } },
            ],
          },
        ],
      }),
    });
    if (!resp.ok) {
      throw new VlmHttpError(resp.status, `OpenAI API HTTP ${resp.status}: ${await resp.text()}`);
    }
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? "";
  }

  // Anthropic Claude Messages API
  const base = (config.baseUrl ?? "https://api.anthropic.com/v1").replace(/\/$/, "");
  const resp = await fetch(`${base}/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 1200,
      temperature: 0.1,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: "image/png", data: b64 },
            },
            { type: "text", text: prompt },
          ],
        },
      ],
    }),
  });
  if (!resp.ok) {
    throw new VlmHttpError(resp.status, `Anthropic API HTTP ${resp.status}: ${await resp.text()}`);
  }
  const data = (await resp.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  return data.content?.find((c) => c.type === "text")?.text ?? "";
}

async function callVlmWithPng(
  config: VlmConfig,
  pngPath: string,
  prompt: string,
): Promise<string> {
  return withVlmRetry(() => callVlmWithPngOnce(config, pngPath, prompt), {
    maxRetries: GATES.visualReview.vlmMaxRetries,
    baseMs: GATES.visualReview.vlmRetryBaseMs,
  });
}

/**
 * Evaluate a single BlindAbPairArtifact with:
 *   1. 6-Dimension Aesthetic Rubric on `orthelDiagnosticPng`
 *   2. Position-Swapped Blind A/B on `abForwardPng` + `abSwappedPng`
 */
export async function evaluatePairWithVlm(
  config: VlmConfig,
  pair: BlindAbPairArtifact,
): Promise<CaseVlmEvaluation> {
  const [rubricRaw, p1Raw, p2Raw] = await Promise.all([
    callVlmWithPng(
      config,
      pair.orthelDiagnosticPng,
      buildRubricPrompt(pair.title, pair.metrics.orthel),
    ),
    callVlmWithPng(config, pair.abForwardPng, buildBlindAbPrompt(pair.title)),
    callVlmWithPng(config, pair.abSwappedPng, buildBlindAbPrompt(pair.title)),
  ]);

  const rubric = parseRubricJson(rubricRaw);
  const pass1 = parseBlindAbJson(p1Raw);
  const pass2 = parseBlindAbJson(p2Raw);
  const { winner, positionConsistent } = reconcileSwappedAbVerdict(
    pass1.choice,
    pass2.choice,
  );

  return {
    caseId: pair.caseId,
    title: pair.title,
    category: pair.category,
    rubric,
    blindAb: {
      caseId: pair.caseId,
      title: pair.title,
      pass1,
      pass2,
      winner,
      positionConsistent,
    },
  };
}
