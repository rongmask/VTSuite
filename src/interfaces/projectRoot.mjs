import path from 'node:path';
export function projectRoot(catalog, data) {
  return (
    data?.projectRoot ||
    process.env.VTSUITE_PROJECT_ROOT ||
    path.join(path.dirname(catalog.filename), '..', 'workspace')
  );
}
