import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { CommentsModule } from './comments/comments.module';
import { validateEnv } from './config/env.validation';
import { GithubModule } from './github/github.module';
import { HealthModule } from './health/health.module';
import { SonarqubeModule } from './sonarqube/sonarqube.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env'],
      validate: validateEnv,
    }),
    AuthModule,
    HealthModule,
    GithubModule,
    SonarqubeModule,
    AiModule,
    CommentsModule,
  ],
})
export class AppModule {}
