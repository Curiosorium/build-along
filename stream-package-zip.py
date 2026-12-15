from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED, ZIP_STORED
import hashlib
import json
import shutil
import stat
import sys
import time
import subprocess

root = Path(sys.argv[1]).resolve()
assert root.is_dir()
if '--background' in sys.argv:
    log = root.parent / 'clean-mac-package.log'
    error = root.parent / 'clean-mac-package-error.log'
    with log.open('w') as output, error.open('w') as errors:
        process = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), str(root)], stdin=subprocess.DEVNULL, stdout=output, stderr=errors, creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
    print('Streaming package PID', process.pid)
    sys.exit(0)
target = root.with_name(root.name + '.zip')
temporary = root.with_name(root.name + '.streaming.zip')
entries = [root] + sorted(root.rglob('*'))
with ZipFile(temporary, 'w', compression=ZIP_DEFLATED, compresslevel=1, allowZip64=True) as archive:
    for file in entries:
        if file.is_symlink():
            raise RuntimeError('Unexpected symlink')
        name = file.relative_to(root.parent).as_posix() + ('/' if file.is_dir() else '')
        info = ZipInfo(name, time.localtime()[:6])
        info.create_system = 3
        executable = file.suffix == '.command' or file.name == 'node' or '/codex/bin/' in name or '/codex/codex-path/' in name
        info.external_attr = ((stat.S_IFDIR | 0o755) << 16 | 0x10) if file.is_dir() else ((stat.S_IFREG | (0o755 if executable else 0o644)) << 16)
        if file.is_dir():
            info.compress_type = ZIP_STORED
            archive.writestr(info, b'')
        else:
            info.compress_type = ZIP_DEFLATED
            info._compresslevel = 1
            info.file_size = file.stat().st_size
            with file.open('rb') as source, archive.open(info, 'w') as destination:
                shutil.copyfileobj(source, destination, length=1024*1024)

manifest = json.loads((root / '文件校验.json').read_text(encoding='utf-8'))
with ZipFile(temporary) as archive:
    for entry in manifest:
        digest = hashlib.sha256()
        with archive.open(root.name + '/' + entry['path']) as stream:
            for chunk in iter(lambda: stream.read(1024*1024), b''):
                digest.update(chunk)
        if digest.hexdigest() != entry['sha256']:
            raise RuntimeError('Hash mismatch: ' + entry['path'])
    for info in archive.infolist():
        if info.filename.endswith('.command') or info.filename.endswith('/node') or info.filename.endswith('/bin/codex'):
            assert (info.external_attr >> 16) & 0o777 == 0o755
temporary.replace(target)
print(json.dumps({'verified': True, 'files': len(manifest), 'bytes': target.stat().st_size, 'archive': str(target)}, ensure_ascii=True))
