/** One compiler invocation per group. A renderer still follows only its own imports. */
import {createRequire} from 'node:module';
import {existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve, dirname, basename, relative, isAbsolute, sep} from 'node:path';

export function compileStudios(sourceRoot, jobs) {
  const root = realpathSync(sourceRoot);
  const unique = new Set();
  const destinations = jobs.map(([,path]) => {
    const absolute = resolve(path);
    const output = join(realpathSync(dirname(absolute)), basename(absolute));
    const rel = relative(root, output);
    const key = process.platform === 'win32' ? output.toLowerCase() : output;
    if (unique.has(key) || existsSync(output) || !(isAbsolute(rel) || rel.startsWith('..'+sep))) {
      throw Error('Studio outputs must be distinct new files outside the repository');
    }
    unique.add(key);
    return output;
  });
  const ts = createRequire(join(root, 'apps/web/package.json'))('typescript');
  const source = join(root, 'packages/core/src');
  const roots = [...new Set(jobs.flatMap(([studio]) => studio.roots))];
  const temp = mkdtempSync(join(tmpdir(), 'oe-studios-'));
  try {
    const program = ts.createProgram(roots.map(name => join(source, name+'.ts')), {
      target:ts.ScriptTarget.ES2023, module:ts.ModuleKind.ESNext,
      moduleResolution:ts.ModuleResolutionKind.Bundler, rootDir:source, outDir:temp,
      lib:['lib.es2023.d.ts','lib.dom.d.ts'], types:[], strict:true,
      rewriteRelativeImportExtensions:true, noEmitOnError:true, skipLibCheck:true,
    });
    const check = diagnostics => {
      if (diagnostics.length) throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory:()=>root, getCanonicalFileName:x=>x, getNewLine:()=> '\n',
      }));
    };
    check(ts.getPreEmitDiagnostics(program));
    const emitted = program.emit();
    check(emitted.diagnostics);
    if (emitted.emitSkipped) throw Error('Studio compilation failed');
    const products = jobs.map(([studio]) => studio.render({root,ts,temp}));
    // Validate every template and byte limit before writing any HTML.
    products.forEach(({html},i) => writeFileSync(destinations[i],html,{encoding:'utf8',flag:'wx'}));
    return products.map(({report}) => report);
  } finally {
    rmSync(temp,{recursive:true,force:true});
  }
}
