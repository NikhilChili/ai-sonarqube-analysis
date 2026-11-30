import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import type { z } from 'zod';
import type { Env } from '../config/env.validation';
import {
  ANALYSIS_JSON_SCHEMA,
  analysisOutputSchema,
  SUGGESTION_JSON_SCHEMA,
  suggestionOutputSchema,
  type AnalysisOutput,
  type SuggestionOutput,
} from './ai.schema';
import { SUGGESTION_SYSTEM_PROMPT, SYSTEM_PROMPT } from './ai.prompt';

const REQUEST_TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2; // SDK retries 408/409/429/5xx and connection errors with backoff + retry-after
const MAX_TOKENS = 16_000;
const MAX_CONCURRENT_REQUESTS = 3;
/** Models that accept server-side `fallbacks: "default"` on the Claude API. */
const FALLBACK_MODELS = new Set([
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-fable-5-1',
  'claude-sonnet-5-5',
]);

export interface ClaudeResult<T = AnalysisOutput> {
  output: T;
  model: string;
}

/** Thin wrapper around the Anthropic SDK: concurrency limit, structured output, safe errors. */
@Injectable()
export class ClaudeClient {
  private readonly logger = new Logger(ClaudeClient.name);
  private readonly client: Anthropic | null;
  readonly model: string | null;
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(config: ConfigService<Env, true>) {
    const apiKey = config.get('ANTHROPIC_API_KEY', { infer: true });
    this.model = config.get('ANTHROPIC_MODEL', { infer: true }) ?? null;
    this.client =
      apiKey && this.model
        ? new Anthropic({ apiKey, timeout: REQUEST_TIMEOUT_MS, maxRetries: MAX_RETRIES })
        : null;
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  assertConfigured(): void {
    if (!this.client || !this.model) {
      throw new ServiceUnavailableException(
        'Claude is not configured. Set ANTHROPIC_API_KEY and ANTHROPIC_MODEL on the backend.',
      );
    }
  }

  /** Explanation + fix suggestion for one issue. */
  analyze(userPrompt: string): Promise<ClaudeResult<AnalysisOutput>> {
    return this.structured(
      SYSTEM_PROMPT,
      userPrompt,
      ANALYSIS_JSON_SCHEMA,
      analysisOutputSchema,
      'analysis',
    );
  }

  /** Exact line replacement for a GitHub Commit suggestion. */
  suggest(userPrompt: string): Promise<ClaudeResult<SuggestionOutput>> {
    return this.structured(
      SUGGESTION_SYSTEM_PROMPT,
      userPrompt,
      SUGGESTION_JSON_SCHEMA,
      suggestionOutputSchema,
      'suggestion',
    );
  }

  /** One structured-output request, validated against `validator`. */
  private async structured<T>(
    system: string,
    userPrompt: string,
    schema: Record<string, unknown>,
    validator: z.ZodType<T>,
    label: string,
  ): Promise<ClaudeResult<T>> {
    this.assertConfigured();
    const client = this.client!;
    const model = this.model!;
    const withFallback = FALLBACK_MODELS.has(model);

    const response = await this.limit(async () => {
      try {
        return await client.beta.messages.create({
          model,
          max_tokens: MAX_TOKENS,
          // Thinking is adaptive by default on current models; effort controls its depth.
          output_config: { effort: 'high', format: { type: 'json_schema', schema } },
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: userPrompt }],
          // Re-run on Anthropic's recommended model if a safety classifier declines the request.
          ...(withFallback
            ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
            : {}),
        });
      } catch (error) {
        throw this.toHttpException(error);
      }
    });

    if (response.stop_reason === 'refusal') {
      throw new BadGatewayException('Claude declined to analyze this issue.');
    }
    if (response.stop_reason === 'max_tokens') {
      throw new BadGatewayException('Claude’s response was cut off. Please try again.');
    }

    const text = response.content
      .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new BadGatewayException(
        'Claude returned a response that is not valid JSON. Please try again.',
      );
    }
    const result = validator.safeParse(parsed);
    if (!result.success) {
      this.logger.warn(
        `Invalid ${label} shape: ${result.error.issues.map((i) => i.path.join('.')).join(', ')}`,
      );
      throw new BadGatewayException(
        'Claude returned an analysis in an unexpected format. Please try again.',
      );
    }
    return { output: result.data, model: response.model };
  }

  /** Bounds concurrent Claude requests from this process to stay well inside rate limits. */
  private async limit<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_CONCURRENT_REQUESTS) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }

  /** Maps SDK errors (most specific first) to safe HTTP errors – never includes the API key. */
  private toHttpException(error: unknown): HttpException {
    const log = (detail: string) => this.logger.warn(`Claude request failed: ${detail}`);
    if (error instanceof Anthropic.APIConnectionTimeoutError) {
      log('timeout');
      return new GatewayTimeoutException('Claude did not respond in time. Please try again.');
    }
    if (error instanceof Anthropic.APIConnectionError) {
      log('connection');
      return new BadGatewayException(
        'Could not reach the Anthropic API. Check the backend network.',
      );
    }
    if (error instanceof Anthropic.AuthenticationError) {
      log('401');
      return new BadGatewayException(
        'Anthropic rejected the configured key. Check ANTHROPIC_API_KEY.',
      );
    }
    if (error instanceof Anthropic.PermissionDeniedError) {
      log('403');
      return new BadGatewayException('The Anthropic API key does not have access to this model.');
    }
    if (error instanceof Anthropic.NotFoundError) {
      log('404');
      return new BadGatewayException(`Model "${this.model}" was not found. Check ANTHROPIC_MODEL.`);
    }
    if (error instanceof Anthropic.RateLimitError) {
      log('429');
      return new HttpException(
        'Claude rate limit reached. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (error instanceof Anthropic.BadRequestError) {
      log(`400 ${error.message.slice(0, 200)}`);
      return new BadGatewayException(`Claude rejected the request: ${error.message.slice(0, 200)}`);
    }
    if (error instanceof Anthropic.APIError) {
      log(String(error.status));
      return new ServiceUnavailableException(
        'Claude is temporarily unavailable or overloaded. Please try again.',
      );
    }
    log('unknown');
    return new BadGatewayException('Unexpected error while contacting Claude.');
  }
}
