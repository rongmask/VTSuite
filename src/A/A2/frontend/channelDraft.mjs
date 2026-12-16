export const id = () => crypto.randomUUID();
export const blank = () => ({
  id: id(),
  name: '',
  type: '接收',
  protocol: 'UDP',
  nic: '',
  local: '',
  peerName: '',
  peer: '',
  enabled: false,
  group: '',
  timeout: 0,
});
export const diagramEnds = (link) => [link.from, link.to];
export const sameEnd = (a, b) =>
  a.name === b.name && a.address === b.address && a.direction === b.direction && a.nic === b.nic;
export function restoreEnds(config, removed, keep, nodes, exclude) {
  const restored = [...nodes];
  for (const end of removed.flatMap(diagramEnds)) {
    if (
      end.name === exclude ||
      restored.some((n) => sameEnd(n, end)) ||
      keep.some((link) => diagramEnds(link).some((n) => sameEnd(n, end)))
    )
      continue;
    if (
      config.channels.some(
        (c) =>
          c.peerName === end.name &&
          c.peer === end.address &&
          c.nic === end.nic &&
          (c.type === end.direction || c.type === '双向'),
      )
    )
      continue;
    restored.push({ ...end, id: id() });
  }
  return restored;
}
export function withEnds(link, from, to) {
  const automatic = link.name === link.from.name + ' → ' + link.to.name;
  return { ...link, from, to, name: automatic ? from.name + ' → ' + to.name : link.name };
}
