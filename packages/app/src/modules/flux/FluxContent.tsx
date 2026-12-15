import { useCallback, useEffect, useState } from 'react';
import {
  ResponseErrorPanel,
  StatusAborted,
  StatusError,
  StatusOK,
  StatusPending,
  Table,
  TableColumn,
} from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { kubernetesApiRef } from '@backstage/plugin-kubernetes-react';
import RefreshIcon from '@material-ui/icons/Refresh';
import {
  FLUX_ANNOTATION,
  FluxRow,
  fetchFluxRows,
  parseFluxAnnotation,
} from './flux';

function Status({ row }: { row: FluxRow }) {
  const text = row.suspended ? 'Suspended' : row.reason || row.ready;
  if (row.suspended) return <StatusAborted>{text}</StatusAborted>;
  if (row.ready === 'True') return <StatusOK>{text}</StatusOK>;
  if (row.ready === 'False') return <StatusError>{text}</StatusError>;
  return <StatusPending>{text}</StatusPending>;
}

const columns: TableColumn<FluxRow>[] = [
  { title: 'Status', render: row => <Status row={row} /> },
  { title: 'Kind', field: 'kind' },
  { title: 'Namespace', field: 'namespace' },
  { title: 'Name', field: 'name' },
  { title: 'Revision', field: 'revision' },
  { title: 'Message', field: 'message' },
];

export function FluxContent() {
  const { entity } = useEntity();
  const kubernetesApi = useApi(kubernetesApiRef);
  const annotation = entity.metadata.annotations?.[FLUX_ANNOTATION];
  const [state, setState] = useState<{
    rows?: FluxRow[];
    error?: Error;
    loading: boolean;
  }>({ loading: true });

  const load = useCallback(() => {
    setState(s => ({ ...s, loading: true }));
    fetchFluxRows(kubernetesApi, parseFluxAnnotation(annotation)).then(
      rows => setState({ rows, loading: false }),
      error => setState({ error, loading: false }),
    );
  }, [kubernetesApi, annotation]);

  useEffect(load, [load]);

  if (state.error) return <ResponseErrorPanel error={state.error} />;
  const clusters = new Set(state.rows?.map(r => r.cluster));
  return (
    <Table<FluxRow>
      title="Flux"
      isLoading={state.loading}
      data={state.rows ?? []}
      columns={
        clusters.size > 1
          ? [{ title: 'Cluster', field: 'cluster' }, ...columns]
          : columns
      }
      options={{ paging: false, search: false, padding: 'dense' }}
      actions={[
        {
          icon: () => <RefreshIcon />,
          tooltip: 'Refresh',
          isFreeAction: true,
          onClick: load,
        },
      ]}
    />
  );
}
