export const today = () => new Date().toLocaleDateString('sv-SE');
export const dateTime = (s) => (s ? new Date(s).toLocaleString('zh-CN', { hour12: false }) : '—');
