/** Sidecar from the same Node test stream as TAP. No stdout, timing or absolute paths. */
import {relative, isAbsolute, sep} from 'node:path';
const path = file => {
  if (file === undefined) return null;
  const p = relative(process.cwd(), file);
  if (!p || isAbsolute(p) || p === '..' || p.startsWith('..'+sep)) throw Error('Test source is outside repository');
  return p.split(sep).join('/');
};
export default async function* identityReporter(source) {
  for await (const {type,data:d} of source) {
    let row;
    if (type==='test:start' || type==='test:pass' || type==='test:fail') {
      row={event:type.slice(5),file:path(d.file),name:d.name,depth:d.nesting,line:d.line,column:d.column};
      if(type!=='test:start') Object.assign(row,{number:d.testNumber,kind:d.details?.type,skip:!!d.skip,todo:!!d.todo});
    } else if(type==='test:plan') {
      row={event:'plan',file:path(d.file),depth:d.nesting,count:d.count};
    } else if(type==='test:summary') {
      const c=d.counts;
      row={event:'summary',file:path(d.file),success:d.success,counts:{tests:c.tests,passed:c.passed,failed:c.failed,cancelled:c.cancelled,skipped:c.skipped,todo:c.todo,suites:c.suites,topLevel:c.topLevel}};
    } else continue;
    yield JSON.stringify(row)+'\n';
  }
}
