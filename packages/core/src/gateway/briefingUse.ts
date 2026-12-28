import type { BriefingInForce } from '../ontology/briefings';
import type { BriefingView } from './briefing';

/**
 * How roles use their overviews (platform spec 3.3, Briefings, Improved from use). Browser-safe. Who made a visit is known
 * only here, in memory, until enough different people have made some; what leaves is totals that name nobody.
 */

/** The fewest different people any count comes from. */
export const FEWEST_PEOPLE = 3;

/** What is counted together: a role's use of one version of a briefing, on one type. */
export interface UseOf {
  type: string;
  role: string;
  version: string;
}

export interface FigureUse {
  key: string;
  label: string;
  /** In how many visits it had something to open. */
  shown: number;
  /** In how many of those it was opened. */
  opened: number;
}

/** Totals over visits: one person reading the overview of one object on one day. */
export interface UseTotals {
  visits: number;
  /** In how many the person went on to ask about the object. */
  asked: number;
  figures: FigureUse[];
  /** The types of the other objects the answers cited, and in how many visits. */
  about: { type: string; visits: number }[];
}

interface Visit {
  day: string;
  type: string;
  briefings: BriefingInForce[];
  /** Each figure there was something to open in, and which briefing it answers. */
  shown: Map<string, { label: string; of: BriefingInForce }>;
  opened: Set<string>;
  asked: boolean;
  about: Set<string>;
}

interface Waiting {
  of: UseOf;
  people: Set<string>;
  visits: number;
  asked: number;
  figures: Map<string, FigureUse>;
  about: Map<string, number>;
}

const keyOf = (u: UseOf) => `${u.type} ${u.role} ${u.version}`;
const versionsOf = (briefings: BriefingInForce[]) => briefings.map((b) => `${b.version} ${(b.roles ?? []).join(' ')}`).join('|');

export class BriefingUse {
  private readonly visits = new Map<string, Visit>();
  private readonly waiting = new Map<string, Waiting>();
  private static readonly VISITS_KEPT = 5000;

  /** `write` is given totals from at least FEWEST_PEOPLE people, and says whether they were written. */
  constructor(private readonly write: (of: UseOf, totals: UseTotals) => boolean) {}

  /** An overview was read. The same person reading the same one again that day is the same visit. */
  read(person: string, object: string, type: string, day: string, briefings: BriefingInForce[], view: Pick<BriefingView, 'vitalSigns' | 'shape' | 'specifics'>) {
    const at = `${person} ${object}`;
    let visit = this.visits.get(at);
    const again = visit?.day === day && versionsOf(visit.briefings) === versionsOf(briefings);
    if (!visit || !again) {
      visit = { day, type, briefings, shown: new Map(), opened: new Set(), asked: false, about: new Set() };
      this.visits.delete(at);
      this.visits.set(at, visit);
      for (const key of this.visits.keys()) {
        if (this.visits.size <= BriefingUse.VISITS_KEPT && this.visits.get(key)!.day === day) break;
        this.visits.delete(key);
      }
    }
    const added: { key: string; label: string; of: BriefingInForce }[] = [];
    for (const f of [...view.vitalSigns.shown, ...view.shape.shown, ...view.specifics.shown]) {
      // A list's objects are opened in its place, which is not seen here, so it is never said to be unopened.
      if (!f.opens || !f.count || f.reading === 'list' || visit.shown.has(f.key)) continue;
      const of = briefings.find((b) => b.questions.some((q) => q.key === f.key)) ?? briefings.find((b) => b.reference);
      if (!of) continue;
      visit.shown.set(f.key, { label: f.label, of });
      added.push({ key: f.key, label: f.label, of });
    }
    if (again && !added.length) return;
    this.count(person, visit, briefings, (w, b) => {
      if (!again) w.visits++;
      for (const f of added) if (f.of === b) this.figure(w, f.key, f.label).shown++;
    });
  }

  /** A figure of an overview was opened, whole or one of its parts. */
  opened(person: string, object: string, key: string, day: string) {
    const visit = this.today(person, object, day);
    const figure = visit?.shown.get(key);
    if (!visit || !figure || visit.opened.has(key)) return;
    visit.opened.add(key);
    this.count(person, visit, [figure.of], (w) => this.figure(w, key, figure.label).opened++);
  }

  /** The person went on to ask about the object, and the answer cited objects of these types. */
  askedAbout(person: string, object: string, types: string[], day: string) {
    const visit = this.today(person, object, day);
    if (!visit) return;
    const first = !visit.asked;
    const added = [...new Set(types)].filter((t) => !visit.about.has(t));
    if (!first && !added.length) return;
    visit.asked = true;
    for (const t of added) visit.about.add(t);
    this.count(person, visit, visit.briefings, (w) => {
      if (first) w.asked++;
      for (const t of added) w.about.set(t, (w.about.get(t) ?? 0) + 1);
    });
  }

  /** Forgets a version that is no longer there. */
  forget(version: string) {
    for (const [key, w] of this.waiting) if (w.of.version === version) this.waiting.delete(key);
    for (const [key, v] of this.visits) if (v.briefings.some((b) => b.version === version)) this.visits.delete(key);
  }

  private today(person: string, object: string, day: string): Visit | undefined {
    const visit = this.visits.get(`${person} ${object}`);
    return visit?.day === day ? visit : undefined;
  }

  private figure(w: Waiting, key: string, label: string): FigureUse {
    let f = w.figures.get(key);
    if (!f) w.figures.set(key, (f = { key, label, shown: 0, opened: 0 }));
    return f;
  }

  /** Adds to what waits for each role the briefings were given for, and hands on what enough people have made. */
  private count(person: string, visit: Visit, briefings: BriefingInForce[], add: (w: Waiting, b: BriefingInForce) => void) {
    for (const b of briefings) {
      for (const role of b.roles ?? []) {
        const of = { type: visit.type, role, version: b.version };
        const key = keyOf(of);
        let w = this.waiting.get(key);
        if (!w) this.waiting.set(key, (w = { of, people: new Set(), visits: 0, asked: 0, figures: new Map(), about: new Map() }));
        w.people.add(person);
        add(w, b);
        if (w.people.size < FEWEST_PEOPLE) continue;
        const totals = { visits: w.visits, asked: w.asked, figures: [...w.figures.values()], about: [...w.about].map(([type, visits]) => ({ type, visits })) };
        if (this.write(of, totals)) this.waiting.delete(key);
      }
    }
  }
}
