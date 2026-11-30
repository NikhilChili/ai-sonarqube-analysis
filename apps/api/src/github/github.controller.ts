import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { PullRequestRef, PullRequestResponse } from '@ai-sonar/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { inspectPullRequestSchema } from './github.schemas';
import { GithubService } from './github.service';

@Controller('github')
export class GithubController {
  constructor(private readonly githubService: GithubService) {}

  /** Fetches PR metadata and changed files (with diffs). Read-only – nothing is written to GitHub. */
  @Post('pull-request')
  @HttpCode(HttpStatus.OK)
  getPullRequest(
    @Body(new ZodValidationPipe(inspectPullRequestSchema)) ref: PullRequestRef,
  ): Promise<PullRequestResponse> {
    return this.githubService.getPullRequest(ref);
  }
}
