import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type {
  PostCommentsResponse,
  PreviewCommentsResponse,
  PullRequestRef,
} from '@ai-sonar/shared';
import { postCommentsSchema } from '../ai/ai.schemas';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CommentsService } from './comments.service';

type Body = { ref: PullRequestRef; issueKeys: string[]; suggestionIssueKeys: string[] };

@Controller('github/comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  /** Read-only: where each analysis would be posted (inline/general, create/update). */
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  preview(
    @Body(new ZodValidationPipe(postCommentsSchema)) body: Body,
  ): Promise<PreviewCommentsResponse> {
    return this.comments.preview(body.ref, body.issueKeys, body.suggestionIssueKeys);
  }

  /** Publishes the reviewed analyses as PR comments. Never approves or merges the PR. */
  @Post()
  @HttpCode(HttpStatus.OK)
  post(@Body(new ZodValidationPipe(postCommentsSchema)) body: Body): Promise<PostCommentsResponse> {
    return this.comments.post(body.ref, body.issueKeys, body.suggestionIssueKeys);
  }
}
