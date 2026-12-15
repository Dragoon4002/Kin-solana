// Voice assistant replies: one sentence per answer, money already formatted by the caller.

export const AGO = { '30': 'a month ago', '180': '6 months ago', '365': 'a year ago' } as const
const SCREEN = { send: 'Send', gift: 'Gift', buy: 'Swap' } as const
/** Create button on each voice-filled screen. */
const TAP: Record<string, string> = {
  '/rates': 'Set alert', '/allowance': 'Start allowance', '/jars': 'Start saving', '/pot': 'Start pot', '/circle': 'Start circle',
  '/trips': 'Start trip', '/chores': 'Post chore', '/autopay': 'Start Autopay', '/packet': 'Put money in', '/birthdays': 'Save birthday',
}

export const say = {
  price: (name: string, price: string, change: number) =>
    `${name} is ${price}, ${change >= 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(1)}% today.`,
  whatif: (put: string, sym: string, ago: string, now: string) =>
    `If you'd put ${put} into ${sym} ${ago}, you'd have ${now} today.`,
  since: (name: string, then: string, ago: string, now: string, change: number) =>
    `${name} was ${then} ${ago}. It's ${now} now, ${change >= 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(0)}%.`,
  compare: (a: string, pa: string, b: string, pb: string, ratio: string) =>
    `${a} is ${pa} and ${b} is ${pb}. One ${a} is worth about ${ratio} ${b}.`,
  noPerson: (name: string) => `I couldn't find ${name} in your people. Say their Kin name, like "at mum".`,
  quiz: 'Starting the money quiz.',
  /** what = filled(…); route picks the button to tap. */
  screen: (name: string, what = '', route = '') =>
    what && TAP[route] ? `Opening ${name}: ${what}. Check and tap ${TAP[route]}.` : `Opening ${name}.`,
  /** "SOL above $200", "₹500.00 every week, for @son", "Bike, ₹5,000.00". Alert levels are dollars (the alerts screen is in $). */
  filled: ({ label, sym, price, dir, money, every, to, count }: { label?: string; sym?: string; price?: number; dir?: string; money?: string; every?: string; to?: string; count?: number }) =>
    [
      label,
      sym && price ? `${sym} ${dir ?? 'at'} $${price.toLocaleString('en-US')}` : sym,
      [money, every && `every ${every}`].filter(Boolean).join(' '),
      to && `for ${to}`,
      count && `${count} people`,
    ].filter(Boolean).join(', '),
  request: (amount: string, who?: string) => `Opening Request${amount ? `: ${amount}` : ''}${who ? ` from ${who}` : ''}.`,
  open: (kind: keyof typeof SCREEN, amount: string, what: string) =>
    `Opening ${SCREEN[kind]}: ${amount} ${kind === 'buy' ? 'of' : 'to'} ${what}. Check and approve in your wallet.`,
  ask: (kind: string, need: 'to' | 'amount' | 'coin', what = '') =>
    need === 'coin' ? (kind === 'buy' ? 'Which coin should I buy?' : 'Which coin? Try Bitcoin or Solana.')
      : need === 'to' ? `Who should I ${kind} ${what ? `${what} ` : ''}to?`
        : `How much should I ${kind} ${kind === 'buy' ? 'of' : 'to'} ${what}?`,
  cantBuy: (sym: string) => `You can't buy ${sym} in Kin yet. Try SOL, JUP or BONK.`,
  balance: (amount: string) => `You have ${amount}.`,
  /** places/tokens = ["Wallet ₹500.00", "0.5 SOL ₹4,100.00"…], already formatted; empty parts are left out. */
  portfolio: (total: string, places: string[], coming: string | null, tokens: string[], others: number) =>
    [
      `In Kin you have ${total}${places.length > 1 ? `: ${places.join(', ')}` : ''}.`,
      coming ? `${coming} is on its way to you.` : '',
      tokens.length ? `On mainnet you hold ${tokens.join(', ')}${others ? `, and ${others} other token${others > 1 ? 's' : ''}` : ''}.` : '',
    ].filter(Boolean).join(' '),
  hidden: 'Your balance is hidden. Turn off private mode to hear it.',
  connect: 'Connect your wallet first.',
  unknown: "Sorry, I didn't get that. Try one of these.",
  offline: "Couldn't reach prices. Try again in a moment.",
}

/** 1825 → "5 years ago", 90 → "3 months ago", 7 → "a week ago". */
export function agoText(days: number): string {
  const [n, unit] = days >= 365 ? [Math.round(days / 365), 'year'] : days >= 30 ? [Math.round(days / 30), 'month'] : days >= 7 ? [Math.round(days / 7), 'week'] : [days, 'day']
  return n === 1 ? `a ${unit} ago` : `${n} ${unit}s ago`
}
