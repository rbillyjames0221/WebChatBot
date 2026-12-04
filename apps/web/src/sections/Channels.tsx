
import { useEffect, useState, type FormEvent } from 'react';
import { Check, ClipboardCopy, Code2, Globe2, PlugZap, RefreshCw, Shield, Smartphone } from 'lucide-react';
import { api } from '../api';
import type { Bot, Connection, ViewProps } from '../types';
import { Button, Busy, Empty, ErrorBox, Heading, Panel, State } from '../ui';
import { useData } from '../useData';

type ProviderSettings = {
  provider: {
    ollama: boolean; openaiCompatible: boolean; embeddings: boolean; metaWebhooks: boolean;
    encryptConfigured: boolean; allowedFeedHosts: string[]; publicBaseUrl: string;
  };
};
function failure(error: unknown, notify: (s: string) => void) {
  notify(error instanceof Error ? error.message : 'Unable to complete this action.');
}
export function Channels({ bots, botId, revision, notify, refresh }: ViewProps) {
  const { data, error, loading, reload } = useData<{ connections: Connection[] }>('/connections', revision);
  const settings = useData<ProviderSettings>('/settings');
  const [channel, setChannel] = useState<'messenger'|'whatsapp'|'telegram'>('telegram');
  const [selectedBot, setSelectedBot] = useState(botId);
  const [name, setName] = useState(''); const [externalId, setExternalId] = useState('');
  const [token, setToken] = useState(''); const [saving, setSaving] = useState(false);
  useEffect(() => { if (!selectedBot && botId) setSelectedBot(botId); }, [selectedBot, botId]);
  const create = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try {
      await api('/connections', { method: 'POST', body: { botId: selectedBot, channel, name, externalId, token } });
      setName(''); setExternalId(''); setToken(''); reload(); refresh();
      notify('Channel credentials stored. Complete provider setup before receiving messages.');
    } catch (e) { failure(e, notify); } finally { setSaving(false); }
  };
  const toggle = async (connection: Connection) => {
    try {
      await api('/connections/' + connection.id, { method: 'PATCH', body: { enabled: !connection.enabled } });
      reload(); notify('Channel connection updated.');
    } catch (e) { failure(e, notify); }
  };
  const register = async (connection: Connection) => {
    try {
      await api('/connections/' + connection.id + '/register-telegram', { method: 'POST' });
      reload(); notify('Telegram webhook registered successfully.');
    } catch (e) { failure(e, notify); }
  };
  const help = {
    messenger: 'Facebook Page ID; provide a Page access token with the necessary approved messaging permissions.',
    whatsapp: 'WhatsApp Phone Number ID; provide an official Cloud API access token.',
    telegram: 'Your unique Telegram bot username or numeric ID; provide the token from BotFather.'
  };
  return <>
    <Heading title="Channel integrations" subtitle="Connect existing assistants to customers through the official provider APIs." />
    <div className="two-columns">
      <Panel className="editor-panel"><div className="panel-title"><div><h3>Add a connection</h3><p>Tokens are encrypted server-side and never displayed again.</p></div><PlugZap size={20} /></div>
        {!settings.data?.provider.encryptConfigured && <div className="warning-box">Set APP_ENCRYPTION_KEY on the server before adding channels.</div>}
        <form className="form-stack" onSubmit={create}>
          <label>Platform<select value={channel} onChange={e => setChannel(e.target.value as typeof channel)}>
            <option value="telegram">Telegram</option><option value="messenger">Facebook Messenger</option><option value="whatsapp">WhatsApp Business</option>
          </select></label>
          <label>Assistant<select required value={selectedBot} onChange={e => setSelectedBot(e.target.value)}>
            <option value="" disabled>Choose assistant</option>
            {bots.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
          <label>Connection name<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Official support" /></label>
          <label>Provider account ID<input required maxLength={120} value={externalId} onChange={e => setExternalId(e.target.value)}
            placeholder={channel === 'whatsapp' ? 'Phone number ID' : channel === 'messenger' ? 'Facebook Page ID' : '@my_support_bot'} />
            <small>{help[channel]}</small></label>
          <label>Provider access token<input required type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="Paste a provider-generated token" /></label>
          <Button tone="primary" type="submit" busy={saving} disabled={!selectedBot}><PlugZap size={16} /> Save connection</Button>
        </form>
      </Panel>
      <Panel className="help-panel"><Shield size={24} /><h3>Provider prerequisites</h3>
        <p>Meta channels require a configured App Secret, verify token, HTTPS webhook URL, subscribed Page or business number, and relevant permissions.</p>
        <div className="help-divider" /><strong>Meta webhook</strong>
        <code className="break-code">{settings.data?.provider.publicBaseUrl || location.origin}/webhooks/meta</code>
        <p>Telegram uses a per-connection secret. After adding it, click Register webhook. A publicly reachable HTTPS URL is required.</p>
        <p className="helper-text">The app does not send marketing broadcasts or bypass customer-service messaging windows.</p>
      </Panel>
    </div>
    <Panel><div className="panel-title"><div><h3>Connected accounts</h3><p>Each connection belongs to an assistant.</p></div><span className="count">{data?.connections.length || 0} connections</span></div>
      <ErrorBox message={error} />
      {loading && !data ? <Busy /> : data?.connections.length ? <div className="data-list">
        {data.connections.map(c => <div className="data-row" key={c.id}>
          <span className="row-icon"><PlugZap size={19} /></span><div className="data-row-main"><strong>{c.name}</strong>
            <small>{c.channel} · {c.bot_name} · {c.external_id}</small></div>
          <State value={c.enabled ? 'enabled' : 'disabled'} />
          {c.channel === 'telegram' && <Button tone="quiet" onClick={() => register(c)}><RefreshCw size={16} /> Register webhook</Button>}
          <Button onClick={() => toggle(c)}>{c.enabled ? 'Disable' : 'Enable'}</Button>
        </div>)}
      </div> : <Empty title="No external channels connected" description="Configure a provider account to begin handling conversations from messaging platforms." />}
    </Panel>
  </>;
}

export function WidgetBuilder({ botId, bots, notify, refresh }: ViewProps) {
  const bot = bots.find(b => b.id === botId);
  const [greeting, setGreeting] = useState(''); const [accent, setAccent] = useState('#cc5a41');
  const [domains, setDomains] = useState(''); const [saving, setSaving] = useState(false);
  const [previewMobile, setPreviewMobile] = useState(false); const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!bot) return;
    setGreeting(bot.greeting); setAccent(bot.accent); setDomains(bot.allowed_origins.join('\n'));
  }, [bot?.id, bot?.greeting, bot?.accent, bot?.allowed_origins.join(',')]);
  if (!bot) return <Empty title="Create an assistant first" description="You need an assistant before configuring an embeddable widget." />;
  const snippet = '<script src="' + location.origin + '/widget.js" data-bot-id="' + bot.id + '" defer></script>';
  const save = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try {
      await api('/bots/' + bot.id, { method: 'PATCH', body: {
        greeting, accent, allowed_origins: domains.split('\n').map(d => d.trim()).filter(Boolean)
      } });
      refresh(); notify('Widget configuration saved. Preview updates on the next reload.');
    } catch (e) { failure(e, notify); } finally { setSaving(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(snippet); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { notify('Clipboard unavailable. Select and copy the embed snippet manually.'); }
  };
  return <>
    <Heading title="Widget builder" subtitle="Customize your assistant's web chat and embed it on any approved website." />
    <div className="builder-grid">
      <div className="builder-left">
        <Panel className="editor-panel"><div className="panel-title"><div><h3>Appearance & behavior</h3><p>Settings for {bot.name}.</p></div></div>
          <form onSubmit={save} className="form-stack">
            <label>Welcome message<textarea rows={3} maxLength={350} value={greeting} onChange={e => setGreeting(e.target.value)} /></label>
            <label>Accent color <span className="color-input"><input type="color" value={accent} onChange={e => setAccent(e.target.value)} /><input type="text" value={accent} maxLength={7} pattern="#[A-Fa-f0-9]{6}" onChange={e => setAccent(e.target.value)} /></span></label>
            <label>Allowed website origins (one per line)<textarea rows={3} placeholder={'https://example.com\nhttps://support.example.com'} value={domains} onChange={e => setDomains(e.target.value)} /></label>
            <p className="helper-text">Allowed origins restrict the standard loader's embed display. Public API abuse prevention is enforced separately using rate limits.</p>
            <Button tone="primary" busy={saving} type="submit"><Check size={16} /> Save widget settings</Button>
          </form>
        </Panel>
        <Panel className="editor-panel"><div className="panel-title"><div><h3>Installation</h3><p>Paste this tag before the closing body element of your website.</p></div></div>
          <pre className="code-snippet"><code>{snippet}</code></pre>
          <Button onClick={copy}>{copied ? <Check size={16} /> : <ClipboardCopy size={16} />}{copied ? 'Copied' : 'Copy embed code'}</Button>
          <p className="helper-text">Use the published HTTPS API hostname in production. Never embed private service credentials in your site.</p>
        </Panel>
      </div>
      <Panel className="widget-preview-panel">
        <div className="panel-title"><div><h3>Live widget preview</h3><p>Try a real conversation against the selected assistant.</p></div>
          <div className="preview-toggle" role="group" aria-label="Preview width">
            <button className={!previewMobile ? 'active' : ''} type="button" onClick={() => setPreviewMobile(false)} aria-label="Desktop preview"><Globe2 size={18} /></button>
            <button className={previewMobile ? 'active' : ''} type="button" onClick={() => setPreviewMobile(true)} aria-label="Mobile preview"><Smartphone size={18} /></button>
          </div>
        </div>
        <div className={'preview-stage ' + (previewMobile ? 'preview-stage-mobile' : '')}>
          <iframe key={botId + ':' + previewMobile} title={'Chat widget preview for ' + bot.name}
            src={'/widget.html?bot=' + encodeURIComponent(bot.id) + '&preview=1' + (location.pathname.startsWith('/showcase') ? '&mock=1' : '')} />
        </div>
      </Panel>
    </div>
  </>;
}
