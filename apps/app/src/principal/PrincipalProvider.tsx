import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { gatewayClient, RefusedError, type GatewayClient, type Me, type Person, type Principal } from '../data/client';
import { rolesLabel } from '../chrome/peopleByDomain';
import { SignInPage } from './SignInPage';
import { setWorld } from '../routing';
import { setBrand, setLook } from '../config/product';
import { apiBase } from '../data/worldAddress';
import { worldOfPage } from '../data/worldAddress';

/**
 * Who the experience is acting as (platform spec 3.4, Identity; design system spec 4.1). A signed-in account acts as its
 * own person, with every role it holds (platform spec 3.3, Many hats). Development, previews and demo deployments pick any
 * person from the graph with the persona switcher. Where the person must sign in, the sign-in page takes the chrome's place.
 */

interface PrincipalContext {
  client: GatewayClient;
  /** Who the page acts for: preview, development, a demo deployment, or a signed-in person. */
  me: Me;
  people: Person[];
  principal: Principal;
  name: string;
  /** Every role the person holds, named together, such as "Clinical Scientist and Medical Writer". */
  rolesLabel: string;
  setPrincipal: (principal: Principal) => void;
}

const Context = createContext<PrincipalContext | null>(null);
/** Who was chosen is kept per world: each world has its own people (deployment.md, Worlds). */
const world = worldOfPage(window.location.pathname);
const STORAGE_KEY = world ? `tapestry.principal.${world}` : 'tapestry.principal';
/** The first persona shown: the Drug Safety Physician has the fullest To do in the seed graph. */
const DEFAULT_PERSON_SUFFIX = 'person-chloe';

function stored(): Principal | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return value && typeof value.person === 'string' ? { person: value.person } : undefined;
  } catch {
    return undefined;
  }
}

export function PrincipalProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [state, setState] = useState<{ client: GatewayClient; people: Person[]; me: Me } | { error: string } | { signIn: string[] }>();
  const [principal, setPrincipalState] = useState<Principal>();

  useEffect(() => {
    let cancelled = false;
    gatewayClient()
      .then(async (client) => {
        // The world first, before anyone signs in: short names in addresses are read in its namespace, and the page, the
        // sign-in page among it, is shown in its brand (platform spec 3.1, Namespace).
        const world = await client.world();
        setWorld(world);
        // A world in a look, its own or one it was opened in, takes its stylesheet in place of the platform's brand (platform
        // spec 3.1, Namespace and Looks); any other is shown in the platform's own.
        if (world.look) setLook(world.look, world.look.stylesheet ?? `${apiBase(window.location.pathname)}/look.css`);
        else setBrand();
        let me: Me;
        try {
          me = await client.me();
        } catch (error) {
          // Not signed in, or signed in as an account that may not act here: the sign-in page, with the reason.
          if (error instanceof RefusedError && (error.status === 401 || error.status === 403)) return { signIn: error.status === 403 ? error.reasons : [] };
          throw error;
        }
        return { client, me, people: me.mode === 'signed-in' ? [me.person] : await client.people() };
      })
      .then(
        (loaded) => {
          if (cancelled) return;
          setState(loaded);
          if ('signIn' in loaded) return;
          const saved = stored();
          const valid = saved && loaded.people.some((p) => p.person === saved.person);
          const first = loaded.people.find((p) => p.person.endsWith(DEFAULT_PERSON_SUFFIX)) ?? loaded.people[0];
          setPrincipalState(valid ? saved : { person: first.person });
        },
        (error: unknown) => !cancelled && setState({ error: error instanceof Error ? error.message : String(error) }),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  const setPrincipal = useCallback((next: Principal) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Not remembered on this device; still applies until the page closes.
    }
    setPrincipalState(next);
  }, []);

  // What people hold changes as holdings are granted and end (platform spec 3.3, Who changes access), so it is read again
  // whenever someone else is acted as.
  const loaded = state && !('error' in state) && !('signIn' in state) ? state : undefined;
  useEffect(() => {
    if (!loaded || !principal) return;
    let cancelled = false;
    const { client, me } = loaded;
    (me.mode === 'signed-in' ? client.me().then((m) => (m.mode === 'signed-in' ? [m.person] : [])) : client.people())
      .then((people) => !cancelled && people.length && setState((latest) => (latest && 'people' in latest ? { ...latest, people } : latest)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Only on a change of person: reading again must not trigger itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [principal?.person, loaded?.client]);

  const value = useMemo(() => {
    if (!state || 'error' in state || 'signIn' in state || !principal) return null;
    const person = state.people.find((p) => p.person === principal.person);
    return {
      ...state,
      principal,
      name: person?.name ?? principal.person,
      rolesLabel: person ? rolesLabel(person) : '',
      setPrincipal,
    };
  }, [state, principal, setPrincipal]);

  if (state && 'error' in state) return <>{`The gateway could not start: ${state.error}`}</>;
  if (state && 'signIn' in state) return <SignInPage reasons={state.signIn} />;
  if (!value) return <>{fallback}</>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePrincipal(): PrincipalContext {
  const value = useContext(Context);
  if (!value) throw new Error('usePrincipal must be used inside PrincipalProvider');
  return value;
}
