/**
 * Flux objects of an entity, read through the Kubernetes backend's proxy.
 *
 * The annotation lists Flux Kustomizations as `namespace/name`, or `namespace` for all of them
 * in that namespace, comma-separated. The tab shows those, plus the Kustomizations and
 * HelmReleases they applied, found by the labels kustomize-controller puts on what it applies.
 * The Kubernetes plugin's own custom-resource view cannot do this: it queries one namespace
 * per entity.
 */
export const FLUX_ANNOTATION = 'flux-view/kustomizations';

export interface FluxRef {
  namespace: string;
  name?: string;
}

export interface FluxRow {
  id: string;
  cluster: string;
  kind: 'Kustomization' | 'HelmRelease';
  namespace: string;
  name: string;
  ready: 'True' | 'False' | 'Unknown';
  suspended: boolean;
  reason: string;
  message: string;
  revision: string;
}

/** The subset of the Kubernetes API client this needs. */
export interface ProxyApi {
  getClusters(): Promise<{ name: string }[]>;
  proxy(options: { clusterName: string; path: string }): Promise<Response>;
}

interface FluxObject {
  metadata: { name: string; namespace: string };
  spec?: { suspend?: boolean };
  status?: {
    conditions?: {
      type: string;
      status: string;
      reason?: string;
      message?: string;
    }[];
    lastAppliedRevision?: string;
    lastAttemptedRevision?: string;
  };
}

const KUSTOMIZATIONS = '/apis/kustomize.toolkit.fluxcd.io/v1';
const HELMRELEASES = '/apis/helm.toolkit.fluxcd.io/v2';

export function parseFluxAnnotation(value: string | undefined): FluxRef[] {
  return (value ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const [namespace, name] = s.split('/', 2);
      return name ? { namespace, name } : { namespace };
    });
}

function queries(ref: FluxRef): [FluxRow['kind'], string][] {
  const ns = encodeURIComponent(ref.namespace);
  const own = ref.name
    ? `?fieldSelector=${encodeURIComponent(`metadata.name=${ref.name}`)}`
    : '';
  const applied = encodeURIComponent(
    ref.name
      ? `kustomize.toolkit.fluxcd.io/name=${ref.name},kustomize.toolkit.fluxcd.io/namespace=${ref.namespace}`
      : `kustomize.toolkit.fluxcd.io/namespace=${ref.namespace}`,
  );
  return [
    [
      'Kustomization',
      `${KUSTOMIZATIONS}/namespaces/${ns}/kustomizations${own}`,
    ],
    [
      'Kustomization',
      `${KUSTOMIZATIONS}/kustomizations?labelSelector=${applied}`,
    ],
    ['HelmRelease', `${HELMRELEASES}/helmreleases?labelSelector=${applied}`],
  ];
}

export function toRow(
  cluster: string,
  kind: FluxRow['kind'],
  obj: FluxObject,
): FluxRow {
  const { name, namespace } = obj.metadata;
  const ready = obj.status?.conditions?.find(c => c.type === 'Ready');
  return {
    id: `${cluster}/${kind}/${namespace}/${name}`,
    cluster,
    kind,
    namespace,
    name,
    ready:
      ready?.status === 'True' || ready?.status === 'False'
        ? ready.status
        : 'Unknown',
    suspended: obj.spec?.suspend === true,
    reason: ready?.reason ?? '',
    message: ready?.message ?? '',
    revision:
      obj.status?.lastAppliedRevision ??
      obj.status?.lastAttemptedRevision ??
      '',
  };
}

export async function fetchFluxRows(
  api: ProxyApi,
  refs: FluxRef[],
): Promise<FluxRow[]> {
  const clusters = await api.getClusters();
  const lists = clusters.flatMap(({ name: cluster }) =>
    refs.flatMap(queries).map(async ([kind, path]) => {
      const res = await api.proxy({ clusterName: cluster, path });
      if (!res.ok) {
        throw new Error(`${cluster}: ${path}: ${res.status} ${res.statusText}`);
      }
      const { items } = (await res.json()) as { items: FluxObject[] };
      return items.map(obj => toRow(cluster, kind, obj));
    }),
  );
  const rows = new Map<string, FluxRow>();
  for (const row of (await Promise.all(lists)).flat()) rows.set(row.id, row);
  return [...rows.values()].sort(
    (a, b) =>
      a.cluster.localeCompare(b.cluster) ||
      b.kind.localeCompare(a.kind) ||
      a.namespace.localeCompare(b.namespace) ||
      a.name.localeCompare(b.name),
  );
}
