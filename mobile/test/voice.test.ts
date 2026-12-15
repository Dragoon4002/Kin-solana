import { describe, expect, it } from 'vitest'
import { amountIn, matchPerson, missing, parse } from '../src/lib/voice/intent'
import { agoText, say } from '../src/lib/voice/say'

const p = (t: string) => parse(t)

describe('voice intents', () => {
  it.each([
    ["how's solana doing", 'solana'],
    ["How’s Solana doing?", 'solana'],
    ['price of bonk', 'bonk'],
    ['what is BTC at', 'bitcoin'],
    ['bitcoin price', 'bitcoin'],
    ['how much is ether', 'ethereum'],
    ['what about dogwifhat', 'dogwifcoin'],
    ['jup price today', 'jupiter-exchange-solana'],
  ])('price: %s', (t, coin) => expect(p(t)).toEqual({ kind: 'price', coin }))

  it.each([
    ["if I'd put 1000 in bitcoin a year ago", 'bitcoin', 1000, '365'],
    ['what if I invested 500 in sol 6 months ago', 'solana', 500, '180'],
    ['what if I put 1,000 in eth 12 months ago', 'ethereum', 1000, '365'],
    ['what if i bought 2k of bonk a month ago', 'bonk', 2000, '30'],
    ['what if I had put 5000 into solana last year', 'solana', 5000, '365'],
    ['what if I invested 300 in btc six months ago', 'bitcoin', 300, '180'],
  ])('whatif: %s', (t, coin, amount, days) => expect(p(t)).toMatchObject({ kind: 'whatif', coin, amount, days }))

  it('whatif in dollars', () => expect(p('what if I put $100 in sol a year ago')).toMatchObject({ amount: 100, cur: 'USD' }))

  it.each(['quiz me', 'start the quiz', 'Quiz me please'])('quiz: %s', (t) => expect(p(t)).toEqual({ kind: 'quiz' }))

  it.each([
    ['send 500 to @mum', '@mum', 500, undefined],
    ['send mum 500', '@mum', 500, undefined],
    ['pay ravi 200 rupees', '@ravi', 200, 'INR'],
    ['send ₹1,500 to mum', '@mum', 1500, 'INR'],
    ['transfer 20 dollars to @ravi', '@ravi', 20, 'USD'],
    ['send $5 to at mum', '@mum', 5, 'USD'],
    ['send 1k to ravi', '@ravi', 1000, undefined],
    ['send mom 500 rupees', '@mom', 500, 'INR'],
  ])('send: %s', (t, to, amount, cur) => expect(p(t)).toMatchObject({ kind: 'send', to, amount, ...(cur ? { cur } : {}) }))

  it.each([
    ['gift 1000 to @ravi', '@ravi', 1000],
    ['send a gift of 500 to mum', '@mum', 500],
    ['gift ravi 250', '@ravi', 250],
  ])('gift: %s', (t, to, amount) => expect(p(t)).toMatchObject({ kind: 'gift', to, amount }))

  it.each([
    ['buy 1000 of sol', 'solana', 1000],
    ['buy bonk for 200 rupees', 'bonk', 200],
    ['buy 2k worth of jup', 'jupiter-exchange-solana', 2000],
  ])('buy: %s', (t, coin, amount) => expect(p(t)).toMatchObject({ kind: 'buy', coin, amount }))

  it.each(["what's my balance", 'how much do I have', 'how much money do I have', 'balance'])('balance: %s', (t) =>
    expect(p(t)).toEqual({ kind: 'balance' }))

  it.each(['hello', 'what time is it', 'tell me a joke', '', 'send', 'how much is it', 'raven', 'console'])('unknown or incomplete: %s', (t) => {
    const i = p(t)
    expect(['unknown', 'send']).toContain(i.kind)
    if (i.kind === 'send') expect(missing(i)).toBe('to')
  })

  it('no coin hidden in words (ravi ≠ ray, console ≠ sol)', () => {
    expect(p('pay ravi 10').coin).toBeUndefined()
    expect(p('console').kind).toBe('unknown')
  })
})

describe('missing slots and follow-ups', () => {
  it('send with no amount asks, then "500" fills it', () => {
    const first = p('send money to mum')
    expect(missing(first)).toBe('amount')
    expect(parse('500', first)).toMatchObject({ kind: 'send', to: '@mum', amount: 500 })
  })
  it('send with no recipient asks, then a bare name fills it', () => {
    const first = p('send 300')
    expect(missing(first)).toBe('to')
    expect(parse('ravi', first)).toMatchObject({ kind: 'send', to: '@ravi', amount: 300 })
  })
  it('buy with no coin, then "solana"', () => {
    const first = p('buy 1000')
    expect(missing(first)).toBe('coin')
    expect(parse('solana', first)).toMatchObject({ kind: 'buy', coin: 'solana', amount: 1000 })
  })
  it('a new full command beats the pending one', () => expect(parse('quiz me', p('send money to mum'))).toEqual({ kind: 'quiz' }))
  it('complete intents need nothing', () => expect(missing(p('send 500 to @mum'))).toBeNull())
})

describe('amounts', () => {
  it.each([
    ['1,000', 1000, undefined], ['1k', 1000, undefined], ['₹500', 500, 'INR'], ['rs 250', 250, 'INR'], ['$20', 20, 'USD'],
    ['20 bucks', 20, 'USD'], ['2 lakh', 200000, undefined], ['12.5', 12.5, undefined], ['500 rupees', 500, 'INR'],
    ['€20', 20, 'EUR'], ['10 pounds', 10, 'GBP'], ['5000 naira', 5000, 'NGN'], ['50 dirhams', 50, 'AED'],
  ])('%s', (t, amount, cur) => expect(amountIn(t)).toEqual(cur ? { amount, cur } : { amount }))
  it('time spans are not amounts', () => expect(amountIn('6 months ago')).toEqual({}))
})

describe('replies', () => {
  it('price', () => expect(say.price('Solana', '₹15,230.00', 3.21)).toBe('Solana is ₹15,230.00, up 3.2% today.'))
  it('down', () => expect(say.price('Bonk', '₹0.00170', -1.04)).toBe('Bonk is ₹0.00170, down 1.0% today.'))
  it('whatif', () =>
    expect(say.whatif('₹1,000.00', 'BTC', 'a year ago', '₹1,840.00')).toBe("If you'd put ₹1,000.00 into BTC a year ago, you'd have ₹1,840.00 today."))
  it('open send', () => expect(say.open('send', '₹500.00', '@mum')).toBe('Opening Send: ₹500.00 to @mum. Check and approve in your wallet.'))
  it('ask amount', () => expect(say.ask('send', 'amount', '@mum')).toBe('How much should I send to @mum?'))
  it('ask recipient', () => expect(say.ask('gift', 'to', '₹500.00')).toBe('Who should I gift ₹500.00 to?'))
})

describe('voice: fixes from phone test', () => {
  it('send mom 10 dollars keeps mom', () => expect(parse('Send mom 10 dollars')).toMatchObject({ kind: 'send', to: '@mom', amount: 10, cur: 'USD' }))
  it('mom finds a contact named mum or labelled Mom', () => {
    expect(matchPerson('@mom', [{ name: 'ravi' }, { name: 'mum' }])?.name).toBe('mum')
    expect(matchPerson('mom', [{ name: 'priya_k', label: 'Mom' }])?.name).toBe('priya_k')
    expect(matchPerson('ravi', [{ name: 'mum' }])).toBeUndefined()
  })
  it('price over a period', () => {
    expect(parse('What is the price difference of Solana in last 5 years')).toMatchObject({ kind: 'price', coin: 'solana', since: 1825 })
    expect(parse('how did bonk do in the past week')).toMatchObject({ kind: 'price', coin: 'bonk', since: 7 })
    expect(parse("how's solana doing").since).toBeUndefined()
  })
  it('two coins → compare', () =>
    expect(parse('What is the price difference between Solana and JUP')).toMatchObject({ kind: 'price', coin: 'solana', coin2: 'jupiter-exchange-solana' }))
  it('agoText', () => {
    expect(agoText(1825)).toBe('5 years ago')
    expect(agoText(30)).toBe('a month ago')
    expect(agoText(7)).toBe('a week ago')
  })
})

describe('voice: every coin by name and common mishearing', () => {
  const said: [string, string][] = [
    ['price of bonk', 'bonk'], ['price of bunk', 'bonk'], ['how is dog with hat', 'dogwifcoin'], ['price of whiff', 'dogwifcoin'],
    ['how is jito doing', 'jito-governance-token'], ['price of pyth network', 'pyth-network'], ['price of radium', 'raydium'],
    ['price of render', 'render-token'], ['how is etherium', 'ethereum'], ['price of bit coin', 'bitcoin'], ['how is jupyter', 'jupiter-exchange-solana'],
  ]
  for (const [t, id] of said) it(t, () => expect(parse(t)).toMatchObject({ kind: 'price', coin: id }))
  it('compare bonk and wif', () => expect(parse('difference between bonk and dog wif hat')).toMatchObject({ coin: 'bonk', coin2: 'dogwifcoin' }))
  it('compare sol and bonk', () => expect(parse('compare solana with bonk')).toMatchObject({ coin: 'solana', coin2: 'bonk' }))
})

describe('voice: what if over any period, WIF heard many ways', () => {
  it('5 years', () => expect(parse('what if I put 1000 in bitcoin 5 years ago')).toMatchObject({ kind: 'whatif', coin: 'bitcoin', amount: 1000, since: 1825 }))
  it('a year still 365', () => expect(parse('what if I put 500 in sol a year ago')).toMatchObject({ since: 365 }))
  it('6 months', () => expect(parse('what if I invested 200 in bonk 6 months ago')).toMatchObject({ since: 180 }))
  for (const t of ['difference between bonk and dogwithhat', 'difference between bonk and dog with that', 'difference between bonk and dog wifi hat'])
    it(t, () => expect(parse(t)).toMatchObject({ coin: 'bonk', coin2: 'dogwifcoin' }))
})

describe('voice: portfolio in detail', () => {
  for (const t of ["what's my portfolio", 'show my holdings', 'what do I own', 'where is my money', 'my balance in detail', 'breakdown of my money'])
    it(t, () => expect(parse(t).kind).toBe('portfolio'))
  it('plain balance stays balance', () => expect(parse("what's my balance").kind).toBe('balance'))
  it('sentence', () =>
    expect(say.portfolio('₹5,000.00', ['wallet ₹3,000.00', 'savings jars ₹2,000.00'], '₹200.00', ['0.5 SOL worth ₹4,100.00'], 2)).toBe(
      'In Kin you have ₹5,000.00: wallet ₹3,000.00, savings jars ₹2,000.00. ₹200.00 is on its way to you. On mainnet you hold 0.5 SOL worth ₹4,100.00, and 2 other tokens.'))
})

describe('voice: phone test round 3', () => {
  for (const [t, d] of [['what if I put 1000 in bitcoin 8 years ago', 2920], ['what if I put 1000 in bitcoin eight years ago', 2920], ['what if I put 1000 in bitcoin 11 years ago', 4015], ['price of bitcoin in the last eleven years', 4015]] as const)
    it(t, () => expect(parse(t).since).toBe(d))
  for (const t of ['difference between monk and dogwifhat', 'difference between bonk and W.I.F.', 'difference between bonk and w i f', 'difference between bonk and dog whiff hat'])
    it(t, () => expect(parse(t)).toMatchObject({ coin: 'bonk', coin2: 'dogwifcoin' }))
  it('decimals survive', () => expect(amountIn('send 1.5 dollars')).toMatchObject({ amount: 1.5 }))
})

describe('voice: every feature', () => {
  it.each([
    ['set a price alert for solana', '/rates'], ['tell me when bitcoin goes above 100k', '/rates'], ['open my savings circle', '/circle'],
    ['I want to save for a bike', '/jars'], ['show the family pot', '/pot'], ['give my son pocket money', '/allowance'],
    ['set up autopay for rent', '/autopay'], ['add a chore', '/chores'], ['upcoming birthdays', '/birthdays'], ['split the trip bill', '/trips'],
    ['make a red packet', '/packet'], ['show my qr code', '/receive'], ['scan a code', '/scan'], ['open futures', '/perps'],
    ['paper trading', '/practice'], ['open swap', '/swap'], ['what is trending', '/trade'], ['show my contacts', '/contacts'],
    ['transaction history', '/activity'], ['how much did I spend this month', '/spends'], ['open notifications', '/inbox'],
    ['get test money', '/test-money'], ['change my currency', '/me'],
  ])('%s', (t, screen) => expect(parse(t)).toMatchObject({ kind: 'open', screen }))
  it('request with person and amount', () => expect(parse('request 500 rupees from mum')).toMatchObject({ kind: 'request', to: '@mum', amount: 500, cur: 'INR' }))
  it('ask x for money', () => expect(parse('ask ravi for 200')).toMatchObject({ kind: 'request', to: '@ravi', amount: 200 }))
  it('money verbs still win', () => {
    expect(parse('send mum 500 for the trip').kind).toBe('send')
    expect(parse('buy 200 of bonk').kind).toBe('buy')
    expect(parse('price of solana').kind).toBe('price')
  })
})

describe('voice: sounds-alike names', () => {
  const people = [{ name: 'ravi' }, { name: 'dragoon' }, { name: 'mum' }, { name: 'priya_k', label: 'Priya' }]
  it.each([['rabi', 'ravi'], ['@rabi', 'ravi'], ['dragon', 'dragoon'], ['mom', 'mum'], ['pria', 'priya_k'], ['ravee', 'ravi']])('%s → %s', (said, name) =>
    expect(matchPerson(said, people)?.name).toBe(name))
  it('no wild guesses', () => {
    expect(matchPerson('bob', people)).toBeUndefined()
    expect(matchPerson('alexander', people)).toBeUndefined()
  })
  it('tie → no guess', () => expect(matchPerson('rami', [{ name: 'ravi' }, { name: 'ramu' }])).toBeUndefined())
})

describe('voice: open screens pre-filled', () => {
  it.each([
    ['tell me when solana goes above 200', { screen: '/rates', coin: 'solana', price: 200, dir: 'above' }],
    ['alert me if bitcoin drops below 50k', { screen: '/rates', coin: 'bitcoin', price: 50000, dir: 'below' }],
    ['let me know when bonk hits $1', { screen: '/rates', coin: 'bonk', price: 1 }],
    ['give my son 500 pocket money every week', { screen: '/allowance', to: '@son', amount: 500, every: 'week' }],
    ['start an allowance to ravi of 2000 rupees monthly', { screen: '/allowance', to: '@ravi', amount: 2000, cur: 'INR', every: 'month' }],
    ['I want to save for a bike', { screen: '/jars', label: 'Bike' }],
    ['save for a new phone 20k', { screen: '/jars', label: 'New phone', amount: 20000 }],
    ['family pot for my mom 5000', { screen: '/pot', to: '@mom', amount: 5000 }],
    ['start a savings circle with 5 friends 1000 each weekly', { screen: '/circle', count: 5, amount: 1000, every: 'week' }],
    ['new trip to goa', { screen: '/trips', label: 'Goa' }],
    ['add a chore clean my room for 50', { screen: '/chores', label: 'Clean my room', amount: 50 }],
    ['chore for my son to wash the car reward 100', { screen: '/chores', to: '@son', label: 'Wash the car', amount: 100 }],
    ['set up autopay of 15000 to landlord every month', { screen: '/autopay', to: '@landlord', amount: 15000, every: 'month' }],
    ['red packet of 1000 for six people', { screen: '/packet', amount: 1000, count: 6 }],
    ["add my dad's birthday", { screen: '/birthdays', to: '@dad' }],
  ])('%s', (t, want) => expect(parse(t)).toEqual({ kind: 'open', ...want }))
  it('only fields the screen takes', () => expect(parse('open trips to goa with ravi 500')).toEqual({ kind: 'open', screen: '/trips', label: 'Goa' }))
  it('bare open stays bare', () => expect(parse('open my savings circle')).toEqual({ kind: 'open', screen: '/circle' }))
  it('reply names what was filled', () => {
    expect(say.screen('Price alerts', say.filled({ sym: 'SOL', price: 200, dir: 'above' }), '/rates')).toBe('Opening Price alerts: SOL above $200. Check and tap Set alert.')
    expect(say.screen('Allowance', say.filled({ money: '₹500.00', every: 'week', to: '@son' }), '/allowance')).toBe('Opening Allowance: ₹500.00 every week, for @son. Check and tap Start allowance.')
    expect(say.screen('Savings jars', say.filled({ label: 'Bike', money: '₹5,000.00' }), '/jars')).toBe('Opening Savings jars: Bike, ₹5,000.00. Check and tap Start saving.')
    expect(say.screen('Red packets', say.filled({ money: '₹1,000.00', count: 6 }), '/packet')).toBe('Opening Red packets: ₹1,000.00, 6 people. Check and tap Put money in.')
    expect(say.screen('Swap')).toBe('Opening Swap.')
  })
})

describe('voice: spoken numbers', () => {
  it.each([
    ['gift dragon hundred dollar', 100], ['send mum a hundred rupees', 100], ['send ravi two hundred and fifty', 250],
    ['pay mum five thousand', 5000], ['send mum twenty five dollars', 25], ['gift ravi one dollar', 1], ['send mum 2 lakh', 200000],
  ])('%s → %d', (t, amount) => expect(parse(t).amount).toBe(amount))
  it('gift dragon hundred dollar', () => expect(parse('gift Dragon hundred dollar')).toMatchObject({ kind: 'gift', to: '@dragon', amount: 100, cur: 'USD' }))
  it('words without numbers stay', () => {
    expect(parse('what if I put 1000 in bitcoin a year ago')).toMatchObject({ since: 365, amount: 1000 })
    expect(parse('send mum and dad money').amount).toBeUndefined()
  })
  it('number words for periods', () => expect(parse('what if I put five hundred in sol eight years ago')).toMatchObject({ amount: 500, since: 2920 }))
})

describe('voice: chore person', () => {
  it('chore for ravi to clean his room', () => expect(parse('add a chore for ravi to clean his room')).toMatchObject({ kind: 'open', screen: '/chores', to: '@ravi' }))
})

describe('voice: dropped verb', () => {
  it('10 hundred rupees to Ravi', () => expect(parse('10 hundred rupees to Ravi')).toMatchObject({ kind: 'send', to: '@ravi', amount: 1000, cur: 'INR' }))
  it('500 to mum', () => expect(parse('500 to mum')).toMatchObject({ kind: 'send', to: '@mum', amount: 500 }))
  it('5 hundred dollars', () => expect(amountIn('5 hundred dollars')).toEqual({ amount: 500, cur: 'USD' }))
})

describe('voice: practice never touches real money', () => {
  it('buy sol in practice', () => expect(parse('buy 100 dollars of sol in practice')).toMatchObject({ kind: 'open', screen: '/practice/solana' }))
  it('paper trade bonk', () => expect(parse('paper trade bonk')).toMatchObject({ kind: 'open', screen: '/practice/bonk' }))
  it('practice long sol', () => expect(parse('practice going long on sol')).toMatchObject({ kind: 'open', screen: '/perps' }))
  it('real buy stays swap', () => expect(parse('buy 100 of sol').kind).toBe('buy'))
})

describe('voice: last round fixes', () => {
  it('give my son 500 a week', () => expect(parse('give my son 500 a week')).toMatchObject({ kind: 'open', screen: '/allowance', to: '@son', amount: 500, every: 'week' }))
  it('save 5000 for a bike', () => expect(parse('save 5000 for a bike')).toMatchObject({ kind: 'open', screen: '/jars', amount: 5000 }))
  it('auto pay 200 to mum every month', () => expect(parse('auto pay 200 to mum every month')).toMatchObject({ kind: 'open', screen: '/autopay', amount: 200, every: 'month' }))
  it('practice buy sol', () => expect(parse('Buy 100 dollars of Sol in practice')).toMatchObject({ screen: '/practice/solana', side: 'buy', amount: 100, cur: 'USD' }))
  it('sole heard', () => expect(parse('buy 100 of sole in practice')).toMatchObject({ screen: '/practice/solana' }))
  it('perps short btc 10x', () => expect(parse('practice short bitcoin 200 dollars at 10x')).toMatchObject({ screen: '/perps', coin: 'bitcoin', side: 'short', lev: 10, amount: 200 }))
})

describe('voice: give anyone a regular amount', () => {
  it('give Ravi 500 Dollars a week', () => expect(parse('give Ravi 500 Dollars a week')).toMatchObject({ kind: 'open', screen: '/allowance', to: '@ravi', amount: 500, cur: 'USD', every: 'week' }))
  it('give mum 1000 monthly', () => expect(parse('give mum 1000 monthly')).toMatchObject({ screen: '/allowance', to: '@mum', every: 'month' }))
  it('one-off give stays a payment', () => expect(parse('give ravi 500').kind).not.toBe('open'))
})
describe('voice: one-off give', () => {
  it('give ravi 500', () => expect(parse('give ravi 500')).toMatchObject({ kind: 'send', to: '@ravi', amount: 500 }))
})

describe('voice: repeating send → allowance', () => {
  it('send ravi 500 every week for 2 years', () =>
    expect(parse('Send ravi 500 every week for 2 years')).toMatchObject({ kind: 'open', screen: '/allowance', to: '@ravi', amount: 500, every: 'week', forN: 2, forUnit: 'year' }))
  it('pay mum 100 every 2 weeks for 6 months', () =>
    expect(parse('pay mum 100 every 2 weeks for 6 months')).toMatchObject({ screen: '/allowance', amount: 100, every: 'week', everyN: 2, forN: 6, forUnit: 'month' }))
  it('plain send still send', () => expect(parse('send ravi 500').kind).toBe('send'))
})

describe('voice: chore as the phone hears it', () => {
  it.each(['adachor for Ravi to clean his room for 50', 'add a chor for ravi to clean his room for 50', 'add a chore for ravi to clean his room for 50'])('%s', (t) =>
    expect(parse(t)).toMatchObject({ kind: 'open', screen: '/chores', to: '@ravi', amount: 50, label: 'Clean his room' }))
  it('anchor is not a chore', () => expect(parse('anchor').kind).toBe('unknown'))
})
