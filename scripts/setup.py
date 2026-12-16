"""Offline bootstrap for a Windows x64 development checkout."""
import hashlib,json,os,shutil,sys,subprocess,zipfile,secrets
from pathlib import Path

root=Path(__file__).resolve().parents[1]
base=root/'.runtime'
profile=base/'dsh-home/profiles/vtsuite-rc1'
dest=profile/'node_modules/@vtsuite/all'
node=base/'tools/node_modules/node-win-x64/bin/node.exe'
def write(p,s):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(s,encoding='utf-8')

def deps():
    sha,name=(root/'dependencies/win-x64.sha256').read_text().split()
    marker=base/'deps.sha256'
    if marker.exists() and marker.read_text()==sha and all(p.is_file() for p in (
        node,base/'host/node_modules/@deepseek-ai/dsh/lib/bin.js',
        root/'src/node_modules/@esbuild/win32-x64/esbuild.exe',
        root/'src/accounts/node_modules/pinyin-pro/package.json',
        base/'bundle/package/runtime/vtsuite-runtime.exe')) and '--repair' not in sys.argv:return
    archive=root/'.offline'/name
    if not archive.exists():sys.exit('Missing offline package: '+str(archive))
    with archive.open('rb') as f:
        h=hashlib.sha256()
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    if h.hexdigest()!=sha:sys.exit('Offline archive checksum mismatch')
    print('Unpacking verified offline dependencies...',flush=True)
    with zipfile.ZipFile(archive) as z:
        z.extractall(root)
    write(marker,sha)

def configure():
    for d in ['temp','workspace','library','user/Desktop','local','roaming','pnpm-home','dsh-home/vtsuite-local']:
        (base/d).mkdir(parents=True,exist_ok=True)
    secret=base/'dsh-home/vtsuite-local/initial-password.txt'
    if not secret.exists():write(secret,secrets.token_urlsafe(18))
    if not (dest/'package.json').exists() or '--repair' in sys.argv:
        shutil.copytree(base/'bundle/package',dest,dirs_exist_ok=True)
    manifest=json.loads((base/'bundle/package/package.json').read_text(encoding='utf8'))
    manifest.update(version='0.7.0',description='VTSuite V0.7 development',engines={'dsh':'0.3.0-rc.1'})
    write(dest/'package.json',json.dumps(manifest,indent=2))
    write(profile/'package.json',json.dumps({'name':'dsh-profile-vtsuite-rc1','private':True,
          'dependencies':{'@vtsuite/all':'0.7.0'},
          'dsh':{'profile':{'bundles':['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','@vtsuite/all']}}},indent=2))
    write(profile/'cordis.yml','[]\n')
    patch=profile/'cordis.patch.yml'
    if not patch.exists():
        cfg=(root/'scripts/cordis.template.yml').read_text(encoding='utf8')
        write(patch,cfg.replace('CATALOG_PATH',json.dumps((base/'library/catalog.json').as_posix(),ensure_ascii=False)))

    elif 'id: web-runtime' not in patch.read_text(encoding='utf8'):
        with patch.open('a',encoding='utf8') as f:
            f.write('\n- id: web-runtime\n  config:\n    openBrowser: false\n')

if __name__=='__main__':
    if sys.platform!='win32':sys.exit('Requires Windows x64')
    if sys.version_info < (3,9):sys.exit('Requires Python 3.9+')
    if (base/'build.ok').exists() and '--deps-only' not in sys.argv:
        (base/'build.ok').unlink()
    deps()
    configure()
    if '--deps-only' not in sys.argv:
        subprocess.run([sys.executable,root/'scripts/build.py'],check=True,cwd=root)
        subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',root/'src/accounts/recovery-ui/Build.ps1'],check=True,cwd=root)
        write(base/'build.ok',str(base))
        print('Build OK. Start with Start.cmd',flush=True)
