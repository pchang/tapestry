import { useNotifications } from '../notifications/NotificationsProvider';
import { PROPOSE_OVERVIEW } from '../views/briefingView';
import { ComposeDialog } from '../views/ComposeDialog';
import { PAGE_ARCHETYPES, successNotice } from '../views/composeView';
import { ObjectFormDialog } from '../views/ObjectFormDialog';
import { OverviewDialog } from '../views/OverviewDialog';
import { useProcesses } from './ProcessProvider';

/** Whether the process in front takes the place of the view, as page patterns do (design system spec 5.1). */
export function useFrontIsPage(): boolean {
  const { front } = useProcesses();
  return Boolean(front && PAGE_ARCHETYPES.has(front.archetype));
}

/**
 * The process in front, through its archetype's pattern. Keyed by process, so restoring one starts its pattern afresh
 * from what it kept, and setting it aside unmounts it.
 */
export function ProcessHost() {
  const { front, finish, close, minimize, update } = useProcesses();
  const { refresh: refreshNotifications } = useNotifications();
  if (!front) return null;
  // Creating and editing an object (platform spec 5.3).
  if (front.form) {
    return (
      <ObjectFormDialog
        key={front.id}
        process={front}
        work={front.form}
        onChange={(change) => update(front.id, change)}
        onMinimize={minimize}
        onCancel={() => close(front.id)}
        onDone={(notice, commits) => finish(front.id, notice, commits)}
      />
    );
  }
  // Changing an overview has a form of its own: a draft beside what it gives (design system spec 4.4, Changing an overview).
  if (front.method === PROPOSE_OVERVIEW) {
    return (
      <OverviewDialog
        key={front.id}
        process={front}
        onChange={(snapshot) => update(front.id, snapshot)}
        onMinimize={minimize}
        onCancel={() => close(front.id)}
        onDone={(notice, commits) => finish(front.id, notice, commits)}
      />
    );
  }
  return (
    <ComposeDialog
      key={front.id}
      object={front.object}
      method={front.method}
      process={front}
      onChange={(snapshot) => update(front.id, snapshot)}
      onMinimize={minimize}
      onCancel={(notice) => close(front.id, notice)}
      onDone={(composition, result) => {
        // A background run's outcome comes later, in Notifications: only a change made now offers next steps (platform spec 5.4).
        finish(front.id, successNotice(composition, result), result.run ? [] : [result.commit]);
        if (result.run) refreshNotifications();
      }}
    />
  );
}
