const create = jest.fn();

jest.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status?: number;
  }
  const Client = jest.fn(() => ({ messages: { create } }));
  return { __esModule: true, default: Object.assign(Client, { APIError }) };
});
jest.mock("@google-cloud/speech", () => ({
  __esModule: true,
  default: { SpeechClient: jest.fn() },
}));
jest.mock("../config/secrets", () => ({
  getSecret: jest.fn().mockResolvedValue("test-key"),
}));

import { chatCompletion } from "../services/openai";
import { AI_MAX_TOKENS, AI_MODEL } from "../config/constants";

const usage = { input_tokens: 10, output_tokens: 20 };
const messages = [
  { role: "system", content: "You are a coach." },
  { role: "user", content: "I go to Asakusa yesterday." },
];

beforeEach(() => create.mockReset());

test("sends only parameters the current model accepts", async () => {
  create.mockResolvedValue({
    content: [{ type: "text", text: "OK" }],
    stop_reason: "end_turn",
    usage,
  });
  await chatCompletion(messages);
  const params = create.mock.calls[0][0];
  expect(params.model).toBe(AI_MODEL);
  expect(params.max_tokens).toBe(AI_MAX_TOKENS);
  expect(params.system).toBe("You are a coach.");
  expect(params.messages).toEqual([messages[1]]);
  for (const key of ["temperature", "top_p", "top_k"]) {
    expect(params).not.toHaveProperty(key);
  }
});

test("returns the text that follows a thinking block", async () => {
  create.mockResolvedValue({
    content: [
      { type: "thinking", thinking: "...", signature: "s" },
      { type: "text", text: "I went to Asakusa yesterday." },
    ],
    stop_reason: "end_turn",
    usage,
  });
  const result = await chatCompletion(messages);
  expect(result.text).toBe("I went to Asakusa yesterday.");
  expect(result.usage).toEqual({ promptTokens: 10, completionTokens: 20 });
});

test.each([
  ["max_tokens", [{ type: "thinking", thinking: "...", signature: "s" }]],
  ["refusal", []],
])("throws instead of returning an empty reply (%s)", async (stop_reason, content) => {
  create.mockResolvedValue({ content, stop_reason, usage });
  await expect(chatCompletion(messages)).rejects.toThrow(stop_reason);
  expect(create).toHaveBeenCalledTimes(1);
});
