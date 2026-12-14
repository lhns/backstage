import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { ProxiedSignInPage, SignInPage } from '@backstage/core-components';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  SignInPageBlueprint,
  SignInPageProps,
} from '@backstage/plugin-app-react';

// Guest sign-in for local development (auth.environment: development),
// otherwise the identity comes from the auth proxy in front of the backend.
function AppSignInPage(props: SignInPageProps) {
  const environment =
    useApi(configApiRef).getOptionalString('auth.environment');
  return environment === 'development' ? (
    <SignInPage {...props} providers={['guest']} />
  ) : (
    <ProxiedSignInPage {...props} provider="oauth2Proxy" />
  );
}

export const signInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    SignInPageBlueprint.make({
      params: { loader: async () => AppSignInPage },
    }),
  ],
});
