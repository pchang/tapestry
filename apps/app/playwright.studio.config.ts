import { defineConfig } from '@playwright/test';

// The Studio's journeys (spec/domain-studio.md, 4. Journeys) need a gateway server: Talk it through and Preview run there,
// never in the page. The page is served by Vite and sends /worlds/<name>/api to it. The journeys share the gateway's
// memory, so they run one at a time.
const gateway = 8797;
const page = 4183;

export default defineConfig({
  testDir: 'e2e-studio',
  workers: 1,
  webServer: [
    {
      command: `STUDIO_GATEWAY_PORT=${gateway} npx tsx e2e-studio/gateway.ts`,
      url: `http://localhost:${gateway}/worlds/studio/api/navigation`,
      reuseExistingServer: false,
    },
    {
      command: `VITE_GATEWAY=http GATEWAY_URL=http://localhost:${gateway} npx vite --port ${page} --strictPort`,
      url: `http://localhost:${page}`,
      reuseExistingServer: false,
    },
  ],
  use: { baseURL: `http://localhost:${page}` },
});
