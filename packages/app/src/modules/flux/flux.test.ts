import { fetchFluxRows, parseFluxAnnotation, ProxyApi } from './flux';

describe('parseFluxAnnotation', () => {
  it('reads namespaces and namespace/name pairs', () => {
    expect(parseFluxAnnotation(' gen-a , flux-system/root,')).toEqual([
      { namespace: 'gen-a' },
      { namespace: 'flux-system', name: 'root' },
    ]);
    expect(parseFluxAnnotation(undefined)).toEqual([]);
  });
});

describe('fetchFluxRows', () => {
  const objects: Record<string, object[]> = {
    '/apis/kustomize.toolkit.fluxcd.io/v1/namespaces/gen-a/kustomizations': [
      {
        metadata: { name: 'app-a', namespace: 'gen-a' },
        status: {
          conditions: [
            {
              type: 'Ready',
              status: 'True',
              reason: 'ReconciliationSucceeded',
            },
          ],
          lastAppliedRevision: 'latest@sha256:1',
        },
      },
    ],
    '/apis/helm.toolkit.fluxcd.io/v2/helmreleases?labelSelector=kustomize.toolkit.fluxcd.io%2Fnamespace%3Dgen-a':
      [
        {
          metadata: { name: 'chart', namespace: 'a' },
          spec: { suspend: true },
          status: {
            conditions: [
              { type: 'Ready', status: 'False', message: 'install failed' },
            ],
          },
        },
      ],
  };
  // jsdom has no fetch Response.
  const response = (status: number, body: object) =>
    ({
      ok: status < 300,
      status,
      statusText: '',
      json: async () => body,
    } as Response);
  const api: ProxyApi = {
    getClusters: async () => [{ name: 'local' }],
    proxy: async ({ path }) => response(200, { items: objects[path] ?? [] }),
  };

  it('lists the Kustomizations and what they applied', async () => {
    const rows = await fetchFluxRows(api, [{ namespace: 'gen-a' }]);
    expect(rows.map(r => [r.kind, r.name, r.ready, r.suspended])).toEqual([
      ['Kustomization', 'app-a', 'True', false],
      ['HelmRelease', 'chart', 'False', true],
    ]);
    expect(rows[0].revision).toBe('latest@sha256:1');
    expect(rows[1].message).toBe('install failed');
  });

  it('reports a failed request', async () => {
    const failing: ProxyApi = {
      ...api,
      proxy: async () => response(403, {}),
    };
    await expect(
      fetchFluxRows(failing, [{ namespace: 'gen-a' }]),
    ).rejects.toThrow(/403/);
  });
});
