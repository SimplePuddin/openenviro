"""Load one sealed, local React extension together with its exact PWA build."""
from hashlib import sha256
import json
from pathlib import Path
import re


MIME = {'.js':'text/javascript', '.css':'text/css', '.html':'text/html',
        '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json',
        '.webmanifest':'application/manifest+json', '.txt':'text/plain',
        '.csv':'text/csv', '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}


def require(ok):
    if not ok:
        raise ValueError('Incompatible or damaged local workspace module')


def verified(path, limit, digest, size=None):
    require(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= limit)
    data = path.read_bytes()
    require((size is None or size == len(data)) and sha256(data).hexdigest() == digest)
    return data


def load(folder, web, pin=None):
    """Capture verified bytes in memory before listening. No live filesystem URL resolution."""
    source = Path(folder)/'v1'
    manifest = source/'module.json'
    require(not source.is_symlink() and not manifest.is_symlink() and manifest.stat().st_size < 4096)
    raw = manifest.read_bytes()
    require(pin is None or sha256(raw).hexdigest() == pin)
    record = json.loads(raw)
    require(record['schema']=='oe-local-module/1' and record['version']==1 and
            record['contract']=='buyer-impact/1' and set(record['files'])=={'impact.js','impact.css'})
    static = {}
    for name, spec in record['files'].items():
        static['/module/'+name] = verified(source/name, 300000, spec['sha256'], spec['size'])
    shell = verified(web/'openenviro-shell.json', 65536, record['shell'])
    static['/openenviro/openenviro-shell.json'] = shell
    static['/openenviro/sw.js'] = verified(web/'sw.js', 65536, record['worker'])
    entries = json.loads(shell)['entries']
    require(0 < len(entries) < 512)
    for item in entries:
        name = item['path']
        key = '/openenviro/'+name
        require(re.fullmatch(r'[a-zA-Z0-9._/-]+',name) and
                not any(k in ('','.','..') for k in name.split('/')) and key not in static)
        static[key] = verified(web/name, 1200000, item['sha256'], item['size'])
    require(sum(len(b) for k,b in static.items() if k.startswith('/openenviro/')) <= 1200000)
    static['/openenviro/'] = static['/openenviro/index.html']
    return {k:(v,MIME.get(Path(k).suffix,'application/octet-stream') if not k.endswith('/') else 'text/html')
            for k,v in static.items()}


class SessionModules:
    """Attach only the pinned local build to this process. No disk mutation."""
    def __init__(self, folder, web, pin):
        self.source = (folder, web, pin)
        self.generation = 1
        self.previous = None
        self.candidate = None

    def change(self, server, data):
        import secrets
        op = data.get('op')
        if op == 'status':
            require(set(data) == {'op'})
        else:
            require(type(data.get('generation')) is int and data['generation'] == self.generation)
            if op == 'check':
                require(set(data) == {'op', 'generation'})
                self.candidate = None
                try:
                    files = load(*self.source)
                except (OSError, ValueError, KeyError, TypeError):
                    raise ValueError('module') from None
                self.candidate = (secrets.token_hex(16), files)
            elif op in ('apply', 'cancel'):
                require(set(data) == {'op', 'generation', 'ticket'} and self.candidate is not None
                        and data['ticket'] == self.candidate[0])
                if op == 'apply':
                    self.previous = server.modules
                    server.modules = self.candidate[1]
                    self.generation += 1
                self.candidate = None
            else:
                require(set(data) == {'op', 'generation'} and op in ('detach', 'undo'))
                if op == 'detach':
                    require(bool(server.modules))
                    self.previous, server.modules = server.modules, {}
                else:
                    require(self.previous is not None)
                    server.modules, self.previous = self.previous, None
                self.generation += 1
                self.candidate = None
        state = dict(active=bool(server.modules), generation=self.generation,
                     canUndo=self.previous is not None, pin=self.source[2])
        if op == 'check':
            state.update(ticket=self.candidate[0], size=sum(len(v[0]) for k,v in self.candidate[1].items()
                                                          if k != '/openenviro/'))
        return state
