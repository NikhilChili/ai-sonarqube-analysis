import { ForbiddenException } from '../http/errors';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { GithubTokenRequiredException, GithubTokenVerifier } from './github-token.verifier';

const httpError = (status: number) =>
  new AxiosError('failed', 'ERR', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

describe('GithubTokenVerifier', () => {
  afterEach(() => jest.restoreAllMocks());

  it("accepts the signed-in user's own token (case-insensitive) and caches it", async () => {
    const get = jest.spyOn(axios, 'get').mockResolvedValue({ data: { login: 'Dev' } });
    const verifier = new GithubTokenVerifier();
    await verifier.verify('ghp_a', 'dev');
    await verifier.verify('ghp_a', 'dev');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('rejects a token that belongs to another user', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({ data: { login: 'someone-else' } });
    await expect(new GithubTokenVerifier().verify('ghp_b', 'dev')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('asks for a new token when GitHub rejects it', async () => {
    jest.spyOn(axios, 'get').mockRejectedValue(httpError(401));
    await expect(new GithubTokenVerifier().verify('ghp_c', 'dev')).rejects.toBeInstanceOf(
      GithubTokenRequiredException,
    );
  });

  it('does not cache failures', async () => {
    const get = jest
      .spyOn(axios, 'get')
      .mockRejectedValueOnce(httpError(502))
      .mockResolvedValueOnce({ data: { login: 'dev' } });
    const verifier = new GithubTokenVerifier();
    await expect(verifier.verify('ghp_d', 'dev')).rejects.toThrow(/try again/);
    await expect(verifier.verify('ghp_d', 'dev')).resolves.toBeUndefined();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
