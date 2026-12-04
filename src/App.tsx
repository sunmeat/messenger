import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { onValue, orderByChild, push, query, ref, serverTimestamp, set } from 'firebase/database';
import { configured, db, join, loadMyAvatar } from './firebase';
import { encodeAvatar, isAvatar } from './avatar';

type Session = { uid: string; nickname: string };
type Message = { id: string; uid: string; nickname: string; text: string; createdAt: number };
type Receipts = Record<string, Record<string, boolean>>;
type IconName = 'send' | 'moon' | 'sun' | 'exit' | 'check' | 'double' | 'down' | 'chat';
const paths: Record<IconName, ReactNode> = {
  send: <><path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/></>,
  moon: <path d="M20 15.4A9 9 0 0 1 8.6 4 9 9 0 1 0 20 15.4Z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>,
  exit: <><path d="M10 17l5-5-5-5m5 5H3"/><path d="M13 3h7v18h-7"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  double: <><path d="m2 12 4 4L16 6"/><path d="m12 15 2 2L23 7"/></>,
  down: <path d="m5 9 7 7 7-7"/>,
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l2-4a8.5 8.5 0 1 1 15-4.5Z"/>
};
function Icon({ name }: {name: IconName}) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
function Avatar({ name, photo, className = '' }: {name: string; photo?: string | null; className?: string}) {
  const initials = Array.from(name.trim()).slice(0, 2).join('').toLocaleUpperCase('uk-UA') || '?';
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photo]);
  return <span className={'avatar ' + className} title={name}>
    {isAvatar(photo) && !failed ? <img src={photo} alt="" onError={() => setFailed(true)}/> : <span aria-hidden="true">{initials}</span>}
  </span>;
}
function stored(key: string) { try { return localStorage.getItem(key) || ''; } catch { return ''; } }
function save(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } }
function explain(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  if (/operation-not-allowed|admin-restricted-operation/i.test(msg)) return 'У Firebase Authentication потрібно увімкнути Anonymous.';
  if (/permission.denied/i.test(msg)) return 'Firebase відхилив доступ. Перевірте опубліковані правила Realtime Database.';
  if (/invalid-api-key|api-key-not-valid/i.test(msg)) return 'Перевірте VITE_FIREBASE_API_KEY.';
  if (/network|offline/i.test(msg)) return 'Немає з’єднання. Спробуйте ще раз.';
  return 'Не вдалося виконати дію. ' + msg;
}
const dayFormat = new Intl.DateTimeFormat('uk-UA', { day:'numeric', month:'long', year:'numeric' });
const timeFormat = new Intl.DateTimeFormat('uk-UA', { hour:'2-digit', minute:'2-digit' });
const dayKey = (time: number) => new Date(time).toDateString();

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [nickname, setNickname] = useState(() => stored('messenger.nickname'));
  const [busy, setBusy] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const avatarChanged = useRef(false);
  const photoInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    void loadMyAvatar().then(value => {
      if (active && !avatarChanged.current) setAvatar(value);
    }).catch(() => { /* Older rules may not yet allow avatars. */ });
    return () => { active = false; };
  }, [session]);
  async function choosePhoto(file?: File) {
    if (!file || photoBusy || busy) return;
    avatarChanged.current = true;
    setPhotoBusy(true); setPhotoError('');
    try { setAvatar(await encodeAvatar(file)); }
    catch (e) { setPhotoError(e instanceof Error ? e.message : 'Не вдалося обробити фото.'); }
    finally { setPhotoBusy(false); if (photoInput.current) photoInput.current.value = ''; }
  }
  function removePhoto() {
    avatarChanged.current = true; setAvatar(null); setPhotoError('');
    if (photoInput.current) photoInput.current.value = '';
  }
  const [error, setError] = useState('');
  const [theme, setTheme] = useState(() => stored('messenger.theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  useEffect(() => { document.documentElement.dataset.theme = theme; save('messenger.theme', theme); }, [theme]);
  const toggle = () => setTheme(t => t === 'dark' ? 'light' : 'dark');
  async function enter(event: FormEvent) {
    event.preventDefault();
    const name = nickname.trim();
    if (!configured || busy || photoBusy || name.length < 2 || name.length > 32) return;
    setBusy(true); setError('');
    try { const next = await join(name, avatarChanged.current ? avatar : undefined); avatarChanged.current = false; save('messenger.nickname', name); setSession(next); }
    catch (e) { setError(explain(e)); }
    finally { setBusy(false); }
  }
  if (session) return <Chat session={session} initialAvatar={avatar} theme={theme} toggle={toggle} leave={() => setSession(null)}/>;
  return <main className="welcome">
    <button className="icon-button theme-floating" onClick={toggle} aria-label="Змінити тему"><Icon name={theme === 'dark' ? 'sun' : 'moon'}/></button>
    <section className="login-card">
      <div className="brand-mark"><img src="/favicon.svg?v=2" alt="" width="100%" height="100%" /></div>
      <span className="eyebrow">ОДНА ГРУПА · БЕЗ МЕЖ</span>
      <h1>Messenger<span>.</span></h1>
      <p className="intro">Спільний простір для розмов. Обери нікнейм і приєднуйся до чату.</p>
      <form onSubmit={enter}>
        <label htmlFor="nickname">Твій нікнейм</label>
        <input id="nickname" autoComplete="nickname" placeholder="Наприклад, Alex" value={nickname} minLength={2} maxLength={32} onChange={e => setNickname(e.target.value)} required/>
        <div className="avatar-picker">
          <Avatar name={nickname || 'Фото'} photo={avatar} className="avatar-large"/>
          <div className="avatar-picker-info">
            <strong>Твій аватар <span>· необов’язково</span></strong>
            <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden aria-label="Обрати фото для аватара" onChange={e => void choosePhoto(e.currentTarget.files?.[0])}/>
            <div className="avatar-picker-actions">
              <button type="button" className="avatar-action" disabled={busy || photoBusy} onClick={() => photoInput.current?.click()}>{photoBusy ? 'Обробка…' : avatar ? 'Змінити фото' : 'Обрати фото'}</button>
              {avatar && <button type="button" className="avatar-remove" disabled={busy || photoBusy} onClick={removePhoto}>Видалити</button>}
            </div>
            <small>Фото бачитимуть усі учасники чату.</small>
          </div>
        </div>
        {photoError && <p className="alert" role="alert">{photoError}</p>}
        <button className="primary" disabled={!configured || busy || photoBusy || nickname.trim().length < 2}>{busy ? 'Підключення…' : 'Увійти до чату'}<Icon name="send"/></button>
      </form>
      {!configured && <p className="alert" role="alert">Потрібно налаштувати VITE_FIREBASE_API_KEY у середовищі проєкту.</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      <p className="note">Без пароля та електронної пошти. Історія спільного чату доступна всім учасникам.</p>
    </section>
    <footer>MESSENGER <span> / </span> REALTIME CHAT</footer>
  </main>;
}

function Chat({session, initialAvatar, theme, toggle, leave}: {session: Session; initialAvatar: string | null; theme: string; toggle: () => void; leave: () => void}) {
  const [avatars, setAvatars] = useState<Record<string, string>>(() => initialAvatar ? {[session.uid]: initialAvatar} : {});
  const [messages, setMessages] = useState<Message[]>([]);
  const [receipts, setReceipts] = useState<Receipts>({});
  const [connected, setConnected] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [receiptError, setReceiptError] = useState('');
  const [sendError, setSendError] = useState('');
  const [active, setActive] = useState(!document.hidden && document.hasFocus());
  const [atBottom, setAtBottom] = useState(true);
  const list = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const inFlight = useRef(new Set<string>());
  const sending = useRef(false);

  useEffect(() => {
    const stopMessages = onValue(query(ref(db, 'messages'), orderByChild('createdAt')), snap => {
      const items: Message[] = [];
      snap.forEach(child => { const value = child.val(); if (typeof value?.text === 'string' && typeof value?.createdAt === 'number' && child.key) items.push({ ...value, id: child.key }); });
      setMessages(items); setLoaded(true); setLoadError('');
    }, e => { setLoadError(explain(e)); setLoaded(true); });
    const stopReceipts = onValue(ref(db, 'receipts'), snap => { setReceipts(snap.val() || {}); setReceiptError(''); }, e => setReceiptError(explain(e)));
    const stopAvatars = onValue(ref(db, 'avatars'), snap => {
      const next: Record<string, string> = Object.create(null);
      snap.forEach(child => { const value: unknown = child.val(); if (child.key && isAvatar(value)) next[child.key] = value; });
      setAvatars(next);
    }, e => console.warn('Аватари недоступні:', e));
    const stopConnection = onValue(ref(db, '.info/connected'), snap => setConnected(snap.val() === true));
    const activity = () => setActive(!document.hidden && document.hasFocus());
    window.addEventListener('focus', activity); window.addEventListener('blur', activity);
    document.addEventListener('visibilitychange', activity);
    return () => { stopMessages(); stopReceipts(); stopAvatars(); stopConnection(); window.removeEventListener('focus', activity); window.removeEventListener('blur', activity); document.removeEventListener('visibilitychange', activity); };
  }, []);

  useLayoutEffect(() => {
    if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, loaded]);

  useEffect(() => {
    if (!active || !connected || !list.current || receiptError) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.unread;
        if (!entry.isIntersecting || !id || document.hidden || !document.hasFocus() || inFlight.current.has(id)) continue;
        inFlight.current.add(id);
        void set(ref(db, 'receipts/' + id + '/' + session.uid), true)
          .catch(e => setReceiptError(explain(e))).finally(() => inFlight.current.delete(id));
      }
    }, { root: list.current, threshold: 0 });
    list.current.querySelectorAll('[data-unread]').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [messages, receipts, connected, active, receiptError, session.uid]);

  useLayoutEffect(() => {
    const el = composer.current;
    if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 140) + 'px'; }
  }, [draft]);
  function onScroll() {
    const el = list.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAtBottom(stick.current);
  }
  function scrollDown() { stick.current = true; setAtBottom(true); list.current?.scrollTo({top:list.current.scrollHeight, behavior:'smooth'}); }
  async function send(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || text.length > 4000 || !connected || sending.current || !loaded || loadError) return;
    sending.current = true;
    const target = push(ref(db, 'messages'));
    setPending(target.key); setSendError(''); setDraft(''); stick.current = true;
    try {
      await set(target, { uid: session.uid, nickname: session.nickname, text, createdAt: serverTimestamp() });
    } catch (e) { setSendError(explain(e)); setDraft(current => current ? text + '\n' + current : text); }
    finally { sending.current = false; setPending(null); }
  }
  function keyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); void send(); }
  }
  const unreadCount = messages.filter(m => m.uid !== session.uid && !receipts[m.id]?.[session.uid]).length;
  return <main className="chat-shell">
    <header className="chat-header">
      <div className="header-brand"><div className="small-mark"><img src="/favicon.svg?v=2" alt="" width="100%" height="100%" /></div><div><span className="header-kicker">MESSENGER / 01</span><h1>Загальний чат</h1><div className="connection"><i className={connected ? 'online' : ''}/>{connected ? 'Підключено' : 'З’єднання відновлюється…'}</div></div></div>
      <div className="header-actions"><Avatar name={session.nickname} photo={avatars[session.uid]} className="avatar-header"/><span className="me" title={session.nickname}><span>Ви</span> {session.nickname}</span><button className="icon-button" onClick={toggle} title="Змінити тему" aria-label="Змінити тему"><Icon name={theme === 'dark' ? 'sun' : 'moon'}/></button><button className="icon-button" onClick={leave} title="Змінити нікнейм або аватар" aria-label="Вийти з чату"><Icon name="exit"/></button></div>
    </header>
    <div className="chat-subheader"><span>Одна група для всіх</span><span>{messages.length} повідомлень{unreadCount > 0 ? ' · ' + unreadCount + ' непрочитаних' : ''}</span></div>
    <section className="conversation">
      <div className="message-list" ref={list} onScroll={onScroll} aria-label="Історія повідомлень" role="log" aria-live="polite">
        <div className="message-inner">
        {!loaded && <div className="empty"><div className="spinner"/><h2>Завантажуємо історію</h2><p>Підключення до спільного чату.</p></div>}
        {loaded && !loadError && messages.length === 0 && <div className="empty"><div className="empty-icon"><Icon name="chat"/></div><h2>Почнімо розмову!</h2><p>Тут з’являться повідомлення всіх учасників. Напиши першим.</p></div>}
        {messages.map((m, i) => {
          const own = m.uid === session.uid;
          const read = own ? Object.keys(receipts[m.id] || {}).some(uid => uid !== m.uid && receipts[m.id][uid]) : !!receipts[m.id]?.[session.uid];
          const newDay = i === 0 || dayKey(messages[i - 1].createdAt) !== dayKey(m.createdAt);
          const status = pending === m.id ? 'Надсилається' : read ? 'Прочитано' : own ? 'Надіслано · ще не прочитано' : 'Непрочитано';
          return <div key={m.id}>
            {newDay && <div className="date"><span>{dayFormat.format(m.createdAt)}</span></div>}
            <article className={'message-row ' + (own ? 'own' : '')} data-unread={!own && !read ? m.id : undefined}>
              <Avatar name={m.nickname} photo={avatars[m.uid]} className="avatar-message"/>
              <div className="bubble"><div className="sender">{own ? 'Ви' : m.nickname}</div><div className="message-text">{m.text}</div>
                <div className="metadata"><time dateTime={new Date(m.createdAt).toISOString()}>{timeFormat.format(m.createdAt)}</time><span className={'status ' + (read ? 'read' : '')} title={status} aria-label={status}>{own ? pending === m.id ? '…' : <Icon name={read ? 'double' : 'check'}/> : !read ? <i className="unread-dot"/> : <span className="sr-only">Прочитано</span>}</span></div>
              </div>
            </article>
          </div>;
        })}
        </div>
      </div>
      {!atBottom && <button className="jump" onClick={scrollDown} aria-label="До останніх повідомлень">{unreadCount > 0 && <span>{unreadCount}</span>}<Icon name="down"/></button>}
    </section>
    <div className="composer-area">
      {(loadError || receiptError || sendError) && <div className="alert" role="alert">{loadError || receiptError || sendError}</div>}
      <form className="composer" onSubmit={send}>
        <textarea ref={composer} aria-label="Нове повідомлення" placeholder="Написати повідомлення…" rows={1} maxLength={4000} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={keyDown}/>
        <button type="submit" className="send" aria-label="Надіслати" title={connected ? 'Надіслати' : 'Очікуємо підключення'} disabled={!draft.trim() || !connected || !!pending || !loaded || !!loadError}><Icon name="send"/></button>
      </form>
      <div className="composer-caption"><span>Enter — надіслати · Shift+Enter — новий рядок</span><span>{draft.length}/4000</span></div>
    </div>
  </main>;
}
