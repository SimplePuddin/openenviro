// Fail closed if an advanced runtime is pulled back into the initial static graph.
// This is a bundle graph assertion, not a measurement of browser network activity.
const required = [
  'apps/web/src/components/ScenarioComparisonResults.tsx',
  'packages/core/src/scenarioComparison.ts',
  'packages/core/src/dataExport.ts',
  'apps/web/src/components/EngineeringReportPanel.tsx',
  'apps/web/src/components/ThermalLab.tsx',
  'packages/core/src/thermalConversion.ts',
  'packages/core/src/thermalRecord.ts',
];
export function assertDeferredRuntime(bundle, targets = required) {
  const chunks = new Map(Object.values(bundle).filter(c => c.type === 'chunk').map(c => [c.fileName, c]));
  const entries = [...chunks.values()].filter(c => c.isEntry);
  if (!entries.length) throw Error('Missing production entry for deferred-runtime guard');
  const initial = new Set();
  function visit(chunk) {
    if (initial.has(chunk.fileName)) return;
    initial.add(chunk.fileName);
    for (const child of chunk.imports) {
      if (!chunks.has(child)) throw Error('Unresolved static chunk: ' + child);
      visit(chunks.get(child));
    }
  }
  entries.forEach(visit);
  for (const target of targets) {
    const owners = [...chunks.values()].filter(c => (c.moduleIds ?? Object.keys(c.modules)).some(id => {
      const path = id.replaceAll('\\', '/').split('?')[0];
      return path === target || path.endsWith('/' + target);
    }));
    if (!owners.length) throw Error('Missing deferred runtime module: ' + target);
    if (owners.some(c => initial.has(c.fileName))) throw Error('Deferred runtime in startup static graph: ' + target);
  }
}
export function deferredRuntime() {
  return { name: 'openenviro-deferred-runtime', apply: 'build', enforce: 'post', generateBundle(_options, bundle) { assertDeferredRuntime(bundle); } };
}
