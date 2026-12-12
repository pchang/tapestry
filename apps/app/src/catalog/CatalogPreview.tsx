import { useMemo } from 'react';
import { ViewRenderer } from '@tapestry/pack-patternfly/renderer';
import { buildCatalogView } from './catalogView';

export function CatalogPreview() {
  const view = useMemo(buildCatalogView, []);
  return <ViewRenderer view={view} />;
}
