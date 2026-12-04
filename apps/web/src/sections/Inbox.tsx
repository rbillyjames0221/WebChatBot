
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUp, Bot, Check, Headset, Inbox, Search, X } from 'lucide-react';
import { api, prettyDate } from '../api';
import type { Conversation, Message, ViewProps } from '../types';
import { Button, Empty, ErrorBox, State } from '../ui';
import { useData } from '../useData';

export function InboxView({ notify, revision, navigate }: ViewProps) {
  const [filter, setFilter] = useState<'open'|'closed'|'all'>('open');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { data, error, loading, reload } = useData<{ conversations: Conversation[] }>(
    '/conversations?status=' + filter, revision);
  const thread = data?.conversations.find(c => c.id === selected) || null;
  const { data: messages, reload: reloadMessages, error: messageError } = useData<{ messages: Message[] }>(
    selected ? '/conversations/' + selected + '/messages' : null, revision);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'instant' });
  }, [messages?.messages.length, selected]);
  const choose = (id: string) => {
    setSelected(id); setDraft('');
  };
  const update = async (values: Partial<Pick<Conversation, 'mode'|'status'>>) => {
    if (!selected) return;
    try {
      await api('/conversations/' + selected, { method: 'PATCH', body: values });
      reload(); reloadMessages(); notify('Conversation updated.');
    } catch (e) { notify(e instanceof Error ? e.message : 'Unable to update conversation.'); }
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !draft.trim()) return;
    setSending(true);
    try {
      if (thread?.mode !== 'human') await api('/conversations/' + selected, { method: 'PATCH', body: { mode: 'human' } });
      await api('/conversations/' + selected + '/messages', { method: 'POST', body: { body: draft } });
      setDraft(''); reload(); reloadMessages(); notify('Reply saved' + (thread?.channel === 'web' ? ' and available in the widget.' : ' and queued for delivery.') );
    } catch (e) { notify(e instanceof Error ? e.message : 'Could not send reply.'); }
    finally { setSending(false); }
  };
  const rows = (data?.conversations || []).filter(c =>
    [c.contact_name, c.bot_name, c.preview || '', c.channel].join(' ').toLowerCase().includes(search.toLowerCase()));
  const icon = (channel: string) => {
    if (channel === 'web') return 'WEB';
    if (channel === 'messenger') return 'FB';
    if (channel === 'whatsapp') return 'WA';
    if (channel === 'telegram') return 'TG';
    return 'TEST';
  };
  return <div className={'inbox-shell ' + (selected ? 'inbox-thread-open' : '')}>
    <section className="inbox-list-pane" aria-label="Conversation list">
      <div className="inbox-list-header"><div><h2>Conversations</h2><p>Every channel, one queue.</p></div><span className="count">{rows.length}</span></div>
      <div className="inbox-search"><Search size={17} aria-hidden="true" /><input type="search" value={search} placeholder="Search conversations" aria-label="Search conversations" onChange={e => setSearch(e.target.value)} /></div>
      <div className="segmented" role="group" aria-label="Conversation status">
        {(['open','closed','all'] as const).map(v => <button key={v} type="button" className={filter === v ? 'selected' : ''} onClick={() => { setFilter(v); setSelected(''); }}>{v.charAt(0).toUpperCase() + v.slice(1)}</button>)}
      </div>
      {error && <ErrorBox message={error} />}
      <div className="inbox-rows">
        {loading && !data ? <div className="loading-line">Loading conversations…</div> : rows.length ? rows.map(c =>
          <button key={c.id} type="button" className={'inbox-row ' + (selected === c.id ? 'active' : '')} onClick={() => choose(c.id)}>
            <span className="contact-avatar">{c.contact_name.charAt(0).toUpperCase()}</span>
            <span className="inbox-row-body"><span className="inbox-row-top"><strong>{c.contact_name}</strong><small>{prettyDate(c.last_message_at)}</small></span>
              <span className="inbox-row-preview">{c.preview || 'No messages yet'}</span>
              <span className="inbox-row-footer"><span>{icon(c.channel)} · {c.bot_name}</span><span className={'mode-label ' + c.mode}>{c.mode === 'human' ? 'Human' : 'AI'}</span></span>
            </span>
          </button>) : <Empty title="Queue is clear" description="Incoming website and messaging conversations appear here. Try your web widget to create the first one." action={<Button onClick={() => navigate('widget')}>Open widget builder</Button>} />}
      </div>
    </section>
    <section className="inbox-chat-pane" aria-label="Conversation detail">
      {selected ? <>
        <div className="chat-toolbar">
          <button className="icon-button back-to-list" type="button" aria-label="Back to conversations" onClick={() => setSelected('')}><ArrowLeft size={20} /></button>
          <div className="toolbar-person"><span className="contact-avatar small">{(thread?.contact_name || 'C').charAt(0).toUpperCase()}</span><div>
            <strong>{thread?.contact_name || 'Conversation'}</strong><small>{thread?.channel || 'Loading'} · {thread?.bot_name || 'Assistant'}</small>
          </div></div>
          <div className="chat-toolbar-actions">
            {thread && <State value={thread.mode === 'ai' ? 'ai' : 'human'} />}
            {thread && <Button tone="quiet" onClick={() => update({ mode: thread.mode === 'ai' ? 'human' : 'ai' })}>
              {thread.mode === 'ai' ? <><Headset size={16} /> Take over</> : <><Bot size={16} /> Return to AI</>}
            </Button>}
          </div>
        </div>
        <div className="messages-scroll">
          <div className="message-history" role="log" aria-live="polite">
            {messageError && <ErrorBox message={messageError} />}
            {messages?.messages.map(m => <div key={m.id} className={'message-unit ' + (m.sender === 'user' ? 'customer' : 'response')}>
              <div className="message-byline">{m.sender === 'user' ? (thread?.contact_name || 'Customer') : m.sender === 'ai' ? 'AI assistant' : m.sender === 'agent' ? 'Support agent' : 'System'}<span>{prettyDate(m.created_at)}</span></div>
              <div className="message-bubble">{m.body}</div>
              {Array.isArray(m.references_json) && m.references_json.length > 0 && <details className="message-sources"><summary>{m.references_json.length} source reference(s)</summary>
                <div>{m.references_json.map((source,i) => <div key={i}><strong>{source.title}</strong>{source.snippet && <p>{source.snippet}</p>}</div>)}</div>
              </details>}
            </div>)}
            <div ref={end} />
          </div>
        </div>
        <div className="chat-input-panel">
          {thread?.mode === 'ai' && <div className="handoff-notice"><Bot size={16} /> AI owns this thread. Sending an agent reply takes over first.</div>}
          {thread?.status === 'closed' ? <div className="closed-banner"><span>This conversation is closed.</span><Button onClick={() => update({ status: 'open' })}>Reopen conversation</Button></div> :
          <form onSubmit={send} className="chat-compose">
            <label className="sr-only" htmlFor="agent-reply">Reply to conversation</label>
            <textarea id="agent-reply" placeholder="Write a reply to the customer…" value={draft} maxLength={4000} rows={2} onChange={e => setDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
            <Button type="submit" tone="primary" disabled={!draft.trim()} busy={sending}><ArrowUp size={17} /> Send</Button>
          </form>}
        </div>
      </> : <div className="unselected-thread"><div className="unselected-symbol"><Inbox size={35} /></div>
        <h3>Choose a conversation</h3><p>Review the context, reply as a person, or let your assistant handle the next message.</p></div>}
    </section>
    <aside className="inbox-context-pane" aria-label="Conversation details">
      {thread ? <>
        <div className="context-title">Conversation details</div>
        <div className="context-person"><span className="contact-avatar large">{thread.contact_name.charAt(0).toUpperCase()}</span><h3>{thread.contact_name}</h3><p>{thread.channel} visitor</p></div>
        <dl className="detail-list"><div><dt>Channel</dt><dd>{thread.channel}</dd></div><div><dt>Assistant</dt><dd>{thread.bot_name}</dd></div><div><dt>Ownership</dt><dd>{thread.mode === 'human' ? 'Human agent' : 'AI assistant'}</dd></div><div><dt>Last activity</dt><dd>{prettyDate(thread.last_message_at)}</dd></div><div><dt>Status</dt><dd><State value={thread.status} /></dd></div></dl>
        {thread.status === 'open' && <Button tone="secondary" className="close-thread" onClick={() => update({ status: 'closed' })}><X size={16} /> Close conversation</Button>}
      </> : <div className="context-placeholder"><p>Conversation details will appear here.</p></div>}
    </aside>
  </div>;
}
