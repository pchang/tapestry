import { RefusedError, type GatewayClient, type Principal } from './client';

/** The client for a running gateway, over HTTP (platform spec section 3.4). Uses development-mode identity. */
export function httpClient(base = '/api'): GatewayClient {
  const request = async (path: string, principal?: Principal, body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(principal ? { 'x-pablo-person': principal.person } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = await res.json();
    // A session that ends mid-use brings the person back to sign in (design system spec 4.1, Signing in).
    if (res.status === 401 && path !== '/me') window.location.reload();
    if (!res.ok) throw new RefusedError(json.reasons ?? ['The gateway refused the request'], res.status);
    return json;
  };
  const methodPath = (object: string, method: string) => `/objects/${encodeURIComponent(object)}/methods/${encodeURIComponent(method)}`;
  return {
    me: () => request('/me'),
    world: () => request('/world'),
    people: () => request('/dev/people'),
    navigation: (p) => request('/navigation', p),
    todo: (p) => request('/todo', p),
    home: (p) => request('/home', p),
    metricObjects: (p, metric) => request(`/metrics/${encodeURIComponent(metric)}`, p),
    brief: async (p, object) => (await request(`/objects/${encodeURIComponent(object)}/briefing`, p)).briefing,
    verdict: async (p, object) => (await request(`/objects/${encodeURIComponent(object)}/verdict`, p)).verdict,
    overviewAuthoring: (p, object, role) => request(`/objects/${encodeURIComponent(object)}/overview${role ? `?role=${encodeURIComponent(role)}` : ''}`, p),
    draftOverview: (p, object, role) => request(`/objects/${encodeURIComponent(object)}/overview/draft`, p, { role }),
    redraftQuestion: (p, object, draft, question, said) => request(`/objects/${encodeURIComponent(object)}/overview/question`, p, { draft, question, said }),
    previewOverview: (p, object, draft) => request(`/objects/${encodeURIComponent(object)}/overview/preview`, p, { draft }),
    proposeOverview: (p, object, draft) => request(`/objects/${encodeURIComponent(object)}/overview/send`, p, { draft }),
    proposedOverview: (p, changeSet) => request(`/objects/${encodeURIComponent(changeSet)}/proposed-overview`, p),
    briefingObjects: (p, object, figure, part) => request(`/objects/${encodeURIComponent(object)}/briefing/${encodeURIComponent(figure)}${part === undefined ? '' : `?part=${encodeURIComponent(part)}`}`, p),
    search: (p, query, options = {}) => request(`/search?q=${encodeURIComponent(query)}${options.understand === 'ontology' ? '&understand=ontology' : ''}`, p),
    ask: (p, question, earlier = [], about = [], within = []) => request('/ask', p, { question, earlier, about, ...(within.length ? { within } : {}) }),
    describeList: (p, objects) => request('/list-attributes', p, { objects }),
    summarizeList: (p, objects, shown) => request('/list-summary', p, { objects, ...(shown ? { shown } : {}) }),
    nextSteps: (p, commits) => request('/next-steps', p, { commits }),
    find: (p, type) => request(`/objects?type=${encodeURIComponent(type)}`, p),
    read: (p, object) => request(`/objects/${encodeURIComponent(object)}`, p),
    compose: (p, object, method) => request(methodPath(object, method), p),
    chooseSteps: (p, object, method) => request(`${methodPath(object, method)}/steps`, p),
    preview: (p, object, method, inputs) => request(`${methodPath(object, method)}/preview`, p, { inputs }),
    commit: (p, object, method, inputs, signature, draft, proposal) => request(methodPath(object, method), p, { inputs, ...(signature ? { signature } : {}), ...(draft ? { draft } : {}), ...(proposal ? { proposal } : {}) }),
    propose: (p, objects, method) => (objects.length === 1 ? request(`${methodPath(objects[0], method)}/propose`, p, {}) : request(`/sets/${encodeURIComponent(method)}/propose`, p, { objects })),
    draft: (p, object, method) => request(`${methodPath(object, method)}/draft`, p, {}),
    getDraft: (p, draft) => request(`/drafts/${encodeURIComponent(draft.split('/').pop()!)}`, p),
    discardDraft: (p, draft) => request(`/drafts/${encodeURIComponent(draft.split('/').pop()!)}/discard`, p, {}),
    talk: (p, object, method) => request(`${methodPath(object, method)}/talk`, p, {}),
    talkStart: (p, object, method) => request(`${methodPath(object, method)}/talk-start`, p),
    draftFrom: (p, object, method, given) => request(`${methodPath(object, method)}/draft-from`, p, given),
    settleAssumption: (p, conversation, part, action) => request(`/conversations/${encodeURIComponent(conversation.split('/').pop()!)}/assumptions`, p, { part, ...action }),
    answer: (p, conversation, text) => request(`/conversations/${encodeURIComponent(conversation.split('/').pop()!)}/answer`, p, { text }),
    conversation: (p, conversation) => request(`/conversations/${encodeURIComponent(conversation.split('/').pop()!)}`, p),
    discardConversation: (p, conversation) => request(`/conversations/${encodeURIComponent(conversation.split('/').pop()!)}/discard`, p, {}),
    previewWorld: (p, object) => request(`/objects/${encodeURIComponent(object)}/preview-world`, p, {}),
    methods: (p, object) => request(`/objects/${encodeURIComponent(object)}/methods`, p),
    describeType: (p, type) => request(`/types/${encodeURIComponent(type)}`, p),
    createForm: (p, type, parent) => request(`/types/${encodeURIComponent(type)}/form${parent ? `?parent=${encodeURIComponent(parent)}` : ''}`, p),
    startWhole: (p, type, given) => request(`/types/${encodeURIComponent(type)}/start`, p, given),
    previewCreate: (p, type, values, parent, from) => request(`/types/${encodeURIComponent(type)}/preview`, p, { values, ...(parent ? { parent } : {}), ...(from ? { from } : {}) }),
    create: (p, type, values, parent, from) => request(`/types/${encodeURIComponent(type)}`, p, { values, ...(parent ? { parent } : {}), ...(from ? { from } : {}) }),
    editBlocks: async (p, object) => (await request(`/objects/${encodeURIComponent(object)}/editable`, p)).blocks,
    editForm: (p, object) => request(`/objects/${encodeURIComponent(object)}/edit`, p),
    previewEdit: (p, object, values) => request(`/objects/${encodeURIComponent(object)}/edit/preview`, p, { values }),
    edit: (p, object, values) => request(`/objects/${encodeURIComponent(object)}/edit`, p, { values }),
    setMethods: (p, objects) => request('/sets', p, { objects }),
    composeSet: (p, objects, method) => request(`/sets/${encodeURIComponent(method)}`, p, { objects }),
    previewSet: (p, objects, method, inputs) => request(`/sets/${encodeURIComponent(method)}/preview`, p, { objects, inputs }),
    commitSet: (p, objects, method, inputs, proposal) => request(`/sets/${encodeURIComponent(method)}/commit`, p, { objects, inputs, ...(proposal ? { proposal } : {}) }),
    runs: (p, filter = {}) => {
      const query = new URLSearchParams({ ...(filter.object ? { object: filter.object } : {}), ...(filter.active ? { active: 'true' } : {}) }).toString();
      return request(`/runs${query ? `?${query}` : ''}`, p);
    },
    run: (p, run) => request(`/runs/${encodeURIComponent(run)}`, p),
    notifications: (p) => request('/notifications', p),
    markRead: async (p, notifications) => {
      await request('/notifications/read', p, notifications ? { notifications } : {});
    },
  };
}
