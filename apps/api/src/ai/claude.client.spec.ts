import { BadGatewayException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import type { Env } from '../config/env.validation';
import { ClaudeClient } from './claude.client';

const validOutput = {
  explanation: 'Uses || as a default.',
  impact: '0 is replaced.',
  suggestedFix: 'const x = a ?? b;',
  fixExplanation: '?? only replaces null/undefined.',
  risk: '0 and "" are now kept.',
  confidence: 'high',
};

function setup(env: Record<string, string | undefined>, response?: unknown, error?: unknown) {
  const config = { get: (key: string) => env[key] } as unknown as ConfigService<Env, true>;
  const client = new ClaudeClient(config);
  const create = jest.fn(() =>
    error ? Promise.reject(error as Error) : Promise.resolve(response),
  );
  // Replace the SDK client with a stub so no network request is made.
  (client as unknown as { client: unknown }).client = { beta: { messages: { create } } };
  return { client, create };
}

const env = { ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_MODEL: 'claude-opus-5-5' };
const message = (text: string, stop_reason = 'end_turn') => ({
  model: 'claude-opus-5-5',
  stop_reason,
  content: [{ type: 'text', text }],
});

describe('ClaudeClient', () => {
  it('is not configured without a key or model', async () => {
    const config = { get: () => undefined } as unknown as ConfigService<Env, true>;
    const client = new ClaudeClient(config);
    expect(client.isConfigured).toBe(false);
    await expect(client.analyze('x')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('requests structured output with a cached system prompt and server-side fallbacks', async () => {
    const { client, create } = setup(env, message(JSON.stringify(validOutput)));

    const result = await client.analyze('issue prompt');

    expect(result).toEqual({ output: validOutput, model: 'claude-opus-5-5' });
    const [params] = create.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(params).toMatchObject({
      model: 'claude-opus-5-5',
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: { type: 'json_schema' } },
      messages: [{ role: 'user', content: 'issue prompt' }],
    });
    expect((params.system as { cache_control: unknown }[])[0].cache_control).toEqual({
      type: 'ephemeral',
    });
    expect(params).not.toHaveProperty('thinking');
  });

  it('omits fallbacks for models that do not support them', async () => {
    const { client, create } = setup(
      { ...env, ANTHROPIC_MODEL: 'claude-haiku-5-5' },
      message(JSON.stringify(validOutput)),
    );
    await client.analyze('x');
    const [params] = create.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(params).not.toHaveProperty('fallbacks');
    expect(params).not.toHaveProperty('betas');
  });

  it.each([
    ['refusal', message('', 'refusal'), /declined/],
    ['truncation', message('{"explanation":', 'max_tokens'), /cut off/],
    ['invalid JSON', message('not json'), /not valid JSON/],
    [
      'wrong shape',
      message(JSON.stringify({ ...validOutput, confidence: 'certain' })),
      /unexpected format/,
    ],
    [
      'extra fields',
      message(JSON.stringify({ ...validOutput, shell: 'rm -rf /' })),
      /unexpected format/,
    ],
  ])('rejects a %s response', async (_, response, pattern) => {
    const { client } = setup(env, response);
    await expect(client.analyze('x')).rejects.toThrow(pattern);
  });

  it.each([
    [
      new Anthropic.AuthenticationError(401, undefined, 'bad key', new Headers()),
      HttpStatus.BAD_GATEWAY,
      /ANTHROPIC_API_KEY/,
    ],
    [
      new Anthropic.NotFoundError(404, undefined, 'no model', new Headers()),
      HttpStatus.BAD_GATEWAY,
      /ANTHROPIC_MODEL/,
    ],
    [
      new Anthropic.RateLimitError(429, undefined, 'slow down', new Headers()),
      HttpStatus.TOO_MANY_REQUESTS,
      /rate limit/,
    ],
    [
      new Anthropic.InternalServerError(529, undefined, 'overloaded', new Headers()),
      HttpStatus.SERVICE_UNAVAILABLE,
      /overloaded/,
    ],
    [new Anthropic.APIConnectionTimeoutError(), HttpStatus.GATEWAY_TIMEOUT, /did not respond/],
  ])('maps SDK error %#', async (error, status, pattern) => {
    const { client } = setup(env, undefined, error);
    const failure = (await client.analyze('x').catch((e: unknown) => e)) as BadGatewayException;
    expect(failure.getStatus()).toBe(status);
    expect(failure.message).toMatch(pattern);
    expect(failure.message).not.toContain('sk-ant-test');
  });
});
