import type { Usage } from "@anvia/core";
import * as p from "@clack/prompts";

import { createSupportAgent, lens, type SupportAgent } from "./agent";
import { env } from "./config";
import { listModels } from "./model";
import { toolTimer } from "./utils/tool-timer";

const SESSION_ID = `cli-${crypto.randomUUID().slice(0, 8)}`;
const USER_ID = "student_local";

function trace(name: string, tags: string[]) {
  return {
    name,
    userId: USER_ID,
    sessionId: SESSION_ID,
    tags: ["assignment-2", ...tags],
    version: "v1",
  };
}

function usageRow(label: string, usage: Usage, ms: number) {
  return {
    run: label,
    ms: Math.round(ms),
    input: usage.inputTokens,
    output: usage.outputTokens,
    total: usage.totalTokens,
    cacheWrite: usage.cacheCreationInputTokens,
    cacheRead: usage.cachedInputTokens,
  };
}

async function time<T>(run: () => Promise<T>) {
  const startedAt = performance.now();
  const result = await run();
  return { result, ms: performance.now() - startedAt };
}

// 1. Model inventory + allow-list
async function cmdModels() {
  p.log.step("listModels() vs allow-list");
  const models = await listModels();
  console.table(models);
  p.log.info(`Selected model: ${env.ANTHROPIC_MODEL}`);
}

// 1. Compare low vs high reasoningEffort on the same prompt
async function cmdReasoning(agent: SupportAgent) {
  p.log.step("reasoningEffort: low vs high");
  const prompt =
    "Order A-102 is still processing. The customer asks whether they should cancel and re-order with express shipping to get it before 1 Dec 2026. Reason about the policy and give a recommendation. Do not call tools.";
  const rows = [];
  for (const effort of ["low", "high"] as const) {
    const { result, ms } = await time(() =>
      agent.generate({
        prompt,
        controls: { reasoningEffort: effort },
        trace: trace(`reasoning-${effort}`, ["reasoning"]),
      }),
    );
    rows.push({
      effort,
      ...usageRow(`reasoning-${effort}`, result.usage, ms),
      traceId: result.trace?.traceId,
    });
  }
  console.table(rows);
  const [low, high] = rows;
  if (low && high) {
    p.log.info(
      `Diff (high - low): output ${high.output - low.output} tokens, total ${high.total - low.total} tokens, ${high.ms - low.ms} ms`,
    );
  }
}

// 2. Benchmark toolConcurrency 1 vs 3 with three independent lookups in one turn
async function cmdBench(agent: SupportAgent) {
  p.log.step("toolConcurrency: 1 vs 3");
  const prompt = "Give me the status of orders A-100, A-101 and A-102. Use get_order only.";
  const rows = [];
  for (const concurrency of [1, 3]) {
    toolTimer.reset();
    const { result, ms } = await time(() =>
      agent.generate({
        prompt,
        toolConcurrency: concurrency,
        controls: { reasoningEffort: "low" },
        trace: trace(`bench-concurrency-${concurrency}`, ["benchmark"]),
      }),
    );
    rows.push({
      toolConcurrency: concurrency,
      toolCalls: toolTimer.calls,
      toolPhaseMs: Math.round(toolTimer.elapsedMs),
      totalMs: Math.round(ms),
      tokens: result.usage.totalTokens,
      traceId: result.trace?.traceId,
    });
  }
  console.table(rows);
  const [seq, par] = rows;
  if (seq && par) {
    p.log.info(
      `Tool phase speedup: ${seq.toolPhaseMs} ms -> ${par.toolPhaseMs} ms (${(seq.toolPhaseMs / Math.max(par.toolPhaseMs, 1)).toFixed(2)}x)`,
    );
  }
}

// Bonus: same static prefix twice; second run should read from Anthropic's prompt cache
async function cmdCache(agent: SupportAgent) {
  p.log.step("Anthropic promptCache: two identical-prefix runs");
  const rows = [];
  for (const label of ["cache-1st", "cache-2nd"]) {
    const { result, ms } = await time(() =>
      agent.generate({
        prompt: "In one sentence: how long do e-wallet refunds take?",
        controls: { reasoningEffort: "low" },
        trace: trace(label, ["cache"]),
      }),
    );
    rows.push(usageRow(label, result.usage, ms));
  }
  console.table(rows);
  const hit = rows[1]?.cacheRead ?? 0;
  if (hit > 0) p.log.success(`Cache hit: ${hit} input tokens read from cache`);
  else p.log.warn("No cache hit (prefix too short, or cache expired / not yet written)");
}

// 2 + 3. Approval flow, traced in Lens, then scored with user feedback
async function cmdChat(agent: SupportAgent, prompt: string) {
  p.log.step(`Traced run: "${prompt}"`);
  const runTrace = trace("order-support-chat", ["chat", "approval"]);

  const startedAt = performance.now();
  let result = await agent.generate({ prompt, toolConcurrency: 3, trace: runTrace });
  while (result.type === "interaction" && result.interaction.type === "tool-approval") {
    if (result.text) p.log.message(result.text);
    const { toolName, input } = result.interaction;
    const approved = await p.confirm({ message: `Approve ${toolName} ${JSON.stringify(input)}?` });
    if (p.isCancel(approved)) process.exit(0);
    result = await agent.generate({
      continuation: result.continuation,
      response: {
        type: "tool-approval",
        approved,
        reason: approved ? undefined : "Rejected by operator",
      },
      toolConcurrency: 3,
      trace: runTrace,
    });
  }

  if (result.type !== "response") {
    p.log.error(`Run ended as ${result.type}`);
    return;
  }

  p.log.message(result.output);
  console.table([
    usageRow("chat (incl. approval wait)", result.usage, performance.now() - startedAt),
  ]);

  const traceId = result.trace?.traceId;
  if (!traceId) {
    p.log.warn("Lens disabled (no ANVIA_LENS_* env); skipping score");
    return;
  }
  const helpful = await p.confirm({ message: "Was this answer helpful?" });
  await lens.score({
    traceId,
    name: "user-feedback",
    value: helpful === true ? 1 : 0,
    dataType: "BOOLEAN",
    source: "end_user",
  });
  p.log.success(`traceId: ${traceId} (scored user-feedback=${helpful === true ? 1 : 0})`);
}

const [command = "all", ...rest] = Bun.argv.slice(2);
const chatPrompt =
  rest.join(" ") || "Where is order A-100? Also, please refund A-102, I changed my mind.";

p.intro(`Observed order-support agent (session ${SESSION_ID})`);
try {
  if (command === "models") {
    await cmdModels();
  } else {
    const agent = await createSupportAgent(env.ANTHROPIC_MODEL);
    if (command === "reasoning") await cmdReasoning(agent);
    else if (command === "bench") await cmdBench(agent);
    else if (command === "cache") await cmdCache(agent);
    else if (command === "chat") await cmdChat(agent, chatPrompt);
    else if (command === "all") {
      await cmdModels();
      await cmdReasoning(agent);
      await cmdBench(agent);
      await cmdCache(agent);
      await cmdChat(agent, chatPrompt);
    } else {
      throw new Error(
        `Unknown command "${command}". Use: models | reasoning | bench | cache | chat [prompt] | all`,
      );
    }
  }
  // Short-lived CLI: deliver buffered spans and scores before exit
  await lens.flush();
  p.outro("Done. Lens flushed (no-op when Lens env is unset).");
} catch (error) {
  p.log.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await lens.close();
}
