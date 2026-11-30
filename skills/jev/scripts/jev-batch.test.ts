import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  answerRankValue,
  estimateBatchTokens,
  formatSummary,
  materializeAssets,
  parseEnvValue,
  parseItemsJsonl,
  parseQuestionsConfig,
  readResults,
  resolveApiKey,
  type ResultLine,
} from "./jev-batch.ts";

describe("parseEnvValue and resolveApiKey", () => {
  it("extracts only the requested key and strips quotes", () => {
    const content = [
      "# comment",
      "OTHER_KEY=secret1",
      'TYPESAFE_API_KEY="ts_test_123"',
      "export ANOTHER='abc'",
    ].join("\n");
    assert.equal(parseEnvValue(content, "TYPESAFE_API_KEY"), "ts_test_123");
    assert.equal(parseEnvValue(content, "ANOTHER"), "abc");
    assert.equal(parseEnvValue(content, "MISSING"), undefined);
  });

  it("prefers shell env over files and checks fallback files in order", () => {
    const dir = mkdtempSync(join(tmpdir(), "jev-test-"));
    try {
      const f1 = join(dir, "a.env");
      const f2 = join(dir, "b.env");
      writeFileSync(f1, "OTHER=1\n");
      writeFileSync(f2, "TYPESAFE_API_KEY=from_file\n");

      assert.deepEqual(resolveApiKey({ TYPESAFE_API_KEY: "from_env" }, [f1, f2]), {
        key: "from_env",
        source: "environment",
      });
      assert.deepEqual(resolveApiKey({}, [f1, f2]), {
        key: "from_file",
        source: f2,
      });
      assert.equal(resolveApiKey({}, [f1]), null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("parseQuestionsConfig", () => {
  it("accepts bare question maps and wrapper objects with model", () => {
    const bare = parseQuestionsConfig(
      {
        relevant: { type: "noul", instructions: "Mentions SSO?" },
        severity: { type: "score", instructions: "How severe?", criteria: ["Minor", "Major"] },
        theme: { type: "choice", instructions: "Theme?", criteria: { auth: "Auth", billing: "Billing" } },
        button: { type: "box", instructions: "Locate submit button" },
      },
      "q.json",
    );
    assert.equal(bare.model, undefined);
    assert.deepEqual(Object.keys(bare.questions), ["relevant", "severity", "theme", "button"]);

    const wrapped = parseQuestionsConfig(
      {
        model: "jev-1.14.0",
        questions: {
          ok: { type: "noul", instructions: "Valid?", criteria: { true: "Yes", false: "No" } },
        },
      },
      "q.json",
    );
    assert.equal(wrapped.model, "jev-1.14.0");
    assert.equal(wrapped.questions.ok?.type, "noul");
  });

  it("rejects invalid question shapes", () => {
    assert.throws(() => parseQuestionsConfig({ a: { type: "score", instructions: "x", criteria: ["only one"] } }, "q"), /2 to 10/);
    assert.throws(() => parseQuestionsConfig({ a: { type: "choice", instructions: "x", criteria: {} } }, "q"), /1 to 255/);
    assert.throws(() => parseQuestionsConfig({ a: { type: "box", instructions: "x", criteria: ["bad"] } }, "q"), /do not take criteria/);
    assert.throws(() => parseQuestionsConfig({ a: { type: "noul", instructions: "x", criteria: { true: "only true" } } }, "q"), /"true" and "false"/);
  });
});

describe("parseItemsJsonl and materializeAssets", () => {
  it("parses valid JSONL items and rejects duplicate ids", () => {
    const items = parseItemsJsonl(
      [
        JSON.stringify({ id: "t-1", state: "Hello", meta: { url: "https://example.com/1" } }),
        "",
        JSON.stringify({ id: 2, state: { title: "Bug" } }),
      ].join("\n"),
      "items.jsonl",
    );
    assert.equal(items.length, 2);
    assert.equal(items[1]?.id, "2");

    assert.throws(
      () => parseItemsJsonl('{"id":"a","state":"1"}\n{"id":"a","state":"2"}\n', "dup.jsonl"),
      /duplicate id "a"/,
    );
  });

  it("loads path-based image assets as base64 with inferred format", () => {
    const dir = mkdtempSync(join(tmpdir(), "jev-img-"));
    try {
      const imgPath = join(dir, "shot.png");
      writeFileSync(imgPath, Buffer.from([1, 2, 3, 4]));
      const wire = materializeAssets({ photo: { type: "image", path: "shot.png" } }, dir);
      assert.deepEqual(wire.photo, { type: "image", format: "png", data_base64: Buffer.from([1, 2, 3, 4]).toString("base64") });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("estimateBatchTokens, readResults, and formatSummary", () => {
  it("estimates tokens and formats sorted summaries", () => {
    const est = estimateBatchTokens(
      [{ id: "1", state: "a".repeat(400) }],
      { relevant: { type: "noul", instructions: "Is this relevant?" } },
    );
    assert.ok(est.estimatedInputTokens > 100);
    assert.ok(est.estimatedCostUsd > 0);

    const results: ResultLine[] = [
      {
        id: "low",
        model: "jev-1.14.0",
        answers: {
          relevant: { type: "noul", noul: 0.12 },
          theme: { type: "choice", choice: "billing", confidence: 0.9, probabilities: { auth: 0.05, billing: 0.95 } },
        },
        usage: { input_tokens: 100, output_tokens: 10 },
      },
      {
        id: "high",
        model: "jev-1.14.0",
        answers: {
          relevant: { type: "noul", noul: 0.94 },
          theme: { type: "choice", choice: "auth", confidence: 0.85, probabilities: { auth: 0.9, billing: 0.1 } },
        },
        usage: { input_tokens: 200, output_tokens: 10 },
        meta: { title: "SSO timeout" },
      },
    ];

    assert.equal(answerRankValue(results[0]?.answers.theme, "auth"), 0.05);
    const out = formatSummary(results, { sort: "relevant", min: 0.5, top: 5 });
    assert.match(out, /Results: 2 items/);
    assert.match(out, /relevant \(noul\): >=0\.7: 1, 0\.3\.\.0\.7: 0, <=0\.3: 1/);
    assert.match(out, /Top 1 of 1 matching items by relevant:/);
    assert.match(out, /0\.940\thigh/);

    const dir = mkdtempSync(join(tmpdir(), "jev-res-"));
    try {
      const p = join(dir, "out.jsonl");
      writeFileSync(p, `${JSON.stringify(results[0])}\n${JSON.stringify(results[1])}\n`);
      assert.equal(readResults(p).length, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
