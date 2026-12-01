import { AiService } from './ai/ai.service';
import { ClaudeClient } from './ai/claude.client';
import { AuthService } from './auth/auth.service';
import { GithubTokenVerifier } from './auth/github-token.verifier';
import { CommentsService } from './comments/comments.service';
import { type ConfigService, loadConfig } from './config/config';
import type { Env } from './config/env.validation';
import { GithubClient } from './github/github.client';
import { GithubService } from './github/github.service';
import { HealthService } from './health/health.service';
import { SonarqubeClient } from './sonarqube/sonarqube.client';
import { SonarqubeService } from './sonarqube/sonarqube.service';

export interface Services {
  config: ConfigService<Env>;
  auth: AuthService;
  verifier: GithubTokenVerifier;
  health: HealthService;
  githubClient: GithubClient;
  github: GithubService;
  sonarqubeClient: SonarqubeClient;
  sonarqube: SonarqubeService;
  claude: ClaudeClient;
  ai: AiService;
  comments: CommentsService;
}

let instance: Services | null = null;
let overrides: Partial<Services> = {};

/**
 * The server's service singletons, created on first use (not at import, so `next build` does not
 * need secrets). All API routes share them, including in-memory caches such as Claude analyses
 * that comment posting relies on.
 */
export function services(): Services {
  instance ??= createServices();
  return instance;
}

function createServices(): Services {
  const pick = <K extends keyof Services>(key: K, create: () => Services[K]): Services[K] =>
    (overrides[key] as Services[K] | undefined) ?? create();

  const config = pick('config', loadConfig);
  const githubClient = pick('githubClient', () => new GithubClient(config));
  const github = pick('github', () => new GithubService(githubClient));
  const sonarqubeClient = pick('sonarqubeClient', () => new SonarqubeClient(config));
  const sonarqube = pick('sonarqube', () => new SonarqubeService(sonarqubeClient, github, config));
  const claude = pick('claude', () => new ClaudeClient(config));
  const ai = pick('ai', () => new AiService(claude, sonarqube, github));
  return {
    config,
    auth: pick('auth', () => new AuthService(config)),
    verifier: pick('verifier', () => new GithubTokenVerifier()),
    health: pick('health', () => new HealthService(config)),
    githubClient,
    github,
    sonarqubeClient,
    sonarqube,
    claude,
    ai,
    comments: pick('comments', () => new CommentsService(ai, github, githubClient)),
  };
}

/** Tests only: replace some services (dependants receive the replacement) and rebuild the rest. */
export function setServicesForTesting(replacements: Partial<Services> = {}): void {
  overrides = replacements;
  instance = null;
}
