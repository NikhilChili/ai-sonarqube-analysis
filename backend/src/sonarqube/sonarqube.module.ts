import { Module } from '@nestjs/common';
import { GithubModule } from '../github/github.module';
import { SonarqubeClient } from './sonarqube.client';
import { SonarqubeController } from './sonarqube.controller';
import { SonarqubeService } from './sonarqube.service';

@Module({
  imports: [GithubModule],
  controllers: [SonarqubeController],
  providers: [SonarqubeClient, SonarqubeService],
  exports: [SonarqubeService],
})
export class SonarqubeModule {}
