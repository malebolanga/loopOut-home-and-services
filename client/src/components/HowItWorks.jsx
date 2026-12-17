import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Bus,
  CarFront,
  CheckCircle2,
  CircleHelp,
  ClipboardCheck,
  House,
  MapPin,
  MessageCircle,
  Search,
  ShieldCheck,
  Store,
  Wrench,
} from 'lucide-react';

const steps = [
  {
    number: '01',
    icon: Search,
    title: 'Choose what you need',
    description: 'Browse a place to stay, find a shuttle or taxi, request local help, or explore goods and food options.',
  },
  {
    number: '02',
    icon: ClipboardCheck,
    title: 'Check the details',
    description: 'Review the photos, location, dates, price, provider details, and the next step shown for that service.',
  },
  {
    number: '03',
    icon: MessageCircle,
    title: 'Request, book, and follow along',
    description: 'Send the request or booking, respond to any questions, and check its status from your LoopOut account.',
  },
];

const serviceGuides = [
  {
    icon: House,
    title: 'Places to stay',
    color: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
    text: 'Choose dates and room details, then send the host a booking request. Wait for the host to respond and agree payment directly with them. LoopOut does not collect payment for these stays.',
    link: '/listing-home-page',
    linkText: 'Explore stays',
  },
  {
    icon: Bus,
    title: 'Shuttles and taxis',
    color: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
    text: 'Compare the route, departure time, available seats, and driver details. Follow the booking and payment instructions shown for that ride, then keep its trip updates handy.',
    link: '/shuttles',
    linkText: 'Find transport',
  },
  {
    icon: Wrench,
    title: 'Roadside and local help',
    color: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    text: 'Describe the problem and share your location. For roadside work, review the provider’s quotation and approve it before the provider starts the repair or travels to do the work.',
    link: '/work-now',
    linkText: 'Request local help',
  },
  {
    icon: Store,
    title: 'Food, goods, and other services',
    color: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    text: 'Open an offer to check its price, availability, collection or delivery details, and how to contact the provider. Follow the instructions shown for that order or service.',
    link: '/search',
    linkText: 'Browse LoopOut',
  },
];

const faqs = [
  {
    question: 'Can I browse without an account?',
    answer: 'Yes. You can explore public listings first. You may need to sign in to send a request, book, message someone, or offer a service.',
  },
  {
    question: 'Does every booking get paid through LoopOut?',
    answer: 'No. Payment depends on the service. For accommodation stays, the guest and host arrange payment directly. For other services or rides, read the payment instructions shown in that booking flow before you confirm.',
  },
  {
    question: 'Where do I see what happened to my request?',
    answer: 'Sign in and check your account activity, bookings, orders, or messages. Each request shows its status and the next action when one is needed.',
  },
  {
    question: 'How do I offer a service or add a vehicle?',
    answer: 'Open Become, choose what you want to offer, and follow the setup steps. Some services and transport profiles need document review and approval before they can accept work.',
  },
];

const HowItWorks = () => (
  <main className="min-h-screen bg-white text-slate-950 dark:bg-gray-950 dark:text-white">
    <section className="relative isolate overflow-hidden bg-slate-950 px-5 py-14 text-white sm:px-8 sm:py-20">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,rgba(244,63,94,0.24),transparent_45%)]" />
      <div className="mx-auto max-w-6xl">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-rose-100"><MapPin className="h-3.5 w-3.5" />A local marketplace for everyday needs</span>
          <h1 className="mt-5 text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl">How LoopOut works</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">Find a place to stay, plan a ride, or get help nearby. LoopOut brings local listings and service requests together, with clear next steps for each one.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/search" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-rose-500 px-5 text-sm font-extrabold text-white transition hover:bg-rose-400">Explore LoopOut <ArrowRight className="h-4 w-4" /></Link>
            <Link to="/become" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/25 px-5 text-sm font-bold text-white transition hover:bg-white/10"><BadgeCheck className="h-4 w-4" />Offer a service</Link>
          </div>
        </div>
      </div>
    </section>

    <section className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
      <div className="mb-7 max-w-2xl">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-rose-600 dark:text-rose-400">For everyone</p>
        <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Three clear steps</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-gray-400">The details change by service, but getting started is simple.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {steps.map(({ number, icon: Icon, title, description }) => (
          <article key={number} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-6">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300"><Icon className="h-5 w-5" /></span>
              <span className="text-xs font-black tracking-widest text-slate-400">{number}</span>
            </div>
            <h3 className="mt-5 text-lg font-extrabold">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-gray-400">{description}</p>
          </article>
        ))}
      </div>
    </section>

    <section className="border-y border-slate-200 bg-slate-50 py-12 dark:border-gray-800 dark:bg-gray-900/40 sm:py-16">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="mb-7 max-w-2xl">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-rose-600 dark:text-rose-400">Know what happens next</p>
          <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Each service has its own flow</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-gray-400">Check the instructions on the service page before you send or confirm a request.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {serviceGuides.map(({ icon: Icon, title, color, text, link, linkText }) => (
            <article key={title} className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-950 sm:p-6">
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${color}`}><Icon className="h-5 w-5" /></span>
              <h3 className="mt-4 text-lg font-extrabold">{title}</h3>
              <p className="mt-2 flex-1 text-sm leading-6 text-slate-600 dark:text-gray-400">{text}</p>
              <Link to={link} className="mt-5 inline-flex min-h-10 w-fit items-center gap-1.5 text-sm font-bold text-rose-700 hover:text-rose-600 dark:text-rose-300">{linkText}<ArrowRight className="h-4 w-4" /></Link>
            </article>
          ))}
        </div>
      </div>
    </section>

    <section className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[0.8fr_1.2fr]">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-rose-600 dark:text-rose-400">For providers</p>
        <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Share what you offer</h2>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-gray-400">Set up a host, transport, or service profile through Become. Add accurate details, pricing, availability, and a way for customers to contact you. Where verification is required, finish review before accepting requests.</p>
        <Link to="/become" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-bold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-gray-200">See provider options <ArrowRight className="h-4 w-4" /></Link>
      </div>
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/20 sm:p-6">
        <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-300" /><h3 className="font-extrabold">Keep the important details visible</h3></div>
        <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700 dark:text-gray-300">
          <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />Confirm the price, dates, route, or work scope before agreeing.</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />Use the status and messages in your account to keep track of updates.</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />Follow the payment and safety instructions shown for that specific service.</li>
        </ul>
      </div>
    </section>

    <section className="border-t border-slate-200 bg-white py-12 dark:border-gray-800 dark:bg-gray-950 sm:py-16">
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <div className="mb-6 text-center">
          <CircleHelp className="mx-auto h-7 w-7 text-rose-600 dark:text-rose-400" />
          <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Common questions</h2>
        </div>
        <div className="space-y-3">
          {faqs.map(({ question, answer }) => (
            <details key={question} className="group rounded-xl border border-slate-200 bg-white p-4 open:border-slate-300 dark:border-gray-800 dark:bg-gray-900 dark:open:border-gray-700">
              <summary className="cursor-pointer list-none pr-2 text-sm font-bold marker:hidden [&::-webkit-details-marker]:hidden">{question}</summary>
              <p className="mt-3 border-t border-slate-100 pt-3 text-sm leading-6 text-slate-600 dark:border-gray-800 dark:text-gray-400">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>

    <section className="bg-slate-950 px-5 py-10 text-center text-white sm:px-8 sm:py-12">
      <h2 className="text-2xl font-black tracking-tight">Ready to find what you need?</h2>
      <p className="mt-2 text-sm text-slate-300">Start with a search or browse local options.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Link to="/search" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-500 px-5 text-sm font-extrabold text-white hover:bg-rose-400">Start exploring <ArrowRight className="h-4 w-4" /></Link>
        <Link to="/taxi" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 px-5 text-sm font-bold text-white hover:bg-white/10"><CarFront className="h-4 w-4" />Request a taxi</Link>
      </div>
    </section>
  </main>
);

export default HowItWorks;
