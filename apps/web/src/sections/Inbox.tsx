
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUp, Bot, Headset, Inbox, NotebookPen, Search, Tag, UserRound, X } from 'lucide-react';
import { api, prettyDate } from '../api';
import type { Conversation, Message, ViewProps } from '../types';
import { Button, Empty, ErrorBox, State } from '../ui';
import { useData } from '../useData';

export function InboxView({ notify, revision, navigate }: ViewProps) {
  const [filter, setFilter] = useState<'open'|'closed'|'all'>(() => sessionStorage.getItem('wcb-open-conversation') ? 'all' : 'open');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => sessionStorage.getItem('wcb-open-conversation') || '');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  useEffect(() => { sessionStorage.removeItem('wcb-open-conversation'); }, []);
  const end = useRef<HTMLDivElement>(null);
  const { data, error, loading, reload } = useData<{ conversations: Conversation[] }>(
    '/conversations?status=' + filter, revision);
  const thread = data?.conversations.find(c => c.id === selected) || null;
  const { data: messages, reload: reloadMessages, error: messageError } = useData<{ messages: Message[] }>(
    selected ? '/conversations/' + selected + '/messages' : null, revision);
  const { data: notes, reload: reloadNotes, error: notesError } = useData<{
    notes: Array<{ id:string; body:string; author:string; created_at:string }>
  }>(selected ? '/conversations/' + selected + '/notes' : null, revision);
  const { data: team } = useData<{ team: Array<{ id:string; email:string }> }>('/team');
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'instant' });
  }, [messages?.messages.length, selected]);
  const choose = (id: string) => {
    setSelected(id); setDraft(''); setShowDetails(false);
  };
  const update = async (values: Partial<Pick<Conversation, 'mode'|'status'>>) => {
    if (!selected) return;
    try {
      await api('/conversations/' + selected, { method: 'PATCH', body: values });
      reload(); reloadMessages(); notify('Conversation updated.');
    } catch (e) { notify(e instanceof Error ? e.message : 'Unable to update conversation.'); }
  };
  const updateLabels = async(values: { tags?: string[]; assignedTo?: string|null }) => {
    if(!selected)return;
    try {
      await api('/conversations/'+selected+'/labels',{method:'PATCH',body:values});
      reload();notify('Conversation details updated.');
    } catch(e) {notify(e instanceof Error ? e.message : 'Unable to save details.');}
  };
  const addTag = (event:FormEvent) => {
    event.preventDefault();if(!thread)return;
    const value=tagDraft.trim();
    if(!value || !/^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,28}$/.test(value)) {notify('Tags must be 1–29 letters, numbers, spaces, underscores or hyphens.');return;}
    void updateLabels({tags:Array.from(new Set([...(thread.tags||[]),value]))});
    setTagDraft('');
  };
  const postNote = async(event:FormEvent) => {
    event.preventDefault();if(!selected||!noteDraft.trim())return;
    setSavingNote(true);
    try {
      await api('/conversations/'+selected+'/notes',{method:'POST',body:{body:noteDraft}});
      setNoteDraft('');reloadNotes();notify('Private note saved.');
    } catch(e) {notify(e instanceof Error ? e.message : 'Could not add note.');}
    finally {setSavingNote(false);}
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
    [c.contact_name, c.bot_name, c.preview || '', c.channel, ...(c.tags||[])].join(' ').toLowerCase().includes(search.toLowerCase()));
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
            {thread && <Button tone="quiet" onClick={() => setShowDetails(v=>!v)}><UserRound size={16} /> Details</Button>}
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
    {showDetails && <button type="button" className="context-overlay" aria-label="Close conversation details" onClick={()=>setShowDetails(false)}/>}
    <aside className={'inbox-context-pane ' + (showDetails ? 'context-open' : '')} aria-label="Conversation details">
      {thread ? <>
        <div className="context-title">Conversation details<button type="button" className="icon-button context-close" aria-label="Close details" onClick={()=>setShowDetails(false)}><X size={18}/></button></div>
        <div className="context-person"><span className="contact-avatar large">{thread.contact_name.charAt(0).toUpperCase()}</span><h3>{thread.contact_name}</h3><p>{thread.channel} visitor</p></div>
        <dl className="detail-list"><div><dt>Channel</dt><dd>{thread.channel}</dd></div><div><dt>Assistant</dt><dd>{thread.bot_name}</dd></div><div><dt>Ownership</dt><dd>{thread.mode === 'human' ? 'Human agent' : 'AI assistant'}</dd></div><div><dt>Last activity</dt><dd>{prettyDate(thread.last_message_at)}</dd></div><div><dt>Status</dt><dd><State value={thread.status} /></dd></div></dl>
        <div className="context-section">
          <label className="context-label" htmlFor="conversation-assignee"><UserRound size={15}/> Assigned teammate</label>
          <select id="conversation-assignee" value={thread.assigned_to || ''} onChange={e=>void updateLabels({assignedTo:e.target.value||null})}>
            <option value="">Unassigned</option>
            {team?.team.map(member=><option key={member.id} value={member.id}>{member.email}</option>)}
          </select>
        </div>
        <div className="context-section">
          <div className="context-label"><Tag size={15}/> Tags</div>
          <div className="conversation-tags">{(thread.tags||[]).map(tag=><span className="conversation-tag" key={tag}>
            {tag}<button type="button" aria-label={'Remove tag '+tag} onClick={()=>void updateLabels({tags:(thread.tags||[]).filter(t=>t!==tag)})}><X size={13}/></button>
          </span>)}
          {!thread.tags?.length && <small>No tags</small>}</div>
          <form className="tag-compose" onSubmit={addTag}><label className="sr-only" htmlFor="conversation-tag-input">Add conversation tag</label>
            <input id="conversation-tag-input" value={tagDraft} maxLength={29} placeholder="Add tag" onChange={e=>setTagDraft(e.target.value)}/>
            <Button type="submit" disabled={!tagDraft.trim()}>Add</Button>
          </form>
        </div>
        <div className="context-section">
          <div className="context-label"><NotebookPen size={15}/> Private notes</div>
          <ErrorBox message={notesError}/>
          {notes?.notes.length ? <div className="context-notes">{notes.notes.map(n=><article key={n.id}>
            <small>{n.author} · {prettyDate(n.created_at)}</small><p>{n.body}</p>
          </article>)}</div>:<p className="helper-text">Notes are visible to staff only, not customers.</p>}
          <form className="context-note-form" onSubmit={postNote}>
            <label className="sr-only" htmlFor="conversation-internal-note">Private note</label>
            <textarea id="conversation-internal-note" rows={3} placeholder="Write an internal note…" value={noteDraft} maxLength={4000} onChange={e=>setNoteDraft(e.target.value)}/>
            <Button type="submit" tone="primary" busy={savingNote} disabled={!noteDraft.trim()}>Add private note</Button>
          </form>
        </div>
        <div className="context-actions">
          <Button onClick={()=>navigate('tickets')}>View support tickets</Button>
          {thread.status === 'open' && <Button tone="secondary" onClick={() => void update({ status: 'closed' })}><X size={16} /> Close conversation</Button>}
        </div>
      </> : <div className="context-placeholder"><p>Conversation details will appear here.</p></div>}
    </aside>
  </div>;
}
