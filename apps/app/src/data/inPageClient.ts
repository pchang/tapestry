import * as oxigraph from 'oxigraph';
import wasmUrl from 'oxigraph/web_bg.wasm?url';
import { Gateway, GatewayError } from '@pablo/core/gateway/gateway';
import { ownServedLook } from '@pablo/core/gateway/worlds';
import { loadGraph } from '@pablo/core/ontology/ontology';
import { RefusedError, type GatewayClient } from './client';

/**
 * The gateway running inside the page, for previews (platform spec section 3.4, Previews): the same
 * gateway code, with the ontology and seed graph bundled into the page, and no journal. Nothing is saved.
 */

// The platform vocabulary, then the life sciences template's ontology and seed graph, from its package (product spec 3).
const vocabulary = import.meta.glob('../../../../packages/core/ontology/*.ttl', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const templateOntology = import.meta.glob('../../../../templates/life-sciences/ontology/*.ttl', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const seed = import.meta.glob('../../../../templates/life-sciences/data/seed.ttl', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
// Dataset versions beside the seed, read through the gateway's adapter by their location (platform spec 3.2).
const DATA = '../../../../templates/life-sciences/data/';
const datasets = import.meta.glob('../../../../templates/life-sciences/data/datasets/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/**
 * In the browser, Oxigraph's WebAssembly module loads before first use. A preview built as one file carries
 * the module inside the page as a data URL; it is decoded and loaded directly, with no request, because a
 * preview page may not be allowed to fetch. Elsewhere it is fetched from beside the page.
 */
async function loadOxigraph() {
  const web = oxigraph as unknown as { default?: (input?: unknown) => Promise<unknown>; initSync?: (input: unknown) => unknown };
  if (typeof web.default !== 'function') return; // The server build is ready without loading.
  if (wasmUrl.startsWith('data:')) {
    const bytes = Uint8Array.from(atob(wasmUrl.slice(wasmUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    web.initSync!({ module: bytes });
  } else {
    await web.default({ module_or_path: wasmUrl });
  }
}

/** The gateway's refusals, as the client's RefusedError, so both clients fail the same way. */
async function refused<T>(run: () => T | Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof GatewayError) throw new RefusedError(error.reasons);
    throw error;
  }
}

export async function inPageClient(): Promise<GatewayClient> {
  await loadOxigraph();

  const sorted = (files: Record<string, string>) => Object.keys(files).sort().map((f) => files[f]);
  // Previews are development: signatures are by typed name, recorded as development signatures (platform spec 3.4).
  const gateway = new Gateway(loadGraph([...sorted(vocabulary), ...sorted(templateOntology), ...Object.values(seed)]), {
    developmentSignatures: true,
    datasets: (location) => datasets[`${DATA}${location}`],
  });
  return {
    people: async () => gateway.people(),
    navigation: async (p) => gateway.navigation(p),
    todo: (p) => gateway.todo(p),
    me: async () => ({ mode: 'preview' as const }),
    // The world in its own look (platform spec 3.1, Namespace), made and checked by this gateway, in the page.
    world: async () => {
      const look = ownServedLook('life-sciences', gateway);
      if (!look) return gateway.world();
      const { stylesheet, ...shown } = look;
      return { ...gateway.world(), look: { ...shown, stylesheet: `data:text/css;charset=utf-8,${encodeURIComponent(stylesheet)}` } };
    },
    search: (p, query, options) => gateway.search(p, query, options),
    // The page holds no credential, so no model is connected here: questions are searched (platform spec 5.2).
    ask: (p, question, earlier, about, within) => gateway.ask(p, question, earlier, about, within),
    describeList: async (p, objects) => gateway.describeList(p, objects),
    summarizeList: async (p, objects, shown) => gateway.summarizeList(p, objects, shown),
    nextSteps: (p, commits) => gateway.nextSteps(p, commits),
    find: async (p, type) => gateway.find(p, type),
    read: (p, object) => refused(() => gateway.read(p, object)),
    compose: async (p, object, method) => refused(() => gateway.compose(p, object, method)),
    chooseSteps: async (p, object, method) => refused(() => gateway.chooseSteps(p, object, method)),
    preview: (p, object, method, inputs) => refused(() => gateway.preview(p, object, method, inputs)),
    commit: (p, object, method, inputs, signature, draft, proposal) => refused(() => gateway.commit(p, object, method, inputs, signature, draft, proposal)),
    propose: (p, objects, method) => refused(() => gateway.propose(p, objects, method)),
    // No model is ever connected in a preview: a key cannot live in a page. The gateway says so.
    draft: (p, object, method) => refused(() => gateway.draft(p, object, method)),
    discardDraft: (p, draft) => refused(() => gateway.discardDraft(p, draft)),
    getDraft: (p, draft) => refused(() => gateway.getDraft(p, draft)),
    talk: (p, object, method) => refused(() => gateway.talk(p, object, method)),
    talkStart: (p, object, method) => refused(() => gateway.talkStart(p, object, method)),
    draftFrom: (p, object, method, given) => refused(() => gateway.draftFrom(p, object, method, given)),
    settleAssumption: (p, conversation, part, action) => refused(() => gateway.settleAssumption(p, conversation, part, action)),
    answer: (p, conversation, text) => refused(() => gateway.answer(p, conversation, text)),
    conversation: (p, conversation) => refused(() => gateway.conversation(p, conversation)),
    discardConversation: (p, conversation) => refused(() => gateway.discardConversation(p, conversation)),
    // A preview world is served by a gateway server at an address of its own; the page holds only its one world.
    previewWorld: async () => {
      throw new RefusedError(['Preview opens a world on a gateway server. This page runs the gateway inside itself, with its one world.'], 400);
    },
    methods: (p, object) => refused(() => gateway.methods(p, object)),
    createForm: (p, type, parent) => refused(() => gateway.createForm(p, type, parent)),
    describeType: async (p, type) => refused(() => gateway.describeType(p, type)),
    startWhole: (p, type, given) => refused(() => gateway.startWhole(p, type, given)),
    previewCreate: (p, type, values, parent, from) => refused(() => gateway.previewCreate(p, type, values, parent, from)),
    create: (p, type, values, parent, from) => refused(() => gateway.create(p, type, values, parent, from)),
    editBlocks: (p, object) => refused(() => gateway.editBlocks(p, object)),
    editForm: (p, object) => refused(() => gateway.editForm(p, object)),
    previewEdit: (p, object, values) => refused(() => gateway.previewEdit(p, object, values)),
    edit: (p, object, values) => refused(() => gateway.edit(p, object, values)),
    home: async (p) => refused(() => gateway.home(p)),
    metricObjects: async (p, metric) => refused(() => gateway.metricObjects(p, metric)),
    brief: (p, object) => refused(async () => (await gateway.brief(p, object)) ?? null),
    verdict: (p, object) => refused(async () => (await gateway.verdict(p, object)) ?? null),
    overviewAuthoring: async (p, object, role) => refused(() => gateway.overviewAuthoring(p, object, role)),
    draftOverview: (p, object, role) => refused(() => gateway.draftOverview(p, object, role)),
    redraftQuestion: (p, object, draft, question, said) => refused(() => gateway.redraftQuestion(p, object, draft, question, said)),
    previewOverview: (p, object, draft) => refused(() => gateway.previewOverview(p, object, draft)),
    proposeOverview: (p, object, draft) => refused(() => gateway.proposeOverview(p, object, draft)),
    proposedOverview: async (p, changeSet) => refused(() => gateway.proposedOverview(p, changeSet)),
    briefingObjects: (p, object, figure, part) => refused(() => gateway.briefingObjects(p, object, figure, part)),
    setMethods: (p, objects) => refused(() => gateway.setMethods(p, objects)),
    composeSet: (p, objects, method) => refused(() => gateway.composeSet(p, objects, method)),
    previewSet: (p, objects, method, inputs) => refused(() => gateway.previewSet(p, objects, method, inputs)),
    commitSet: (p, objects, method, inputs, proposal) => refused(() => gateway.commitSet(p, objects, method, inputs, proposal)),
    runs: (p, filter) => refused(() => gateway.runs(p, filter)),
    run: (p, run) => refused(() => gateway.run(p, run)),
    notifications: (p) => refused(() => gateway.notifications(p)),
    markRead: (p, notifications) => refused(() => void gateway.markRead(p, notifications)),
  };
}
