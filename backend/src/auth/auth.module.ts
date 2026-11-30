import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthContextMiddleware } from './auth-context.middleware';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { GithubTokenController } from './github-token.controller';
import { GithubTokenVerifier } from './github-token.verifier';

@Module({
  controllers: [AuthController, GithubTokenController],
  providers: [AuthService, GithubTokenVerifier, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthContextMiddleware).forRoutes('{*path}');
  }
}
