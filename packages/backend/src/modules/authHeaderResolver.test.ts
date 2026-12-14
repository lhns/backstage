import { NotFoundError } from '@backstage/errors';
import { headerMatchingUserEntityName } from './authHeaderResolver';

function run(headers: Record<string, string>, signIn = jest.fn()) {
  const resolver = headerMatchingUserEntityName({ header: 'remote-user' });
  const result = {
    getHeader: (name: string) => headers[name.toLowerCase()],
  };
  const ctx = { signInWithCatalogUser: signIn };
  return resolver({ result, profile: {} } as any, ctx as any);
}

describe('headerMatchingUserEntityName', () => {
  it('signs in the catalog user named by the configured header', async () => {
    const signIn = jest.fn().mockResolvedValue({ token: 't' });
    await expect(run({ 'remote-user': 'alice' }, signIn)).resolves.toEqual({
      token: 't',
    });
    expect(signIn).toHaveBeenCalledWith({ entityRef: { name: 'alice' } });
  });

  it('never falls back to another header', async () => {
    const signIn = jest.fn();
    await expect(
      run({ 'x-forwarded-user': 'alice', 'x-forwarded-email': 'a@b' }, signIn),
    ).rejects.toThrow(/did not contain header/);
    expect(signIn).not.toHaveBeenCalled();
  });

  it('rejects an empty header', async () => {
    await expect(run({ 'remote-user': '  ' })).rejects.toThrow();
  });

  it('rejects users missing from the catalog', async () => {
    const signIn = jest.fn().mockRejectedValue(new NotFoundError('nope'));
    await expect(run({ 'remote-user': 'nobody' }, signIn)).rejects.toThrow(
      /not found/,
    );
  });

  it('requires the header option', () => {
    expect(() => headerMatchingUserEntityName({} as any)).toThrow(
      /Invalid sign-in resolver options/,
    );
  });
});
