/** "How Workpool works": the guide for Workpool admins and staff. */
import {CalendarCheck2, ClipboardCheck, Layers, Link2, Paperclip, ShieldCheck, Target, Trophy, Users} from 'lucide-react';
import {WorkpoolArt, WorkpoolLogo} from './WorkpoolBrand.tsx';

const STEPS_ADMIN: [string, string][] = [
  ['Create a board', 'Pick a template, choose weekly or monthly totals (or a fixed sprint). “Whole company” puts every staff account on it.'],
  ['Add tasks', 'One-off, daily, weekdays or weekly. Give them to everyone, chosen people or a whole department. Add several at once, one per line.'],
  ['Review', 'Submitted work waits for you in Review (added, still-Ongoing work shows underneath with its live timer). Finalize it and the points land; send it back with a note, or reject it. A reviewer link lets a manager review too.'],
  ['Reward', 'At the end of each week or month the totals lock, so you have a fair record for bonuses or recognition.'],
];

const STEPS_STAFF: [string, string][] = [
  ['Open your board', 'Today’s tasks are at the top of “My tasks”.'],
  ['Do the work, add it', 'Tap Add (or Log, for tasks with a target) — the case is added as Ongoing, with a live timer. Add proof if it asks: a file or a link. Then tap Submit for review when it’s ready.'],
  ['Get it approved', 'Your admin approves it and the points are yours. If they send it back, fix it and resend.'],
  ['Watch your month add up', 'Points, rank, streak and level show on your board and your Workpool home.'],
];

const FEATURES: {icon: React.ReactNode; title: string; body: string}[] = [
  {icon: <Target className="h-5 w-5 text-emerald-700" />, title: 'Quantity tasks', body: '“Resolve 10 tickets”: log how many you did each time, earn points for each, plus an optional bonus when the target is approved.'},
  {icon: <Layers className="h-5 w-5 text-sky-700" />, title: 'Departments', body: 'Group people per board. Tasks can go to a whole department and follow people when they move; the leaderboard shows department totals.'},
  {icon: <Paperclip className="h-5 w-5 text-slate-700" />, title: 'Proof', body: 'Attach files (saved to the company Google Drive) or a link. Only needed when the task or work type asks for it.'},
  {icon: <ShieldCheck className="h-5 w-5 text-emerald-700" />, title: 'Only approved work counts', body: 'Points are set when an admin approves the log. Nobody reviews their own work.'},
  {icon: <Trophy className="h-5 w-5 text-amber-600" />, title: 'Leaderboard & levels', body: 'Ranks for this week or month, streaks, badges, and all-time levels that never drop.'},
  {icon: <CalendarCheck2 className="h-5 w-5 text-sky-700" />, title: 'Locked totals', body: 'After a short review grace, each period’s totals are saved for good, ready to reward.'},
  {icon: <Link2 className="h-5 w-5 text-teal-700" />, title: 'Links that share', body: 'Invite links and reviewer links copy or go straight to WhatsApp.'},
  {icon: <Users className="h-5 w-5 text-slate-700" />, title: 'One company account', body: 'Workpool uses your company’s people and details; everything else about Workpool lives in Workpool.'},
];

function Steps({title, steps}: {title: string; steps: [string, string][]}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="font-display text-lg font-bold text-slate-900">{title}</h3>
      <ol className="mt-3 space-y-3">
        {steps.map(([t, b], i) => (
          <li key={t} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-display text-sm font-extrabold text-emerald-800">
              {i + 1}
            </span>
            <span>
              <span className="block text-sm font-semibold text-slate-900">{t}</span>
              <span className="block text-xs text-slate-600">{b}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function WorkpoolGuide() {
  return (
    <>
      <section className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:p-8 spring-card">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <WorkpoolLogo size="md" />
            <h1 className="font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">How Workpool works</h1>
          </div>
          <p className="mt-3 text-base font-semibold text-emerald-800">Earn points for work done.</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            People log the tasks they finish, an admin approves them, and the points add up to weekly or monthly totals the
            company can reward. Points only: no money moves inside Workpool.
          </p>
        </div>
        <WorkpoolArt className="self-center" />
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <Steps title="For admins" steps={STEPS_ADMIN} />
        <Steps title="For staff" steps={STEPS_STAFF} />
      </section>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => (
          <article key={f.title} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2">
              {f.icon}
              <h3 className="text-sm font-bold text-slate-900">{f.title}</h3>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{f.body}</p>
          </article>
        ))}
      </section>
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <ClipboardCheck className="h-4 w-4" /> Release notes for Workpool are below.
      </p>
    </>
  );
}
