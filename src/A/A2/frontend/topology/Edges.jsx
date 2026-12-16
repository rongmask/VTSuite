import React from 'react';
import { BaseEdge, getBezierPath, useInternalNode } from '@xyflow/react';

function DirectionalEdge(props) {
  const { sourceX: x, sourceY: y, targetX: u, targetY: v, source, target, data } = props;
  const a = useInternalNode(source),
    b = useInternalNode(target);
  const host = useInternalNode('host');
  const box = host?.internals.positionAbsolute;
  const crossesHost =
    data.diagram &&
    box &&
    x < box.x &&
    u > box.x + host.measured.width &&
    Math.max(y, v) > box.y - 12 &&
    Math.min(y, v) < box.y + host.measured.height + 12;
  let [path, labelX, labelY] = getBezierPath(props);
  // Route a return path outside the two cards, including when dragged past each other.
  if (crossesHost) {
    labelY = box.y - 28 - data.lane * 25;
    labelX = box.x + host.measured.width / 2;
    const l = (x + box.x) / 2,
      r = (u + box.x + host.measured.width) / 2;
    path = `M${x},${y} C${l},${y} ${l},${labelY} ${box.x},${labelY} H${box.x + host.measured.width} C${r},${labelY} ${r},${v} ${u},${v}`;
  } else if (a && b && u - x < 48) {
    const bottom = (n) => n.internals.positionAbsolute.y + (n.measured.height || 0);
    const top = (n) => n.internals.positionAbsolute.y;
    const lane = data.lane;
    const right = x + 26 + lane * 9,
      left = u - 26 - lane * 9;
    const gap = bottom(a) + 48 < top(b) || bottom(b) + 48 < top(a);
    labelY = gap
      ? (Math.min(bottom(a), bottom(b)) + Math.max(top(a), top(b))) / 2 + lane * 22
      : Math.max(bottom(a), bottom(b)) + 28 + lane * 26;
    labelX = (right + left) / 2;
    const dy = Math.sign(labelY - y) * 9,
      dv = Math.sign(labelY - v) * 9;
    path = `M${x},${y} H${right - 9} q9,0 9,${dy} V${labelY - dy} q0,${dy} -9,${dy} H${left + 9} q-9,0 -9,${-dv} V${v + dv} q0,${-dv} 9,${-dv} H${u}`;
  }
  const { id, style, markerStart, markerEnd, label, labelStyle, labelBgPadding, labelBgBorderRadius } = props;
  return (
    <BaseEdge
      {...{
        id,
        path,
        labelX,
        labelY,
        style,
        markerStart,
        markerEnd,
        label,
        labelStyle,
        labelBgPadding,
        labelBgBorderRadius,
      }}
    />
  );
}
export const edgeTypes = { directional: DirectionalEdge };
