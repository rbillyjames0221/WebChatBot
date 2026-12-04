
import { useEffect, useState, type FormEvent } from 'react';
import { demoUser, isShowcase } from './demo';
import {
  Activity, ArrowUpRight, BookOpen, Bot, Boxes, ChartNoAxesCombined, ChevronDown,
  CircleHelp, Code2, Command, Database, Headset, House, Inbox, LifeBuoy,
  LogOut, Menu, MessageSquareText, Moon, Play, PlugZap, Settings2, Shield,
  Sun, Workflow, TicketCheck, ThumbsUp, UsersRound, X
} from 'lucide-react';
import { api } from './api';
import type { Bot as BotType, User, ViewProps } from './types';
import { Button, ErrorBox, Busy } from './ui';
import { Overview } from './sections/Overview';
import { Assistants, Knowledge, FeedManager, Questions } from './sections/Studio';
import { InboxView } from './sections/Inbox';
import { Tickets } from './sections/Tickets';
import { Quality } from './sections/Quality';
import { Team } from './sections/Team';
import { Channels, WidgetBuilder } from './sections/Channels';
import { Playground, Analytics, ActivityView, Settings } from './sections/Insights';

const groups = [
  { heading: 'WORKSPACE', pages: [
    { key: 'overview', label: 'Overview', icon: House },
    { key: 'inbox', label: 'Inbox', icon: Inbox },
    { key: 'tickets', label: 'Support tickets', icon: TicketCheck }
  ] },
  { heading: 'AI STUDIO', pages: [
    { key: 'assistants', label: 'Assistants', icon: Bot },
    { key: 'knowledge', label: 'Knowledge base', icon: BookOpen },
    { key: 'feeds', label: 'Data feeds', icon: Database },
    { key: 'questions', label: 'Q&A library', icon: MessageSquareText },
    { key: 'playground', label: 'Playground', icon: Play }
  ] },
  { heading: 'CHANNELS', pages: [
    { key: 'channels', label: 'Integrations', icon: PlugZap },
    { key: 'widget', label: 'Widget builder', icon: Code2 }
  ] },
  { heading: 'OPERATIONS', pages: [
    { key: 'analytics', label: 'Analytics', icon: ChartNoAxesCombined },
    { key: 'quality', label: 'Response quality', icon: ThumbsUp },
    { key: 'team', label: 'Team access', icon: UsersRound },
    { key: 'activity', label: 'Activity & jobs', icon: Activity },
    { key: 'settings', label: 'Settings', icon: Settings2 }
  ] }
];
const pages = groups.flatMap(g => g.pages);
const pageKeys = pages.map(p => p.key);
const initialPage = pageKeys.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';

function Landing({ open, openPreview }: { open: () => void; openPreview: () => void }) {
  return <div className="site">
    <header className="site-nav shell">
      <a className="brand" href="/" aria-label="WebChatBot home"><span className="brand-mark"><Command size={21} /></span>WebChatBot</a>
      <nav aria-label="Website"><a href="#features">Product</a><a href="#channels">Channels</a><a href="#how">How it works</a></nav>
      <Button tone="secondary" onClick={openPreview}>View live UI preview <ArrowUpRight size={15} /></Button>
    </header>
    <main>
      <section className="hero">
        <div className="shell hero-inner">
          <div className="hero-copy">
            <div className="hero-kicker"><span className="hero-kicker-bar" /> ONE WORKSPACE. EVERY CONVERSATION.</div>
            <h1>Answers that know.<br /><em>Support that cares.</em></h1>
            <p>Connect the knowledge behind your business to conversations across your website, Messenger, WhatsApp, and Telegram. One inbox for AI and people.</p>
            <div className="hero-actions"><Button tone="primary" onClick={openPreview}>Explore the interactive preview <ArrowUpRight size={17} /></Button><a href="#how" className="hero-subtle">Explore the platform <span aria-hidden="true">↓</span></a></div>
            <div className="hero-proof"><Shield size={16} /> Grounded answers with source references. Human control when it matters.</div>
          </div>
          <div className="hero-console" aria-label="Illustrative conversation interface">
            <div className="console-head"><span className="mini-mark">w.</span><div><strong>Support workspace</strong><small>Conversation preview</small></div><span className="console-tag">Example</span></div>
            <div className="console-content">
              <div className="console-time">TODAY, 9:41 AM</div>
              <div className="console-message customer">Where can I find the application requirements?</div>
              <div className="console-message assistant"><strong>Assistant</strong><p>You can find the requirements in the application guide. I can also connect you to a team member for help.</p><span>Reference: Application guide</span></div>
              <div className="console-controls"><span><Headset size={15} /> Human handoff</span><span><BookOpen size={15} /> Verified source</span></div>
              <div className="console-composer">Message your assistant <span>↗</span></div>
            </div>
          </div>
        </div>
      </section>
      <section id="features" className="shell site-section">
        <div className="site-section-head"><span>THE PLATFORM</span><h2>Everything your support team needs,<br />built around actual conversations.</h2></div>
        <div className="feature-grid">
          {[
            [Inbox,'One unified inbox','A real conversation queue, manual takeover, and replies that stay connected.', '01'],
            [BookOpen,'Knowledge with context','Curated Q&A, searchable documents, and optional hybrid vector retrieval.', '02'],
            [Workflow,'Operations that flow','Durable inbound jobs and outbound delivery designed for failures and retries.', '03'],
            [Boxes,'Your widget, your brand','Publish a lightweight chat experience on the websites you control.', '04']
          ].map(([Icon, title, desc, n]) => {
            const FeatureIcon = Icon as typeof Inbox;
            return <article className="feature" key={n as string}>
              <span className="feature-number">{n as string}</span><FeatureIcon size={25} strokeWidth={1.5} />
              <h3>{title as string}</h3><p>{desc as string}</p>
            </article>;
          })}
        </div>
      </section>
      <section id="channels" className="site-belt">
        <div className="shell belt-inner"><div><span className="eyebrow">REACH CUSTOMERS WHERE THEY ARE</span><h2>One assistant. Four ways in.</h2></div>
          <div className="channel-chips"><span>Web widget</span><span>Messenger</span><span>WhatsApp</span><span>Telegram</span></div>
        </div>
      </section>
      <section id="how" className="shell site-section site-steps"><div className="site-section-head"><span>GET STARTED</span><h2>From documents to conversations.</h2></div>
        <div className="steps">{[
          ['01','Create an assistant','Give it a name, behavior, and welcome message.'],
          ['02','Add knowledge','Upload sources, add approved answers, and connect a feed.'],
          ['03','Connect a channel','Embed the widget or configure your messaging provider.'],
          ['04','Stay in control','Watch the inbox, review activity, and take over whenever needed.']
        ].map(([n,title,desc]) => <div key={n} className="step"><span>{n}</span><h3>{title}</h3><p>{desc}</p></div>)}</div>
      </section>
    </main>
    <footer className="site-footer"><div className="shell"><span>WebChatBot</span><small>Knowledge-grounded conversations. Built for teams.</small><button onClick={open}>Dashboard sign-in ↗</button></div></footer>
  </div>;
}
function Login({ signedIn }: { signedIn: (user: User) => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api<{ user: User }>('/auth/login', { method: 'POST', body: { email, password } });
      signedIn(result.user);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not sign in.'); }
    finally { setBusy(false); }
  };
  return <div className="login-page"><div className="login-card">
    <div className="brand"><span className="brand-mark"><Command size={20} /></span>WebChatBot</div>
    <div className="login-intro"><span>YOUR WORKSPACE</span><h1>Welcome back.</h1><p>Sign in to your chatbot operations dashboard.</p></div>
    <form onSubmit={submit} className="form-stack">
      <label>Email address<input required type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" /></label>
      <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" /></label>
      <ErrorBox message={error} /><Button tone="primary" type="submit" busy={busy}>Sign in <ArrowUpRight size={16} /></Button>
    </form><p className="login-foot">First time? Configure the bootstrap admin in your environment file and start the API.</p>
  </div><div className="login-aside"><div><span className="eyebrow">MANAGE WITH CLARITY</span><h2>One place for every conversation, source, and assistant.</h2></div></div></div>;
}
function Dashboard({ user, signOut }: { user: User; signOut: () => void }) {
  const [page, setPage] = useState(initialPage);
  const [mobileNav, setMobileNav] = useState(false);
  const [bots, setBots] = useState<BotType[]>([]);
  const [botId, setBotId] = useState('');
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [live, setLive] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('wcb-theme') || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('wcb-theme', theme);
  }, [theme]);
  useEffect(() => {
    if (isShowcase()) return;
    const source = new EventSource('/api/events');
    source.onopen = () => setLive(true);
    source.onerror = () => setLive(false);
    source.addEventListener('change', () => setRevision(n => n + 1));
    return () => source.close();
  }, []);
  useEffect(() => {
    api<{ bots: BotType[] }>('/bots').then(r => {
      setBots(r.bots);
      setBotId(prev => r.bots.some(b => b.id === prev) ? prev : (r.bots[0]?.id || ''));
    }).catch(e => setNotice(e instanceof Error ? e.message : 'Unable to load assistants.'));
  }, [revision]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const navigate = (next: string) => {
    setPage(next); setMobileNav(false); history.replaceState(null, '', (isShowcase() ? '/showcase' : '/app') + '#' + next);
  };
  const ctx: ViewProps = {
    botId, bots, revision, notify: setNotice,
    refresh: () => setRevision(n => n + 1), navigate
  };
  const current = pages.find(p => p.key === page) || pages[0];
  function section() {
    switch (page) {
      case 'overview': return <Overview {...ctx} />;
      case 'inbox': return <InboxView {...ctx} />;
      case 'tickets': return <Tickets {...ctx} />;
      case 'quality': return <Quality {...ctx} />;
      case 'team': return <Team {...ctx} />;
      case 'assistants': return <Assistants {...ctx} selectBot={setBotId} />;
      case 'knowledge': return <Knowledge {...ctx} />;
      case 'feeds': return <FeedManager {...ctx} />;
      case 'questions': return <Questions {...ctx} />;
      case 'playground': return <Playground {...ctx} />;
      case 'channels': return <Channels {...ctx} />;
      case 'widget': return <WidgetBuilder {...ctx} />;
      case 'analytics': return <Analytics {...ctx} />;
      case 'activity': return <ActivityView {...ctx} />;
      case 'settings': return <Settings {...ctx} />;
      default: return <Overview {...ctx} />;
    }
  }
  return <div className="dashboard">
    <aside className={'sidebar ' + (mobileNav ? 'sidebar-open' : '')} aria-label="Main navigation">
      <div className="sidebar-top"><div className="brand"><span className="brand-mark"><Command size={19} /></span>WebChatBot</div>
        <button type="button" className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMobileNav(false)}><X size={20} /></button>
      </div>
      <div className="workspace-label"><span className="workspace-avatar">W</span><div><strong>My workspace</strong><small>Support operations</small></div><ChevronDown size={15} aria-hidden="true" /></div>
      <nav className="side-nav">{groups.map(group => <div key={group.heading} className="nav-group">
        <div className="nav-heading">{group.heading}</div>
        {group.pages.map(link => {
          const Icon = link.icon;
          return <button key={link.key} type="button" className={'nav-item ' + (page === link.key ? 'nav-item-active' : '')}
            aria-current={page === link.key ? 'page' : undefined} onClick={() => navigate(link.key)}>
            <Icon size={18} strokeWidth={1.7} aria-hidden="true" />{link.label}
          </button>;
        })}
      </div>)}</nav>
      <div className="sidebar-bottom"><a className="support-line" href="https://github.com/rbillyjames0221/WebChatBot/blob/main/README.md" target="_blank" rel="noopener noreferrer"><LifeBuoy size={16} /> Help &amp; setup docs</a>
        <div className="profile"><span>{user.email.charAt(0).toUpperCase()}</span><div><strong>{user.email}</strong><small>{user.role}</small></div>
          <button type="button" className="icon-button" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut size={18} /></button>
        </div>
      </div>
    </aside>
    {mobileNav && <button type="button" className="sidebar-scrim" aria-label="Close menu" onClick={() => setMobileNav(false)} />}
    <main className="dashboard-main">
      <header className="topbar">
        <div className="topbar-leading"><button type="button" className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(true)}><Menu size={22} /></button>
          <div className="crumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{current.label}</strong></div>
        </div>
        <div className="topbar-actions">
          <div className={'connection-state ' + (live ? 'online' : 'offline')} title={live ? 'Activity stream connected' : 'Activity stream reconnecting'}>{isShowcase() ? 'Sample data' : (live ? 'Live updates' : 'Reconnecting')}</div>
          <button className="icon-button" type="button" aria-label={theme === 'light' ? 'Enable dark theme' : 'Enable light theme'} onClick={() => setTheme(v => v === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}</button>
          <span className="topbar-avatar">{user.email.charAt(0).toUpperCase()}</span>
        </div>
      </header>
      <div className="page-wrap">
        {isShowcase() && <div className="demo-banner" role="status"><strong>INTERACTIVE UI PREVIEW</strong><span>Sample data only · No live AI, database, or messaging providers are connected to this preview.</span></div>}
        <div className="page-top"><div><div className="page-overline">WEBCHATBOT / {current.label.toUpperCase()}</div><h1>{current.label}</h1></div>
          {['knowledge','feeds','questions','playground','widget'].includes(page) && bots.length > 0 && <label className="bot-choice">Assistant<select value={botId} onChange={e => setBotId(e.target.value)}>
            {bots.map(bot => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
          </select></label>}
        </div>
        {section()}
      </div>
    </main>
    <nav className="mobile-bottom-nav" aria-label="Quick navigation">
      {[
        ['overview','Overview',House],['inbox','Inbox',Inbox],['tickets','Tickets',TicketCheck],['assistants','Bots',Bot]
      ].map(([key,label,Icon]) => {
        const Svg = Icon as typeof House;
        return <button key={key as string} type="button" className={page === key ? 'active' : ''} onClick={() => navigate(key as string)}>
          <Svg size={21} /><span>{label as string}</span>
        </button>;
      })}
      <button type="button" onClick={() => setMobileNav(true)}><Menu size={21} /><span>More</span></button>
    </nav>
    {notice && <div className="toast" role="status"><CircleHelp size={17} />{notice}<button type="button" aria-label="Dismiss notice" onClick={() => setNotice('')}><X size={16} /></button></div>}
  </div>;
}
export default function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [inApp, setInApp] = useState(() => location.pathname.startsWith('/app') || isShowcase());
  useEffect(() => {
    if (isShowcase()) {
      setUser(demoUser);
      setLoading(false);
    } else {
      api<{ user: User | null }>('/auth/me').then(result => setUser(result.user)).catch(() => {}).finally(() => setLoading(false));
    }
    const changed = () => setInApp(location.pathname.startsWith('/app') || isShowcase());
    addEventListener('popstate', changed); return () => removeEventListener('popstate', changed);
  }, []);
  const open = () => { history.pushState(null, '', '/app#overview'); setInApp(true); };
  const openPreview = () => { history.pushState(null, '', '/showcase#overview'); setUser(demoUser); setInApp(true); };
  const signOut = async () => { if (!isShowcase()) await api('/auth/logout', { method: 'POST' }); setUser(null); history.pushState(null, '', '/'); setInApp(false); };
  if (loading) return <div className="boot-screen"><span className="brand-mark"><Command size={25} /></span><Busy /></div>;
  if (!inApp) return <Landing open={open} openPreview={openPreview} />;
  if (!user) return <Login signedIn={setUser} />;
  return <Dashboard user={user} signOut={() => { void signOut(); }} />;
}
