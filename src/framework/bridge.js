const previewEnabled = new URLSearchParams(location.search).get('original') !== '1';
const previewPanel = 'vtsuite-layout-preview';
const previewReact = require('react');
const el = previewReact.createElement;
const { sections, routes } = VTEnvironment;
const previewKey = 'vtsuite:preview-section';
function previewIcon(path) {
  return el(
    'svg',
    {
      width: 20,
      height: 20,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinejoin: 'round',
      strokeLinecap: 'round',
    },
    el('path', { d: path }),
  );
}
function previewRail(props, selected) {
  return el(WorkRail, { props, selected });
}
function WorkRail({ props, selected }) {
  const user = previewReact.useSyncExternalStore(props.library.subscribe, props.library.getSnapshot).vtUser;
  const native = user?.native;

  const active =
    selected === previewPanel
      ? Number(sessionStorage.getItem(previewKey) ?? 4)
      : sections.findIndex(
          (s, i) => i !== 0 && i !== 2 && s[2].some((n) => 'vtsuite-' + routes[n] === selected),
        );
  function open(i) {
    sessionStorage.setItem(previewKey, String(i));
    props.library.patch({ previewSection: i, envPage: i === 1 ? '测试基本信息' : null });
    props.selectPanel(previewPanel);
    if (props.collapsed) props.toggleSidebar();
  }
  return el(
    'nav',
    { className: 'vt-rail gh-rail', 'aria-label': 'VTSuite 导航' },
    el('strong', null, 'VT'),
    sections.map(([name, path], i) =>
      el(
        'button',
        { key: name, title: name, onClick: () => open(i), className: active === i ? 'chosen' : '' },
        previewIcon(path),
        name,
      ),
    ),
    el(
      'button',
      {
        title: 'DSH 原生对话',
        'aria-label': 'DSH 原生对话',
        className: !selected ? 'chosen' : '',
        onClick: () => props.selectPanel(null),
      },
      props.renderSlot(
        'sidebar.brand.mark',
        { size: 24 },
        { fallback: el(import_dsh_client_ui_primitives.FishLogo, { size: 24 }) },
      ),
      'DSH',
    ),
    el(
      'button',
      {
        title: user?.role === 'admin' ? '本地账户与用户管理' : '修改密码',
        style: { marginTop: 'auto' },
        onClick: () => location.assign('/account'),
      },
      previewIcon('M12 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8M4 21a8 8 0 0 1 16 0'),
      '账户',
    ),
    native &&
      el(
        'div',
        { className: 'vt-system-footer', style: { marginTop: 0 } },
        props.renderSlot('sidebar.settings', { wide: false }),
        props.renderSlot('sidebar.footer.action', { wide: false }),
      ),
  );
}

function installPreview(ctx, library, EmbeddedAgent) {
  ctx.effect(() => {
    const reload = (e) => {
      if (e.key === 'vt-login-change' || e.persisted) location.replace('/');
    };
    window.addEventListener('storage', reload);
    window.addEventListener('pageshow', reload);
    return () => {
      window.removeEventListener('storage', reload);
      window.removeEventListener('pageshow', reload);
    };
  });
  const R = previewReact;
  library
    .call('env.identity', {})
    .then(({ user }) => library.patch({ vtUser: user }))
    .catch(() => {});
  let telemetry;
  ctx.inject(['remote.vtsuiteTm'], (scope) => {
    telemetry = scope.remote.vtsuiteTm;
    return () => {
      telemetry = undefined;
    };
  });
  function useLibrary() {
    return R.useSyncExternalStore(library.subscribe, library.getSnapshot);
  }
  const activeRecord = (state, model) =>
    VTEnvironment.currentRecord(model) || (state.activeTest?.modelId === model?.id ? state.activeTest : null);
  function ContextLine() {
    const state = useLibrary();
    const model = state.models.find((m) => m.id === state.selectedId);
    return el(
      'div',
      { className: 'ae-pin' },
      el('b', null, model ? model.code + ' · ' + model.name : '未选择型号'),
      '测试日期　' + (activeRecord(state, model)?.date || new Date().toLocaleDateString('sv-SE')),
    );
  }
  const wrapPage = (Component) =>
    function BusinessPage(props) {
      return el(
        'div',
        { className: 'ae-page' },
        el(ContextLine),
        el('div', { className: 'ae-body' }, el(Component, props)),
      );
    };
  window.vtBusinessFrame = wrapPage;
  function go(name) {
    const key = routes[name];
    ctx.layout.selectPanel(key ? 'vtsuite-' + key : previewPanel);
  }
  function Explorer() {
    const state = useLibrary();
    const index = state.previewSection ?? Number(sessionStorage.getItem(previewKey) ?? 4);
    const [name, , links] = sections[index];
    const more = ctx.slots
      .entriesOfSlot('sidebar.panellist')
      .filter((e) => e.options.id && !e.options.id.startsWith('vtsuite-'));
    return el(
      'div',
      { className: 'gh-tree' },
      el('h3', null, name),
      links.map((title, i) =>
        el(
          R.Fragment,
          { key: title },
          index === 1 &&
            (i === 0 || title === '服务器网络信息') &&
            el(
              'h4',
              null,
              el('b', null, i === 0 ? 'A1' : 'A2'),
              i === 0 ? '测试环境基本信息' : '网络与转发配置',
            ),
          el(
            'button',
            {
              onClick: () =>
                index === 1 || (index === 2 && !routes[title])
                  ? library.patch({ envPage: title })
                  : go(title),
              className: (
                index === 1
                  ? title === (state.envPage || '测试基本信息')
                  : index === 2
                    ? title === state.envPage
                    : !routes[title]
              )
                ? 'current'
                : '',
            },
            title,
          ),
        ),
      ),
      index === 6 &&
        more.map(({ options: o }) =>
          el(
            'button',
            { key: o.id, onClick: () => ctx.layout.selectPanel(o.id) },
            typeof o.label === 'function' ? o.label() : o.label || o.id,
          ),
        ),
      el(
        'div',
        { className: 'gh-models' },
        el('h4', null, '当前型号'),
        state.models.map((m) =>
          el(
            'button',
            {
              key: m.id,
              title: m.code + ' · ' + m.name,
              className: m.id === state.selectedId && state.envPage !== '新建型号' ? 'current' : '',
              onClick: () => library.select(m.id, { envPage: index === 1 ? '测试基本信息' : null }),
            },
            m.code + ' · ' + m.name,
          ),
        ),
        index === 1 &&
          el(
            'button',
            {
              className: 'gh-new-model' + (state.envPage === '新建型号' ? ' current' : ''),
              onClick: () => library.patch({ envPage: '新建型号' }),
            },
            '＋ 新建型号',
          ),
      ),
    );
  }

  function SectionOverview({ index, model, sources, status }) {
    const [title, path, links] = sections[index];
    const isTechnical = index === 2 && library.getSnapshot().envPage === '测试技术状态管理';
    const registered = sources.filter((s) => s.modelId === model?.id);
    const panels = ctx.slots
      .entriesOfSlot('sidebar.panellist')
      .filter((e) => e.options.id && !e.options.id.startsWith('vtsuite-'));
    const rows = VTEnvironment.overviews[index]({
      model,
      registered,
      status,
      panels,
      el,
      open: (id) => ctx.layout.selectPanel(id),
    });
    return el(
      'div',
      { className: 'gh-scroll' },
      el(
        'div',
        { className: 'gh-heading' },
        previewIcon(path),
        el('h2', null, isTechnical ? '测试技术状态管理' : title),
      ),
      el(
        'div',
        { className: 'gh-links' },
        links.filter((n) => routes[n]).map((n) => el('button', { key: n, onClick: () => go(n) }, n + ' ›')),
      ),
      el(
        'section',
        { className: 'gh-box gh-info' },
        rows.map(([label, value], i) =>
          el('div', { key: i }, el('span', null, label), el('strong', null, value ?? '—')),
        ),
      ),
    );
  }

  function Preview(props) {
    const state = useLibrary();
    const model = state.models.find((m) => m.id === state.selectedId);
    const [agent, setAgent] = R.useState(false);
    const [held, hold] = R.useState(null);
    const fresh = VTEnvironment.useTelemetry(model, () => telemetry);
    const paused = held?.id === model?.id && !!held;
    const { fields = [], rows = [] } = paused ? held : fresh;
    const { status } = fresh;
    const index = state.previewSection ?? Number(sessionStorage.getItem(previewKey) ?? 4);

    const task = activeRecord(state, model);
    const today = task?.date || new Date().toLocaleDateString('sv-SE');
    const labels = ['型号', '测试日期', '基线版本', '测试任务', '轮次'];
    const demo = model?.code === 'GH01';
    const values = [
      null,
      today,
      demo && !task ? 'V1.0.2' : '—',
      task?.taskName || task?.taskNames?.join('、') || '—',
      '—',
    ];
    const header = el(
      'header',
      { className: 'gh-head' },
      labels.map((l, i) =>
        el(
          'label',
          { key: l },
          el('small', null, l),
          i
            ? el(
                'b',
                {
                  title: values[i],
                  style: { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' },
                },
                values[i],
              )
            : el(
                'select',
                {
                  value: state.selectedId,
                  'aria-label': '切换型号',
                  onChange: (e) =>
                    library.select(e.target.value, { envPage: index === 1 ? '测试基本信息' : null }),
                },
                state.models.map((m) => el('option', { key: m.id, value: m.id }, m.code + ' · ' + m.name)),
              ),
        ),
      ),
      el('button', { onClick: () => setAgent(!agent) }, agent ? '收起助手' : '智能助手'),
    );

    return el(
      'div',
      { className: 'gh-shell' },
      el(
        'div',
        { className: 'gh-main' },
        header,
        index === 1 || (index === 2 && state.envPage === '环境状态')
          ? el(VTEnvironment.Environment, {
              key: model?.id || 'new',
              model,
              library,
              state,
              status,
              pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
            })
          : index !== 4
            ? el(SectionOverview, { index, model, sources: state.sources, status })
            : el(VTEnvironment.TelemetryOverview, { fresh, paused, hold, fields, rows, go, demo }),
        el(
          'footer',
          null,
          el('span', null, 'VTSuite V0.7'),
          el('b', null, status?.running ? '● 接收中' : '接收未启动'),
          el('span', null, status?.recording?.active ? '● 正在录制' : '未录制'),
          el('span', null, '已解码 ' + (status?.decodedPackets ?? '—') + ' 帧'),
          el('span', null, '拒收 ' + (status?.rejectedPackets ?? '—') + ' 帧'),
          el('span', { className: 'gh-space' }, model?.code),
        ),
      ),
      agent &&
        el(
          'div',
          { className: 'gh-agent vt-workbench', 'data-agent-expanded': true },
          el(NativeAgentPane, {
            controller: library,
            model,
            sessions: ctx.sessions,
            Provider: props.SessionProvider,
            renderConversation: () => props.renderSlot('vtsuite.preview-agent', {}),
            openSession: (id) => ctx.uiWorkspace.openSession(id),
            onClose: () => setAgent(false),
            onConfigureModel: () => go('型号资源'),
          }),
        ),
    );
  }
  ctx.slots.inject('main', () =>
    ctx.slots.register(
      {
        name: 'main',
        key: previewPanel,
        children: { 'vtsuite.preview-agent': { kind: 'single', scope: 'session' } },
      },
      Preview,
    ),
  );
  ctx.slots.inject('vtsuite.preview-agent', () =>
    ctx.slots.register({ name: 'vtsuite.preview-agent' }, EmbeddedAgent),
  );
  ctx.slots.inject('vtsuite.explorer', () =>
    ctx.slots.register({ name: 'vtsuite.explorer', id: previewPanel }, Explorer),
  );
  ctx.effect(() => {
    const style = document.createElement('style');
    style.textContent = previewStyles;
    document.head.append(style);
    let active = true;
    library.refresh().then(() => {
      if (!active) return;
      const models = library.getSnapshot().models;
      const gh =
        models.find((m) => m.id === sessionStorage.getItem('vt.model')) ||
        models.find((m) => m.code === 'GH01');
      if (gh) library.select(gh.id);
      if (location.hash === '#vt-layout-environment') {
        sessionStorage.setItem(previewKey, '1');
        library.patch({ previewSection: 1, envPage: '测试基本信息' });
      }
      ctx.layout.selectPanel(location.hash === '#vt-native' ? null : previewPanel);
    });
    return () => {
      active = false;
      style.remove();
      if (window.vtBusinessFrame === wrapPage) delete window.vtBusinessFrame;
    };
  });
}
