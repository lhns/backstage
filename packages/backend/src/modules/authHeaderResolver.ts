import { createBackendModule } from '@backstage/backend-plugin-api';
import { AuthenticationError, NotFoundError } from '@backstage/errors';
import {
  authProvidersExtensionPoint,
  createProxyAuthProviderFactory,
  createSignInResolverFactory,
} from '@backstage/plugin-auth-node';
import {
  oauth2ProxyAuthenticator,
  OAuth2ProxyResult,
} from '@backstage/plugin-auth-backend-module-oauth2-proxy-provider';
import { z } from 'zod/v3';

/**
 * Signs the user in as the catalog User whose entity name equals the value of
 * one request header, named in config:
 *
 *   auth.providers.oauth2Proxy.signIn.resolvers:
 *     - resolver: headerMatchingUserEntityName
 *       header: remote-user
 *
 * Only that header is read, with no fallback to any other. The header is
 * trustworthy only if the reverse proxy in front sets or overwrites it on
 * every request; see the README.
 */
export const headerMatchingUserEntityName = createSignInResolverFactory({
  optionsSchema: z.object({ header: z.string().min(1) }),
  create({ header }) {
    return async (info: { result: OAuth2ProxyResult }, ctx) => {
      const name = info.result.getHeader(header)?.trim();
      if (!name) {
        throw new AuthenticationError(
          `Request did not contain header ${header}`,
        );
      }
      try {
        return await ctx.signInWithCatalogUser({ entityRef: { name } });
      } catch (error) {
        if (error instanceof NotFoundError) {
          throw new AuthenticationError('User not found in the catalog');
        }
        throw error;
      }
    };
  },
});

/**
 * Registers the `oauth2Proxy` auth provider in place of the stock module,
 * whose resolvers read headers that a proxy does not necessarily overwrite.
 * Do not also add @backstage/plugin-auth-backend-module-oauth2-proxy-provider.
 */
export default createBackendModule({
  pluginId: 'auth',
  moduleId: 'header-sign-in',
  register(reg) {
    reg.registerInit({
      deps: { providers: authProvidersExtensionPoint },
      async init({ providers }) {
        providers.registerProvider({
          providerId: 'oauth2Proxy',
          factory: createProxyAuthProviderFactory({
            authenticator: oauth2ProxyAuthenticator,
            // The default transform copies x-forwarded-* headers, which a
            // client can forge, into the returned profile.
            profileTransform: async () => ({ profile: {} }),
            signInResolverFactories: { headerMatchingUserEntityName },
          }),
        });
      },
    });
  },
});
