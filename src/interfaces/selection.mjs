export const recordKey = (id) => 'vt.activeTest.' + id;
export function currentRecord(model) {
  const records = model?.environment?.records || [];
  const selected = sessionStorage.getItem(recordKey(model?.id));
  return records.find((r) => r.id === selected) || sorted(records)[0];
}
export function sorted(records) {
  return [...records].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
export function selectRecord(library, id, record) {
  sessionStorage.setItem(recordKey(id), record.id);
  library.patch({ activeTest: { ...record, modelId: id } });
}
