import { Module } from '@nestjs/common';
import { GithubModule } from '../github/github.module';
import { SonarqubeModule } from '../sonarqube/sonarqube.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { ClaudeClient } from './claude.client';

@Module({
  imports: [GithubModule, SonarqubeModule],
  controllers: [AiController],
  providers: [ClaudeClient, AiService],
  exports: [AiService],
})
export class AiModule {}
