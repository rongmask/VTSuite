export async function chatRequest({
  op,
  b,
  u,
  s,
  signal,
  web,
  pending,
  query,
  check,
  text,
  authorize,
  Notice,
}) {
  const history = () =>
    query('SELECT role,content FROM messages WHERE uid=? ORDER BY rowid DESC LIMIT 100').all(u.id).reverse();
  if (op === 'chat') {
    check(!pending.has(u.id), '正在回复');
    const content = text(b.content, 4000);
    pending.add(u.id);
    try {
      const messages = [...history().slice(-12), { role: 'user', content }].map((m) => ({
        role: m.role,
        content: [{ type: 'text', text: m.content }],
      }));
      let answer = '';
      const { provider, model } = web.get('agentDefaultModel').currentSelection();
      for await (const chunk of web.get('llm').stream({ provider, model, messages, signal })) {
        if (chunk.type === 'text-delta') answer += chunk.text;
      }
      authorize(s);
      check(answer, '模型未返回内容');
      query("INSERT INTO messages VALUES(?,'user',?),(?,'assistant',?)").run(u.id, content, u.id, answer);
    } catch {
      throw new Notice('助手暂不可用，请检查服务器模型配置');
    } finally {
      pending.delete(u.id);
    }
  }
  return { messages: history() };
}
