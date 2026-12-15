import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { FLUX_ANNOTATION } from './flux';

const fluxEntityContent = EntityContentBlueprint.make({
  name: 'flux',
  params: {
    path: 'flux',
    title: 'Flux',
    filter: entity => Boolean(entity.metadata.annotations?.[FLUX_ANNOTATION]),
    loader: () => import('./FluxContent').then(m => <m.FluxContent />),
  },
});

/** The Flux tab on entities with the flux-view/kustomizations annotation. */
export const fluxModule = createFrontendModule({
  pluginId: 'catalog',
  extensions: [fluxEntityContent],
});
