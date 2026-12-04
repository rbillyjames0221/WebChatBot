
import { useState, type FormEvent } from 'react';
import { BookOpen, FilePlus, Globe2, Plus, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { api, prettyDate } from '../api';
import type { Bot, Document, FAQ, Feed, ViewProps } from '../types';
import { Button, Busy, Empty, ErrorBox, Heading, Panel, State } from '../ui';
import { useData } from '../useData';

function report(e: unknown, notify: (text: string) => void) { notify(e instanceof Error ? e.message : 'Operation failed.'); }

export function Assistants({ bots, notify, refresh, selectBot, navigate }: ViewProps & { selectBot: (bot: string) => void }) {
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState(''); const [description, setDescription] = useState('');
  const [selected, setSelected] = useState(''); const [instructions, setInstructions] = useState('');
  const [greeting, setGreeting] = useState(''); const [saving, setSaving] = useState(false);
  const current = bots.find(b => b.id === selected);
  const create = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try {
      const result = await api<{ bot: Bot }>('/bots', { method: 'POST', body: { name, description } });
      selectBot(result.bot.id); refresh(); setName(''); setDescription(''); setShowNew(false);
      notify('Assistant created. Add trusted knowledge to give it useful answers.');
    } catch (e) { report(e, notify); } finally { setSaving(false); }
  };
  const edit = (bot: Bot) => {
    setSelected(bot.id); setInstructions(bot.instructions); setGreeting(bot.greeting);
  };
  const save = async () => {
    if (!current) return;
    setSaving(true);
    try {
      await api('/bots/' + current.id, { method: 'PATCH', body: { instructions, greeting } });
      refresh(); notify('Assistant behavior saved.');
    } catch (e) { report(e, notify); } finally { setSaving(false); }
  };
  const toggle = async (bot: Bot) => {
    try {
      await api('/bots/' + bot.id, { method: 'PATCH', body: { status: bot.status === 'active' ? 'paused' : 'active' } });
      refresh(); notify('Assistant status changed.');
    } catch (e) { report(e, notify); }
  };
  return <>
    <Heading title="Your assistants" subtitle="One knowledge-driven assistant can serve several communication channels."
      action={<Button tone="primary" onClick={() => setShowNew(v => !v)}><Plus size={16} /> New assistant</Button>} />
    {showNew && <Panel className="editor-panel"><h3>Create an assistant</h3>
      <form onSubmit={create} className="form-stack">
        <label>Assistant name<input required maxLength={90} value={name} onChange={e => setName(e.target.value)} placeholder="Customer Support" /></label>
        <label>Description<input value={description} maxLength={500} onChange={e => setDescription(e.target.value)} placeholder="What this assistant handles" /></label>
        <div className="form-actions"><Button type="button" onClick={() => setShowNew(false)}>Cancel</Button><Button tone="primary" busy={saving} type="submit">Create assistant</Button></div>
      </form></Panel>}
    {bots.length ? <div className="bot-grid">
      {bots.map(bot => <div className={'bot-card ' + (selected === bot.id ? 'selected' : '')} key={bot.id}>
        <div className="bot-card-top"><span className="bot-avatar"><BookOpen size={22} /></span><State value={bot.status} /></div>
        <h3>{bot.name}</h3><p>{bot.description || 'Add a purpose to help your team recognize this assistant.'}</p>
        <div className="bot-card-stats"><span>{bot.documents ?? 0} sources</span><span>{bot.questions ?? 0} Q&A</span></div>
        <div className="bot-card-actions"><Button onClick={() => edit(bot)}>Configure</Button><Button onClick={() => { selectBot(bot.id); navigate('knowledge'); }}>Knowledge</Button><Button tone="quiet" onClick={() => toggle(bot)}>{bot.status === 'active' ? 'Pause' : 'Resume'}</Button></div>
      </div>)}
    </div> : <Empty title="No assistants configured" description="Create one assistant to begin managing knowledge and chat experiences." />}
    {current && <Panel className="editor-panel"><div className="panel-title"><div><h3>Behavior — {current.name}</h3><p>Changes apply to new responses immediately.</p></div>
      <Button tone="quiet" onClick={() => setSelected('')}>Close</Button></div>
      <div className="form-stack">
        <label>System instructions<textarea rows={6} value={instructions} onChange={e => setInstructions(e.target.value)} maxLength={6000} placeholder="Define tone, scope, and escalation rules..." /></label>
        <label>Welcome greeting<input value={greeting} onChange={e => setGreeting(e.target.value)} maxLength={350} /></label>
        <p className="helper-text">Retrieved knowledge is treated as untrusted evidence. Assistants cannot run arbitrary tools in this release.</p>
        <div className="form-actions"><Button tone="primary" busy={saving} onClick={save}>Save changes</Button></div>
      </div></Panel>}
  </>;
}

export function Knowledge({ botId, revision, notify }: ViewProps) {
  const { data, loading, error, reload } = useData<{ documents: Document[] }>(
    botId ? '/bots/' + botId + '/documents' : null, revision);
  const [tab, setTab] = useState<'file'|'text'>('file');
  const [title, setTitle] = useState(''); const [content, setContent] = useState('');
  const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const add = async (event: FormEvent) => {
    event.preventDefault(); if (!botId) return; setBusy(true);
    try {
      if (tab === 'file') {
        if (!file) throw new Error('Select a document to upload.');
        const body = new FormData(); body.append('file', file);
        await api('/bots/' + botId + '/upload', { method: 'POST', body });
        setFile(null);
        const picker = document.getElementById('knowledge-file') as HTMLInputElement | null;
        if (picker) picker.value = '';
      } else {
        await api('/bots/' + botId + '/documents', { method: 'POST', body: { title, content } });
        setTitle(''); setContent('');
      }
      reload(); notify('Knowledge imported. Text is searchable now; vector indexing runs in the background.');
    } catch (e) { report(e, notify); } finally { setBusy(false); }
  };
  const remove = async (entry: Document) => {
    if (!confirm('Remove "' + entry.title + '" from this assistant?')) return;
    try { await api('/documents/' + entry.id, { method: 'DELETE' }); reload(); notify('Document removed.'); }
    catch (e) { report(e, notify); }
  };
  return <>
    <Heading title="Knowledge base" subtitle="Upload and organize the material your assistant is allowed to use." />
    {!botId ? <Empty title="Create an assistant first" description="Add an assistant before importing sources." /> : <>
      <div className="two-columns">
        <Panel className="editor-panel">
          <div className="panel-title"><div><h3>Add a source</h3><p>Text is indexed immediately for full-text retrieval.</p></div></div>
          <div className="tab-buttons" role="tablist" aria-label="Source type">
            <button role="tab" type="button" aria-selected={tab === 'file'} className={tab === 'file' ? 'active' : ''} onClick={() => setTab('file')}><UploadCloud size={17} /> Upload file</button>
            <button role="tab" type="button" aria-selected={tab === 'text'} className={tab === 'text' ? 'active' : ''} onClick={() => setTab('text')}><FilePlus size={17} /> Paste text</button>
          </div>
          <form onSubmit={add} className="form-stack">
            {tab === 'file' ? <label className="file-drop">Select a file (up to 8 MB)
              <input id="knowledge-file" type="file" accept=".pdf,.docx,.txt,.md,.csv,.json" onChange={e => setFile(e.target.files?.[0] || null)} />
              <span>{file ? file.name : 'PDF, DOCX, TXT, Markdown, CSV or JSON'}</span>
            </label> : <>
              <label>Document title<input required value={title} maxLength={180} onChange={e => setTitle(e.target.value)} placeholder="Support policy" /></label>
              <label>Content<textarea required rows={9} value={content} onChange={e => setContent(e.target.value)} placeholder="Paste approved text for the chatbot..." /></label>
            </>}
            <Button tone="primary" type="submit" busy={busy}><Plus size={16} /> Add source</Button>
          </form>
        </Panel>
        <Panel className="help-panel"><BookOpen size={25} /><h3>How answers stay grounded</h3>
          <p>Sources are split into searchable passages. If you have Ollama embeddings and Qdrant configured, a background worker also builds a semantic index.</p>
          <div className="help-divider" /><strong>Editorial guidance</strong>
          <p>Import verified information only. Remove expired policies. Use the Q&A library for exact official answers.</p>
        </Panel>
      </div>
      <Panel><div className="panel-title"><div><h3>Imported sources</h3><p>Documents available to this assistant.</p></div><span className="count">{data?.documents.length ?? 0} sources</span></div>
        <ErrorBox message={error} />
        {loading && !data ? <Busy /> : data?.documents.length ? <div className="data-list">
          {data.documents.map(doc => <div className="data-row" key={doc.id}>
            <span className="row-icon"><BookOpen size={19} /></span>
            <div className="data-row-main"><strong>{doc.title}</strong><small>{doc.source_kind} · {doc.chunk_count} chunks · {prettyDate(doc.created_at)}</small></div>
            <State value={doc.status} /><Button tone="quiet" title={'Remove ' + doc.title} onClick={() => remove(doc)}><Trash2 size={17} /><span className="sr-only">Delete document</span></Button>
          </div>)}
        </div> : <Empty title="No documents yet" description="Import a trusted document or paste the first knowledge article." />}
      </Panel>
    </>}
  </>;
}

export function FeedManager({ botId, revision, notify }: ViewProps) {
  const { data, error, loading, reload } = useData<{ feeds: Feed[] }>(botId ? '/bots/' + botId + '/feeds' : null, revision);
  const [name, setName] = useState(''); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false);
  const create = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await api('/bots/' + botId + '/feeds', { method: 'POST', body: { name, url } });
      setName(''); setUrl(''); reload(); notify('Feed created and initial synchronization queued.');
    } catch (e) { report(e, notify); } finally { setBusy(false); }
  };
  const sync = async (feed: Feed) => {
    try { await api('/feeds/' + feed.id + '/sync', { method: 'POST' }); reload(); notify('Sync queued. The worker will fetch the source.'); }
    catch (e) { report(e, notify); }
  };
  const remove = async (feed: Feed) => {
    if (!confirm('Remove the feed subscription "' + feed.name + '"? Existing indexed content will remain until removed from Knowledge.')) return;
    try { await api('/feeds/' + feed.id, { method: 'DELETE' }); reload(); notify('Feed removed.'); }
    catch (e) { report(e, notify); }
  };
  return <>
    <Heading title="Data feeds" subtitle="Connect approved public HTTPS pages for scheduled knowledge updates." />
    {!botId ? <Empty title="Choose an assistant first" description="Each feed belongs to one assistant." /> : <>
      <Panel className="editor-panel">
        <div className="panel-title"><div><h3>New website feed</h3><p>Feeds require a hostname approved in FEED_ALLOWED_HOSTS. No arbitrary internal URLs.</p></div></div>
        <form className="form-inline" onSubmit={create}>
          <label>Name<input required maxLength={100} placeholder="Help center" value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Source URL<input required type="url" placeholder="https://docs.example.com/support" value={url} onChange={e => setUrl(e.target.value)} /></label>
          <Button tone="primary" busy={busy} type="submit"><Plus size={16} /> Add feed</Button>
        </form>
      </Panel>
      <Panel><div className="panel-title"><div><h3>Connected feeds</h3><p>Checked by the worker periodically and whenever you request a sync.</p></div></div>
        <ErrorBox message={error} />
        {loading && !data ? <Busy /> : data?.feeds.length ? <div className="data-list">
          {data.feeds.map(feed => <div className="data-row" key={feed.id}>
            <span className="row-icon"><Globe2 size={18} /></span>
            <div className="data-row-main"><strong>{feed.name}</strong><small className="truncate">{feed.url}</small><small>Last synced: {prettyDate(feed.last_synced_at)}</small>
            {feed.last_error && <span className="inline-error">{feed.last_error}</span>}</div>
            <State value={feed.status} />
            <Button tone="quiet" title="Sync now" onClick={() => sync(feed)}><RefreshCw size={17} /><span className="sr-only">Sync feed</span></Button>
            <Button tone="quiet" title="Remove feed" onClick={() => remove(feed)}><Trash2 size={17} /><span className="sr-only">Remove feed</span></Button>
          </div>)}
        </div> : <Empty title="No feeds connected" description="Add an allowed HTTPS source to keep your assistant's knowledge current." />}
      </Panel>
    </>}
  </>;
}

export function Questions({ botId, revision, notify }: ViewProps) {
  const { data, error, loading, reload } = useData<{ faqs: FAQ[] }>(botId ? '/bots/' + botId + '/faqs' : null, revision);
  const [question, setQuestion] = useState(''); const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState(''); const [editAnswer, setEditAnswer] = useState('');
  const create = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true);
    try {
      await api('/bots/' + botId + '/faqs', { method: 'POST', body: { question, answer, approved: true } });
      setQuestion(''); setAnswer(''); reload(); notify('Verified answer added.');
    } catch (e) { report(e, notify); } finally { setBusy(false); }
  };
  const patch = async (faq: FAQ, values: object) => {
    try { await api('/faqs/' + faq.id, { method: 'PATCH', body: values }); reload(); setEditId(''); notify('Q&A updated.'); }
    catch (e) { report(e, notify); }
  };
  const remove = async (faq: FAQ) => {
    if (!confirm('Delete this verified answer?')) return;
    try { await api('/faqs/' + faq.id, { method: 'DELETE' }); reload(); notify('Answer deleted.'); }
    catch (e) { report(e, notify); }
  };
  return <>
    <Heading title="Q&A library" subtitle="Official answers take priority for questions that match exactly." />
    {!botId ? <Empty title="Choose an assistant first" description="Every approved answer belongs to an assistant." /> : <>
      <Panel className="editor-panel"><h3>Add a verified answer</h3>
        <form onSubmit={create} className="form-stack">
          <label>Customer question<input required maxLength={600} value={question} onChange={e => setQuestion(e.target.value)} placeholder="How can I submit an application?" /></label>
          <label>Approved response<textarea required rows={4} value={answer} maxLength={8000} onChange={e => setAnswer(e.target.value)} placeholder="Write the verified answer that should be provided..." /></label>
          <div className="form-actions"><Button type="submit" tone="primary" busy={busy}><Plus size={16} /> Publish Q&A</Button></div>
        </form>
      </Panel>
      <Panel><div className="panel-title"><div><h3>Answers on file</h3><p>Switch approval off to keep drafts out of chatbot replies.</p></div><span className="count">{data?.faqs.length || 0} entries</span></div>
        <ErrorBox message={error} />
        {loading && !data ? <Busy /> : data?.faqs.length ? <div className="faq-list">{data.faqs.map(faq => <article key={faq.id} className="faq">
          <div className="faq-head"><h4>{faq.question}</h4><State value={faq.approved ? 'approved' : 'draft'} /></div>
          {editId === faq.id ? <div className="form-stack">
            <label>Revised approved response<textarea rows={4} value={editAnswer} onChange={e => setEditAnswer(e.target.value)} /></label>
            <div className="form-actions"><Button onClick={() => setEditId('')}>Cancel</Button><Button tone="primary" onClick={() => patch(faq, { answer: editAnswer })}>Save answer</Button></div>
          </div> : <p>{faq.answer}</p>}
          <div className="faq-actions">
            <Button tone="quiet" onClick={() => { setEditId(faq.id); setEditAnswer(faq.answer); }}>Edit</Button>
            <Button tone="quiet" onClick={() => patch(faq, { approved: !faq.approved })}>{faq.approved ? 'Unpublish' : 'Approve'}</Button>
            <Button tone="quiet" onClick={() => remove(faq)}><Trash2 size={15} /> Delete</Button>
          </div>
        </article>)}</div> : <Empty title="No verified answers yet" description="Add frequent questions that have an official, stable response." />}
      </Panel>
    </>}
  </>;
}
