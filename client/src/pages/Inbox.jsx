import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FiArrowLeft, FiHome, FiMessageCircle, FiMoreVertical, FiSearch, FiSend, FiTrash2, FiUser, FiX } from 'react-icons/fi';
import { authenticatedFetch } from '../utils/authenticatedFetch';
import { resolveApiUrl } from '../utils/apiBaseUrl';
import BookingRequestDetails from '../components/BookingRequestDetails';

const idOf = (value) => typeof value === 'object' ? value?._id : value;
const otherParticipant = (conversation, userId) => conversation?.participants?.find((p) => idOf(p) !== userId);
const contextTitle = (conversation) => conversation?.goodsOrderTitle || conversation?.serviceContext?.name ||
  conversation?.serviceContext?.title || conversation?.referenceDetails?.providerName || '';
const timestamp = (date) => {
  if (!date) return '';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  const now = new Date();
  return parsed.toDateString() === now.toDateString()
    ? parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : parsed.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

function Avatar({ person, size = 'h-11 w-11' }) {
  const raw = typeof person?.avatar === 'string' ? person.avatar : person?.avatar?.url;
  const src = raw && !/^(null|undefined)$/i.test(raw) ? resolveApiUrl(raw) : '';
  const [failed, setFailed] = useState('');
  return <span className={'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 text-gray-500 dark:bg-gray-800 ' + size}>
    {src && failed !== src ? <img src={src} alt="" onError={() => setFailed(src)} className="h-full w-full object-cover" /> : <FiUser aria-hidden="true" size={20} />}
  </span>;
}

export default function Inbox() {
  const { currentUser } = useSelector((state) => state.user);
  const userId = currentUser?._id;
  const { id: conversationId } = useParams();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [chatError, setChatError] = useState('');
  const [actionError, setActionError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const activeId = useRef(conversationId);
  activeId.current = conversationId;
  const localMessages = useRef({});
  const messageVersion = useRef(0);
  const listRequest = useRef(0);
  const chatRequest = useRef(0);
  const scrollArea = useRef(null);
  const nearBottom = useRef(true);
  const selected = conversations.find((c) => c._id === conversationId);
  const person = otherParticipant(selected, userId);
  const draft = drafts[conversationId] || '';

  const loadConversations = useCallback(async (initial = false) => {
    if (!userId) return;
    const request = ++listRequest.current;
    if (initial) setLoading(true);
    try {
      const res = await authenticatedFetch('/api/messages/conversations');
      if (!res.ok) throw new Error('Unable to load conversations.');
      const data = await res.json();
      if (request !== listRequest.current) return;
      setConversations(Array.isArray(data) ? data : []);
      setListError('');
    } catch {
      if (request === listRequest.current) setListError('Unable to refresh conversations. Please try again.');
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [userId]);

  const loadMessages = useCallback(async (id, initial = false) => {
    if (!id || !userId) return;
    const request = ++chatRequest.current;
    const version = messageVersion.current;
    if (initial) setMessagesLoading(true);
    try {
      const res = await authenticatedFetch('/api/messages/' + id);
      if (!res.ok) throw new Error('Unable to load messages.');
      const data = await res.json();
      if (activeId.current !== id || request !== chatRequest.current || version !== messageVersion.current) return;
      setMessages([...(Array.isArray(data) ? data : []), ...(localMessages.current[id] || [])]);
      setChatError('');
      setConversations((prev) => prev.map((c) => c._id === id ? { ...c, unreadCount: { ...c.unreadCount, [userId]: 0 } } : c));
    } catch {
      if (activeId.current === id && request === chatRequest.current) setChatError('Unable to load messages. Please try again.');
    } finally {
      if (activeId.current === id && request === chatRequest.current) setMessagesLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    loadConversations(true);
    const refresh = () => { if (!document.hidden) loadConversations(); };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); ++listRequest.current; };
  }, [userId, loadConversations]);

  useEffect(() => {
    setMessages([]);
    setChatError('');
    setActionError('');
    setMenuOpen(false);
    nearBottom.current = true;
    if (!conversationId || !userId) { setMessagesLoading(false); return; }
    loadMessages(conversationId, true);
    const refresh = () => { if (!document.hidden) loadMessages(conversationId); };
    const timer = window.setInterval(refresh, 8000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); ++chatRequest.current; };
  }, [conversationId, userId, loadMessages]);

  useEffect(() => {
    if (nearBottom.current && scrollArea.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
  }, [messages]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return conversations.filter((c) => !term || [otherParticipant(c, userId)?.username, c.lastMessage, contextTitle(c)]
      .some((value) => String(value || '').toLowerCase().includes(term)));
  }, [conversations, search, userId]);

  const send = async (text, retryId) => {
    const id = conversationId;
    const receiverId = idOf(person);
    if (!id || !receiverId || !text.trim()) return;
    const tempId = retryId || 'local_' + Date.now() + '_' + Math.random().toString(36).slice(2);
    const local = { _id: tempId, sender: userId, content: text, createdAt: new Date().toISOString(), delivery: 'Sending' };
    const updateLocal = (replacement) => {
      const previous = localMessages.current[id] || [];
      localMessages.current[id] = [...previous.filter((m) => m._id !== tempId), ...(replacement ? [replacement] : [])];
    };
    ++messageVersion.current;
    updateLocal(local);
    if (!retryId) setDrafts((prev) => ({ ...prev, [id]: '' }));
    nearBottom.current = true;
    if (activeId.current === id) setMessages((prev) => [...prev.filter((m) => m._id !== tempId), local]);
    try {
      const res = await authenticatedFetch('/api/messages/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiverId, content: text, conversationId: id }),
      });
      if (!res.ok) throw new Error('Send failed');
      const saved = await res.json();
      ++messageVersion.current;
      updateLocal(null);
      if (activeId.current === id) setMessages((prev) => [...prev.filter((m) => m._id !== tempId && m._id !== saved._id), saved]);
      loadConversations();
    } catch {
      ++messageVersion.current;
      const failed = { ...local, delivery: 'Failed' };
      updateLocal(failed);
      if (activeId.current === id) setMessages((prev) => prev.map((m) => m._id === tempId ? failed : m));
    }
  };

  const deleteConversation = async () => {
    if (!conversationId || !window.confirm('Delete this conversation?')) return;
    const id = conversationId;
    setMenuOpen(false);
    setActionError('');
    try {
      const res = await authenticatedFetch('/api/messages/' + id, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setConversations((prev) => prev.filter((c) => c._id !== id));
      delete localMessages.current[id];
      setDrafts((prev) => { const next = { ...prev }; delete next[id]; return next; });
      navigate('/messages');
    } catch { setActionError('Could not delete the conversation. Please try again.'); }
  };

  if (!currentUser) return <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-5 text-center">
    <h1 className="text-xl font-semibold">Log in to view messages</h1>
    <Link to="/sign-in" className="rounded-full bg-rose-500 px-6 py-3 font-semibold text-white">Log in</Link>
  </div>;

  return <div className="app-safe-top mx-auto flex h-[100dvh] max-w-[1400px] overflow-hidden bg-white dark:bg-gray-900 md:my-4 md:h-[calc(100vh-32px)] md:rounded-2xl md:border md:border-gray-200 dark:md:border-gray-800">
    <aside className={(conversationId ? 'hidden md:flex' : 'flex') + ' min-h-0 w-full shrink-0 flex-col border-gray-200 dark:border-gray-800 md:w-[340px] md:border-r lg:w-[380px]'}>
      <div className="px-4 pb-3 pt-4 sm:px-5">
        <div className="mb-4 flex items-center gap-3">
          <button type="button" onClick={() => navigate('/')} aria-label="Go home" title="Home" className="grid h-10 w-10 place-items-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"><FiHome /></button>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">Messages</h1>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-gray-100 px-4 dark:bg-gray-800">
          <FiSearch className="shrink-0 text-gray-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search conversations" placeholder="Search names or messages" className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none dark:text-white" />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><FiX /></button>}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {listError && <div role="alert" className="m-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{listError} <button onClick={() => loadConversations(true)} className="font-semibold underline">Retry</button></div>}
        {loading ? <p className="p-6 text-sm text-gray-500">Loading conversations…</p> : filtered.length ? filtered.map((c) => {
          const p = otherParticipant(c, userId);
          const unread = Number(c.unreadCount?.[userId] || 0);
          return <button type="button" key={c._id} onClick={() => navigate('/messages/' + c._id)}
            aria-current={conversationId === c._id ? 'page' : undefined}
            className={'flex w-full items-center gap-3 px-4 py-3 text-left sm:px-5 ' + (conversationId === c._id ? 'bg-rose-50 dark:bg-rose-950/30' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50')}>
            <Avatar person={p} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-gray-900 dark:text-white">{p?.username || 'Conversation'}</span>
                <span className="shrink-0 text-xs text-gray-500">{timestamp(c.updatedAt)}</span>
              </span>
              {contextTitle(c) && <span className="block truncate text-xs font-medium text-rose-600 dark:text-rose-400">{contextTitle(c)}</span>}
              <span className="mt-0.5 flex items-center gap-2">
                <span className={'flex-1 truncate text-sm ' + (unread ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400')}>
                  {idOf(c.lastMessageSender) === userId ? 'You: ' : ''}{c.lastMessage || 'Start a conversation'}
                </span>
                {unread > 0 && <span aria-label={unread + ' unread messages'} className="rounded-full bg-rose-500 px-2 py-0.5 text-xs font-semibold text-white">{unread > 99 ? '99+' : unread}</span>}
              </span>
            </span>
          </button>;
        }) : <div className="p-8 text-center text-sm text-gray-500">
          <FiMessageCircle className="mx-auto mb-3 h-7 w-7" />
          <p className="font-semibold">{search ? 'No matching conversations' : 'No messages yet'}</p>
          <p className="mt-1">{search ? 'Try another name or message.' : 'Contact a host or provider from a listing.'}</p>
          {!search && <Link to="/search" className="mt-4 inline-block font-semibold text-rose-600">Explore listings</Link>}
        </div>}
      </div>
    </aside>
    <section className={(conversationId ? 'flex' : 'hidden md:flex') + ' min-h-0 min-w-0 flex-1 flex-col'}>
      {!conversationId ? <div className="flex flex-1 flex-col items-center justify-center bg-gray-50 p-8 text-center dark:bg-gray-800/30">
        <FiMessageCircle className="mb-4 h-9 w-9 text-rose-500" />
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Select a conversation</h2>
        <p className="mt-1 text-sm text-gray-500">Choose a message to open the chat.</p>
      </div> : <>
        <header className="relative flex items-center gap-3 border-b border-gray-100 px-3 py-3 dark:border-gray-800 sm:px-5">
          <button type="button" onClick={() => navigate('/messages')} aria-label="Back to conversations" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 md:hidden"><FiArrowLeft /></button>
          <button type="button" onClick={() => navigate('/')} aria-label="Go home" title="Home" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"><FiHome /></button>
          <Avatar person={person} size="h-10 w-10" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-semibold text-gray-900 dark:text-white">{person?.username || (loading ? 'Loading conversation…' : 'Conversation')}</h2>
            {contextTitle(selected) && <p className="truncate text-xs text-gray-500">About {contextTitle(selected)}</p>}
          </div>
          <button type="button" aria-label="Conversation actions" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"><FiMoreVertical /></button>
          {menuOpen && <div className="absolute right-3 top-14 z-20 rounded-xl border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
            <button type="button" onClick={deleteConversation} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><FiTrash2 /> Delete conversation</button>
            <button type="button" onClick={() => setMenuOpen(false)} className="block w-full px-3 py-2 text-left text-sm text-gray-500">Close</button>
          </div>}
        </header>
        {contextTitle(selected) && <div className="flex items-center gap-3 bg-gray-50 px-4 py-2 text-sm dark:bg-gray-800/50">
          <span className="text-gray-500">{selected?.isReference ? 'Reference' : selected?.goodsOrderTitle ? 'Item request' : 'Service'}</span>
          <span className="truncate font-medium text-gray-800 dark:text-gray-200">{contextTitle(selected)}</span>
        </div>}
        {actionError && <p role="alert" className="px-4 py-2 text-sm text-red-600">{actionError}</p>}
        <div ref={scrollArea} onScroll={(e) => { const el = e.currentTarget; nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100; }}
          className="min-h-0 flex-1 overflow-y-auto bg-gray-50/70 px-3 py-4 dark:bg-gray-800/20 sm:px-6">
          {!selected && !loading && <div role="status" className="mb-4 rounded-xl bg-white p-4 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            {listError || 'Conversation details are unavailable.'}
            <button type="button" onClick={() => loadConversations(true)} className="ml-2 font-semibold text-rose-600 underline">Retry</button>
          </div>}
          {chatError && <div role="alert" className="mb-3 text-sm text-red-600">{chatError} <button onClick={() => loadMessages(conversationId, true)} className="font-semibold underline">Retry</button></div>}
          {messagesLoading && !messages.length ? <p className="text-sm text-gray-500">Loading messages…</p> : !messages.length ?
            <p className="py-8 text-center text-sm text-gray-500">Start the conversation below.</p> : messages.map((m) => {
              const own = idOf(m.sender) === userId;
              return <div key={m._id} className={'mb-3 flex ' + (own ? 'justify-end' : 'justify-start')}>
                <div className={'max-w-[85%] sm:max-w-[70%] ' + (own ? 'text-right' : 'text-left')}>
                  <div className={'whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-left text-sm leading-relaxed ' +
                    (own ? 'rounded-tr-sm bg-rose-500 text-white' : 'rounded-tl-sm bg-white text-gray-900 dark:bg-gray-800 dark:text-white')}>{m.content}</div>
                  {typeof m.content === 'string' && /booking request|appointment request|trip request/i.test(m.content) &&
                    <BookingRequestDetails message={m.content} title="Request details" compact />}
                  <div className="mt-1 flex items-center justify-end gap-2 text-xs text-gray-500">
                    <span>{timestamp(m.createdAt)}</span>
                    {own && <span>{m.delivery || (m.isRead ? 'Read' : 'Sent')}</span>}
                    {m.delivery === 'Failed' && <button type="button" onClick={() => send(m.content, m._id)} className="font-semibold text-rose-600 underline">Retry</button>}
                  </div>
                </div>
              </div>;
            })}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(draft.trim()); }} className="safe-area-bottom flex items-end gap-2 border-t border-gray-100 px-3 py-3 dark:border-gray-800 sm:px-5">
          <textarea rows={1} value={draft} onChange={(e) => setDrafts((prev) => ({ ...prev, [conversationId]: e.target.value }))}
            aria-label="Message" placeholder="Write a message" className="max-h-32 min-h-11 min-w-0 flex-1 resize-y rounded-2xl bg-gray-100 px-4 py-2.5 text-base outline-none focus:ring-2 focus:ring-rose-500/40 dark:bg-gray-800 dark:text-white" />
          <button type="submit" disabled={!draft.trim() || !person} aria-label="Send message" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-rose-500 text-white disabled:opacity-40"><FiSend /></button>
        </form>
      </>}
    </section>
  </div>;
}
