// Builds SharpPaw for older systems from the same code: node linux/classic/build.js FILE OUTPUT
// GNOME 45 changed how extensions load, and gjs before 1.68 cannot read "import" at
// all. So this puts everything into one file and swaps each GNOME import for its old form.
import { build } from 'esbuild';

const [input, outfile] = process.argv.slice(2);

const OLD = {
  cairo: 'export default imports.cairo;',
  system: 'export default imports.system;',
  'resource:///org/gnome/shell/extensions/extension.js': `export class Extension {
    constructor({ uuid, dir, path, metadata }) { Object.assign(this, { uuid, dir, path, metadata }); }
  }`,
  'resource:///org/gnome/shell/ui/main.js': `const { main } = imports.ui;
    export const notify = (...args) => main.notify(...args);
    export const { extensionManager, overview, sessionMode } = main;`,
};

function oldForm(path) {
  if (OLD[path]) return OLD[path];
  const [, name, version] = path.match(/^gi:\/\/(\w+)(?:\?version=([\d.]+))?$/) ?? [];
  if (!name) throw new Error(`No old form for ${path}`);
  return `${version ? `imports.gi.versions.${name} = '${version}';` : ''} export default imports.gi.${name};`;
}

await build({
  entryPoints: [input],
  outfile,
  bundle: true,
  format: 'iife',
  globalName: 'SharpPaw',
  target: 'firefox68', // gjs 1.64 in Ubuntu 20.04
  charset: 'utf8',
  supported: { 'dynamic-import': false }, // gjs 1.64 refuses the whole file if it sees import()
  // Newer than gjs 1.64:
  define: { 'console.error': 'oldError', TextDecoder: 'OldTextDecoder', 'import.meta.url': 'OLD_URL' },
  banner: { js: `// Made by linux/classic/build.js from ${input}. Change that file, not this one.
const oldError = (...args) => log(args.map((a) => (a instanceof Error ? \`\${a}\\n\${a.stack}\` : a)).join(' '));
const OldTextDecoder = class { decode(bytes) { return imports.byteArray.toString(bytes); } };
const OLD_URL = \`file://\${imports.system.programInvocationName}\`;` },
  footer: { js: 'function init(extension) { return new SharpPaw.default(extension); }' },
  plugins: [{
    name: 'old-imports',
    setup({ onResolve, onLoad }) {
      onResolve({ filter: /^(gi:|resource:|cairo$|system$)/ }, ({ path }) => ({ path, namespace: 'old' }));
      onLoad({ filter: /.*/, namespace: 'old' }, ({ path }) => ({ contents: oldForm(path) }));
    },
  }],
});
