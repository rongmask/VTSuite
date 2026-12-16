"""Build a local handoff ZIP from an explicit source list. Never include a running profile."""
import hashlib,zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[1]
output=root.parent/'VTSuite-V0.7-Windows-x64-Offline.zip'
parts=[root/'dependencies/offline'/f'win-x64.part{i:02}' for i in range(1,7)]
def checksum(files):
    h=hashlib.sha256()
    for f in files:
        with f.open('rb') as fp:
            for data in iter(lambda:fp.read(1024*1024),b''):
                h.update(data)
    return h.hexdigest()
expected=(root/'dependencies/win-x64.sha256').read_text().split()[0]
if checksum(parts)!=expected:raise SystemExit('Offline parts do not match the dependency manifest')
files=[root/f for f in ['AGENTS.md','README.md','.gitignore','.gitattributes','Start.cmd','Setup.cmd','Test.cmd']]
for sub in ['src','scripts','docs','dependencies']:
    for file in sorted((root/sub).rglob('*')):
        if not file.is_file() or 'node_modules' in file.parts or '__pycache__' in file.parts:continue
        if file in parts or file.suffix in {'.md','.py','.mjs','.js','.jsx','.css','.cs','.xaml','.ps1','.yml','.sha256'} or file.name in ('package.json','package-lock.json'):
            files.append(file)
with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as z:
    for file in files:
        if file.is_symlink() or not file.resolve().is_relative_to(root):raise ValueError(file)
        z.write(file,'VTSuite/'+file.relative_to(root).as_posix(),compress_type=zipfile.ZIP_STORED if file in parts else zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(output) as z:
    if z.testzip():raise ValueError('ZIP verification failed')
output.with_suffix('.zip.sha256').write_text(checksum([output])+'  '+output.name+'\n',encoding='ascii')
print('Verified',output.name,output.stat().st_size,len(files),'files')
