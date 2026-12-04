
import { ArrowUpRight, BookOpen, Bot, CircleAlert, Inbox, MessageSquareText, PlugZap, TicketCheck, ThumbsUp } from 'lucide-react';
import { prettyDate } from '../api';
import { isShowcase } from '../demo';
import { useData } from '../useData';
import { ActionLink, Busy, Empty, ErrorBox, Heading, Panel } from '../ui';
import type { ViewProps } from '../types';

type OverviewData = {
  stats: { bots: number; documents: number; faqs: number; open_conversations: number; needs_human: number; failed_deliveries: number; active_tickets: number; rated_answers: number };
  recent: Array<{ event_type: string; entity_id: string; created_at: string }>;
};

export function Overview({ revision, navigate }: ViewProps) {
  const { data, error, loading } = useData<OverviewData>('/overview', revision);
  if (loading && !data) return <Busy />;
  if (error) return <ErrorBox message={error} />;
  if (!data) return null;
  const items = [
    { label: 'Open conversations', value: data.stats.open_conversations, icon: Inbox, action: 'inbox', detail: 'Across connected channels' },
    { label: 'Needs a person', value: data.stats.needs_human, icon: CircleAlert, action: 'inbox', detail: 'Human-owned conversations' },
    { label: 'Assistants', value: data.stats.bots, icon: Bot, action: 'assistants', detail: 'Configured in this workspace' },
    { label: 'Knowledge sources', value: data.stats.documents, icon: BookOpen, action: 'knowledge', detail: data.stats.faqs + ' verified Q&A entries' },
    { label: 'Open tickets', value: data.stats.active_tickets, icon: TicketCheck, action: 'tickets', detail: 'Reports awaiting resolution' },
    { label: 'Answer ratings', value: data.stats.rated_answers, icon: ThumbsUp, action: 'quality', detail: 'Customer quality feedback' }
  ];
  return <>
    <Heading title="At a glance" subtitle={isShowcase() ? "Explore illustrative activity and sample workspace metrics." : "Real activity and knowledge from your workspace. No sample metrics."} />
    <div className="stat-grid">
      {items.map(item => {
        const Icon = item.icon;
        return <button className="stat" key={item.label} type="button" onClick={() => navigate(item.action)}>
          <div className="stat-header"><span>{item.label}</span><Icon size={20} strokeWidth={1.7} /></div>
          <strong>{item.value.toLocaleString()}</strong><div className="stat-footer"><small>{item.detail}</small><ArrowUpRight size={16} /></div>
        </button>;
      })}
    </div>
    {data.stats.failed_deliveries > 0 && <div className="attention-banner">
      <CircleAlert size={20} /><div><strong>{data.stats.failed_deliveries} delivery issue(s)</strong>
      <span>Check channel configuration and customer-service windows.</span></div>
      <button type="button" onClick={() => navigate('activity')}>View activity <ArrowUpRight size={15} /></button>
    </div>}
    <div className="overview-grid">
      <Panel><div className="panel-title"><div><h3>Recent activity</h3><p>{isShowcase() ? "Example activity shown for design review." : "Changes from real events in the workspace."}</p></div><ActionLink onClick={() => navigate('activity')}>View all</ActionLink></div>
        {data.recent.length ? <div className="activity-list">
          {data.recent.map((item, index) => <div className="activity-item" key={index}><span className="activity-glyph" aria-hidden="true">{item.event_type.includes('message') ? '↗' : '∙'}</span>
            <div><strong>{item.event_type.replaceAll('.', ' ')}</strong><small>{prettyDate(item.created_at)}</small></div></div>)}
        </div> : <Empty title="No activity yet" description="Once assistants receive messages or you add knowledge, changes appear here." />}
      </Panel>
      <Panel><div className="panel-title"><div><h3>Get your assistant online</h3><p>A practical setup path for your first bot.</p></div></div>
        <div className="start-steps">
          {[
            ['01','Create an assistant','Name it and set its answering behavior.','assistants'],
            ['02','Add trusted knowledge','Import a document or define approved Q&A.','knowledge'],
            ['03','Publish a chat entry point','Embed a widget or connect messaging.','widget'],
            ['04','Monitor the inbox','Take over when a customer needs a person.','inbox']
          ].map(([no,title,desc,key]) => <button type="button" className="start-step" key={no} onClick={() => navigate(key)}>
            <span>{no}</span><span><strong>{title}</strong><small>{desc}</small></span><ArrowUpRight size={16} /></button>)}
        </div>
      </Panel>
    </div>
    <div className="quick-grid">
      <button type="button" onClick={() => navigate('questions')}><MessageSquareText size={21} /><span><strong>Curate Q&A</strong><small>Publish exact, verified answers</small></span><ArrowUpRight size={16} /></button>
      <button type="button" onClick={() => navigate('channels')}><PlugZap size={21} /><span><strong>Connect a channel</strong><small>Messenger, WhatsApp, Telegram</small></span><ArrowUpRight size={16} /></button>
    </div>
  </>;
}
