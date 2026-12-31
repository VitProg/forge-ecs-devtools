import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const [base, next] = process.argv.slice(2);
const ts = createRequire(path.resolve(next, 'package.json'))('typescript');
if (typeof ts.createSourceFile !== 'function') throw Error('Install the core checkout dependencies, including its classic TypeScript parser.');
const targets = {
  'world.ts': ['World.update', 'World.fixed', 'World.late', 'World.render', 'World.runQuery', 'World.sendEvent', 'Query.forEach', 'Query.forEachComponents'],
  'features.ts': ['SystemRegistry.update', 'SystemRegistry.fixed', 'SystemRegistry.late', 'SystemRegistry.render', 'SystemRegistry.run'],
  'events.ts': ['EventBus.sendEvent', 'Receiver.forEach', 'Channel.send'],
  'state.ts': ['CoreState.dispatch'],
};
function methods(root, file) {
  const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, 'src', file), 'utf8'), ts.ScriptTarget.Latest, true);
  const out = new Map();
  for (const cls of source.statements.filter(ts.isClassDeclaration)) {
    for (const member of cls.members) {
      if (!ts.isMethodDeclaration(member) || !member.body) continue;
      const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, member.body.getText(source));
      const tokens = [];
      while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) tokens.push([scanner.getToken(), scanner.getTokenText()]);
      out.set(cls.name?.text + '.' + member.name.getText(source), JSON.stringify(tokens));
    }
  }
  return out;
}
let changed = 0;
for (const [file, names] of Object.entries(targets)) {
  const a = methods(base, file), b = methods(next, file);
  for (const name of names) {
    const status = !a.has(name) || !b.has(name) ? 'missing' : a.get(name) === b.get(name) ? 'identical' : 'changed';
    if (status !== 'identical') changed++;
    console.log(file, name, status);
  }
}
process.exitCode = changed ? 1 : 0;

