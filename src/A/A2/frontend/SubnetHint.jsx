import React, { useState } from 'react';
import { subnetInfo } from '../shared/subnet.mjs';

export function SubnetHint({ network }) {
  const info = subnetInfo(network);
  const tip = React.useRef(null);
  const label = React.useRef(null);
  const hintId = React.useId();
  const [open, setOpen] = useState(false);
  React.useLayoutEffect(() => {
    if (!open) return;
    const node = tip.current;
    const hide = () => setOpen(false);
    const escape = (e) => {
      if (e.key === 'Escape') hide();
    };
    node.showPopover();
    const rect = label.current.getBoundingClientRect();
    const w = node.offsetWidth,
      h = node.offsetHeight;
    const left = Math.min(innerWidth - w - 10, rect.left + (rect.width - w) / 2);
    const below = rect.bottom + 9;
    const top = below + h <= innerHeight - 10 ? below : rect.top - h - 9;
    node.style.left = Math.max(10, left) + 'px';
    node.style.top = Math.max(10, top) + 'px';
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('keydown', escape);
    return () => {
      node.hidePopover();
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('keydown', escape);
    };
  }, [open, network]);
  return (
    <>
      <span
        ref={label}
        className="ae-subnet"
        tabIndex={0}
        aria-describedby={hintId}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        {network}
      </span>
      <div ref={tip} id={hintId} role="tooltip" className="ae-subnet-tip" popover="manual">
        {info ? (
          <>
            <div>网段范围</div>
            <strong>{info.range}</strong>
            {info.hosts && (
              <>
                <div>{info.loopback ? '常用回环地址' : '可用主机地址'}</div>
                <strong>{info.hosts}</strong>
              </>
            )}
            <div className="ae-mask">
              子网掩码<strong>{info.mask}</strong>
            </div>
            <div>
              {info.loopback ? '地址总数' : '可用地址数'}
              <strong>{info.count.toLocaleString('zh-CN')}</strong>
            </div>
            {info.note && (
              <div className="ae-subnet-note">
                {info.note.split(/(?<=，)/).map((part, i) => (
                  <span key={i}>{part}</span>
                ))}
              </div>
            )}
          </>
        ) : (
          '无法确定网段范围'
        )}
      </div>
    </>
  );
}
