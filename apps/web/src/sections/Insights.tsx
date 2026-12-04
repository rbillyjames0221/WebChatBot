
import { useState, type FormEvent } from 'react';
import { ArrowUp, Bot, CircleCheck, Code2, Database, Globe2, Headset, ShieldAlert } from 'lucide-react';
import { api, prettyDate, shortDate } from '../api';
import { useData } from '../useData';
import { isShowcase } from '../demo';
import { Button, Busy, Empty, ErrorBox, Heading, Panel, State } from '../ui';
import type { ViewProps } from '../types';

type Answer = { messageId: string; body: string; references: Array<{ title: string; snippet?: string }> } | null;
export function Playground({ botId, bots, notify }: ViewProps) {
  const [sessionId] = useState(() => crypto.randomUUID());
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Array<{ sender: string; body: string; sources?: Array<{ title: string }> }>>([]);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (!botId || !question.trim()) return;
    const text = question.trim(); setQuestion(''); setHistory(h => [...h, { sender: 'You', body: text }]); setBusy(true);
    try {
      const reply = await api<{ answer: Answer }>('/playground/' + botId, {
        method: 'POST', body: { sessionId, body: text }
      });
      setHistory(h => [...h, {
        sender: 'Assistant', body: reply.answer?.body || 'This conversation is currently assigned to a human agent.',
        sources: reply.answer?.references || []
      }]);
    } catch (e) { notify(e instanceof Error ? e.message : 'Playground request failed.'); }
    finally { setBusy(false); }
  };
  return <>
    <Heading title="AI playground" subtitle="Test your current assistant against live knowledge and your configured model." />
    {!botId ? <Empty title="Choose an assistant" description="Create an assistant to start testing grounded responses." /> :
      <Panel className="playground-shell">
        <div className="playground-meta"><Bot size={20} /><span><strong>{bots.find(b => b.id === botId)?.name}</strong><small>Sandbox conversation · answers are stored in the playground channel</small></span></div>
        <div className="playground-messages">
          {!history.length && <div className="playground-empty"><Bot size={30} /><h3>Ask a question about your knowledge.</h3>
            <p>Try a question from the Q&A library, then inspect the source references. Answers without evidence should decline.</p></div>}
          {history.map((m,index) => <div className={'message-unit ' + (m.sender === 'You' ? 'customer' : 'response')} key={index}>
            <div className="message-byline">{m.sender}</div><div className="message-bubble">{m.body}</div>
            {m.sources?.length ? <div className="playground-sources">Sources: {m.sources.map(s => s.title).join(', ')}</div> : null}
          </div>)}
        </div>
        <form className="playground-compose" onSubmit={submit}><label className="sr-only" htmlFor="playground-prompt">Ask your assistant</label>
          <input id="playground-prompt" autoComplete="off" placeholder="Ask a question…" value={question} maxLength={4000} onChange={e => setQuestion(e.target.value)} />
          <Button tone="primary" busy={busy} disabled={!question.trim()} type="submit"><ArrowUp size={17} /> Send</Button>
        </form>
      </Panel>}
  </>;
}
type ChartData = {
  daily: Array<{ date: string; messages: number }>;
  channels: Array<{ channel: string; conversations: number }>;
  delivery: Array<{ status: string; count: number }>;
};
export function Analytics({ revision }: ViewProps) {
  const { data, error, loading } = useData<ChartData>('/analytics', revision);
  const max = Math.max(1, ...(data?.daily.map(d => d.messages) || []));
  return <>
    <Heading title="Analytics" subtitle={isShowcase() ? "Illustrative message trends and delivery statistics." : "Recorded messages and provider deliveries. Only observed data is shown."} />
    <ErrorBox message={error} />{loading && !data ? <Busy /> : <div className="two-columns">
      <Panel><div className="panel-title"><div><h3>Messages over time</h3><p>Last 14 days, grouped by UTC date.</p></div></div>
        {data?.daily.length ? <div className="bar-chart" aria-label="Daily message counts">
          {data.daily.map(day => <div className="bar-col" key={day.date} title={day.date + ': ' + day.messages + ' messages'}>
            <span className="bar-number">{day.messages}</span><div className="bar-track"><div className="bar-fill" style={{ height: Math.max(4, day.messages / max * 100) + '%' }} /></div>
            <small>{shortDate(day.date)}</small>
          </div>)}
        </div> : <Empty title="No messages recorded" description="Message activity appears after an assistant starts receiving conversations." />}
      </Panel>
      <Panel><div className="panel-title"><div><h3>Conversation channels</h3><p>Conversations initiated on each transport.</p></div></div>
        {data?.channels.length ? <div className="metric-rows">{data.channels.map(row => <div key={row.channel}>
          <span>{row.channel}</span><strong>{row.conversations}</strong></div>)}</div> : <Empty title="Nothing to compare yet" description="Connect a channel or test your widget to begin collecting activity." />}
        <div className="panel-title divider-top"><div><h3>Outbound deliveries</h3><p>Provider acceptance and errors.</p></div></div>
        {data?.delivery.length ? <div className="metric-rows">{data.delivery.map(row => <div key={row.status}><span>{row.status}</span><strong>{row.count}</strong></div>)}</div> :
          <p className="helper-text">No external deliveries have been attempted.</p>}
      </Panel>
    </div>}
  </>;
}
type WorkData = {
  jobs: Array<{ id: string; type: string; status: string; attempts: number; last_error: string|null; created_at: string }>;
};
type AuditData = {
  audit: Array<{ action: string; detail: Record<string, string>; created_at: string }>;
};
export function ActivityView({ revision }: ViewProps) {
  const jobs = useData<WorkData>('/jobs', revision);
  const audit = useData<AuditData>('/audit', revision);
  return <>
    <Heading title="Activity & jobs" subtitle="Inspect background processing and changes made by administrators." />
    <div className="two-columns">
      <Panel><div className="panel-title"><div><h3>Background jobs</h3><p>Retries, feed syncs, vector indexing and AI responses.</p></div></div>
        <ErrorBox message={jobs.error} />
        {jobs.loading && !jobs.data ? <Busy /> : jobs.data?.jobs.length ? <div className="job-list">
          {jobs.data.jobs.map(j => <div className="job-row" key={j.id}><div><strong>{j.type.replaceAll('-', ' ')}</strong><small>{prettyDate(j.created_at)} · {j.attempts} attempt(s)</small>{j.last_error && <p className="inline-error">{j.last_error}</p>}</div><State value={j.status} /></div>)}
        </div> : <Empty title="No background work" description="AI jobs and connector tasks appear here after you start using the platform." />}
      </Panel>
      <Panel><div className="panel-title"><div><h3>Administrative audit</h3><p>Recorded configuration and takeover changes.</p></div></div>
        <ErrorBox message={audit.error} />
        {audit.loading && !audit.data ? <Busy /> : audit.data?.audit.length ? <div className="job-list">
          {audit.data.audit.map((entry,index) => <div className="job-row" key={index}><div><strong>{entry.action}</strong>
            <small>{prettyDate(entry.created_at)}</small></div><CircleCheck size={17} /></div>)}
        </div> : <Empty title="No changes logged" description="Administrative changes appear as the workspace is configured." />}
      </Panel>
    </div>
  </>;
}
type SettingsData = {
  provider: {
    ollama: boolean; openaiCompatible: boolean; embeddings: boolean;
    metaWebhooks: boolean; encryptConfigured: boolean; allowedFeedHosts: string[]; publicBaseUrl: string;
  };
};
export function Settings({ revision, navigate }: ViewProps) {
  const { data, error, loading } = useData<SettingsData>('/settings', revision);
  const entries: Array<[string, boolean, string]> = data ? [
    ['Local Ollama chat', data.provider.ollama, 'OLLAMA_BASE_URL and OLLAMA_CHAT_MODEL'],
    ['OpenAI-compatible chat', data.provider.openaiCompatible, 'OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_MODEL'],
    ['Semantic vector retrieval', data.provider.embeddings, 'Ollama embeddings and Qdrant'],
    ['Meta webhook security', data.provider.metaWebhooks, 'META_APP_SECRET and META_VERIFY_TOKEN'],
    ['Encrypted channel secrets', data.provider.encryptConfigured, 'APP_ENCRYPTION_KEY']
  ] : [];
  return <>
    <Heading title="Workspace settings" subtitle="Read-only configuration health. Set secrets in your deployment environment." />
    <ErrorBox message={error} />{loading && !data ? <Busy /> : data && <>
      <div className="two-columns"><Panel><div className="panel-title"><div><h3>AI & channel configuration</h3><p>Checks presence of configuration, not service connectivity.</p></div></div>
        <div className="settings-list">{entries.map(([label, enabled, summary]) => <div key={label}>
          <div><strong>{label}</strong><small>{summary}</small></div><State value={enabled ? 'configured' : 'not-configured'} /></div>)}
        </div></Panel>
        <Panel><div className="panel-title"><div><h3>External connectivity</h3><p>Endpoints and feed policy.</p></div></div>
          <dl className="settings-details"><div><dt>Public URL</dt><dd>{data.provider.publicBaseUrl}</dd></div>
            <div><dt>Allowed feed hosts</dt><dd>{data.provider.allowedFeedHosts.length ? data.provider.allowedFeedHosts.join(', ') : 'None — feed ingestion restricted'}</dd></div>
          </dl>
          <Button onClick={() => navigate('channels')}><Globe2 size={16} /> Configure integrations</Button>
        </Panel></div>
      <div className="warning-box"><ShieldAlert size={19} /><span>Production deployment requires HTTPS, secret rotation, backups, monitored message windows, provider permissions, and an explicit data-retention policy. This initial release contains one bootstrapped admin workspace.</span></div>
    </>}
  </>;
}
