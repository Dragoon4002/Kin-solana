import { useEffect, useRef, type ReactNode } from "react";
import { KinMark } from "@/components/ui/KinMark";
import { Kinko } from "@/components/kinko/Kinko";
import { ErrorText, Ico, IconTile } from "@/components/ui";
import type { IconName } from "@/lib/ui/icons";

// Android APK on the GitHub release. ponytail: `latest` follows each new release; works once the repo is public.
const ANDROID_APK = "https://github.com/Dragoon4002/Kin-solana/releases/latest";
const REPO = "https://github.com/Dragoon4002/Kin-solana";
// TODO(founder): paste the public demo video link (YouTube/Loom). Empty = "coming soon" slot.
const DEMO_VIDEO = "";

const PILLARS = [
  "👪 Family first", "🔑 Your keys, your money", "₹ Your own currency", "🎓 Practise before you trade", "⚡ Delivered in seconds",
  "🎁 Gifts that open on the day", "🌱 Allowances that grow", "🏠 Pots that pay out", "🪔 Red packets", "🐷 Savings jars",
];

const RULES: [IconName, string, string][] = [
  ["allowance", "Live allowance", "Pocket money that grows every second."],
  ["gift", "Gifts", "Wrapped with a note, opened on the day."],
  ["pot", "Family pot", "Everyone chips in. Pays out when full."],
  ["circle", "Savings circles", "Save together, take turns at the payout."],
  ["chores", "Chores", "Do the task, get paid on Mum's OK."],
  ["jars", "Savings jars", "A jar for the bike, the trip, the phone."],
  ["schedule", "Autopay", "Rent and fees, every month, hands-free."],
  ["celebrate", "Red packets", "Festival money for the whole family."],
];

const DETAILS: [IconName, string, string][] = [
  ["safe", "Your wallet, your keys", "Sign in with Phantom through Mobile Wallet Adapter. Kin never stores a key and never holds your money."],
  ["currency", "Your currency, live", "Dollars underneath, rupees on screen. Rates and prices by CoinGecko, credited wherever they show."],
  ["verified", "Rules on Solana", "Allowances, gifts, pots and circles run on Kin's own Solana program. Open source, live on devnet."],
  ["lock", "Honest about real money", "Family features use test money on devnet. Swap is the one real-money screen, and it says so."],
];

const FAQ: [string, string][] = [
  ["Is this real money?", "Family features run on Solana devnet with test dollars, so you can try everything safely. Swap is the only screen that uses real money on mainnet, and Kin labels it."],
  ["Does Kin hold my money or keys?", "No. You connect your own wallet and approve every payment yourself. There is no Kin account that holds funds."],
  ["Where do prices come from?", "CoinGecko. Kin uses it for your local-currency balance, practice trading and price alerts."],
  ["Is there an iPhone app?", "Not yet. Kin is a native Android app today, with a web companion at getkin.space."],
  ["Is practice trading risky?", "No. Practice uses pretend money on live prices. Nothing leaves your wallet."],
];

const wrap = "mx-auto w-full max-w-6xl px-5 md:px-8";
const h2 = "font-display text-[2.6rem] leading-[1.02] tracking-tight md:text-6xl";
const dark = "kin-dark bg-bg text-ink";

/** Fades children up as they scroll into view (once). Respects reduced motion via CSS. */
function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        el.dataset.shown = "";
        io.disconnect();
      }
    }, { rootMargin: "0px 0px -10% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`kin-reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

/** A real Kin screen (recorded on a phone) in a device frame. */
function Phone({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[2.4rem] border-[7px] border-[#1b1815] bg-[#1b1815] shadow-2xl shadow-black/25 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static webp, sized by the frame */}
      <img src={`/landing/${src}.webp`} alt={alt} width={720} height={1440} loading="lazy" className="block h-auto w-full rounded-[1.9rem]" />
    </div>
  );
}

function Download({ className = "" }: { className?: string }) {
  return (
    <a href={ANDROID_APK} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 font-semibold text-brand-ink transition active:scale-95 hover:brightness-105 ${className}`}>
      <Ico name="install" size={18} /> Download for Android
    </a>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">{children}</p>;
}

/** Two-part headline: statement, then the payoff in serif italic. */
function Headline({ a, b }: { a: string; b: string }) {
  return <h2 className={h2}>{a} <em className="text-muted">{b}</em></h2>;
}

/** Signed-out marketing page. Breaks out of the app's phone-width column to use desktop space. */
export function Landing({ onStart, onUnlock, busy, err }: { onStart: () => void; onUnlock: () => void; busy: boolean; err: string }) {
  return (
    // ponytail: 100vw breakout; body has overflow-x: clip so classic scrollbars don't add horizontal scroll.
    <main className="relative ml-[calc(50%-50vw)] w-screen kin-light bg-bg text-ink">
      {/* Nav */}
      <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/80 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <nav className={`${wrap} flex h-16 items-center justify-between gap-4`}>
          <span className="flex items-center gap-2 font-display text-4xl leading-none text-brand"><KinMark />kin</span>
          <div className="hidden items-center gap-7 text-sm font-semibold text-muted md:flex">
            <a href="#rules" className="hover:text-ink">Features</a>
            <a href="#demo" className="hover:text-ink">Demo</a>
            <a href="#faq" className="hover:text-ink">FAQ</a>
            <a href={REPO} className="hover:text-ink">GitHub</a>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onUnlock} disabled={busy} className="hidden h-10 px-3 text-sm font-semibold text-muted hover:text-ink disabled:opacity-40 sm:block">
              I already have Kin
            </button>
            <a href={ANDROID_APK} className="inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-semibold text-bg active:scale-95">Get the app</a>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className={`${wrap} grid items-center gap-12 pb-16 pt-10 md:grid-cols-[1.1fr_1fr] md:pb-24 md:pt-20`}>
        <div className="flex flex-col gap-6">
          <span className="kin-rise w-fit rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-muted">
            Native Android · Solana Mobile · Data by CoinGecko
          </span>
          <h1 className="kin-rise font-display text-[3.6rem] leading-[0.98] tracking-tight [animation-delay:60ms] md:text-[5.4rem]">
            Crypto that feels like <em className="text-brand">family.</em>
          </h1>
          <p className="kin-rise max-w-lg text-lg text-muted [animation-delay:120ms]">
            Say &ldquo;crypto&rdquo; at a family dinner and someone says &ldquo;scam&rdquo;. Kin brings it home through things families already do:
            pocket money that grows every second, gifts that open on the day, pots everyone chips into, and a safe place to learn trading.
          </p>
          <ErrorText>{err}</ErrorText>
          <div className="kin-rise flex flex-wrap items-center gap-3 [animation-delay:180ms]">
            <Download />
            <a href="#demo" className="inline-flex min-h-12 items-center gap-2 rounded-full border border-line bg-surface px-5 font-semibold active:scale-95">
              <span className="grid size-6 place-items-center rounded-full bg-ink text-[10px] text-bg">▶</span> Watch the demo
            </a>
          </div>
          <button onClick={onStart} className="w-fit text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
            Or open the web app →
          </button>
        </div>

        <div className="relative mx-auto h-[540px] w-full max-w-md md:h-[620px]">
          <div aria-hidden className="absolute inset-x-6 top-16 bottom-10 rounded-full bg-brand/25 blur-3xl" />
          <Reveal className="absolute right-0 top-10 w-[46%] rotate-6 md:w-[44%]"><Phone src="receipt" alt="Kin payment receipt: delivered in 16.6 seconds" /></Reveal>
          <Reveal className="absolute left-2 top-0 w-[54%] -rotate-3 md:w-[52%]" delay={120}><Phone src="home" alt="Kin home: balance in rupees, live rate by CoinGecko" /></Reveal>
          <div className="kin-pop absolute bottom-24 right-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xl [animation-delay:500ms]">
            <p className="text-xs text-muted">Sent to @mum</p>
            <p className="font-semibold">Delivered in 16.6s <span className="text-good">✓</span></p>
          </div>
          <div className="kin-pop absolute bottom-6 left-0 flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2 shadow-xl [animation-delay:700ms]">
            <Kinko size={44} mood="happy" />
            <p className="text-sm font-semibold">1 USD = ₹92.17<span className="block text-xs font-normal text-muted">Data by CoinGecko</span></p>
          </div>
        </div>
      </section>

      {/* Pillars marquee */}
      <section className={`${dark} overflow-hidden py-6`} aria-label="What Kin is about">
        <div className="kin-marquee flex w-max gap-3">
          {[...PILLARS, ...PILLARS].map((p, i) => (
            <span key={i} aria-hidden={i >= PILLARS.length} className="whitespace-nowrap rounded-full border border-line bg-surface px-5 py-2.5 text-base font-semibold">{p}</span>
          ))}
        </div>
      </section>

      {/* Trio */}
      <section className={`${wrap} py-20 md:py-28`}>
        <Reveal className="max-w-3xl">
          <Eyebrow>One app for the family</Eyebrow>
          <div className="mt-3"><Headline a="Send, grow, practise." b="All in one place." /></div>
        </Reveal>
        <div className="mt-14 grid gap-10 sm:grid-cols-3">
          {([
            ["receipt", "Send like a text", "One approval in your wallet. Delivered in seconds, with a receipt anyone can check on Solana."],
            ["allowance", "Money that grows", "Mum's allowance streams to you every second. Collect when you need it."],
            ["spot", "Practise safely", "Pretend money on live CoinGecko prices. Learn before you risk a rupee."],
          ] as const).map(([src, t, s], i) => (
            <Reveal key={src} delay={i * 90} className="flex flex-col items-center text-center">
              <Phone src={src} alt={t} className="w-52 md:w-60" />
              <p className="mt-6 text-lg font-semibold">{t}</p>
              <p className="mt-1 max-w-xs text-muted">{s}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Family rules */}
      <section id="rules" className={`${wrap} scroll-mt-20 grid items-center gap-12 py-20 md:grid-cols-[1fr_1.2fr] md:py-28`}>
        <Reveal className="order-2 mx-auto w-64 md:order-1 md:w-72"><Phone src="explore" alt="Kin Explore: every family feature in one grid" /></Reveal>
        <div className="order-1 md:order-2">
          <Reveal>
            <Eyebrow>Family rules</Eyebrow>
            <div className="mt-3"><Headline a="Money that behaves." b="Kept by Solana." /></div>
            <p className="mt-4 max-w-xl text-lg text-muted">Families already run money on rules. A bank transfer forgets them the moment you press send. Kin keeps them, in a program on Solana.</p>
          </Reveal>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {RULES.map(([icon, t, s], i) => (
              <Reveal key={t} delay={i * 50}>
                <li className="flex h-full gap-3 rounded-3xl border border-line bg-surface p-4">
                  <IconTile name={icon} size={40} tone={i === 0 ? "brand" : "neutral"} />
                  <div><p className="font-semibold">{t}</p><p className="text-sm text-muted">{s}</p></div>
                </li>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {/* Gifts + pot */}
      <section className="bg-surface-2 py-20 md:py-28">
        <div className={`${wrap} grid items-center gap-12 md:grid-cols-2`}>
          <Reveal>
            <Eyebrow>Gifts and pots</Eyebrow>
            <div className="mt-3"><Headline a="A gift from Mum." b="It opens on the day she picked." /></div>
            <p className="mt-4 max-w-lg text-lg text-muted">
              Wrap money with a note for exam day. Or start a family pot for her birthday: everyone chips in, and it pays out by itself when full.
              Invite people with a Solana Blink they can chip into from any app.
            </p>
          </Reveal>
          <div className="relative mx-auto h-[480px] w-full max-w-sm">
            <Reveal className="absolute left-0 top-0 w-[56%] -rotate-3"><Phone src="gift" alt="A gift from Mum: Happy exams" /></Reveal>
            <Reveal className="absolute bottom-0 right-0 w-[56%] rotate-3" delay={120}><Phone src="pot" alt="Family pot, 60% filled" /></Reveal>
          </div>
        </div>
      </section>

      {/* Reply with money */}
      <section className={`${wrap} grid items-center gap-12 py-20 md:grid-cols-2 md:py-28`}>
        <div className="relative order-2 mx-auto h-[480px] w-full max-w-sm md:order-1">
          <Reveal className="absolute left-0 top-0 w-[56%]"><Phone src="chat" alt="Chat with Mum" /></Reveal>
          <Reveal className="absolute bottom-0 right-0 w-[56%] rotate-2" delay={120}><Phone src="receipt" alt="Receipt: delivered in 16.6 seconds" /></Reveal>
        </div>
        <Reveal className="order-1 md:order-2">
          <Eyebrow>Send to family</Eyebrow>
          <div className="mt-3"><Headline a="Mum messaged." b="Reply with money." /></div>
          <p className="mt-4 max-w-lg text-lg text-muted">Type an amount in rupees. Approve once in Phantom. USDC moves on Solana underneath and lands in seconds, with a printed receipt anyone can verify.</p>
          <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-good/15 px-4 py-2 font-semibold text-good"><Ico name="check" size={16} /> Delivered in 16.6s, recorded on a real phone</p>
        </Reveal>
      </section>

      {/* Practise (dark band) */}
      <section className={`${dark} py-20 md:py-28`}>
        <div className={`${wrap} grid items-center gap-12 md:grid-cols-2`}>
          <Reveal>
            <Eyebrow>Learn safely</Eyebrow>
            <div className="mt-3"><Headline a="Practise first." b="Pretend money, real prices." /></div>
            <p className="mt-4 max-w-lg text-lg text-muted">Buy and sell coins, even try leverage, with ₹9 lakh of pretend money on live CoinGecko prices and futures data. Lose pretend money here, not real money out there.</p>
            <p className="mt-6 text-sm text-muted">Prices, charts, funding and open interest: Data by CoinGecko.</p>
          </Reveal>
          <div className="relative mx-auto h-[480px] w-full max-w-sm">
            <Reveal className="absolute left-0 top-0 w-[56%]"><Phone src="spot" alt="Practice spot with live prices" /></Reveal>
            <Reveal className="absolute bottom-0 right-0 w-[56%] rotate-3" delay={120}><Phone src="perps" alt="Practice perps position with live P/L" /></Reveal>
          </div>
        </div>
      </section>

      {/* Alerts */}
      <section className={`${wrap} grid items-center gap-12 py-20 md:grid-cols-[1fr_1.1fr] md:py-28`}>
        <Reveal className="order-2 mx-auto w-64 md:order-1 md:w-72"><Phone src="alerts" alt="Price alerts: Solana above $60" /></Reveal>
        <Reveal className="order-1 md:order-2">
          <Eyebrow>Stay in the loop</Eyebrow>
          <div className="mt-3"><Headline a="Watch the market." b="Without staring at it." /></div>
          <p className="mt-4 max-w-lg text-lg text-muted">Pick a token, above or below a price, and get a notification when it crosses. Requests from family, payments and trip splits land in the same place.</p>
        </Reveal>
      </section>

      {/* Demo video slot (dark band) */}
      <section id="demo" className={`${dark} scroll-mt-16 py-20 md:py-28`}>
        <div className={`${wrap} flex flex-col items-center text-center`}>
          <Reveal>
            <Eyebrow>See it on a real phone</Eyebrow>
            <h2 className={`${h2} mt-3`}>Three minutes. <em className="text-muted">The whole family.</em></h2>
          </Reveal>
          <Reveal className="mt-10 w-full max-w-4xl" delay={100}>
            {DEMO_VIDEO ? (
              <a href={DEMO_VIDEO} className="group relative grid aspect-video place-items-center overflow-hidden rounded-[2rem] border border-line bg-surface">
                <span className="grid size-20 place-items-center rounded-full bg-brand text-2xl text-brand-ink transition group-hover:scale-105">▶</span>
                <span className="absolute bottom-5 text-sm font-semibold text-muted">Watch the demo</span>
              </a>
            ) : (
              <div className="grid aspect-video place-items-center rounded-[2rem] border border-dashed border-line bg-surface">
                <div className="flex flex-col items-center gap-3"><Kinko size={72} mood="happy" /><p className="font-semibold">Demo video coming soon</p></div>
              </div>
            )}
          </Reveal>
        </div>
      </section>

      {/* Details */}
      <section className={`${wrap} py-20 md:py-28`}>
        <Reveal className="max-w-3xl">
          <Eyebrow>Details that matter</Eyebrow>
          <div className="mt-3"><Headline a="Safe by design." b="Honest by default." /></div>
        </Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {DETAILS.map(([icon, t, s], i) => (
            <Reveal key={t} delay={i * 70}>
              <div className="h-full rounded-3xl border border-line bg-surface p-6">
                <IconTile name={icon} tone="brand" />
                <p className="mt-5 text-lg font-semibold">{t}</p>
                <p className="mt-2 text-muted">{s}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className={`${wrap} scroll-mt-20 grid gap-10 pb-20 md:grid-cols-[1fr_1.6fr] md:pb-28`}>
        <Reveal><h2 className={h2}>Questions, <em className="text-muted">answered.</em></h2></Reveal>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                {q}
                <Ico name="chevron" className="shrink-0 text-muted transition group-open:rotate-90" />
              </summary>
              <p className="pb-5 text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Closing CTA (dark band) */}
      <section className={`${dark} py-20 md:py-28`}>
        <Reveal className={`${wrap} flex flex-col items-center gap-6 text-center`}>
          <Kinko size={120} mood="happy" />
          <h2 className={h2}>Bring crypto home. <em className="text-brand">Not to the casino.</em></h2>
          <p className="max-w-lg text-lg text-muted">Kin is free to try on Solana devnet. Connect your own wallet and send your first family payment in a minute.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Download />
            <button onClick={onStart} className="inline-flex min-h-12 items-center rounded-full border border-line bg-surface px-6 font-semibold active:scale-95">Open the web app</button>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className={`${wrap} flex flex-col gap-6 py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-sm text-muted md:flex-row md:items-center md:justify-between`}>
        <span className="flex items-center gap-2 font-display text-3xl leading-none text-brand"><KinMark size={22} />kin</span>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <a href={REPO} className="hover:text-ink">GitHub</a>
          <a href={ANDROID_APK} className="hover:text-ink">Android APK</a>
          <a href="#faq" className="hover:text-ink">FAQ</a>
          <a href="https://www.coingecko.com" className="hover:text-ink">Data by CoinGecko</a>
        </div>
        <p>© 2026 Kin · Built on Solana</p>
      </footer>
    </main>
  );
}
