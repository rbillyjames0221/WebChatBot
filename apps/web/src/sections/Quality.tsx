
import { CheckCircle2, CircleHelp, MessageCircleWarning, ThumbsDown, ThumbsUp, TicketCheck } from 'lucide-react';
import { prettyDate } from '../api';
import { useData } from '../useData';
import type { ViewProps } from '../types';
import { Busy, Empty, ErrorBox, Heading, Panel, State, Button } from '../ui';
import { isShowcase } from '../demo';

type QualityData = {
  summary: { positive:number; negative:number; rated:number; unanswered:number; tickets_open:number };
  latest: Array<{ id:string; score:number; comment:string; created_at:string;
    answer:string; contact_name:string; channel:string; bot_name:string }>;
};
export function Quality({ revision, navigate }: ViewProps) {
  const {data,error,loading}=useData<QualityData>('/quality',revision);
  const s=data?.summary;
  const satisfaction=s?.rated ? Math.round(s.positive/s.rated*100) : null;
  return <>
    <Heading title="Response quality" subtitle={isShowcase() ? 'Illustrative feedback and quality signals for the UI preview.' : 'Actual customer feedback, unanswered questions, and support resolution signals.'}
      action={<Button onClick={()=>navigate('tickets')}><TicketCheck size={16}/> Open cases</Button>}/>
    <ErrorBox message={error}/>
    {loading&&!data?<Busy/>:<>
      <div className="quality-stats">
        <div className="quality-stat"><span><ThumbsUp size={18}/> Positive ratings</span><strong>{s?.positive ?? 0}</strong><small>Helpful answers reported</small></div>
        <div className="quality-stat"><span><ThumbsDown size={18}/> Negative ratings</span><strong>{s?.negative ?? 0}</strong><small>Needs review</small></div>
        <div className="quality-stat"><span><CheckCircle2 size={18}/> Satisfaction</span><strong>{satisfaction===null?'—':satisfaction+'%'}</strong><small>Based on {s?.rated ?? 0} ratings</small></div>
        <div className="quality-stat"><span><MessageCircleWarning size={18}/> Unanswered</span><strong>{s?.unanswered ?? 0}</strong><small>Explicit low-confidence fallbacks</small></div>
      </div>
      <div className="quality-grid">
        <Panel><div className="panel-title"><div><h3>Recent response feedback</h3><p>Review low-rated responses and improve their source information.</p></div></div>
          {data?.latest.length ? <div className="feedback-list">{data.latest.map(item=><article className="feedback-entry" key={item.id}>
            <div className="feedback-entry-head"><span className={'feedback-marker '+(item.score<0?'negative':'positive')}>
              {item.score>0?<ThumbsUp size={15}/>:<ThumbsDown size={15}/>}
              {item.score>0?'Helpful':'Not helpful'}</span><small>{prettyDate(item.created_at)}</small></div>
            <div className="feedback-entry-context"><strong>{item.contact_name}</strong> · {item.channel} · {item.bot_name}</div>
            <p>{item.answer}</p>{item.comment && <blockquote>{item.comment}</blockquote>}
          </article>)}</div>:<Empty title="No feedback received" description="Visitors can rate AI messages in the website widget; ratings will appear here."/>}
        </Panel>
        <Panel className="quality-advice">
          <CircleHelp size={23}/><h3>Improve your assistant over time</h3>
          <p>Review low-rated answers, update verified Q&A, and confirm your documents are still current. Rerun tests in Playground after every knowledge change.</p>
          <div className="quality-guidance">
            <div><span>01</span><div><strong>Inspect feedback</strong><small>Find answers that confused customers.</small></div></div>
            <div><span>02</span><div><strong>Fix the source</strong><small>Correct a handbook or verified Q&A answer.</small></div></div>
            <div><span>03</span><div><strong>Retest</strong><small>Confirm the answer is grounded and useful.</small></div></div>
          </div>
          <Button onClick={()=>navigate('questions')}>Open verified Q&A</Button>
          <Button tone="quiet" onClick={()=>navigate('knowledge')}>Manage knowledge</Button>
        </Panel>
      </div>
    </>}
  </>;
}
