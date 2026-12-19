import {BackButton} from '../components/BackButton.tsx';
import {WorkpoolGuide} from '../components/work/WorkpoolGuide.tsx';
import {wp} from '../lib/workpoolLinks.ts';
import {
  Bell,
  CheckCircle2,
  FolderOpen,
  GitBranch,
  Layers,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {AppShell} from '../components/AppShell.tsx';
import {BrandLogo} from '../components/BrandLogo.tsx';
import {useAuth} from '../lib/auth.ts';
import {PLATFORM_CHANGELOG, WORKPOOL_CHANGELOG} from '../lib/changelog.ts';
import {PLATFORM_VERSION, WORKPOOL_VERSION} from '../lib/versioning.ts';
import {useState} from 'react';

interface GuidePageProps {
  onNavigate: (path: string) => void;
}

export function GuidePage({onNavigate}: GuidePageProps) {
  const {user} = useAuth();
  const homePath = user?.accountRole === 'user' ? '/my' : '/';
  // Each product keeps its own release history; ?product=work opens Workpool's.
  const [product, setProduct] = useState<'qa' | 'work'>(() =>
    new URLSearchParams(window.location.search).get('product') === 'work' ? 'work' : 'qa',
  );
  const history = product === 'work' ? WORKPOOL_CHANGELOG : PLATFORM_CHANGELOG;
  const version = product === 'work' ? WORKPOOL_VERSION : PLATFORM_VERSION;
  const productName = product === 'work' ? 'Workpool' : 'QA Testing';

  return (
    <AppShell activeTab={product === 'work' ? 'work' : 'guide'} onNavigate={onNavigate}>
      <div className="max-w-4xl mx-auto space-y-6 spring-enter">
        <div className="flex items-center justify-between gap-3">
          <BackButton to={product === 'work' ? wp.boards : homePath} label="Back" onNavigate={onNavigate} className="mb-0" />
          <span className="font-mono-num text-xs font-semibold text-slate-600 bg-white border border-slate-200 px-3 py-1 rounded-lg">
            QA {PLATFORM_VERSION} · Workpool {WORKPOOL_VERSION}
          </span>
        </div>

        {product === 'work' ? (
          <WorkpoolGuide />
        ) : (
          <>
        {/* TestPool — The Idea */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 spring-card">
          <div className="flex items-center gap-3 mb-4">
            <BrandLogo size="md" />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                TestPool — The Idea
              </h1>
              <p className="text-sm text-slate-600">
                Simple, evidence-based QA tracking and fair payout splits for
                small teams.
              </p>
            </div>
          </div>

          <p className="text-base font-medium text-slate-900 mb-2">
            TestPool is for friends or colleagues in a small team to test
            together and split money fairly.
          </p>
          <p className="text-sm text-slate-600 mb-6">
            No strangers. No public marketplace. Just your team.
          </p>

          <h2 className="font-display text-base font-bold text-slate-900 mb-3">
            How It Works
          </h2>
          <ol className="space-y-2.5 text-sm text-slate-700 mb-6">
            <li>
              <strong className="text-slate-900">
                1. A team creates a Pool
              </strong>{' '}
              — e.g. 11 colleagues testing CittaNexus for 7 days, pool is
              ₦50,000.
            </li>
            <li>
              <strong className="text-slate-900">2. The team joins</strong> —
              friends or colleagues, people who already know each other (5 to 15
              people per campaign).
            </li>
            <li>
              <strong className="text-slate-900">
                3. Everyone tests and logs proof
              </strong>{' '}
              — test case, expected vs actual, and a required Google Drive
              evidence link. What you log is what counts.
            </li>
            <li>
              <strong className="text-slate-900">
                4. TestPool tracks and calculates
              </strong>{' '}
              — who showed up each day, who found Minor / Major / Critical bugs,
              who was first, who was duplicate. Live standings everyone can see.
              Simple, clear, no confusion.
            </li>
            <li>
              <strong className="text-slate-900">
                5. At the end, TestPool shows who gets what
              </strong>{' '}
              — daily pot money + bonus share = payout. No argument.
            </li>
          </ol>

          {/* The Important Rule */}
          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 mb-6 space-y-2">
            <div className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-slate-900" />
              The Important Rule: Real money is NOT added on the platform.
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              TestPool does NOT hold money. TestPool does NOT transfer money.
              TestPool does NOT pay anyone. The money stays within the team. The
              team leader holds the pool offline — cash, Opay, bank transfer,
              whatever they already use. TestPool only calculates the split.
            </p>
            <p className="text-xs text-slate-600 pt-1">
              Example: TestPool says Ifet gets ₦8,000. Mr. Ola pays Ifet ₦8,000
              himself, outside the app.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <div className="p-4 rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 mb-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                What TestPool Is
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                A tracker + calculator for small teams. It proves who did the
                work with Google Drive evidence, custom QA fields, and
                versioned logs, and tells the team how to split their own money
                fairly.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 mb-2">
                <XCircle className="w-4 h-4 text-slate-500" />
                What TestPool Is Not
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Not a game. Not a payment app. Not a marketplace. Not for
                strangers. Not holding your money. No fake money uploads, no
                chargebacks, and no escrow risk.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900 text-white text-sm font-medium">
            In One Line: Test with your friends or colleagues. TestPool tracks
            the work and calculates the fair split. You pay each other
            yourselves, outside the app.
          </div>
        </section>

        {/* Evidence Drive, Authority Notifications & Custom Fields */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 spring-card">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-3">
              <FolderOpen className="w-4 h-4 text-slate-900" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
              Google Drive Evidence
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Fail/Bug logs need a Drive link to your evidence, kept in your own Drive and shared
              view-only. Pass logs need one too, unless the campaign admin turns that off in Settings.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 spring-card">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-3">
              <Bell className="w-4 h-4 text-slate-900" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
              Drive &amp; In-App Notifications
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Team leads with authority on the Shared Google Drive receive
              Drive&apos;s native file-added notifications, backed up by TestPool&apos;s
              live Evidence &amp; Version feed.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 spring-card">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-3">
              <Layers className="w-4 h-4 text-slate-900" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
              Custom Fields &amp; Sheets
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Admins can add custom fields. They show up in CSVs and Sheets.
            </p>
          </div>
        </section>

          </>
        )}

        {/* Platform Release Versioning History */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 spring-card">
          <div className="flex items-center gap-2.5 mb-4">
            <GitBranch className="w-5 h-5 text-slate-900" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Version History
              </h2>
              <p className="text-xs text-slate-500">
                Every {productName} release up to {version}
              </p>
            </div>
          </div>

          <div role="tablist" aria-label="Product" className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                ['qa', 'QA Testing', PLATFORM_VERSION],
                ['work', 'Workpool', WORKPOOL_VERSION],
              ] as const
            ).map(([key, label, v]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={product === key}
                onClick={() => {
                  setProduct(key);
                  window.history.replaceState(window.history.state, '', key === 'work' ? '/guide?product=work' : '/guide');
                }}
                className={`min-h-[40px] rounded-lg text-sm font-semibold cursor-pointer ${
                  product === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label} <span className="font-mono-num text-xs text-slate-500">{v}</span>
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-200">
            {history.map((rel) => (
              <div key={rel.version} className="py-4 first:pt-0 last:pb-0">
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="font-mono-num text-xs font-bold text-white bg-slate-900 px-2 py-0.5 rounded-md">
                    {rel.version}
                  </span>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {rel.title}
                  </h3>
                </div>
                <ul className="space-y-1 text-xs sm:text-sm text-slate-600 pl-4 list-disc">
                  {rel.highlights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
