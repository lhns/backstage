import { createBackend } from '@backstage/backend-defaults';

const backend = createBackend();

backend.add(import('@backstage/plugin-app-backend'));

// auth plugin
backend.add(import('@backstage/plugin-auth-backend'));
// Header sign-in (registers the oauth2Proxy provider), see the README.
backend.add(import('./modules/authHeaderResolver'));
// Local development only; reject it in production config.
backend.add(import('@backstage/plugin-auth-backend-module-guest-provider'));

// catalog plugin
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(import('@backstage/plugin-catalog-backend-module-logs'));
// Configured under catalog.providers.ldapOrg
backend.add(import('@backstage/plugin-catalog-backend-module-ldap'));

// permission plugin
backend.add(import('@backstage/plugin-permission-backend'));
backend.add(
  import('@backstage/plugin-permission-backend-module-allow-all-policy'),
);

// search plugin
backend.add(import('@backstage/plugin-search-backend'));
backend.add(import('@backstage/plugin-search-backend-module-pg'));
backend.add(import('@backstage/plugin-search-backend-module-catalog'));

// kubernetes plugin
backend.add(import('@backstage/plugin-kubernetes-backend'));

// events and signals plugins (user settings storage depends on signals)
backend.add(import('@backstage/plugin-events-backend'));
backend.add(import('@backstage/plugin-signals-backend'));

// techdocs plugin: builds with the image's mkdocs (techdocs.generator.runIn: local)
backend.add(import('@backstage/plugin-techdocs-backend'));

// user settings plugin
backend.add(import('@backstage/plugin-user-settings-backend'));

backend.start();
