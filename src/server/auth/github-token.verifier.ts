import { ForbiddenException, HttpException, HttpStatus } from '../http/errors';
import { Logger } from '../http/logger';
import axios, { isAxiosError } from 'axios';
import { tokenFingerprint } from './request-context';

const VERIFIED_TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 500;
const REQUEST_TIMEOUT_MS = 10_000;

/** 428: the user must (re-)enter their GitHub token before using GitHub features. */
export class GithubTokenRequiredException extends HttpException {
  constructor(message = 'Add your GitHub token to access repositories.') {
    super(
      { statusCode: HttpStatus.PRECONDITION_REQUIRED, message, code: 'github_token_required' },
      HttpStatus.PRECONDITION_REQUIRED,
    );
  }
}

/**
 * Confirms a user-supplied GitHub token is valid and belongs to the signed-in user, so nobody can
 * act on GitHub with someone else's token. Results are cached briefly by token fingerprint.
 */
export class GithubTokenVerifier {
  private readonly logger = new Logger(GithubTokenVerifier.name);
  private readonly verified = new Map<string, { login: string; expiresAt: number }>();

  async verify(token: string, expectedLogin: string): Promise<void> {
    const key = tokenFingerprint(token);
    const cached = this.verified.get(key);
    const login =
      cached && cached.expiresAt > Date.now() ? cached.login : await this.lookup(token, key);
    if (login.toLowerCase() !== expectedLogin.toLowerCase()) {
      throw new ForbiddenException(
        `This GitHub token belongs to @${login}, but you are signed in as @${expectedLogin}. Use a token from your own account.`,
      );
    }
  }

  private async lookup(token: string, key: string): Promise<string> {
    let login: string;
    try {
      const { data } = await axios.get<{ login: string }>('https://api.github.com/user', {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'ai-sonarqube-issue-fixer',
          Authorization: `Bearer ${token}`,
        },
      });
      login = data.login;
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      this.logger.warn(`GitHub token check failed: ${String(status ?? 'network')}`);
      if (status === 401) {
        throw new GithubTokenRequiredException(
          'Your GitHub token is invalid, expired or revoked. Enter a new one.',
        );
      }
      throw new HttpException(
        'Could not verify your GitHub token right now. Please try again.',
        HttpStatus.BAD_GATEWAY,
      );
    }
    this.verified.delete(key);
    this.verified.set(key, { login, expiresAt: Date.now() + VERIFIED_TTL_MS });
    if (this.verified.size > MAX_ENTRIES) this.verified.delete(this.verified.keys().next().value!);
    return login;
  }
}
