// Voice assistant: spoken text → intent, by keyword rules (on the phone, no model, English only).
// Amounts are in the phone's currency unless a currency was said ("10 dollars", "500 rupees", "€20") → `cur`.

export type Kind = 'price' | 'whatif' | 'quiz' | 'send' | 'gift' | 'buy' | 'balance' | 'portfolio' | 'request' | 'open' | 'unknown'
export type Days = '30' | '180' | '365'
export type Intent = { kind: Kind; coin?: string; coin2?: string; amount?: number; cur?: string; to?: string; days?: Days; since?: number; screen?: string; side?: 'buy' | 'sell' | 'long' | 'short'; lev?: number
  // 'open' pre-fill: alert level (dollars) + direction, repeat, goal/trip/chore name, how many people
  price?: number; dir?: 'above' | 'below'; every?: 'day' | 'week' | 'month' | 'year'; everyN?: number; forN?: number; forUnit?: 'day' | 'week' | 'month' | 'year'; label?: string; count?: number }

/** CoinGecko id → [symbol, ...spoken aliases]. Practice coins + the two everyone asks about. */
export const COIN_NAMES: Record<string, string[]> = {
  // [symbol, ...what people say, ...what the recognizer often hears instead]
  bitcoin: ['BTC', 'bitcoin', 'bit coin', 'bitcoins', 'btc', 'b t c'],
  ethereum: ['ETH', 'ethereum', 'etherium', 'ether', 'eth', 'e t h'],
  solana: ['SOL', 'solana', 'sol', 'salona', 'solona', 'so lana', 'solar', 'sola', 'soleana', 'soul', 'sole', 'saul'],
  'jupiter-exchange-solana': ['JUP', 'jupiter', 'jupyter', 'jup', 'jupe', 'jub', 'j u p'],
  bonk: ['BONK', 'bonk', 'bonks', 'bunk', 'bonc', 'bong', 'monk', 'bonkcoin', 'bonk coin', 'b o n k'],
  dogwifcoin: ['WIF', 'dogwifhat', 'dog wif hat', 'dog with hat', 'dog with a hat', 'dog with that', 'dog wifi hat', 'dog wit hat', 'dog with the hat', 'dogwif', 'dog wif', 'dog wifi', 'dog wiff hat', 'dog whiff hat', 'dog with hats', 'doge with hat', 'wif', 'whiff', 'wiff', 'w i f', 'w if'],
  'jito-governance-token': ['JTO', 'jito', 'jeeto', 'jitto', 'gito', 'jto', 'j t o'],
  'pyth-network': ['PYTH', 'pyth', 'pith', 'pythe', 'pyth network', 'pith network'],
  raydium: ['RAY', 'raydium', 'radium', 'ray dium', 'ray'],
  'render-token': ['RENDER', 'render', 'rendor', 'rndr'],
}
/** Words to bias the speech recognizer toward (Android 13+): coin names + symbols. */
export const HINTS = [...new Set(Object.values(COIN_NAMES).flatMap(([sym, name]) => [sym, name]))]

const ONES: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}
const SCALE: Record<string, number> = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, million: 1e6 }
const NUMWORD = new RegExp(`\\b(?:(?:a|an|${Object.keys(ONES).join('|')}|${Object.keys(SCALE).join('|')}|and)\\b[ -]?)+`, 'g')
/** Spoken numbers → digits: "a hundred" 100, "two hundred fifty" 250, "five thousand" 5000, "one" 1. Lone "a"/"an"/"and" stay words. */
export function numbersIn(t: string): string {
  return t.replace(NUMWORD, (m, at: number) => {
    const words = m.trim().split(/[ -]+/)
    if (!words.some((w) => w in ONES || w in SCALE)) return m
    if (/\d ?$/.test(t.slice(0, at)) && words[0] in SCALE) return m // "2 lakh", "5 thousand": amountIn scales digits itself
    let total = 0
    let cur = 0
    for (const w of words) {
      if (w in ONES) cur += ONES[w]
      else if (w === 'hundred') cur = (cur || 1) * 100
      else if (w in SCALE) {
        total += (cur || 1) * SCALE[w] // "a thousand" / bare "thousand" → 1 ×
        cur = 0
      }
    }
    return `${total + cur}${m.endsWith(' ') ? ' ' : ''}`
  })
}

const norm = (s: string) =>
  s.toLowerCase().replace(/[’`]/g, "'").replace(/[?!]/g, ' ')
    .replace(/\b([a-z])[.-](?=[a-z]\b)/g, '$1 ').replace(/\b([a-z])\.(?= |$)/g, '$1') // spelled "W.I.F." / "w-i-f" → "w i f"
    .replace(/\s+/g, ' ').trim()
    .replace(/.*/, numbersIn)

/** Coins named in the text, in the order they were said. */
export function coinsIn(t: string): string[] {
  const hits: [number, string][] = []
  for (const [id, [, ...aliases]] of Object.entries(COIN_NAMES)) {
    const at = Math.min(
      ...aliases.map((a) => t.search(new RegExp(`\\b${a}\\b`))).filter((i) => i >= 0),
      // recognizer splits/joins long names ("dog with hat", "dogwithhat"): also match with spaces dropped
      ...aliases.filter((a) => a.length > 5).map((a) => (t.replace(/ /g, '').includes(a.replace(/ /g, '')) ? t.length : -1)).filter((i) => i >= 0),
    )
    if (Number.isFinite(at)) hits.push([at, id])
  }
  return hits.sort((a, b) => a[0] - b[0]).map(([, id]) => id)
}
export const coinIn = (t: string): string | undefined => coinsIn(t)[0]

const MULT: Record<string, number> = { hundred: 100, k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, m: 1e6, million: 1e6 }
/** First money amount: "1,000" "1k" "₹500" "$20" "200 rupees" "2 lakh". Numbers followed by a time unit ("6 months") are skipped. */
const CUR: [RegExp, string][] = [
  [/^(\$|dollars?|bucks|usd)$/, 'USD'], [/^(₹|rs\.? ?|rupees?|inr)$/, 'INR'], [/^(€|euros?|eur)$/, 'EUR'],
  [/^(£|pounds?|quid|gbp)$/, 'GBP'], [/^(naira|ngn)$/, 'NGN'], [/^(dirhams?|aed)$/, 'AED'],
] // ponytail: "pesos" is PHP or MXN, so it stays the phone's currency
const curOf = (w?: string) => (w ? CUR.find(([re]) => re.test(w.trim()))?.[1] : undefined)
export function amountIn(t: string): { amount?: number; cur?: string } {
  const re = /(\$|₹|€|£|rs\.? ?)?\b(\d[\d,]*(?:\.\d+)?) ?(k|hundred|thousand|lakhs?|m|million)?\b ?(dollars?|bucks|usd|rupees?|rs|inr|euros?|eur|pounds?|quid|gbp|naira|ngn|dirhams?|aed)?/g
  for (const m of t.matchAll(re)) {
    if (/^ ?(months?|years?|days?|weeks?)\b/.test(t.slice(m.index + m[0].length)) && !m[4]) continue
    const n = Number(m[2].replace(/,/g, '')) * (m[3] ? MULT[m[3]] : 1)
    const cur = curOf(m[1]) ?? curOf(m[4])
    if (n > 0) return { amount: Math.round(n * 100) / 100, ...(cur ? { cur } : {}) }
  }
  return {}
}

const NOT_NAME = new Set(['me', 'my', 'a', 'an', 'the', 'some', 'money', 'it', 'them', 'to', 'gift', 'rs', 'rupees', 'dollars', 'of', 'for', 'in', 'at', 'cash'])
/** Family words → every spelling a contact's @name or label might use. "mom" also finds @mum, @mummy… */
const FAMILY = [
  ['mom', 'mum', 'mother', 'mommy', 'mummy', 'mama', 'ma', 'amma', 'maa'],
  ['dad', 'father', 'daddy', 'papa', 'pa', 'appa', 'baba'],
  ['grandma', 'granny', 'nani', 'dadi', 'nana'],
  ['grandpa', 'grandad', 'dada'],
  ['bro', 'brother', 'bhai'],
  ['sis', 'sister', 'didi'],
]
/** Spoken name → names to look for, the name itself first. */
export const nameVariants = (name: string): string[] => {
  const n = name.replace(/^@/, '').toLowerCase()
  return [n, ...(FAMILY.find((f) => f.includes(n))?.filter((x) => x !== n) ?? [])]
}
/** Sounds-alike key: speech engines swap b/v, ph/f, ck/k and double letters ("Rabi" ~ "Ravi"). */
const sound = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/v/g, 'b').replace(/w/g, 'b').replace(/z/g, 's').replace(/(.)\1+/g, '$1')
function edits(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]
    d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = t
    }
  }
  return d[b.length]
}
/** Contact whose @name or saved label matches what was said: exact (family nicknames too), else the closest sounds-alike
 *  ("Rabi" → @ravi, "Dragon" → @dragoon). ponytail: one edit per 4 letters allowed; a tie between two people → no guess. */
export function matchPerson<P extends { name: string; label?: string }>(spoken: string, people: P[]): P | undefined {
  for (const v of nameVariants(spoken)) {
    const hit = people.find((p) => p.name?.toLowerCase() === v || p.label?.toLowerCase() === v)
    if (hit) return hit
  }
  const said = sound(spoken)
  if (said.length < 3) return undefined
  const scored = people
    .map((p) => ({ p, d: Math.min(...[p.name, p.label].filter((x): x is string => !!x).map((x) => edits(said, sound(x)))) }))
    .filter(({ d }) => d <= Math.max(1, Math.floor(said.length / 4)))
    .sort((a, b) => a.d - b.d)
  return scored[0] && scored[0].d !== scored[1]?.d ? scored[0].p : undefined
}

/** "request 500 from mum" / "ask ravi for 200" → "@mum". */
const fromIn = (t: string) => {
  const n = t.match(/\bfrom (?:at )?([a-z][a-z0-9_.-]*)/)?.[1] ?? t.match(/\bask (?:at )?([a-z][a-z0-9_.-]*) for\b/)?.[1]
  return n && !NOT_NAME.has(n) ? `@${n}` : undefined
}

/** "@mum" / "to mum" / "send mum 500" → "@mum". */
export function toIn(t: string): string | undefined {
  const name =
    t.match(/@ ?([a-z0-9_.-]+)/)?.[1] ??
    t.match(/\bto (?:at )?([a-z][a-z0-9_.-]*)/)?.[1] ??
    t.match(/\b(?:send|pay|gift|transfer|give)(?: a gift to)? ([a-z][a-z0-9_.-]*)/)?.[1]
  return name && !NOT_NAME.has(name) ? `@${name.replace(/\.$/, '')}` : undefined
}

function daysIn(t: string): Days {
  const m = t.match(/\b(\d+|a|an|one|six|twelve|half a) ?(months?|years?)\b/)
  if (!m) return /last month/.test(t) ? '30' : '365'
  const n = ({ a: 1, an: 1, one: 1, six: 6, twelve: 12, 'half a': 0.5 } as Record<string, number>)[m[1]] ?? Number(m[1])
  const months = m[2].startsWith('year') ? n * 12 : n
  return months <= 2 ? '30' : months <= 8 ? '180' : '365'
}

/** "last 5 years" / "in 3 months" / "past week" / "this year" → days back, for price history. */
const NUM: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20,
}
export function sinceIn(t: string): number | undefined {
  const m = t.match(new RegExp(`\\b(\\d+|${Object.keys(NUM).join('|')})? ?(days?|weeks?|months?|years?)\\b`))
  if (!m || !/\b(last|past|in|over|since|ago|this|during)\b/.test(t)) return undefined
  const n = m[1] ? (NUM[m[1]] ?? Number(m[1])) : 1
  const per = m[2].startsWith('day') ? 1 : m[2].startsWith('week') ? 7 : m[2].startsWith('month') ? 30 : 365
  return Math.min(Math.max(1, n * per), 365 * 20) // ponytail: 20-year cap; coins younger than that answer from their first price
}

/** Alert level: "above 200" / "below 50k" / "hits $100" → price (+ dir when said). */
export function alertIn(t: string): Pick<Intent, 'price' | 'dir'> {
  const m = t.match(/\b(above|over|below|under|hits?|reach(?:es)?|drops? to|falls? to|goes to)\b/)
  const price = m ? amountIn(t.slice(m.index! + m[0].length)).amount : undefined
  if (!m || !price) return {}
  return { price, ...(/^(above|over)/.test(m[1]) ? { dir: 'above' as const } : /^(below|under|drop|fall)/.test(m[1]) ? { dir: 'below' as const } : {}) }
}
/** "weekly" / "every month" / "500 a week" → 'week'. */
export function everyIn(t: string): Intent['every'] {
  const m = t.match(/\b(?:every|per|a|each)(?: \d+)? (day|week|month|year)s?\b|\b(dai|week|month|year)ly\b/)
  return m ? ((m[1] ?? (m[2] === 'dai' ? 'day' : m[2])) as Intent['every']) : undefined
}
/** "every 2 weeks" → 2. */
export const everyNIn = (t: string) => Number(t.match(/\bevery (\d+) (?:day|week|month|year)s?\b/)?.[1]) || undefined
/** "for 2 years" / "for 6 months" → how long. */
export function forIn(t: string): { forN?: number; forUnit?: Intent['forUnit'] } {
  const m = t.match(/\bfor (\d+|a|an|one) (day|week|month|year)s?\b/)
  return m ? { forN: Number(m[1]) || 1, forUnit: m[2] as Intent['forUnit'] } : {}
}
/** "5 people" / "six friends" / "4 of us". */
const COUNT = new RegExp(`\\b(\\d+|${Object.keys(NUM).join('|')}) (people|persons|friends|members|shares|kids|of us)\\b`)
/** Name/goal said after the feature word, raw: "save for a bike" → "bike", "trip to goa" → "goa", "chore clean my room" → "clean my room". */
const LABEL = /\b(?:(?:sav(?:e|ing)(?: up)?|jar|goal) for (?:an? |the |my )?|trips? (?:to|for|called|named) |(?:add ?a ?|ada|adda)?chou?re?s? (?:for (?:my )?[a-z]+ )?(?:to |called |named )?:? ?)(.+)/
export const labelIn = (t: string) => t.match(LABEL)?.[1].split(/ (?:for|with|worth|of|and|every|each|by|reward|at|on)\b| ?[$₹€£\d,]/)[0].trim() || undefined
/** "for my son" / "give ravi" / "dad's birthday" → "@son"; else "to @ravi" (toIn). */
const whoIn = (t: string) => {
  // "for ravi to clean…" names ravi, not "clean": "for/give <name>" wins over toIn's "to <name>"
  const m = t.match(/\b(?:(?:for|give) my|give|for) (?!a\b|an\b|the\b|me\b|it\b)([a-z][a-z0-9_.-]*)|\b([a-z]+)'s birthday/)
  const n = m?.[1] ?? m?.[2]
  return n && !NOT_NAME.has(n) ? `@${n}` : toIn(t)
}

/** Text → intent. `pending` = the last intent that was missing something ("How much should I send to @mum?"):
 *  a follow-up like "500" or "mum" fills it in. */
export function parse(text: string, pending?: Intent | null): Intent {
  const t = norm(text)
  const coin = coinIn(t)
  const money = amountIn(t)
  const to = toIn(t)
  let fresh = classify(t, coin)
  // No verb heard ("1000 rupees to ravi"): an amount going to a person is a payment.
  if (fresh.kind === 'unknown' && money.amount && to) fresh = { kind: 'send' }
  if (pending && (fresh.kind === 'unknown' || (fresh.kind === 'price' && pending.kind !== 'send' && pending.kind !== 'gift'))) {
    const bare = /^@?[a-z][a-z0-9_.-]*$/.test(t) && !coin && !NOT_NAME.has(t.replace('@', '')) ? `@${t.replace('@', '')}` : undefined
    const add = { coin, ...money, to: to ?? (pending.kind === 'send' || pending.kind === 'gift' ? bare : undefined) }
    const filled = { ...pending, ...Object.fromEntries(Object.entries(add).filter(([, v]) => v !== undefined)) }
    if (JSON.stringify(filled) !== JSON.stringify(pending)) return filled
  }
  switch (fresh.kind) {
    case 'whatif': {
      const days = daysIn(t)
      return { kind: 'whatif', coin, ...money, days, since: sinceIn(t) ?? Number(days) } // any period ("5 years ago"); days = nearest screen tab
    }
    case 'send': case 'gift': return { kind: fresh.kind, to, ...money }
    case 'request': return { kind: 'request', to: to ?? fromIn(t), ...money }
    case 'buy': return { kind: 'buy', coin, ...money }
    case 'price': {
      const [, coin2] = coinsIn(t)
      return { kind: 'price', coin, ...(coin2 ? { coin2 } : { since: sinceIn(t) }) }
    }
    case 'open': {
      if (fresh.screen?.startsWith('/practice') || fresh.screen === '/perps') return fresh // paper trading: coin/amount/side/lev already read
      // Only what the screen's create form has (SCREENS 4th column); the label is cut out first so "trip to goa" isn't "to @goa".
      const want = SCREENS.find(([, r]) => r === fresh.screen)?.[3]?.split(' ') ?? []
      const raw = labelIn(t)
      const rest = raw ? t.replace(raw, ' ') : t
      const n = rest.match(COUNT)
      const all: Partial<Intent> = {
        coin, ...alertIn(t), ...amountIn(n ? rest.replace(n[0], ' ') : rest), to: whoIn(rest), every: everyIn(t), everyN: everyNIn(t), ...forIn(t),
        label: raw && raw[0].toUpperCase() + raw.slice(1), count: n ? (NUM[n[1]] ?? Number(n[1])) : undefined,
      }
      return { ...fresh, ...Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== undefined && want.includes(k === 'cur' ? 'amount' : k))) }
    }
    default: return fresh
  }
}

/** Every other Kin feature by voice: [words, route, spoken name, fields its create form takes from what was said].
 *  First match wins, so specific phrases come first. */
export const SCREENS: [RegExp, string, string, string?][] = [
  [/\b(price )?alerts?\b|\bnotify me\b|\btell me when\b|\blet me know when\b/, '/rates', 'Price alerts', 'coin price dir'],
  [/\b(savings? )?circles?\b|\bchit( fund)?\b|\bcommittee\b|\bkitty\b/, '/circle', 'Savings circles', 'amount every count'],
  [/\bjars?\b|\bsav(e|ing)\b.*\bfor\b|\bgoals?\b/, '/jars', 'Savings jars', 'label amount'],
  [/\b(family )?pots?\b|\bchip in\b|\bpool (money|together)\b/, '/pot', 'Family pots', 'to amount'],
  [/\btrips?\b|\bsplit\b|\bsettle up\b/, '/trips', 'Trips', 'label'],
  [/\ballowances?\b|\bpocket money\b|\b(give|son|daughter|kids?|child|children)\b.*(\b(a|per|every|each) (day|week|month)\b|\b(daily|weekly|monthly)\b)/, '/allowance', 'Allowance', 'to amount every everyN forN forUnit'],
  [/\bauto ?pay\b|\brecurring\b|\bsubscriptions?\b|\bbills?\b/, '/autopay', 'AutoPay', 'to amount every'],
  [/\b(?:add ?a ?|ada|adda)?chou?re?s?\b|\bhousework\b/, '/chores', 'Chores', 'to label amount'], // recognizer: "chor", "adachor\"
  [/\bbirthdays?\b/, '/birthdays', 'Birthdays', 'to'],
  [/\bred (packets?|envelopes?)\b|\bpackets?\b|\bang ?pao\b|\bshagun\b/, '/packet', 'Red packets', 'amount count'],
  [/\b(receive|get paid|my qr|my address|my code)\b/, '/receive', 'Receive'],
  [/\bscan\b/, '/scan', 'Scan to pay'],
  [/\bperps?\b|\bfutures\b|\bleverage\b|\blong or short\b/, '/perps', 'Practice perps'],
  [/\bpractice\b|\bpaper trad/, '/practice', 'Practice'],
  [/\bswap\b|\bexchange\b|\bconvert\b/, '/swap', 'Swap'],
  [/\btrad(e|ing)\b|\btrending\b|\bnew coins\b/, '/trade', 'Trade'],
  [/\bpeople\b|\bcontacts?\b|\bfriends\b/, '/contacts', 'People'],
  [/\bactivity\b|\bhistory\b|\btransactions?\b/, '/activity', 'Activity'],
  [/\bspend(s|ing)?\b|\bspent\b/, '/spends', 'Spends'],
  [/\bnotifications?\b|\binbox\b/, '/inbox', 'Notifications'],
  [/\btest money\b|\bfaucet\b|\bairdrop\b|\bfree money\b/, '/test-money', 'Get test money'],
  [/\bsettings?\b|\bcurrency\b|\bprivate mode\b|\bprofile\b/, '/me', 'Settings'],
]

function classify(t: string, coin?: string): Intent {
  if (/\bquiz\b/.test(t)) return { kind: 'quiz' }
  if (/\bportfolio\b|\bholdings?\b|what do i (own|hold)|where is my money|where's my money|break ?down|in detail|my (investments|coins|tokens|assets|crypto)\b/.test(t))
    return { kind: 'portfolio' }
  if (/\bbalance\b|how much (money )?(do|have) i (have|got)|how much i have|how much is in my/.test(t)) return { kind: 'balance' }
  if (/\bwhat if\b|\bif (i|i'd|id|i had)\b|\bago\b/.test(t) && (coin || /\b(put|invest|invested|bought|buy)\b/.test(t))) return { kind: 'whatif' }
  if (/\brequest\b|\bask (\w+ )?for (money|\d)|\bcollect\b/.test(t)) return { kind: 'request' }
  // Paper trading words win over "buy"/"sell": practice money must never open the real (mainnet) Swap.
  if (/\bpractice\b|\bpaper\b|\bpretend\b|\bfake money\b|\bdemo money\b/.test(t))
    return {
      kind: 'open',
      screen: /\bperps?\b|\bfutures\b|\bleverage\b|\b(long|short)\b/.test(t) ? '/perps' : coin ? `/practice/${coin}` : '/practice',
      coin, ...amountIn(t.replace(/\b\d+ ?x\b/g, ' ')),
      side: (t.match(/\b(buy|sell|long|short)\b/)?.[1] as Intent['side']) ?? undefined,
      lev: Number(t.match(/\b(\d+) ?(x|times)\b/)?.[1]) || undefined,
    }
  const verbs = t.replace(/\bauto ?pay\b/g, 'autopay') // "auto pay" names AutoPay, it isn't "pay"
  // A send that repeats ("send ravi 500 every week for 2 years") is an Allowance, not one payment.
  if (/\b(send|pay|give|transfer)\b/.test(verbs) && everyIn(t)) return { kind: 'open', screen: '/allowance' }
  if (/\b(gift|send|pay|transfer|buy)\b/.test(verbs) && !/\b(red packet|packet|envelope|shagun|ang ?pao)\b/.test(t)) {
    // money verbs keep their own intents below
  } else {
    const hit = SCREENS.find(([re]) => re.test(t))
    if (hit) return { kind: 'open', screen: hit[1] }
  }
  if (/\bgift\b/.test(t)) return { kind: 'gift' }
  if (/\b(send|pay|transfer|give)\b/.test(t)) return { kind: 'send' } // one-off "give ravi 500"; regular "…a week" is Allowance above
  if (/\bbuy\b/.test(t)) return { kind: 'buy' }
  if (coin) return { kind: 'price' }
  return { kind: 'unknown' }
}

/** What the intent still needs before it can run, if anything. */
export function missing(i: Intent): 'to' | 'amount' | 'coin' | null {
  if ((i.kind === 'send' || i.kind === 'gift') && !i.to) return 'to'
  if ((i.kind === 'buy' || i.kind === 'whatif') && !i.coin) return 'coin'
  if ((i.kind === 'send' || i.kind === 'gift' || i.kind === 'buy') && !i.amount) return 'amount'
  return null
}
