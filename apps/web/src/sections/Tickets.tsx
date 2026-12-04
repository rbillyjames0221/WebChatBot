
import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft, ArrowUpRight, CheckCircle2, ClipboardList, Download, MessageSquareText,
  Plus, Search, Send, TicketCheck, UserRound
} from 'lucide-react';
import { api, prettyDate, shortDate } from '../api';
import type { ViewProps } from '../types';
import { Button, Busy, Empty, ErrorBox, Heading, Panel, State } from '../ui';
import { useData } from '../useData';
import { isShowcase } from '../demo';

export type Ticket = {
  id: string; ticket_number: string; number?: string; bot_id: string; bot_name: string;
  conversation_id: string | null; contact_name: string; contact_email: string;
  subject: string; description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  source: string; assigned_to: string | null; assignee_email: string | null;
  note_count: number; created_at: string; updated_at: string;
};
type Note = { id: string; body: string; author: string; created_at: string };
const choices = ['open','in_progress','resolved','closed','all'] as const;
type StatusChoice = typeof choices[number];

export function Tickets({ bots, notify, revision, refresh, navigate }: ViewProps) {
  const [filter, setFilter] = useState<StatusChoice>('open');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    botId: '', name: '', email: '', subject: '', description: '', priority: 'normal'
  });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [nonce, setNonce] = useState(0);
  const tickets = useData<{ tickets: Ticket[] }>('/tickets?status='+filter+'&search='+encodeURIComponent(search), revision+nonce);
  const detail = useData<{ ticket: Ticket; notes: Note[] }>(selected ? '/tickets/'+selected : null, revision+nonce);
  const team = useData<{ team: Array<{ id:string; email:string; role:string }> }>('/team');
  useEffect(() => { if(!form.botId && bots[0]) setForm(v=>({...v,botId:bots[0].id})); },[bots,form.botId]);
  const rows=tickets.data?.tickets || [];
  const selectedTicket=detail.data?.ticket;
  const reload=()=>{tickets.reload(); detail.reload(); setNonce(n=>n+1);refresh();};
  const err=(e:unknown)=>notify(e instanceof Error ? e.message : 'Unable to save changes.');
  const patch=async (values:Record<string,unknown>)=>{
    if(!selected)return;
    try { await api('/tickets/'+selected,{method:'PATCH',body:values});reload();notify('Ticket updated.'); }
    catch(e){err(e);}
  };
  const create=async(event:FormEvent)=>{
    event.preventDefault();setBusy(true);
    try{
      const saved=await api<{ticket:{id:string}}>('/tickets',{method:'POST',body:form});
      setShowCreate(false);setSelected(saved.ticket.id);
      setForm(v=>({...v,name:'',email:'',subject:'',description:''}));
      reload();notify('Ticket created.');
    } catch(e){err(e);}finally{setBusy(false);}
  };
  const addNote=async(event:FormEvent)=>{
    event.preventDefault();if(!selected||!note.trim())return;
    setBusy(true);
    try { await api('/tickets/'+selected+'/notes',{method:'POST',body:{body:note}});setNote('');reload();notify('Internal note saved.'); }
    catch(e){err(e);} finally {setBusy(false);}
  };
  const openLinkedConversation=()=>{
    if(!selectedTicket?.conversation_id)return;
    sessionStorage.setItem('wcb-open-conversation',selectedTicket.conversation_id);
    navigate('inbox');
  };
  return <>
    <Heading title="Support tickets" subtitle="Track customer reports, assign ownership and resolve cases from one queue."
      action={<div className="ticket-head-actions">
        {!isShowcase() && <a className="button button-secondary" href="/api/tickets/export.csv"><Download size={16}/> Export CSV</a>}
        <Button tone="primary" onClick={()=>setShowCreate(v=>!v)}><Plus size={17}/> New ticket</Button>
      </div>}/>
    {showCreate && <Panel className="ticket-create-panel">
      <div className="panel-title"><div><h3>New support ticket</h3><p>Created manually by an agent. No message is sent to the contact.</p></div><Button tone="quiet" onClick={()=>setShowCreate(false)}>Cancel</Button></div>
      <form className="ticket-create-form" onSubmit={create}>
        <label>Assistant<select required value={form.botId} onChange={e=>setForm(v=>({...v,botId:e.target.value}))}>
          {bots.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}
        </select></label>
        <label>Contact name<input required value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} maxLength={120}/></label>
        <label>Contact email<input required type="email" value={form.email} onChange={e=>setForm(v=>({...v,email:e.target.value}))}/></label>
        <label>Priority<select value={form.priority} onChange={e=>setForm(v=>({...v,priority:e.target.value}))}>
          <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
        </select></label>
        <label className="span-all">Subject<input required value={form.subject} onChange={e=>setForm(v=>({...v,subject:e.target.value}))} maxLength={180}/></label>
        <label className="span-all">Description<textarea required rows={4} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} maxLength={5000}/></label>
        <div className="span-all form-actions"><Button tone="primary" busy={busy} type="submit">Create support ticket</Button></div>
      </form>
    </Panel>}
    <div className={'ticket-board '+(selected?'ticket-detail-open':'')}>
      <div className="ticket-list panel">
        <div className="panel-title"><div><h3>Case queue</h3><p>Prioritized with urgent cases first.</p></div><span className="count">{rows.length} cases</span></div>
        <div className="ticket-search"><Search size={18}/><input type="search" placeholder="Search tickets…" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search tickets"/></div>
        <div className="ticket-status-filters" role="group" aria-label="Ticket status filter">
          {choices.map(k=><button type="button" key={k} className={filter===k?'active':''} onClick={()=>{setFilter(k);setSelected('');}}>
            {k.replace('_',' ')}
          </button>)}
        </div>
        <ErrorBox message={tickets.error}/>
        {tickets.loading&&!tickets.data?<Busy/>:rows.length?
          <div className="ticket-cards">{rows.map(t=><button type="button" key={t.id} onClick={()=>setSelected(t.id)}
            className={'ticket-card '+(selected===t.id?'selected':'')}>
            <div className="ticket-card-top"><span>#{t.ticket_number} · {t.source}</span><span>{shortDate(t.updated_at)}</span></div>
            <strong>{t.subject}</strong>
            <p>{t.contact_name} · {t.bot_name}</p>
            <div className="ticket-card-foot"><State value={t.status}/><State value={t.priority}/></div>
          </button>)}</div>:
          <Empty title="No cases in this view" description="Customer reports from your web widget and manually created tickets appear here."/>}
      </div>
      <div className="ticket-detail panel">
        {selected&&selectedTicket?<>
          <div className="ticket-detail-title">
            <button type="button" className="icon-button ticket-back" aria-label="Back to case queue" onClick={()=>setSelected('')}><ArrowLeft size={19}/></button>
            <div><span className="ticket-id">CASE #{selectedTicket.ticket_number || selectedTicket.number}</span><h3>{selectedTicket.subject}</h3></div>
            <State value={selectedTicket.status}/>
          </div>
          <div className="ticket-meta">
            <div><span>Contact</span><strong>{selectedTicket.contact_name}</strong><small>{selectedTicket.contact_email}</small></div>
            <div><span>Source</span><strong>{selectedTicket.source}</strong><small>Created {prettyDate(selectedTicket.created_at)}</small></div>
          </div>
          <div className="ticket-description"><div className="ticket-block-caption">CUSTOMER REPORT</div><p>{selectedTicket.description}</p></div>
          <div className="ticket-edit-grid">
            <label>Status<select value={selectedTicket.status} onChange={e=>void patch({status:e.target.value})}>
              <option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option>
            </select></label>
            <label>Priority<select value={selectedTicket.priority} onChange={e=>void patch({priority:e.target.value})}>
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
            </select></label>
            <label className="span-all">Assigned agent<select value={selectedTicket.assigned_to || ''} onChange={e=>void patch({assignedTo:e.target.value||null})}>
              <option value="">Unassigned</option>{team.data?.team.map(member=><option key={member.id} value={member.id}>{member.email}</option>)}
            </select></label>
          </div>
          {selectedTicket.conversation_id && <Button onClick={openLinkedConversation}><MessageSquareText size={16}/> Open linked conversation <ArrowUpRight size={15}/></Button>}
          <div className="ticket-notes"><div className="panel-title"><div><h3>Internal case notes</h3><p>Only signed-in staff can see these notes.</p></div></div>
            {detail.data?.notes?.length ? <div className="notes-list">{(detail.data?.notes || []).map(n=><article key={n.id} className="case-note"><div><strong>{n.author}</strong><small>{prettyDate(n.created_at)}</small></div><p>{n.body}</p></article>)}</div>:
              <p className="helper-text">No internal updates yet.</p>}
            <form onSubmit={addNote} className="case-note-form">
              <label className="sr-only" htmlFor="ticket-note">Internal ticket note</label>
              <textarea id="ticket-note" value={note} onChange={e=>setNote(e.target.value)} maxLength={4000} rows={3} placeholder="Add internal context for teammates…"/>
              <Button tone="primary" type="submit" busy={busy} disabled={!note.trim()}><Send size={16}/> Add note</Button>
            </form>
          </div>
        </>:selected? <Busy/>:<div className="ticket-empty"><div className="ticket-empty-icon"><TicketCheck size={31}/></div><h3>Select a case</h3><p>Review customer details, assign a teammate, update priority, and add private notes.</p></div>}
      </div>
    </div>
  </>;
}
