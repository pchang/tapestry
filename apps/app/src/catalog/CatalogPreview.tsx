import { useMemo } from 'react';
import { ViewRenderer } from '@pablo/pack-patternfly/renderer';
import { buildCatalogView } from './catalogView';

export function CatalogPreview() {
  const view = useMemo(buildCatalogView, []);
  return <ViewRenderer view={view} />;
}
