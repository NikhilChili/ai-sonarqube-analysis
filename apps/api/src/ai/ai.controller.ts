import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { CommitSuggestion, IssueAnalysis, PullRequestRef } from '@ai-sonar/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { analyzeIssueSchema } from './ai.schemas';
import { AiService } from './ai.service';

@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  /** Claude explanation and fix suggestion for one SonarQube issue of the PR. */
  @Post('analyze-issue')
  @HttpCode(HttpStatus.OK)
  analyzeIssue(
    @Body(new ZodValidationPipe(analyzeIssueSchema))
    body: {
      ref: PullRequestRef;
      issueKey: string;
    },
  ): Promise<IssueAnalysis> {
    return this.aiService.analyzeIssue(body.ref, body.issueKey);
  }

  /** Optional: exact line replacement for a one-click GitHub "Commit suggestion". */
  @Post('commit-suggestion')
  @HttpCode(HttpStatus.OK)
  commitSuggestion(
    @Body(new ZodValidationPipe(analyzeIssueSchema))
    body: {
      ref: PullRequestRef;
      issueKey: string;
    },
  ): Promise<CommitSuggestion> {
    return this.aiService.prepareCommitSuggestion(body.ref, body.issueKey);
  }
}
