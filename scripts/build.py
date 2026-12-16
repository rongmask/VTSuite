"""Build the opt-in preview from the unmodified VTSuite 0.6.1 library client."""
from pathlib import Path
import json
import hashlib
import subprocess
import tempfile

here = Path(__file__).resolve().parents[1]/'src'
base = here.parent/'.runtime'
client = Path('node_modules/@vtsuite/library-ui/dist/client.js')
source = base/'bundle/package'/client
target = base/'dsh-home/profiles/vtsuite-rc1/node_modules/@vtsuite/all'/client
original = source.read_bytes()
assert hashlib.sha256(original).hexdigest() == 'b5b5154254bedd943404e198accfc381daa858d2455292f1b603822add7be33d'
assert target.read_bytes() == original or '/* GH layout preview */' in target.read_text(encoding='utf8')
text = original.decode()
def insert(anchor, replacement):
    global text
    assert text.count(anchor) == 1, anchor
    text = text.replace(anchor, replacement)

code = (here/'framework/bridge.js').read_text(encoding='utf8')

with tempfile.TemporaryDirectory(dir=base/'temp') as build:
    js = Path(build)/'environment.js'
    subprocess.run([here/'node_modules/@esbuild/win32-x64/esbuild.exe', 'framework/entry.jsx',
                    '--bundle', '--format=iife', '--global-name=VTEnvironment',
                    '--external:react', '--external:react-dom', '--external:react/jsx-runtime',
                    '--define:process.env.NODE_ENV="production"', '--outfile='+str(js)], cwd=here, check=True)
    code = js.read_text(encoding='utf8')+'\n'+code
    css = js.with_suffix('.css').read_text(encoding='utf8')
insert('  select(id, snapshot = {}) {', """  select(id, snapshot = {}) {
    if (previewEnabled && id && (this.state.selectedId || !snapshot.models)) sessionStorage.setItem('vt.model',id);""")
anchor = 'function SharedSidebar(props) {'
insert(anchor, '/* GH layout preview */\nconst previewStyles = ' + json.dumps(css) + ';\n' + code + '\n' + anchor)
nav = '(0, import_jsx_runtime6.jsxs)("nav", { className: "vt-rail"'
insert(nav, 'previewEnabled ? previewRail(props, selectedPanel, pluginPanels) : ' + nav)
owner = '"sidebar.workspaces": { kind: "single", scope: "root" }'
insert(owner, '''"sidebar.workspaces": { kind: "single", scope: "root",
      inject: { hooks: { sectionScroller: (_, hooks) => hooks.useSectionScroller } } }''')
slot = 'props.renderSlot("sidebar.workspaces", { wide: true, expandSidebar: props.toggleSidebar })'
insert(slot, '''props.renderSlot("sidebar.workspaces", { wide: true, expandSidebar: () => {
        if (collapsed) props.toggleSidebar();
      } }, { hookContext: workspaceHooks })''')
insert('  const nativePane = (0, import_react5.useRef)(null);', '''  const nativePane = (0, import_react5.useRef)(null);
  const workspaceHooks = import_react5.useMemo(() => ({
    useSectionScroller: () => ({
      bindScrollerRef: node => { if (node) node.style.overflowY = "auto"; }
    })
  }), []);''')
anchor = '  function DshRoute() {'
insert(anchor,'  if (previewEnabled) installPreview(ctx, controller, EmbeddedAgent);\n'+anchor)
plugins=target.parents[2]
originals=source.parents[2]
changes={}
def write(file, content):
    changes[file]=content

def wrap(src):
    for component in ['Workspace','MonitorWorkspace']:
        src=src.replace('}, '+component+')','}, window.vtBusinessFrame?.('+component+') ?? '+component+')')
    return src

write(target,wrap(text))
for plugin in ['testing-ui','telecommand-ui','telemetry-ui','monitoring','history']:
    file=Path(plugin)/'dist/client.js'
    write(plugins/file,wrap((originals/file).read_text(encoding='utf8')))

host=Path('library-ui/dist/index.js')
server=(originals/host).read_text(encoding='utf8')
anchor='if (operation === "catalog_status")'
assert server.count(anchor)==1
server=server.replace('  ctx.plugin(LibraryUiHost);','  connectNetwork(ctx); connectAccounts(ctx);\n  ctx.plugin(LibraryUiHost);')
server=server.replace('project.initialize(args, signal)', 'project.initialize({...args,profile:vtProfile(this.ctx)}, signal)')
server=server.replace('project.initialize({ name: args.name, code: args.code, description: args.description, rootPath }, signal)', 'project.initialize({ name: args.name, code: args.code, description: args.description, rootPath, profile:vtProfile(this.ctx) }, signal)')
assert server.count('vtProfile(this.ctx)')==2
removal='return { status: "OK", ...await catalog.removeModel(args.modelId, signal, workspaceSessions, model.workspaceId ? [model.workspaceId] : []) };'
assert server.count(removal)==1
server=server.replace(removal,'const removed=await catalog.removeModel(args.modelId, signal, workspaceSessions, model.workspaceId ? [model.workspaceId] : []); await releaseNetwork(args.modelId); return {status:"OK",...removed};')
server='function vtProfile(ctx){const a=actor(ctx);return {creator:a.username,creatorId:a.id,creatorName:a.name,modifiedBy:a}}\n'+server
assert server.count('connectAccounts(ctx)')==1
write(plugins/host,'import {environment as vtEnvironment,connectNetwork,releaseNetwork} from "./environment.mjs";\nimport {connectAccounts,actor,logAction} from "./accounts.mjs";\n'+
      server.replace(anchor,'''if(operation==="env.identity"){
        const user=actor(this.ctx);
        return {status:"OK",user};
      }
      if (operation.startsWith("env.")) {
        const result=await vtEnvironment(operation,args,signal,{catalog,project,actor:actor(this.ctx)});
        if(operation!=="env.read"&&operation!=="env.runtime")logAction(this.ctx,operation==="env.openNetworkLogs"?"查看网络日志":operation,args.modelId||args.code);
        return result;
      }
      if(operation==="model_remove") logAction(this.ctx,"申请删除型号",args.modelId);
      '''+anchor))
# Bundle local backend modules, leaving only the original plugin entry names as deployment contracts.
with tempfile.TemporaryDirectory(dir=base/'temp') as work:
    env=Path(work)/'environment.mjs'
    subprocess.run([here/'node_modules/@esbuild/win32-x64/esbuild.exe','framework/environment.mjs',
                    '--bundle','--platform=node','--format=esm','--outfile='+str(env)],cwd=here,check=True)
    write(plugins/host.parent/'environment.mjs',env.read_text(encoding='utf8'))
with tempfile.TemporaryDirectory(dir=base/'temp') as build:
    js=Path(build)/'portal.js'
    account=Path(build)/'accounts.mjs'
    subprocess.run([here/'node_modules/@esbuild/win32-x64/esbuild.exe','accounts/backend/accounts.mjs','--bundle','--platform=node',
                    '--format=esm','--outfile='+str(account)],cwd=here,check=True)
    license=(here/'accounts/node_modules/pinyin-pro/LICENSE').read_text(encoding='utf8')
    write(plugins/host.parent/'accounts.mjs', '/*! '+license+' */\n'+account.read_text(encoding='utf8'))
    import os
    subprocess.run([here/'node_modules/@esbuild/win32-x64/esbuild.exe','accounts/frontend/Portal.jsx',
                    '--bundle','--minify','--define:process.env.NODE_ENV="production"','--outfile='+str(js)],
                    cwd=here,env={**os.environ,'NODE_PATH':str(here/'accounts/node_modules')},check=True)
    write(plugins/host.parent/'portal.js','/*! '+license+' */\n'+js.read_text(encoding='utf8'))
    write(plugins/host.parent/'portal.css',js.with_suffix('.css').read_text(encoding='utf8'))

lib=Path('library/dist/index.js')
core=(originals/lib).read_text(encoding='utf8')
def guard(anchor,extra):
    global core
    assert core.count(anchor)==1,anchor
    core=core.replace(anchor,extra+'\n      '+anchor)
guard('const name2 = existing?.name ?? text(args.name, "name", true, 256);',
      'if (!existing && args.code?.trim() && data.models.some(m=>m.code.toLowerCase()===args.code.trim().toLowerCase())) fail("DUPLICATE_CODE","型号代号已存在");')
guard('if (!existing) data.models.push(model);','if (!existing && args.profile) model.profile=args.profile;')
guard('data.models.push(model);\n      return model;', 'if (code && data.models.some(m=>m.code.toLowerCase()===code.toLowerCase())) fail("DUPLICATE_CODE","型号代号已存在");')
guard('Object.assign(model, patch, { updatedAt:', 'if (patch.code && data.models.some(m=>m.id!==id && m.code.toLowerCase()===patch.code.toLowerCase())) fail("DUPLICATE_CODE","型号代号已存在");')
guard('data.models.splice(index, 1);', '''if (model.environment?.records?.length) {
        (data.archivedTests ??= []).push({
          modelId: model.id, code: model.code, name: model.name,
          archivedAt: new Date().toISOString(), records: model.environment.records
        });
      }''')
write(plugins/lib,core)
for file,content in changes.items():
    if file.suffix=='.css': continue
    subprocess.run([base/'tools/node_modules/node-win-x64/bin/node.exe','--check','--input-type=module','-'],
                   input=content.encode('utf8'),check=True)
for file,content in changes.items():
    temp=file.with_suffix('.building')
    temp.write_text(content,encoding='utf8',newline='\n')
    temp.replace(file)

