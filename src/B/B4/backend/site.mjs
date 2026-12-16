import { checkVersion, find, required, changeDetails } from '../../../common/backend/catalog.mjs';

export function updateSite(args, signal, { catalog, actor }) {
  return changeDetails(catalog, signal, args.modelId, ({ details, now }) => {
    const records = details.records || [];
    const record = find(records, args.recordId);
    checkVersion(record.updatedAt, args.updatedAt);
    const location = required(args.location, '实际测试位置', 500);
    record.location = location;
    record.b4 = { location, updatedAt: now };
    record.modifiedBy = actor;
    record.updatedAt = now;
    return { status: 'OK', record };
  });
}
