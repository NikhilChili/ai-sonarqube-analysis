import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { GithubModule } from '../github/github.module';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';

@Module({
  imports: [AiModule, GithubModule],
  controllers: [CommentsController],
  providers: [CommentsService],
})
export class CommentsModule {}
