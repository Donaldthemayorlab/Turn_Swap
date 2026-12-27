// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";
import { FreeModels } from "../js/free-models.js";
import { ProviderHttpError } from "../runtime/provider-http-error.js";

const OPENROUTER = "https://openrouter.ai/api/v1";
const [GLM, GEMMA, SMALL_GEMMA] = FreeModels.PRIVATE;
const NVIDIA = FreeModels.RECORDED;

// OpenRouter's own replies, shortened.
const SHARED = '{"error":{"message":"Provider returned error","code":429,"metadata":{"limit_source":"upstream_provider_shared_pool"}}}';
const OWN = '{"error":{"message":"Rate limit exceeded: free-models-per-day","code":429,"metadata":{"limit_source":"openrouter_free_tier_per_day"}}}';
const problem = (status, body = "") => ProviderHttpError.fromReply(status, body, OPENROUTER);
const FULL = problem(429, SHARED);

// A chat in which each listed model fails with its error, and any other model answers.
const chatWith = (errors, { allow = false, baseUrl = OPENROUTER } = {}) => {
  const log = { asked: [], reports: [], questions: 0 };
  const llm = {
    baseUrl,
    async chat({ model }) {
      log.asked.push(model);
      if (errors[model]) throw errors[model];
      return { model };
    },
  };
  FreeModels.attach(llm, (busy) => log.reports.push(busy), async () => {
    log.questions += 1;
    return allow;
  });
  return { llm, log, errors };
};

test("a free model with room is the only one asked", async () => {
  const { llm, log } = chatWith({});
  assert.equal((await llm.chat({ model: GEMMA })).model, GEMMA);
  assert.deepEqual(log, { asked: [GEMMA], reports: [], questions: 0 });
});

test("a full model hands over to a private one, which is asked first from then on", async () => {
  const { llm, log } = chatWith({ [GEMMA]: FULL });
  assert.equal((await llm.chat({ model: GEMMA })).model, GLM);
  assert.equal((await llm.chat({ model: GEMMA })).model, GLM);
  assert.deepEqual(log, { asked: [GEMMA, GLM, GLM], reports: [true, false], questions: 0 });
});

test("a model that is down or gone hands over too", async () => {
  for (const error of [problem(404), problem(502), problem(503)]) {
    const { llm } = chatWith({ [GEMMA]: error });
    assert.equal((await llm.chat({ model: GEMMA })).model, GLM);
  }
});

test("when the private models are full, nothing goes to NVIDIA until the visitor agrees", async () => {
  const { llm, log } = chatWith({ [GEMMA]: FULL, [GLM]: FULL, [SMALL_GEMMA]: FULL });
  await assert.rejects(llm.chat({ model: GEMMA }), { message: FreeModels.DECLINED });
  assert.equal(log.questions, 1);
  assert.ok(!log.asked.includes(NVIDIA));
  assert.equal(log.reports.at(-1), false);
});

test("after a yes, the visitor is not asked again", async () => {
  const { llm, log, errors } = chatWith({ [GEMMA]: FULL, [GLM]: FULL, [SMALL_GEMMA]: FULL }, { allow: true });
  assert.equal((await llm.chat({ model: GEMMA })).model, NVIDIA);
  assert.equal((await llm.chat({ model: GEMMA })).model, NVIDIA);
  assert.equal(log.questions, 1);
  errors[NVIDIA] = FULL;
  await assert.rejects(llm.chat({ model: GEMMA }), /has reached its limit/);
  assert.equal(log.questions, 1);
});

test("a used-up allowance, a refused key and a paid model never go to another model", async () => {
  for (const [model, error] of [[GEMMA, problem(429, OWN)], [GEMMA, problem(401)], ["openai/gpt-5.5", FULL]]) {
    const { llm, log } = chatWith({ [model]: error }, { allow: true });
    await assert.rejects(llm.chat({ model }), error);
    assert.deepEqual(log.asked, [model]);
  }
});

test("another AI provider's chat is left alone", async () => {
  const { llm, log } = chatWith({ [GEMMA]: FULL }, { baseUrl: "https://api.otari.ai/api/v1" });
  await assert.rejects(llm.chat({ model: GEMMA }), FULL);
  assert.deepEqual(log.asked, [GEMMA]);
});
