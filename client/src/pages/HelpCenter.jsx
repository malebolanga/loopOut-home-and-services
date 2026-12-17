import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CarFront,
  ChevronDown,
  CircleHelp,
  CreditCard,
  LifeBuoy,
  MapPin,
  MessageSquareText,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
  X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const FAQS = [
  { category: 'Bookings', q: 'Where can I find my bookings?', a: 'Open My Bookings or Trips from your profile to review booking information and status. Check Notifications for updates.', path: '/my-bookings' },
  { category: 'Bookings', q: 'How do I contact a service provider or host?', a: 'Open the listing and use its available contact or booking options. You can also check Messages for conversations already started.', path: '/messages' },
  { category: 'Bookings', q: 'How do I cancel or change a booking?', a: 'Open the booking and review its cancellation terms. Contact the host or provider through the available messaging or contact option to agree on changes.' },
  { category: 'Stays & payments', q: 'How do stay requests and confirmations work?', a: 'Send a booking request with your dates and guest details. Watch the booking status for the host’s response; a request is not confirmed until the host accepts it.' },
  { category: 'Stays & payments', q: 'How are payments handled?', a: 'Payment arrangements can differ by listing. For direct bookings with hosts and service providers, agree on the amount, method, and due date together. LoopOut does not automatically hold or refund direct payments.' },
  { category: 'Stays & payments', q: 'How do I avoid payment misunderstandings?', a: 'Confirm the total price, what is included, and when payment is due before a stay or service begins. Keep your LoopOut messages and proof of payment.' },
  { category: 'Services & listings', q: 'What can I find or list on LoopOut?', a: 'Explore places to stay, local helpers and services, car wash, roadside help, shuttles, delivery help, food, events, and items for sale. Available options depend on the category.' },
  { category: 'Services & listings', q: 'How do I offer a service on LoopOut?', a: 'Choose the relevant provider registration or listing flow, add your service details and location, then complete any required verification. Manage your profile from your account.' },
  { category: 'Services & listings', q: 'How do I manage a listing?', a: 'Open your profile and choose Manage listings to review and update the listings you created.' },
  { category: 'Taxi & shuttles', q: 'How do taxi requests work?', a: 'Enter your pickup and destination to see an estimated fare. A nearby driver must accept the request, and you review the driver’s final fare before the ride begins.' },
  { category: 'Taxi & shuttles', q: 'Where can I check shuttle departure details?', a: 'Open your trip or booking to review the route, departure date, time, and boarding information shared by the driver.' },
  { category: 'Safety & account', q: 'How do I keep my account safe?', a: 'Use a strong password, keep your contact details current, and be cautious with requests for money or sensitive information. Report suspicious listings or messages through the app.' },
  { category: 'Safety & account', q: 'What should I do if there is a safety concern?', a: 'Use the safety options shown for that service or trip and contact local emergency services when you need urgent help. LoopOut does not dispatch emergency responders.' },
  { category: 'Safety & account', q: 'Where can I change my profile or account details?', a: 'Open your profile to update personal information and account settings.' }
];

const TOPICS = [
  { title: 'Bookings', description: 'Requests, confirmations, changes and messages', icon: CalendarCheck, tint: 'bg-rose-50 text-rose-600' },
  { title: 'Stays & payments', description: 'Host replies, booking details and paying directly', icon: CreditCard, tint: 'bg-emerald-50 text-emerald-700' },
  { title: 'Services & listings', description: 'Find local help or publish your own profile', icon: BookOpen, tint: 'bg-violet-50 text-violet-700' },
  { title: 'Taxi & shuttles', description: 'Local rides, routes and departure details', icon: CarFront, tint: 'bg-sky-50 text-sky-700' },
  { title: 'Safety & account', description: 'Account settings, reporting and staying safe', icon: ShieldCheck, tint: 'bg-amber-50 text-amber-700' }
];

const POPULAR_SEARCHES = [
  { label: 'Find my booking', query: 'booking' },
  { label: 'Payment arrangements', query: 'payment' },
  { label: 'Register as a provider', query: 'provider' },
  { label: 'Taxi fare estimate', query: 'taxi' }
];

export default function HelpCenter() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFaq, setActiveFaq] = useState(null);
  const [activeCategory, setActiveCategory] = useState('All topics');

  const filteredFaqs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return FAQS.filter((faq) => {
      const matchesCategory = activeCategory === 'All topics' || faq.category === activeCategory;
      const matchesQuery = !query || `${faq.q} ${faq.a} ${faq.category}`.toLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [activeCategory, searchQuery]);

  const popularFaqs = FAQS.slice(0, 5);
  const selectTopic = (topic) => {
    setActiveCategory(topic);
    setActiveFaq(null);
    document.getElementById('help-articles')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="min-h-screen bg-white font-inter text-slate-900 dark:bg-gray-950 dark:text-white">
      <section className="relative overflow-hidden bg-[#101827] px-5 pb-24 pt-14 text-white sm:pb-28 sm:pt-20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-36 h-[28rem] w-[28rem] rounded-full bg-rose-500/20 blur-[100px]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -left-24 h-[26rem] w-[26rem] rounded-full bg-orange-400/10 blur-[110px]" />
        <div className="relative mx-auto max-w-5xl text-center">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-rose-100">
            <LifeBuoy className="h-4 w-4 text-rose-300" /> LoopOut Help Centre
          </div>
          <h1 className="text-4xl font-black tracking-tight sm:text-6xl">Explore. Learn. Get help.</h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">Find clear answers about stays, local services, trips, and your LoopOut account.</p>

          <form className="mx-auto mt-8 flex max-w-3xl items-center gap-3 rounded-2xl bg-white p-2 shadow-2xl shadow-black/20" onSubmit={(event) => event.preventDefault()} role="search">
            <Search className="ml-3 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => { setSearchQuery(event.target.value); setActiveFaq(null); }}
              onKeyDown={(event) => { if (event.key === 'Enter') document.getElementById('help-articles')?.scrollIntoView({ behavior: 'smooth' }); }}
              placeholder="Search bookings, stays, services, payments..."
              aria-label="Search LoopOut help articles"
              className="h-12 min-w-0 flex-1 border-0 bg-transparent text-sm text-slate-900 outline-none ring-0 placeholder:text-slate-400 focus:outline-none focus:ring-0"
            />
            {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>}
            <button type="button" onClick={() => document.getElementById('help-articles')?.scrollIntoView({ behavior: 'smooth' })} className="hidden h-12 items-center gap-2 rounded-xl bg-rose-600 px-5 text-sm font-bold text-white transition hover:bg-rose-700 sm:inline-flex">Search <ArrowRight className="h-4 w-4" /></button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="mr-1 text-slate-400">Popular:</span>
            {POPULAR_SEARCHES.map(({ label, query }) => <button key={label} type="button" onClick={() => { setSearchQuery(query); setActiveCategory('All topics'); setActiveFaq(null); document.getElementById('help-articles')?.scrollIntoView({ behavior: 'smooth' }); }} className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-slate-200 transition hover:border-white/30 hover:bg-white/10">{label}</button>)}
          </div>
        </div>
      </section>

      <div className="mx-auto -mt-8 max-w-7xl px-4 sm:px-6">
        <section aria-labelledby="start-here-title" className="grid gap-4 md:grid-cols-3">
          {[
            { title: 'Getting started', text: 'Learn the basics of finding and booking on LoopOut.', icon: Sparkles, action: () => selectTopic('Bookings') },
            { title: 'Manage your bookings', text: 'Check request status, trip details, and conversations.', icon: CalendarCheck, action: () => navigate('/my-bookings') },
            { title: 'Offer a service', text: 'Set up a provider profile and reach people nearby.', icon: UserRound, action: () => navigate('/become') }
          ].map(({ title, text, icon: Icon, action }) => (
            <button key={title} type="button" onClick={action} className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-[0_8px_28px_rgba(15,23,42,0.06)] transition hover:-translate-y-0.5 hover:border-rose-200 hover:shadow-lg dark:border-gray-800 dark:bg-gray-900">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300"><Icon className="h-5 w-5" /></span>
              <span className="mt-4 flex items-center justify-between gap-3 text-base font-bold">{title}<ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-rose-600" /></span>
              <span className="mt-1 block text-sm leading-5 text-slate-500 dark:text-slate-400">{text}</span>
            </button>
          ))}
        </section>

        <section className="py-14 sm:py-16" aria-labelledby="popular-articles-title">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-rose-600">Quick answers</p><h2 id="popular-articles-title" className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Popular articles</h2></div>
            <button type="button" onClick={() => { setActiveCategory('All topics'); setSearchQuery(''); document.getElementById('help-articles')?.scrollIntoView({ behavior: 'smooth' }); }} className="hidden items-center gap-1 text-sm font-bold text-rose-600 hover:text-rose-700 sm:inline-flex">Browse all <ArrowRight className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {popularFaqs.map((faq) => <button key={faq.q} type="button" onClick={() => { setActiveCategory(faq.category); setSearchQuery(faq.q); setActiveFaq(0); document.getElementById('help-articles')?.scrollIntoView({ behavior: 'smooth' }); }} className="flex min-h-[78px] items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-4 text-left transition hover:border-rose-200 hover:bg-rose-50/40 dark:border-gray-800 dark:bg-gray-900 dark:hover:bg-gray-800"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300"><BookOpen className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block text-[11px] font-semibold text-rose-600">{faq.category}</span><span className="mt-0.5 block text-sm font-semibold">{faq.q}</span></span><ArrowRight className="h-4 w-4 shrink-0 text-slate-400" /></button>)}
          </div>
        </section>

        <section className="border-t border-slate-200 py-14 dark:border-gray-800 sm:py-16" aria-labelledby="topics-title">
          <div className="mb-6"><p className="text-xs font-bold uppercase tracking-[0.18em] text-rose-600">Browse by topic</p><h2 id="topics-title" className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">What do you need help with?</h2><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Choose a topic to see the most relevant guides and answers.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <button type="button" onClick={() => selectTopic('All topics')} className={`rounded-2xl border p-5 text-left transition ${activeCategory === 'All topics' ? 'border-rose-300 bg-rose-50/60 ring-1 ring-rose-100 dark:border-rose-800 dark:bg-rose-950/20' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-gray-800 dark:bg-gray-900'}`}>
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-200"><CircleHelp className="h-5 w-5" /></span><span className="mt-4 block font-bold">All topics</span><span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">Browse every LoopOut help article</span><span className="mt-3 block text-xs font-semibold text-slate-400">{FAQS.length} articles</span>
            </button>
            {TOPICS.map(({ title, description, icon: Icon, tint }) => <button key={title} type="button" onClick={() => selectTopic(title)} className={`rounded-2xl border p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md ${activeCategory === title ? 'border-rose-300 bg-rose-50/60 ring-1 ring-rose-100 dark:border-rose-800 dark:bg-rose-950/20' : 'border-slate-200 bg-white dark:border-gray-800 dark:bg-gray-900'}`}><span className={`grid h-11 w-11 place-items-center rounded-xl ${tint}`}><Icon className="h-5 w-5" /></span><span className="mt-4 block font-bold">{title}</span><span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">{description}</span><span className="mt-3 block text-xs font-semibold text-slate-400">{FAQS.filter((faq) => faq.category === title).length} articles</span></button>)}
          </div>
        </section>

        <section id="help-articles" className="scroll-mt-24 border-t border-slate-200 py-14 dark:border-gray-800 sm:py-16" aria-labelledby="help-articles-title">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-rose-600">LoopOut knowledge base</p><h2 id="help-articles-title" className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">{searchQuery ? `Results for “${searchQuery}”` : activeCategory === 'All topics' ? 'Help articles' : activeCategory}</h2><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{filteredFaqs.length} {filteredFaqs.length === 1 ? 'answer' : 'answers'} to help you move forward.</p></div>
            {activeCategory !== 'All topics' && <button type="button" onClick={() => { setActiveCategory('All topics'); setActiveFaq(null); }} className="w-fit rounded-lg px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-gray-900">Show all topics</button>}
          </div>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="space-y-3">
              {filteredFaqs.map((faq, index) => {
                const isOpen = activeFaq === index;
                return <article key={faq.q} className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-gray-800 dark:bg-gray-900"><button type="button" aria-expanded={isOpen} onClick={() => setActiveFaq(isOpen ? null : index)} className="flex w-full items-center gap-4 px-4 py-4 text-left sm:px-5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300"><CircleHelp className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block text-[11px] font-semibold text-rose-600">{faq.category}</span><span className="mt-0.5 block text-sm font-semibold">{faq.q}</span></span><ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180 text-rose-600' : ''}`} /></button><AnimatePresence initial={false}>{isOpen && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden"><div className="border-t border-slate-100 px-4 py-4 pl-[4.25rem] text-sm leading-6 text-slate-600 dark:border-gray-800 dark:text-slate-300 sm:px-5 sm:pl-[4.75rem]">{faq.a}{faq.path && <button type="button" onClick={() => navigate(faq.path)} className="ml-1 font-semibold text-rose-600 underline underline-offset-2">Open {faq.path === '/messages' ? 'Messages' : 'My Bookings'}</button>}</div></motion.div>}</AnimatePresence></article>;
              })}
              {!filteredFaqs.length && <div className="rounded-2xl border border-dashed border-slate-300 px-6 py-10 text-center"><Search className="mx-auto h-6 w-6 text-slate-400" /><p className="mt-3 font-semibold">No matching help articles</p><p className="mt-1 text-sm text-slate-500">Try a shorter search or browse all topics.</p><button type="button" onClick={() => { setSearchQuery(''); setActiveCategory('All topics'); }} className="mt-4 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700">Clear search</button></div>}
            </div>

            <aside className="h-fit rounded-2xl bg-[#101827] p-6 text-white lg:sticky lg:top-24">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-rose-300"><MessageSquareText className="h-5 w-5" /></span>
              <h3 className="mt-4 text-xl font-black">Still need a hand?</h3>
              <p className="mt-2 text-sm leading-6 text-slate-300">Ask LoopBot for guidance or contact the LoopOut team about an account or platform issue.</p>
              <button type="button" onClick={() => navigate('/loopbot')} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-700">Ask LoopBot <ArrowRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => navigate('/contact')} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-3 text-sm font-bold text-white transition hover:bg-white/10">Contact support <ArrowRight className="h-4 w-4" /></button>
              <p className="mt-4 text-xs leading-5 text-slate-400">For urgent danger, contact local emergency services directly. LoopOut support is not an emergency dispatch service.</p>
            </aside>
          </div>
        </section>

        <section className="mb-10 rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-gray-800 dark:bg-gray-900 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-8">
          <div className="flex items-start gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-rose-600 shadow-sm dark:bg-gray-800"><MapPin className="h-5 w-5" /></span><div><h2 className="font-bold">Find your next step in LoopOut</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Go back to exploring stays, services, and local rides.</p></div></div>
          <button type="button" onClick={() => navigate('/')} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 sm:mt-0">Explore LoopOut <ArrowRight className="h-4 w-4" /></button>
        </section>

        <footer className="border-t border-slate-200 py-7 text-center text-xs text-slate-500 dark:border-gray-800 dark:text-slate-400">LoopOut Help Centre <span className="mx-1">·</span> Clear answers for your next step.</footer>
      </div>
    </main>
  );
}
