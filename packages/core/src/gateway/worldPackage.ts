import { createHash } from 'node:crypto';
import { stylesheetOf, type Look } from '../design/look';
import type { CompiledWorld } from '../ontology/describe';
import { NS } from '../ontology/ontology';

/**
 * A world package (platform spec 3.4, Publishing a world): a folder of plain files, the same for every world, that the
 * runtime serves as it serves a template. Built when a world is published; read, and refused if it does not match, when
 * the runtime is started on one.
 */

/** The package format this runtime builds and reads. */
export const PACKAGE_FORMAT = 1;

/** This runtime's version, as the repository's package.json gives it; a package records the one it was built for. */
export const RUNTIME_VERSION = '0.1.0';

/** The files a package holds, the stylesheet only when the world has a look. */
export const PACKAGE_FILES = ['world.json', 'ontology.ttl', 'seed.ttl', 'look.css', 'manifest.json'] as const;

export interface PackageManifest {
  format: number;
  runtime: string;
  world: { name: string; label: string };
  /** The identifier of the object it was published from, which names its folder. */
  object: string;
  /** The identifiers of what it was built from: the object holding the world description, and the one holding the look. */
  builtFrom: string[];
  publishedAt: string;
  /** The settings it expects of a deployment, by name, never their values. */
  settings: string[];
  /** Each file's SHA-256 digest, in hex, the manifest's own excepted. */
  files: Record<string, string>;
}

/** A package that cannot be served, with every reason. */
export class PackageError extends Error {
  constructor(readonly reasons: string[]) {
    super(`The world package cannot be served:\n- ${reasons.join('\n- ')}`);
  }
}

const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const lit = (text: string) => JSON.stringify(text);

/** A look as Turtle on the subject: the platform's look properties (platform spec 3.1, Looks), its logos typed as SVG images. */
export function lookTurtle(subject: string, look: Look): string {
  const p = (local: string) => `<${NS.p}${local}>`;
  const lines = [
    `${p('productName')} ${lit(look.productName)}`,
    `${p('brandColor')} ${lit(look.brandColor)}^^${p('BrandColor')}`,
    `${p('typeface')} ${p(`Typeface-${look.typeface}`)}`,
    `${p('cornerRadius')} ${p(`CornerRadius-${look.cornerRadius}`)}`,
    `${p('density')} ${p(`Density-${look.density}`)}`,
    `${p('surfaces')} ${p(`Surfaces-${look.surfaces}`)}`,
    ...(look.logo !== undefined ? [`${p('logo')} ${lit(look.logo)}^^${p('SvgImage')}`] : []),
    ...(look.darkLogo !== undefined ? [`${p('darkLogo')} ${lit(look.darkLogo)}^^${p('SvgImage')}`] : []),
  ];
  return `<${subject}> ${lines.join(' ;\n  ')} .\n`;
}

/** Whether a package built for one runtime version may be served by another: the same major version, and before 1.0 the same minor. */
export function sameRuntime(built: string, runtime: string): boolean {
  const parts = (v: string) => /^(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
  const a = parts(built);
  const b = parts(runtime);
  if (!a || !b) return false;
  return a[0] === b[0] && (a[0] > 0 || a[1] === b[1]);
}

/**
 * Builds a world's package: the description it was compiled from, the compiled ontology carrying its look, the seed, the
 * stylesheet made from the look now, and the manifest. Throws LookError, with each problem, for a look that does not pass.
 */
export function buildWorldPackage(input: {
  object: string;
  description: unknown;
  world: CompiledWorld;
  look?: Look;
  builtFrom: string[];
  publishedAt: Date;
  settings: string[];
}): Record<string, string> {
  const { world, look } = input;
  const files: Record<string, string> = {
    'world.json': `${JSON.stringify(input.description, null, 2)}\n`,
    'ontology.ttl': look ? `${world.ontology}\n# The world's look, as it was published (platform spec 3.1, Looks).\n${lookTurtle(world.iri, look)}` : world.ontology,
    'seed.ttl': world.seed,
  };
  if (look) files['look.css'] = stylesheetOf(look);
  const manifest: PackageManifest = {
    format: PACKAGE_FORMAT,
    runtime: RUNTIME_VERSION,
    world: { name: world.name, label: world.label },
    object: input.object,
    builtFrom: input.builtFrom,
    publishedAt: input.publishedAt.toISOString(),
    settings: input.settings,
    files: Object.fromEntries(Object.keys(files).sort().map((name) => [name, digest(files[name])])),
  };
  files['manifest.json'] = `${JSON.stringify(manifest, null, 2)}\n`;
  return files;
}

/**
 * Reads a package to serve it: refused, naming every reason, when its format or runtime version is not this runtime's,
 * when a file is missing, or when a file's digest does not match the manifest. `read` gives a file's text, or undefined.
 */
export function readWorldPackage(read: (name: string) => string | undefined, runtime = RUNTIME_VERSION): { manifest: PackageManifest; ontology: string; seed: string; stylesheet?: string } {
  const text = read('manifest.json');
  if (text === undefined) throw new PackageError(['It has no manifest.json']);
  let manifest: PackageManifest;
  try {
    manifest = JSON.parse(text) as PackageManifest;
  } catch {
    throw new PackageError(['Its manifest.json is not JSON']);
  }
  if (!manifest || typeof manifest !== 'object' || typeof manifest.files !== 'object' || !manifest.world?.name) throw new PackageError(['Its manifest.json is not a package manifest']);
  const reasons: string[] = [];
  if (manifest.format !== PACKAGE_FORMAT) reasons.push(`It is in package format ${String(manifest.format)}; this runtime reads format ${PACKAGE_FORMAT}`);
  if (!sameRuntime(String(manifest.runtime), runtime)) reasons.push(`It was built for runtime ${String(manifest.runtime)}; this runtime is ${runtime}`);
  const contents = new Map<string, string>();
  for (const name of ['world.json', 'ontology.ttl', 'seed.ttl']) if (!(name in manifest.files)) reasons.push(`Its manifest lists no ${name}`);
  for (const [name, expected] of Object.entries(manifest.files)) {
    if (!(PACKAGE_FILES as readonly string[]).includes(name) || name === 'manifest.json') {
      reasons.push(`Its manifest lists ${name}, which is not a package file`);
      continue;
    }
    const content = read(name);
    if (content === undefined) reasons.push(`${name} is missing`);
    else if (digest(content) !== expected) reasons.push(`${name} does not match its digest in the manifest`);
    else contents.set(name, content);
  }
  if (reasons.length) throw new PackageError(reasons);
  return { manifest, ontology: contents.get('ontology.ttl')!, seed: contents.get('seed.ttl')!, ...(contents.has('look.css') ? { stylesheet: contents.get('look.css')! } : {}) };
}
