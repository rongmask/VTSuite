export const section = ['扩展应用', 'M3 3H10V10H3ZM14 14H21V21H14ZM3 14H10V21H3ZM14 6H22M18 2V10', []];
export const routes = {};

export function overview({ panels, el, open }) {
  return panels.map(({ options: o }) => [
    typeof o.label === 'function' ? o.label() : o.label || o.id,
    el('button', { onClick: () => open(o.id) }, '打开 ›'),
  ]);
}
