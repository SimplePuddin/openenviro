#!/usr/bin/env python3
"""Record archival readiness, without creating a DOI or author attribution."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

TAG = 'v0.5.0-alpha.2'
TAG_COMMIT = '4ce9a24d5d1abb1cf66c279c66fc3cca6c5428c5c8bd6e964cd887b24a9044bb'
HISTORICAL_CITATION_BLOB = '068bd49c09bf5fe42cbd7877e7f197b9057db52221d1b148bbf7a1649e876210'
CITATION_BLOB = 'e794e7288d57cbeb58f4cafa5ca8a0a59ce0f62cfc698967a3c7f142dc642214'


def git(root, *args):
    return subprocess.run(['git', *args], cwd=root, capture_output=True, timeout=30)


def report(root):
    citation = (root / 'CITATION.cff').read_bytes().replace(b'\r\n', b'\n')
    blob = hashlib.sha256(b'blob ' + str(len(citation)).encode() + b'\0' + citation).hexdigest()
    if blob != CITATION_BLOB:
        raise RuntimeError('Citation metadata changed; review before archival handoff.')
    if (root / '.zenodo.json').exists():
        raise RuntimeError('Zenodo override metadata requires separate review.')
    head = git(root, 'rev-parse', 'HEAD')
    if head.returncode:
        raise RuntimeError('Git source identity unavailable.')
    tag = git(root, 'rev-parse', '--verify', TAG + '^{commit}')
    tag_sha = tag.stdout.decode().strip() if tag.returncode == 0 else None
    if tag_sha is not None and tag_sha != TAG_COMMIT:
        raise RuntimeError('Existing citation release tag points to an unexpected source commit.')
    # Citation introduced after the tagged baseline. Record only observed local facts.
    tagged = git(root, 'show', TAG + ':CITATION.cff') if tag_sha else None
    return dict(schema_version=1, status='ARCHIVE_PENDING_EXTERNAL_REVIEW', source_head=head.stdout.decode().strip(),
                citation_sha256=hashlib.sha256(citation).hexdigest(), citation_version=TAG[1:],
                historical_citation_blob=HISTORICAL_CITATION_BLOB, current_citation_blob=blob,
                citation_release_commit=tag_sha, citation_in_existing_tag=bool(tagged and tagged.returncode == 0),
                attribution='MAINTAINER_NAMED_PENDING_ARCHIVAL_REVIEW', source_permission='REVIEW_REQUIRED',
                zenodo_account_authorization='NOT_PERFORMED', doi=None, publication='NOT_PERFORMED',
                next_steps=['Confirm all creators, contributions and source rights before publication', 'Validate final CFF', 'Authorize intended Zenodo account and repository', 'Archive a future verified tag with confirmed metadata', 'Verify public DOI before recording it'])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root', type=Path, default=Path('.'))
    p.add_argument('--out', type=Path, required=True)
    args = p.parse_args()
    value = report(args.root.resolve())
    with args.out.open('x', encoding='utf-8') as f:
        f.write(json.dumps(value, indent=2, allow_nan=False) + '\n')
    print('ARCHIVE PREFLIGHT:', value['status'], '; no DOI or publication performed')


if __name__ == '__main__':
    main()
