import previewReact from 'react';
const el = previewReact.createElement;
const R = previewReact;
export function previewTrend({ rows, fields }) {
  const ref = previewReact.useRef(null);
  previewReact.useLayoutEffect(() => {
    const canvas = ref.current;
    function paint() {
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (width < 100 || height < 80) return;
      const scale = window.devicePixelRatio;
      canvas.width = width * scale;
      canvas.height = height * scale;
      const g = canvas.getContext('2d');
      g.scale(scale, scale);
      const left = 34,
        right = width - 34,
        top = 16,
        bottom = height - 28;
      const end = rows.at(-1).time;
      const x = (t) => right - ((end - t) / 60000) * (right - left);
      g.font = '12px Segoe UI, sans-serif';
      g.textBaseline = 'middle';
      for (let i = 0; i <= 5; i++) {
        const y = top + (i / 5) * (bottom - top);
        g.strokeStyle = '#e2e9f3';
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(left, y);
        g.lineTo(right, y);
        g.stroke();
        g.textAlign = 'right';
        g.fillStyle = '#235fe4';
        g.fillText(40 - i * 5, left - 9, y);
        g.textAlign = 'left';
        g.fillStyle = '#00877d';
        g.fillText(80 - i * 10, right + 8, y);
      }
      g.setLineDash([]);
      g.fillStyle = '#61758f';
      g.textAlign = 'center';
      const steps = width < 560 ? 3 : 6;
      for (let i = 0; i <= steps; i++) {
        const t = end - (60000 * i) / steps;
        g.fillText(new Date(t).toTimeString().slice(0, 8), x(t), height - 10);
      }
      fields.slice(0, 2).forEach((field, i) => {
        g.strokeStyle = i ? '#009c91' : '#2866ed';
        g.lineWidth = 2.4;
        g.lineJoin = 'round';
        g.beginPath();
        let last;
        for (const row of rows) {
          const value = row.values[field.id];
          if (row.time < end - 60000 || value == null) continue;
          const y = top + (bottom - top) * (i ? (80 - value) / 50 : (40 - value) / 25);
          if (!last || row.time - last.time > 2500) g.moveTo(x(row.time), y);
          else g.lineTo(x(row.time), y);
          last = { time: row.time, y };
        }
        g.stroke();
        if (last) {
          g.fillStyle = g.strokeStyle;
          g.beginPath();
          g.arc(x(last.time), last.y, 4, 0, Math.PI * 2);
          g.fill();
        }
      });
    }
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [rows, fields]);
  return el('div', { className: 'gh-plot' }, el('canvas', { ref, 'aria-label': '最近一分钟温湿度曲线' }));
}

export function useTelemetry(model, getTelemetry) {
  const [data, setData] = R.useState({});
  R.useEffect(() => {
    if (!model) return;
    let disposed = false,
      timer,
      cursor,
      version,
      fields = [],
      rows = [];
    const observations = new Map();
    const abort = new AbortController();
    async function request(method, args = {}) {
      const telemetry = getTelemetry();
      if (!telemetry) throw Error('正在连接遥测插件…');
      const response = await telemetry.request('api', { modelId: model.id, method, ...args }, abort.signal);
      if (!response.ok || response.value.status !== 'OK')
        throw Error(response.value?.message || response.error?.message || '遥测服务暂不可用');
      return response.value;
    }
    async function poll() {
      try {
        const status = await request('tm.source.status');
        for (const receiver of status.receivers || []) {
          const key = receiver.configurationId || receiver.channelId;
          const prior = observations.get(key);
          const count = Number(receiver.receivedDatagrams);
          receiver.observedAt = prior && count > prior.count ? Date.now() : prior?.observedAt;
          observations.set(key, { count, observedAt: receiver.observedAt });
        }
        const resourceId = status.activeResourceId;
        if (!resourceId || model.code !== 'GH01') {
          setData({ id: model.id, status, rows: [], fields: [] });
        } else {
          if (version !== status.activeVersion || !fields.length) {
            const snap = await request('tm.protocol.snapshot', { resourceId, limit: 4, offset: 0 });
            fields = snap.definitions;
            version = status.activeVersion;
            cursor = undefined;
            rows = [];
          }
          const query = { resourceId, references: fields.map((f) => f.identity) };
          if (!cursor) {
            const first = await request('tm.samples.read', { ...query, limit: 1 });
            cursor = first.newestCursor?.replace(/:(\d+)$/, (_, n) => ':' + Math.max(0, Number(n) - 61));
          }
          const result = await request('tm.samples.read', { ...query, cursor, limit: 90 });
          cursor = result.nextCursor || cursor;
          const incoming = result.items.map((batch) => ({
            time: Number(batch.timestampNs || batch.samples[0]?.receiveTimeNs) / 1e6,
            values: Object.fromEntries(
              batch.samples
                .filter((s) => s.quality === 'VALID')
                .map((s) => [s.identity.telemetryId, Number(s.engineeringValue)]),
            ),
          }));
          if (result.gap) rows = [];
          rows = rows.concat(incoming).slice(-65);
          if (status.receivers?.length === 1 && rows.length) status.receivers[0].sampledAt = rows.at(-1).time;
          if (!disposed) setData({ id: model.id, status, fields, rows });
        }
      } catch (error) {
        cursor = undefined;
        if (!disposed) setData({ id: model.id, error: error.message });
      }
      if (!disposed) timer = setTimeout(poll, 1000);
    }
    poll();
    return () => {
      disposed = true;
      abort.abort();
      clearTimeout(timer);
    };
  }, [model?.id]);
  return data.id === model?.id ? data : {};
}

export function TelemetryOverview({ fresh, paused, hold, fields, rows, go, demo }) {
  const { status, error } = fresh;
  const last = rows.at(-1);
  const live = last && status?.running && Date.now() - last.time < 5000;
  const metric = (f, i) => {
    const v = last?.values[f.id];
    const flag = f.name === '超温标志';
    return el(
      'div',
      { key: f.id, className: 'gh-tile' },
      el(
        'div',
        null,
        el('i', { style: { background: ['#2866ed', '#059c8e', '#edaa31', '#21ad7d'][i] } }),
        flag ? '超温状态' : f.name,
      ),
      el(
        'strong',
        { style: flag ? { color: v ? '#d65925' : '#00866b' } : {} },
        v == null ? '—' : flag ? (v ? '超温' : '正常') : v,
      ),
      el('small', null, f.unit),
    );
  };
  const history = rows.slice(-3).reverse();
  return el(
    'div',
    { className: 'gh-scroll' },
    el(
      'div',
      { className: 'gh-heading' },
      el('h2', null, '实时遥测'),
      el('span', { className: live ? 'gh-live' : '' }, paused ? '显示已暂停' : live ? '● 实时' : '等待数据'),
      el('div', { className: 'gh-space' }),
      el(
        'button',
        { disabled: !last, onClick: () => hold(paused ? null : fresh) },
        paused ? '继续显示' : '暂停显示',
      ),
      el('button', { className: 'gh-blue', onClick: () => go('实时遥测') }, '遥测工作台 ↗'),
    ),
    error && el('div', { role: 'alert' }, error),
    !last
      ? el(
          'div',
          { className: 'gh-box' },
          demo ? '等待读取 GH01 的遥测样本…' : '当前概览适用于 GH01。其他型号请进入遥测工作台查看。',
        )
      : el(
          R.Fragment,
          null,
          el('div', { className: 'gh-metrics' }, fields.map(metric)),
          el(
            'section',
            { className: 'gh-box gh-trend' },
            el(
              'div',
              { className: 'gh-heading' },
              el('strong', null, '温湿度趋势'),
              el('span', { style: { color: '#2866ed' } }, '● 气温 (℃)'),
              el('span', { style: { color: '#00897e' } }, '● 相对湿度 (%)'),
              el('small', { className: 'gh-space' }, '最近 1 分钟'),
            ),
            el(previewTrend, { fields, rows }),
          ),
          el(
            'section',
            { className: 'gh-box gh-log' },
            el(
              'div',
              { className: 'gh-heading' },
              el('strong', null, '最新采样'),
              el('button', { className: 'gh-space', onClick: () => go('历史查询') }, '历史查询 ›'),
            ),
            history.map((row) =>
              el(
                'div',
                { key: row.time, className: 'gh-line' },
                el('time', null, new Date(row.time).toTimeString().slice(0, 8)),
                fields.map((f) =>
                  el('span', { key: f.id }, f.name + '  ' + (row.values[f.id] ?? '—') + ' ' + (f.unit || '')),
                ),
              ),
            ),
          ),
        ),
  );
}
