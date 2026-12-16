export function required(value, label, limit = 128) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw Error('请检查' + label);
  return value.trim();
}
export function find(items, id) {
  const item = items.find((row) => row.id === id);
  if (!item) throw Error('记录不存在，请刷新');
  return item;
}

export function checkVersion(saved, version) {
  if ((saved ?? '') !== (version ?? '')) throw Error('另一窗口已修改该项，请重新读取后再保存');
}

export function changeDetails(catalog, signal, modelId, apply) {
  return catalog.change(signal, (data) => {
    const model = find(data.models, modelId);
    const details = (model.environment ??= {});
    return apply({ data, model, details, now: new Date().toISOString() });
  });
}
