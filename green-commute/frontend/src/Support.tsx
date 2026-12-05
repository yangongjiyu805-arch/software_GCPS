import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { errorMessage } from './api';
import { Filter, Loading, PageHead, Status, field, time, useResource, useWorkspace } from './shared';

const ticketLabels = { OPEN: '待处理', IN_PROGRESS: '处理中', RESOLVED: '已解决' };
type TicketStatus = keyof typeof ticketLabels;
type Ticket = { id: number; customer_name: string; category: string; subject: string; status: TicketStatus; created_at: string; updated_at: string };
type TicketDetail = { ticket: Ticket; messages: { id: number; sender_id: number; sender_name: string; content: string; created_at: string }[] };
type TicketDraft = {
  summary: string;
  findings: { text: string; evidence_ids: string[] }[];
  reply: string;
  facts: { id: string; text: string }[];
  scope: string;
  checked_at: string;
  cached: boolean;
};
const categories = ['积分问题', '行程问题', '兑换订单', '账号帮助', '其他'];

export function Support({ active }: { active: boolean }) {
  const { api, user, notify } = useWorkspace();
  const admin = user.role === 'admin';
  const [selected, setSelected] = useState<number>();
  const [filter, setFilter] = useState<TicketStatus | 'ALL'>('ALL');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const resource = useResource(useCallback(() => api<Ticket[]>('/support/tickets'), [api]), active);
  const tickets = resource.data;
  const selectedId = selected ?? tickets?.[0]?.id;
  const detail = useResource(useCallback(() => api<TicketDetail>('/support/tickets/' + selectedId), [api, selectedId]),
    active && selectedId !== undefined);

  useEffect(() => {
    if (!active) {
      setCreating(false);
      setFilter('ALL');
    }
  }, [active]);

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const values = new FormData(event.currentTarget);
    try {
      const ticket = await api<Ticket>('/support/tickets', 'POST', {
        category: field(values, 'category'), subject: field(values, 'subject'), content: field(values, 'content'),
      });
      setSelected(ticket.id);
      setCreating(false);
      setFilter('ALL');
      resource.reload();
      notify('咨询工单已创建');
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  if (!active) return null;
  if (!tickets) return <Loading error={resource.error} />;
  const shown = tickets.filter(ticket => filter === 'ALL' || filter === ticket.status);
  return <>
    <PageHead tag="CUSTOMER SUPPORT" title={admin ? '客服工单工作台' : '客服中心'}
      description={admin ? '查看用户咨询、回复工单、更新处理状态。' : '有积分、行程或兑换问题？可创建工单联系平台人工客服。'}>
      {admin ? <span className="pill">人工工单处理</span>
        : <button type="button" className="primary" onClick={() => setCreating(!creating)}>＋ 新建咨询</button>}
    </PageHead>
    {!admin && creating && <div className="surface" id="new-ticket">
      <h3>提交客服工单</h3>
      <form className="form-grid" onSubmit={createTicket}>
        <label className="field">问题分类<select name="category">{categories.map(category => <option key={category}>{category}</option>)}</select></label>
        <label className="field">问题标题<input name="subject" autoFocus minLength={4} maxLength={100} required placeholder="例如：积分尚未到账" /></label>
        <label className="field full">详细描述<textarea name="content" minLength={5} maxLength={2000} rows={4} required
          placeholder="请填写发生了什么，不要上传密码或敏感信息" /></label>
        <div className="field full"><button type="submit" className="primary" disabled={saving}>提交咨询</button></div>
      </form>
    </div>}
    <div className="support-layout">
      <div className="surface ticket-list">
        <div className="surface-title"><h3>{admin ? '全部工单' : '我的工单'}</h3><span className="account-note">最近100条 · {tickets.length} 条</span></div>
        <Filter value={filter} onChange={setFilter} options={[
          { value: 'ALL', label: '全部（' + tickets.length + '）' },
          ...(Object.keys(ticketLabels) as TicketStatus[]).map(value => ({
            value, label: ticketLabels[value] + '（' + tickets.filter(ticket => ticket.status === value).length + '）',
          })),
        ]} />
        <div className="ticket-scroll">{shown.length ? shown.map(ticket => <button type="button" key={ticket.id}
          className={selectedId === ticket.id ? 'ticket-item selected' : 'ticket-item'} aria-pressed={selectedId === ticket.id} onClick={() => {
            if (selectedId === ticket.id) detail.reload();
            setSelected(ticket.id);
          }}>
          <span className="ticket-line"><strong>#{ticket.id} {ticket.subject}</strong>
            <Status pending={ticket.status !== 'RESOLVED'}>{ticketLabels[ticket.status]}</Status></span>
          <span className="ticket-meta">{ticket.category}{admin ? ' · ' + ticket.customer_name : ''} · {time(ticket.updated_at)}</span>
        </button>) : <p className="empty">尚无客服工单</p>}</div>
      </div>
      <div className="surface ticket-detail" id="ticket-detail">
        {selectedId === undefined ? <p className="empty">请创建工单开始咨询</p>
          : detail.data ? <TicketThread key={selectedId} data={detail.data} refresh={() => { detail.reload(); resource.reload(); }} />
            : <Loading error={detail.error} />}
        {detail.data && detail.error && <p className="form-error" role="alert">{detail.error}</p>}
      </div>
    </div>
  </>;
}

function TicketThread({ data, refresh }: { data: TicketDetail; refresh: () => void }) {
  const { api, user, notify } = useWorkspace();
  const [saving, setSaving] = useState(false);
  const [reply, setReply] = useState('');
  const [aiResult, setAiResult] = useState<{ version: string; result: TicketDraft }>();
  const [checking, setChecking] = useState(false);
  const [aiError, setAiError] = useState('');
  const aiPending = useRef(false);
  const replyInput = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const { ticket, messages } = data;
  const admin = user.role === 'admin';
  const version = ticket.updated_at + ':' + messages.map(message => message.id).join(',');
  const ai = aiResult?.version === version ? aiResult.result : undefined;
  useEffect(() => { if (thread.current) thread.current.scrollTop = thread.current.scrollHeight; }, [messages]);

  async function submit(event: FormEvent<HTMLFormElement>, statusChange: boolean) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const form = event.currentTarget;
    const values = new FormData(form);
    const path = '/support/tickets/' + ticket.id;
    try {
      if (statusChange) {
        await api(path + '/status', 'PATCH', { status: field(values, 'status') });
        notify('工单状态已更新');
      } else {
        await api(path + '/messages', 'POST', { content: field(values, 'content') });
        setReply('');
        notify('回复已发送');
      }
      setAiResult(undefined);
      refresh();
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function checkWithAI() {
    if (aiPending.current) return;
    aiPending.current = true;
    setChecking(true);
    setAiError('');
    setAiResult(undefined);
    try {
      const result = await api<TicketDraft>('/support/tickets/' + ticket.id + '/ai-draft', 'POST');
      setAiResult({ version, result });
    } catch (error) {
      setAiError(errorMessage(error));
    } finally {
      aiPending.current = false;
      setChecking(false);
    }
  }

  function useDraft() {
    if (!ai || (reply.trim() && !window.confirm('用 AI 草稿替换当前回复框中的内容？'))) return;
    setReply(ai.reply);
    replyInput.current?.focus();
    replyInput.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    notify('草稿已填入，可修改后发送');
  }

  return <>
    <div className="ticket-heading"><div><div className="eyebrow">TICKET #{ticket.id}</div><h3>{ticket.subject}</h3>
      <p className="hint">{ticket.category} · {ticket.customer_name} · {time(ticket.created_at)}</p></div>
      <Status pending={ticket.status !== 'RESOLVED'}>{ticketLabels[ticket.status]}</Status>
    </div>
    <div className="support-messages" aria-label="客服对话历史" ref={thread}>{messages.map(message => {
      const mine = message.sender_id === user.id;
      return <div key={message.id} className={'message-bubble ' + (mine ? 'mine-message' : 'other-message')}>
        <div className="msg-meta">{mine ? '我' : message.sender_name} · {time(message.created_at)}</div>
        <div className="msg-text">{message.content}</div>
      </div>;
    })}</div>
    {admin && <section className="ticket-ai" aria-labelledby="ticket-ai-title" aria-busy={checking}>
      <div className="surface-title"><h3 id="ticket-ai-title">Green Go AI</h3><span className="tag">工单核查助手</span></div>
      <p className="hint">结合工单内容、真实余额、近期行程和订单状态，分析问题并草拟回复。</p>
      <button type="button" className="primary" disabled={checking || saving} onClick={() => void checkWithAI()}>
        {checking ? '正在查库并草拟回复…' : 'AI 核查并草拟回复'}
      </button>
      <p className="hint">点击时生成；相同资料复用近期结果。草稿由管理员审阅后发送。</p>
      {aiError && <p className="form-error" role="alert">{aiError}</p>}
      {ai && <div aria-live="polite">
        <h4>问题摘要</h4><p>{ai.summary}</p>
        <h4>核查分析</h4>
        {ai.findings.map((finding, index) => <div className="ticket-ai-finding" key={index}>
          <p>{finding.text}</p>
          <ul className="hint">{finding.evidence_ids.map(id => <li key={id}>查库依据：{ai.facts.find(fact => fact.id === id)?.text}</li>)}</ul>
        </div>)}
        <details><summary>查看本次查库范围与原始事实</summary><p className="hint">{ai.scope}</p>
          <ul className="hint">{ai.facts.map(fact => <li key={fact.id}>{fact.text}</li>)}</ul>
        </details>
        <h4>建议回复草稿</h4><div className="ticket-ai-draft">{ai.reply}</div>
        <div className="row-actions">
          <button type="button" className="outline" disabled={checking || saving} onClick={useDraft}>填入回复框</button>
          <span className="hint">核查于 {time(ai.checked_at)}{ai.cached && ' · 已复用近期结果'}</span>
        </div>
      </div>}
    </section>}
    {admin && <form className="support-status" key={ticket.status} onSubmit={event => void submit(event, true)}>
      <label htmlFor="ticket-status">工单状态</label><select id="ticket-status" name="status" defaultValue={ticket.status}>
        {Object.entries(ticketLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select><button type="submit" className="outline" disabled={saving}>更新状态</button>
    </form>}
    <form className="support-reply" onSubmit={event => void submit(event, false)}>
      <label htmlFor="reply-text">{admin ? '人工客服回复' : '补充说明或继续咨询'}</label>
      <textarea id="reply-text" name="content" maxLength={2000} rows={3} required placeholder="输入消息，发送后将保存至客服工单…"
        ref={replyInput} value={reply} onChange={event => setReply(event.currentTarget.value)} readOnly={saving} />
      <button className="primary" type="submit" disabled={saving}>发送回复 ↗</button>
    </form>
  </>;
}

const faq = [
  ['出行积分如何计算？', '系统依据行程距离和当前生效的排放因子计算减排量，再按生效规则换算积分并向下取整。请在「记录出行」查看本次行程的规则和预估结果。'],
  ['为什么我的积分没有增加？', '请在「记录出行」查看行程编号、距离和状态。极短行程可能得到0积分；重复行程不会重复发放。如需核查，请创建客服工单。'],
  ['兑换后能取消吗？', '待商户核销的订单可以在「我的兑换」申请退款。退款返还积分并回补库存。已核销订单的问题可提交客服工单。'],
];
type ChatMessage = { role: 'user' | 'assistant'; content: string; local?: boolean };
type AssistantConfig = { configured: boolean; model: string | null; notice: string };
type Answer = { answer: string; mode: 'real_llm' | 'personal_stats' };

export function Assistant({ active }: { active: boolean }) {
  const { api, user, navigate, notify } = useWorkspace();
  const resource = useResource(useCallback(() => api<AssistantConfig>('/assistant/config'), [api]), active);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [question, setQuestion] = useState('');
  const sending = useRef(false);
  const composing = useRef(false);
  const thread = useRef<HTMLDivElement>(null);
  const config = resource.data;
  const personal = user.role === 'resident';
  const canSend = Boolean(config?.configured || personal);
  const example = personal ? '例如：最近7天我的行程、积分账单和兑换订单' : '例如：骑行15公里能得到多少积分？';

  useEffect(() => {
    if (active && thread.current) thread.current.scrollTop = thread.current.scrollHeight;
    if (!active) composing.current = false;
  }, [history, question, active, config]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!canSend || sending.current || composing.current || !content) return;
    sending.current = true;
    setQuestion(content);
    try {
      const context = history.filter(message => !message.local).slice(-8)
        .map(({ role, content }) => ({ role, content: content.slice(0, 1500) }));
      const result = await api<Answer>('/assistant/chat', 'POST', { message: content, history: context });
      const local = result.mode === 'personal_stats';
      const exchange: ChatMessage[] = [{ role: 'user', content, local }, { role: 'assistant', content: result.answer, local }];
      setHistory(old => old.concat(exchange).slice(-16));
      setDraft('');
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      sending.current = false;
      setQuestion('');
    }
  }

  if (!active) return null;
  if (!config) return <Loading error={resource.error} />;
  const messages: ChatMessage[] = question ? [...history, { role: 'user', content: question }, { role: 'assistant', content: '正在处理…' }] : history;
  return <>
    <PageHead tag="AI GREEN MOBILITY" title="AI 绿色出行助手"
      description={personal ? '查询个人行程、积分账单和兑换订单，也可咨询平台规则。' : '咨询绿色出行、积分计算和商城规则。'}>
      <span className={config.configured ? 'pill' : 'pill pill-neutral'}>{config.configured ? '大模型 · ' + config.model : '未配置大模型'}</span>
    </PageHead>
    <div className="ai-layout">
      <div className="surface">
        <div className="surface-title"><h3>对话助手</h3><button type="button" className="outline" disabled={Boolean(question)}
          onClick={() => { setHistory([]); setDraft(''); notify('已清空本次会话'); }}>清空对话</button></div>
        <p className="hint ai-notice">{personal && '个人统计由 GreenGo 根据本人记录计算。未指定日期时，默认最近 7 天（含今天）。 '}
          {config.configured ? config.notice : '一般问答需要配置大模型。'}</p>
        <div id="ai-thread" className="ai-thread" aria-live="polite" ref={thread}>
          {messages.length ? messages.map((message, index) => <div className={'ai-bubble ' + (message.role === 'user' ? 'mine' : 'bot')} key={index}>
            <span className="msg-meta">{message.role === 'user' ? '我的问题' : message.local ? 'GreenGo 个人统计' : 'AI 助手'}</span>
            <div className="msg-text">{message.content}</div>
          </div>) : <div className="ai-welcome"><div className="ai-star">✦</div><strong>欢迎使用 GreenGo AI 助手</strong><p>{example}</p></div>}
        </div>
        <form id="ai-form" className="ai-form" onSubmit={submit}>
          <textarea id="ai-text" rows={3} maxLength={1500} placeholder={example} aria-label="输入问题" required
            disabled={!canSend} readOnly={Boolean(question)} value={draft} onChange={event => setDraft(event.currentTarget.value)}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || composing.current || event.keyCode === 229) return;
              event.preventDefault();
              if (canSend && !sending.current && draft.trim()) event.currentTarget.form?.requestSubmit();
            }} />
          <button type="submit" className="primary" disabled={!canSend || Boolean(question)}>{question ? '处理中…' : '发送 ↗'}</button>
        </form>
      </div>
      <div className="surface ai-knowledge">
        <h3>绿色知识问答</h3><p className="sub">本地规则说明 · 不调用AI</p>
        {faq.map(([label, answer]) => <details className="faq-item" key={label}><summary>{label}</summary><p>{answer}</p></details>)}
        <hr className="line" /><p className="hint">如需人工查询账户、投诉或处理兑换订单，请使用客服中心。</p>
        <button type="button" className="outline" onClick={() => navigate('support')}>前往客服中心 ↗</button>
      </div>
    </div>
  </>;
}
