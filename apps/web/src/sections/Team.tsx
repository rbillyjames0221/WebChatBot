
import { useState, type FormEvent } from 'react';
import { Copy, LockKeyhole, Plus, Shield, ShieldCheck, UserRoundCheck, UsersRound } from 'lucide-react';
import { api, prettyDate } from '../api';
import { useData } from '../useData';
import { Button, Busy, Empty, ErrorBox, Heading, Panel, State } from '../ui';
import type { User, ViewProps } from '../types';
import { isShowcase } from '../demo';

type Member = { id:string;email:string;role:'owner'|'admin'|'agent'|'viewer';is_active:boolean;created_at:string };
type RoleChoice = 'admin'|'agent'|'viewer';
function generatePassword() {
  const symbols='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@_-';
  const bytes=crypto.getRandomValues(new Uint8Array(28));
  return Array.from(bytes,b=>symbols[b%symbols.length]).join('');
}
export function Team({ revision, refresh, notify }: ViewProps) {
  const {data,error,loading,reload}=useData<{team:Member[]}>('/team',revision);
  const me=useData<{user:User|null}>('/auth/me');
  const isOwner=me.data?.user?.role==='owner'&&!isShowcase();
  const [showNew,setShowNew]=useState(false);
  const [email,setEmail]=useState('');
  const [role,setRole]=useState<RoleChoice>('agent');
  const [tempPassword,setTempPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [manageId,setManageId]=useState('');
  const [changeRole,setChangeRole]=useState<RoleChoice>('agent');
  const [newPassword,setNewPassword]=useState('');
  const [showSecret,setShowSecret]=useState(false);
  const fail=(e:unknown)=>notify(e instanceof Error?e.message:'Could not save team changes.');
  const create=async(event:FormEvent)=>{
    event.preventDefault();setBusy(true);
    try {
      await api('/team',{method:'POST',body:{email,role,password:tempPassword}});
      setEmail('');setTempPassword('');setShowNew(false);setShowSecret(false);
      reload();refresh();notify('Team member created. Share their temporary password securely.');
    } catch(e){fail(e);}finally{setBusy(false);}
  };
  const update=async(member:Member,change:Record<string,unknown>)=>{
    setBusy(true);
    try{
      await api('/team/'+member.id,{method:'PATCH',body:change});
      setManageId('');setNewPassword('');reload();refresh();notify('Team account updated.');
    } catch(e){fail(e);}finally{setBusy(false);}
  };
  const selectMember=(member:Member)=>{
    if(manageId===member.id){setManageId('');return;}
    if(member.role==='owner')return;
    setManageId(member.id);setChangeRole(member.role);setNewPassword('');
  };
  return <>
    <Heading title="Team access" subtitle={isShowcase()?'Illustrative members and access levels in a read-only demo.':'Manage support staff, workspace roles and secure account access.'}
      action={isOwner?<Button tone="primary" onClick={()=>setShowNew(v=>!v)}><Plus size={17}/> Add member</Button>:undefined}/>
    <ErrorBox message={error}/>
    {showNew&&isOwner&&<Panel className="team-create-panel">
      <div className="panel-title"><div><h3>Add a teammate</h3><p>Create a staff account with a temporary password you share through a secure channel.</p></div></div>
      <form className="team-create-grid" onSubmit={create}>
        <label>Email address<input required type="email" placeholder="agent@company.com" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <label>Workspace role<select value={role} onChange={e=>setRole(e.target.value as RoleChoice)}>
          <option value="agent">Agent</option><option value="admin">Administrator</option><option value="viewer">Viewer</option>
        </select></label>
        <label className="span-all">Temporary password
          <span className="temporary-password"><input required type={showSecret?'text':'password'} autoComplete="new-password" minLength={12} maxLength={128}
            value={tempPassword} onChange={e=>setTempPassword(e.target.value)} placeholder="At least 12 characters"/>
            <Button type="button" onClick={()=>{setTempPassword(generatePassword());setShowSecret(true);}}>Generate</Button>
            <Button type="button" onClick={()=>{if(tempPassword)void navigator.clipboard.writeText(tempPassword).then(()=>notify('Password copied. Share it securely.')).catch(()=>notify('Copy manually from the field.'));}}
              disabled={!tempPassword} aria-label="Copy temporary password"><Copy size={16}/></Button>
          </span>
        </label>
        <div className="span-all form-actions"><Button onClick={()=>setShowNew(false)}>Cancel</Button>
          <Button tone="primary" type="submit" busy={busy}>Create staff account</Button></div>
      </form>
      <p className="helper-text">Password reset emails are not provided by this self-hosted release. The owner can reset a staff password below.</p>
    </Panel>}
    <div className="team-grid">
      <Panel className="team-list-panel">
        <div className="panel-title"><div><h3>Workspace members</h3><p>Access is scoped to this installation's default workspace.</p></div><span className="count">{data?.team?.length||0} members</span></div>
        {loading&&!data?<Busy/>:data?.team?.length?<div className="team-member-list">
          {data.team.map(member=><article key={member.id} className="team-member">
            <div className="team-person"><span className="team-avatar">{member.email.charAt(0).toUpperCase()}</span>
              <span><strong>{member.email}</strong><small>Added {prettyDate(member.created_at)}</small></span>
            </div>
            <div className="team-member-actions"><State value={member.is_active?'active':'disabled'}/><span className="team-role">{member.role}</span>
              {isOwner&&member.role!=='owner'&&<Button tone="quiet" onClick={()=>selectMember(member)}>{manageId===member.id?'Cancel':'Manage'}</Button>}
            </div>
            {isOwner&&manageId===member.id&&<div className="team-editor">
              <label>Role<select value={changeRole} onChange={e=>setChangeRole(e.target.value as RoleChoice)}>
                <option value="agent">Agent</option><option value="admin">Admin</option><option value="viewer">Viewer</option>
              </select></label>
              <label>Reset password (optional)<input type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="New password"/></label>
              <div className="team-editor-buttons">
                <Button busy={busy} onClick={()=>void update(member,{role:changeRole,...(newPassword?{newPassword}:{})})}>Save changes</Button>
                <Button tone={member.is_active?'danger':'secondary'} busy={busy} onClick={()=>void update(member,{active:!member.is_active})}>
                  {member.is_active?'Deactivate account':'Reactivate account'}
                </Button>
              </div>
            </div>}
          </article>)}
        </div>:<Empty title="No team accounts" description="The bootstrapped owner is shown after database initialization."/>}
      </Panel>
      <Panel className="help-panel team-guidance">
        <Shield size={25}/><h3>Roles and responsibilities</h3>
        <div className="team-roles">
          <div><ShieldCheck size={17}/><span><strong>Owner</strong><small>All settings, team creation, credential resets and audit controls.</small></span></div>
          <div><LockKeyhole size={17}/><span><strong>Administrator</strong><small>Manage knowledge, assistants, channels, and support conversations.</small></span></div>
          <div><UserRoundCheck size={17}/><span><strong>Agent</strong><small>Handle conversations, tickets, and customer follow-ups.</small></span></div>
          <div><UsersRound size={17}/><span><strong>Viewer</strong><small>Read-only dashboard access.</small></span></div>
        </div>
        <p className="helper-text">Permissions are enforced on the backend, not merely hidden in the interface. Production deployments also need TLS, account recovery and preferably MFA.</p>
      </Panel>
    </div>
  </>;
}
