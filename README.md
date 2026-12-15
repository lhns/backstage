# Backstage

A generic [Backstage](https://backstage.io) app (new backend and frontend systems, Yarn 4) built to run
behind an authenticating reverse proxy. It carries no deployment-specific configuration: everything
environment-specific is supplied at deploy time.

## Plugins

Catalog, catalog graph, org, Kubernetes (frontend and backend), TechDocs, a Flux tab (this repo's
own, below), search (Postgres engine, catalog collator), user settings, signals, permission (the
stock allow-all policy), auth, and the LDAP org provider for the catalog. There is no scaffolder,
GitHub integration or notifications.

## Configuration

The image's default command loads two files, in order:

```
node packages/backend --config app-config.yaml --config app-config.production.yaml
```

A deployment adds its own file by appending an argument, which is merged last:

```
--config /path/to/app-config.<deployment>.yaml
```

When overriding `command`/`args` keep all three `--config` flags.

`app-config.yaml` holds development defaults (in-memory SQLite, guest sign-in).
`app-config.production.yaml` reads these environment variables:

| Variable            | Meaning                                                             |
| ------------------- | ------------------------------------------------------------------- |
| `APP_BASE_URL`      | Public URL of the app, used for `app.baseUrl` and `backend.baseUrl` |
| `POSTGRES_HOST`     | Postgres host                                                       |
| `POSTGRES_PORT`     | Postgres port                                                       |
| `POSTGRES_USER`     | Postgres role                                                       |
| `POSTGRES_PASSWORD` | Its password                                                        |
| `POSTGRES_DB`       | The single database every plugin gets a schema in                   |

The database client is `pg` with `pluginDivisionMode: schema`: one database, one schema per plugin.
The role needs `CREATE` on that database but no `CREATEDB`; see "Database" below.

Everything else (catalog providers, Kubernetes clusters, the auth resolver, organization name) belongs
in the deployment's own config file. `app-config.yaml` contains commented examples.

### Database

The role must own (or have `CREATE` on) the database. With these settings the backend starts against a
role that has `NOCREATEDB` and creates one schema per plugin itself; `backend.database.ensureExists`
and `ensureSchemaExists` can stay at their defaults.

### Catalog

Catalog locations are empty. Entities come from providers configured by the deployment, for example
the LDAP org provider.

#### LDAP org provider

`@backstage/plugin-catalog-backend-module-ldap` is installed; it does nothing until
`catalog.providers.ldapOrg` is configured (commented example in `app-config.yaml`). The expectations
for a [LLDAP](https://github.com/lldap/lldap)-style directory:

- Users: `objectClass=person` under `ou=people`, mapped with `name: uid`, `displayName: cn`,
  `email: mail`, `memberOf: memberOf`. The User entity name is the LDAP `uid`, which is what header
  sign-in looks up.
- Groups: `objectClass=groupOfUniqueNames` under `ou=groups`, mapped with `name: cn`, `members: member`.
- A read-only bind account (in LLDAP, a member of `lldap_strict_readonly`).

### Kubernetes

The plugin reads the cluster the pod runs in through its service account:

```yaml
kubernetes:
  serviceLocatorMethod:
    type: multiTenant
  clusterLocatorMethods:
    - type: config
      clusters:
        - name: local
          url: https://kubernetes.default.svc
          authProvider: serviceAccount
```

Without `serviceAccountToken` the plugin uses the pod's mounted service account, so the deployment
must bind that service account to a read-only `ClusterRole` (get/list/watch on the workload, service
and ingress resources, plus nodes, namespaces and pods metrics if wanted; see the
[Backstage docs](https://backstage.io/docs/features/kubernetes/configuration#role-based-access-control)).

Everything the plugin can read, every signed-in user can read through its proxy.

### TechDocs

The `local` builder with the `local` publisher: the backend runs `mkdocs` itself (the image carries
it in a venv, from the hash-locked `techdocs/requirements.txt`) and builds an entity's site on first
view, and again on a view at least a minute after the last build. Sites live on local disk and are
rebuilt after a restart.

With a `dir:` `backstage.io/techdocs-ref` on an entity from a `file` location, the docs directory must
be **writable**: TechDocs writes a default `mkdocs.yml` and `docs/index.md` (from `README.md`) into
it when they are missing.

### Flux

An entity tab lists Flux objects, read through the Kubernetes plugin's proxy. The annotation names
Flux Kustomizations, comma-separated, as `namespace/name`, or `namespace` for all in it:

```yaml
metadata:
  annotations:
    flux-view/kustomizations: flux-system/apps
```

The tab shows those, and the Kustomizations and HelmReleases they applied (by the
`kustomize.toolkit.fluxcd.io/name` and `namespace` labels Flux sets), in every configured cluster.
Read-only: the service account needs get/list on `kustomizations.kustomize.toolkit.fluxcd.io` and
`helmreleases.helm.toolkit.fluxcd.io`, cluster-wide. Not the community Flux plugin: it queries one
namespace per entity, as the Kubernetes plugin does, and has no new-frontend-system entry.

## Authentication and the security contract

Sign-in is by trusting a request header set by a reverse proxy. The backend module
`packages/backend/src/modules/authHeaderResolver.ts` registers the `oauth2Proxy` provider with one
sign-in resolver, `headerMatchingUserEntityName`, which signs in as the catalog User whose entity name
equals the value of **exactly one header, named in config**:

```yaml
auth:
  providers:
    oauth2Proxy:
      signIn:
        resolvers:
          - resolver: headerMatchingUserEntityName
            header: remote-user
```

A missing or empty header, or a user not in the catalog, is a 401. There is no fallback to any other
header, and the stock `x-forwarded-*` resolvers are deliberately not registered.

**This is only safe if:**

1. the app is deployed behind an authenticating reverse proxy that **sets or overwrites that header on
   every request** (never merely forwards a client-supplied one), and
2. the app is reachable **only through that proxy**: no direct route to port 7007 from clients or from
   workloads that could forge the header.

Anyone who can reach the backend directly can sign in as any user.

Guest sign-in (`auth.providers.guest`) exists for local development only. The production file sets
`auth.environment: production`, which makes the frontend use the proxied sign-in page.

## Build and run

Requires Node 24 (or 26) and Yarn 4 (`corepack enable`).

```sh
yarn install --immutable
yarn start                      # development, guest sign-in, in-memory SQLite
yarn tsc && yarn lint:all && yarn prettier:check && yarn test:all
docker build -t backstage .
```

The image runs as the `node` user (uid 1000), `NODE_ENV=production`, and listens on port 7007.
Readiness: `GET /.backstage/health/v1/readiness`. All base images are pinned by digest; Renovate keeps
them and the `@backstage/*` packages up to date.

The build needs nothing that a source archive typically strips (`.git`, `.github`, `.gitignore`, `*.png`).
Without the PNGs in `packages/app/public` the image still builds; only the PNG favicon and touch-icon
links 404.

## Releasing

`.github/workflows/ci.yml` builds the image after the checks pass, and pushes it to
`ghcr.io/<owner>/backstage` only on a push:

- every push to `main` publishes `sha-<short commit>`;
- a tag `vX.Y.Z` publishes `X.Y.Z`.

There is no `latest`: a deployment pins a tag and its digest. Pull requests build the image without
pushing it. The image is `linux/amd64` only.

## License

GPL-3.0, see [LICENSE](LICENSE).
