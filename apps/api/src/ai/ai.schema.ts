import { AI_CONFIDENCE_LEVELS } from '@ai-sonar/shared';
import { z } from 'zod';

/** JSON schema sent as `output_config.format` – the model's part of the analysis only. */
export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    explanation: {
      type: 'string',
      description: 'Why SonarQube reports this issue in this specific code.',
    },
    impact: { type: 'string', description: 'Potential impact on the code if left as is.' },
    suggestedFix: {
      type: 'string',
      description:
        'Corrected code for the highlighted lines, in the same language and style. Plain code, no markdown fences or line numbers. Empty string if no safe fix can be proposed from the given context.',
    },
    fixExplanation: {
      type: 'string',
      description: 'Why the suggested fix resolves the issue and is better.',
    },
    risk: {
      type: 'string',
      description: 'Possible behavior changes or risks of applying the fix, and what to test.',
    },
    confidence: {
      type: 'string',
      enum: [...AI_CONFIDENCE_LEVELS],
      description: 'Confidence that the fix is correct given the provided context.',
    },
  },
  required: ['explanation', 'impact', 'suggestedFix', 'fixExplanation', 'risk', 'confidence'],
  additionalProperties: false,
} as const;

const text = (max: number) => z.string().trim().max(max);

/** Server-side validation of the model output – never trust the shape blindly. */
export const analysisOutputSchema = z
  .object({
    explanation: text(4_000).min(1),
    impact: text(4_000).min(1),
    suggestedFix: z.string().max(12_000),
    fixExplanation: text(4_000),
    risk: text(4_000).min(1),
    confidence: z.enum(AI_CONFIDENCE_LEVELS),
  })
  .strict();

export type AnalysisOutput = z.infer<typeof analysisOutputSchema>;

/** JSON schema for a one-click GitHub suggestion: an exact replacement of the given lines. */
export const SUGGESTION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    applicable: {
      type: 'boolean',
      description:
        'False when the issue cannot be resolved safely by replacing only the given lines.',
    },
    replacement: {
      type: 'string',
      description:
        'New text for exactly the given lines (all of them, nothing outside), preserving indentation. Empty string deletes the lines. Empty when not applicable.',
    },
    reason: {
      type: 'string',
      description: 'One sentence: what the replacement changes, or why it is not applicable.',
    },
  },
  required: ['applicable', 'replacement', 'reason'],
  additionalProperties: false,
} as const;

export const suggestionOutputSchema = z
  .object({
    applicable: z.boolean(),
    replacement: z.string().max(20_000),
    reason: text(1_000),
  })
  .strict();

export type SuggestionOutput = z.infer<typeof suggestionOutputSchema>;
