import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildFullCorpus } from "../src/corpus/topologies.js";
import {
  renderBeforeAfterSvg,
  renderBlindAbCompositeSvg,
  renderLayoutToSvg,
} from "../src/reports/svg-renderer.js";
import { runDifferentialCase } from "../src/shadow/shadow-replay.js";
import {
  compareAgainstBaseline,
  saveBaselineSnapshot,
} from "../src/visual/baseline-diff.js";
import {
  exportVisualReviewPack,
  rasterizeSvgToPng,
} from "../src/visual/png-exporter.js";
import {
  buildBlindAbPrompt,
  buildRubricPrompt,
  parseBlindAbJson,
  parseRubricJson,
  reconcileSwappedAbVerdict,
} from "../src/visual/vlm-judge.js";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function assertValidPng(buf: Uint8Array): void {
  expect(buf.byteLength).toBeGreaterThan(256);
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    expect(buf[i]).toBe(PNG_MAGIC[i]);
  }
}

describe("08. Multimodal Visual Pipeline (@resvg/resvg-js PNG, Blind A/B Debiasing, Before/After Diff, VLM Rubric)", () => {
  it("rasterizes SoM diagnostic SVG, neutral Blind A/B SVG, and Before/After SVG into crisp valid PNGs with zero engine leakage in blind mode", async () => {
    const ragCase = buildFullCorpus().find((c) => c.id === "real-ai-rag-pipeline")!;
    const report = await runDifferentialCase(ragCase);
    expect(report.orthel.ok && report.elkjs?.ok).toBe(true);

    // 1. Standalone SoM Diagnostic PNG
    const somSvg = renderLayoutToSvg(report.orthel.layout!, report.orthel.invariants, {
      theme: "engine",
      somAnnotations: true,
      fixedWidth: 1200,
      fixedHeight: 720,
    });
    expect(somSvg).toContain("som-grid");
    const somPng = rasterizeSvgToPng(somSvg, { width: 1200 });
    assertValidPng(somPng.png);
    expect(somPng.width).toBe(1200);

    // 2. Blind A/B composite SVG must NEVER leak engine names in visible labels
    const blindSvg = renderBlindAbCompositeSvg(
      ragCase.title,
      report.orthel.layout!,
      report.elkjs!.layout!,
      "Layout A",
      "Layout B",
    );
    expect(blindSvg).toContain("Layout A");
    expect(blindSvg).toContain("Layout B");
    // Strip internal marker IDs before verifying visible text has zero brand hints
    const visibleText = blindSvg.replace(/<defs>[\s\S]*?<\/defs>/g, "").replace(/marker-end="[^"]*"/g, "");
    expect(visibleText.toLowerCase()).not.toContain("elkjs");
    expect(visibleText.toLowerCase()).not.toContain("orthel");

    const blindPng = rasterizeSvgToPng(blindSvg, { width: 1600 });
    assertValidPng(blindPng.png);
    expect(blindPng.width).toBe(1600);

    // 3. Before / After SVG -> PNG
    const baSvg = renderBeforeAfterSvg(
      ragCase.title,
      report.orthel.layout!,
      report.orthel.layout!,
      report.orthel.metrics!,
      report.orthel.metrics!,
    );
    const baPng = rasterizeSvgToPng(baSvg, { width: 1600 });
    assertValidPng(baPng.png);
  });

  it("enforces Position-Swap Debiasing accurately for Blind A/B judgments", () => {
    // Consistent orthel win (A in pass1 where A=orthel, B in pass2 where B=orthel)
    expect(reconcileSwappedAbVerdict("A", "B")).toEqual({
      winner: "orthel",
      positionConsistent: true,
    });
    // Consistent elkjs win
    expect(reconcileSwappedAbVerdict("B", "A")).toEqual({
      winner: "elkjs",
      positionConsistent: true,
    });
    // Consistent tie
    expect(reconcileSwappedAbVerdict("TIE", "TIE")).toEqual({
      winner: "tie",
      positionConsistent: true,
    });
    // Position bias (always picks left pane A, or always picks right pane B)
    expect(reconcileSwappedAbVerdict("A", "A")).toEqual({
      winner: "tie-inconsistent",
      positionConsistent: false,
    });
    expect(reconcileSwappedAbVerdict("B", "B")).toEqual({
      winner: "tie-inconsistent",
      positionConsistent: false,
    });
    expect(reconcileSwappedAbVerdict("A", "TIE")).toEqual({
      winner: "tie-inconsistent",
      positionConsistent: false,
    });
  });

  it("parses and validates 6-Dimension Aesthetic Rubric JSON & Blind A/B JSON robustly", () => {
    const prompt = buildRubricPrompt("Test Graph");
    expect(prompt).toContain("readability");
    expect(prompt).toContain("algorithmicSuggestion");
    expect(buildBlindAbPrompt("Test Graph")).toContain('"choice"');

    const parsedRubric = parseRubricJson(`\`\`\`json
    {
      "readability": 8.5,
      "hierarchyClarity": 9,
      "edgeClarity": 6.5,
      "spatialBalance": 8,
      "portAndLabelLegibility": 11,
      "aestheticPolish": 7.5,
      "overallScore": 8.1,
      "summary": "Clean left-to-right hierarchy with minor fan-out channel crossings.",
      "defects": [
        {
          "severity": "medium",
          "area": "edges",
          "entities": ["e_0", "e_1"],
          "description": "Fan-out channel segments cross unnecessarily.",
          "algorithmicSuggestion": "Sort channel tracks monotonically by target Y."
        }
      ]
    }
    \`\`\``);
    expect(parsedRubric.readability).toBe(8.5);
    expect(parsedRubric.portAndLabelLegibility).toBe(10); // clamped to [1, 10]
    expect(parsedRubric.defects.length).toBe(1);
    expect(parsedRubric.defects[0]!.entities).toEqual(["e_0", "e_1"]);

    const parsedAb = parseBlindAbJson(`{"choice":"a","confidence":"HIGH","reason":"Cleaner routing"}`);
    expect(parsedAb).toEqual({
      choice: "A",
      confidence: "high",
      reason: "Cleaner routing",
    });
  });

  it("exports full Visual Review Pack and executes Before/After Baseline Diff end-to-end", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "orthel-bench-vis-"));
    try {
      const sample = buildFullCorpus().filter((c) =>
        ["dag-simple-diamond", "real-ai-rag-pipeline"].includes(c.id),
      );
      const reports = [];
      for (const c of sample) reports.push(await runDifferentialCase(c));

      const packDir = join(tmp, "pack");
      const manifest = exportVisualReviewPack(reports, packDir, 2);
      expect(manifest.selectedCount).toBe(2);
      for (const p of manifest.pairs) {
        expect(existsSync(p.orthelDiagnosticPng)).toBe(true);
        expect(existsSync(p.abForwardPng)).toBe(true);
        expect(existsSync(p.abSwappedPng)).toBe(true);
      }
      expect(existsSync(join(packDir, "AGENT_VISUAL_REVIEW.md"))).toBe(true);

      // Baseline save + diff roundtrip
      const baseFile = join(tmp, "baseline.json");
      saveBaselineSnapshot(baseFile, "test-base", reports);
      const diffDir = join(tmp, "diff");
      const diff = compareAgainstBaseline(baseFile, reports, diffDir, true);
      expect(diff.totalCompared).toBe(2);
      expect(diff.unchangedCount).toBe(2);
      expect(diff.regressedCount).toBe(0);
      expect(existsSync(join(diffDir, "before-after.md"))).toBe(true);
      expect(existsSync(join(diffDir, "png/dag-simple-diamond-before-after.png"))).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
