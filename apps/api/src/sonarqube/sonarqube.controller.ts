import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { PullRequestIssuesResponse, PullRequestRef } from '@ai-sonar/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { inspectPullRequestSchema } from '../github/github.schemas';
import { SonarqubeService } from './sonarqube.service';

@Controller('sonarqube')
export class SonarqubeController {
  constructor(private readonly sonarqubeService: SonarqubeService) {}

  /** SonarQube issues related to a Pull Request. Read-only. */
  @Post('pull-request-issues')
  @HttpCode(HttpStatus.OK)
  getPullRequestIssues(
    @Body(new ZodValidationPipe(inspectPullRequestSchema)) ref: PullRequestRef,
  ): Promise<PullRequestIssuesResponse> {
    return this.sonarqubeService.getPullRequestIssues(ref);
  }
}
