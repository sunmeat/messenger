import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { onValue, orderByChild, push, query, ref, serverTimestamp, set } from 'firebase/database';
import { configured, db, join, joinSocial, loadMyAvatar } from './firebase';
import type { SocialProvider } from './firebase';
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
function GoogleLogo() {
  return <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.66-.34-3.92H24v7.43h11.01a9.41 9.41 0 0 1-4.08 6.18v5.14h6.61c3.87-3.56 6.07-8.8 6.07-14.83Z"/>
    <path fill="#34A853" d="M24 44c5.51 0 10.13-1.83 13.51-4.71l-6.61-5.14c-1.83 1.23-4.16 1.96-6.9 1.96-5.32 0-9.82-3.59-11.43-8.42H5.75v5.3A20 20 0 0 0 24 44Z"/>
    <path fill="#FBBC05" d="M12.57 27.69a12.02 12.02 0 0 1 0-7.38v-5.3H5.75a20.03 20.03 0 0 0 0 17.98l6.82-5.3Z"/>
    <path fill="#EA4335" d="M24 11.89c3 0 5.69 1.03 7.8 3.05l5.85-5.85C34.12 5.81 29.51 4 24 4A20 20 0 0 0 5.75 15.01l6.82 5.3c1.61-4.83 6.11-8.42 11.43-8.42Z"/>
  </svg>;
}
function GithubLogo() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.03-.7.08-.69.08-.69 1.13.08 1.73 1.16 1.73 1.16 1.01 1.73 2.65 1.23 3.29.94.1-.73.39-1.23.71-1.51-2.5-.28-5.13-1.25-5.13-5.56 0-1.23.44-2.23 1.16-3.02-.12-.29-.5-1.43.11-2.98 0 0 .95-.3 3.09 1.15a10.76 10.76 0 0 1 5.63 0c2.15-1.45 3.09-1.15 3.09-1.15.61 1.55.23 2.69.11 2.98.72.79 1.16 1.79 1.16 3.02 0 4.32-2.63 5.27-5.14 5.55.4.35.76 1.03.76 2.08v3.11c0 .3.21.65.78.54A11.25 11.25 0 0 0 12 .75Z"/>
  </svg>;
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
  if (/operation-not-allowed|admin-restricted-operation/i.test(msg)) return 'У Firebase Authentication потрібно увімкнути обраний спосіб входу (Google, GitHub або Anonymous).';
  if (/unauthorized-domain/i.test(msg)) return 'Цей домен не дозволено у Firebase Authentication. Додайте messenger61.vercel.app у Authorized domains.';
  if (/popup-blocked/i.test(msg)) return 'Браузер заблокував вікно авторизації. Дозволь спливні вікна для цього сайту.';
  if (/popup-closed-by-user|cancelled-popup-request/i.test(msg)) return 'Вхід скасовано. Спробуй ще раз.';
  if (/account-exists-with-different-credential/i.test(msg)) return 'Ця пошта вже пов’язана з іншим способом входу. Скористайся початковим способом авторизації.';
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
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);
  const nicknameEdited = useRef(false);
  const authPending = useRef(false);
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
    if (!file || photoBusy || busy || !!socialBusy) return;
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
    if (!configured || authPending.current || photoBusy || name.length < 2 || name.length > 32) return;
    authPending.current = true; setBusy(true); setError('');
    try { const next = await join(name, avatarChanged.current ? avatar : undefined); avatarChanged.current = false; save('messenger.nickname', name); setSession(next); }
    catch (e) { setError(explain(e)); }
    finally { authPending.current = false; setBusy(false); }
  }
  async function enterSocial(method: SocialProvider) {
    if (!configured || authPending.current || photoBusy) return;
    authPending.current = true; setSocialBusy(method); setError('');
    try {
      const next = await joinSocial(method, nicknameEdited.current ? nickname : undefined, avatarChanged.current ? avatar : undefined);
      setAvatar(next.avatar); setNickname(next.nickname);
      nicknameEdited.current = false; avatarChanged.current = false;
      save('messenger.nickname', next.nickname);
      setSession({ uid: next.uid, nickname: next.nickname });
    } catch (e) { setError(explain(e)); }
    finally { authPending.current = false; setSocialBusy(null); }
  }
  if (session) return <Chat session={session} initialAvatar={avatar} theme={theme} toggle={toggle} leave={() => setSession(null)}/>;
  return <main className="welcome">
    <button className="icon-button theme-floating" onClick={toggle} aria-label="Змінити тему"><Icon name={theme === 'dark' ? 'sun' : 'moon'}/></button>
    <section className="login-card">
      <div className="brand-mark"><img src="/favicon.svg?v=2" alt="" width="100%" height="100%" /></div>
      <span className="eyebrow">ОДНА ГРУПА · БЕЗ МЕЖ</span>
      <h1>Messenger<span>.</span></h1>
      <p className="intro">Спільний простір для розмов. Увійди через Google, GitHub або обери нікнейм.</p>
      <div className="social-signin-group">
        <button type="button" className="google-signin" disabled={!configured || busy || !!socialBusy || photoBusy} onClick={() => void enterSocial('google')}>
          <GoogleLogo/><span>{socialBusy === 'google' ? 'Вхід через Google…' : 'Увійти через Google'}</span>{socialBusy === 'google' && <span className="google-spinner" aria-hidden="true"/>}
        </button>
        <button type="button" className="google-signin github-signin" disabled={!configured || busy || !!socialBusy || photoBusy} onClick={() => void enterSocial('github')}>
          <GithubLogo/><span>{socialBusy === 'github' ? 'Вхід через GitHub…' : 'Увійти через GitHub'}</span>{socialBusy === 'github' && <span className="google-spinner" aria-hidden="true"/>}
        </button>
      </div>
      <div className="auth-divider"><span>або продовжити як гість</span></div>
      <form onSubmit={enter}>
        <label htmlFor="nickname">Твій нікнейм</label>
        <input id="nickname" autoComplete="nickname" placeholder="Наприклад, Alex" value={nickname} minLength={2} maxLength={32} onChange={e => { nicknameEdited.current = true; setNickname(e.target.value); }} disabled={busy || !!socialBusy} required/>
        <div className="avatar-picker">
          <Avatar name={nickname || 'Фото'} photo={avatar} className="avatar-large"/>
          <div className="avatar-picker-info">
            <strong>Твій аватар <span>· необов’язково</span></strong>
            <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden aria-label="Обрати фото для аватара" onChange={e => void choosePhoto(e.currentTarget.files?.[0])}/>
            <div className="avatar-picker-actions">
              <button type="button" className="avatar-action" disabled={busy || !!socialBusy || photoBusy} onClick={() => photoInput.current?.click()}>{photoBusy ? 'Обробка…' : avatar ? 'Змінити фото' : 'Обрати фото'}</button>
              {avatar && <button type="button" className="avatar-remove" disabled={busy || !!socialBusy || photoBusy} onClick={removePhoto}>Видалити</button>}
            </div>
            <small>Фото бачитимуть усі учасники чату.</small>
          </div>
        </div>
        {photoError && <p className="alert" role="alert">{photoError}</p>}
        <button className="primary" disabled={!configured || busy || !!socialBusy || photoBusy || nickname.trim().length < 2}>{busy ? 'Підключення…' : 'Увійти до чату'}<Icon name="send"/></button>
      </form>
      {!configured && <p className="alert" role="alert">Потрібно налаштувати VITE_FIREBASE_API_KEY у середовищі проєкту.</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      <p className="note">Гостям не потрібна пошта. При вході через Google або GitHub підтверджена адреса, якщо доступна, зберігається у приватному профілі, але не показується в чаті. Історія чату доступна всім учасникам.</p>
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
