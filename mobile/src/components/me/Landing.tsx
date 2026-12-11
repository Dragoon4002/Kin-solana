import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Kinko } from '../kinko/Kinko'
import { Amount, Chip, Ico, IconTile, KinMark, type IconName } from '../ui'

// Signed-out welcome (web components/landing/Landing.tsx), phone-width. CTAs live in the Screen footer.
// ponytail: scroll-pinned Journey story, user count and app-download buttons skipped (we are the app).

const STEPS: [IconName, string, string][] = [
  ['safe', 'Log in with an app you already use', 'No forms. Ready in seconds.'],
  ['qr', 'Send by @name or QR', 'Pick someone you love. They get it in a second.'],
  ['sparkle', 'Money that behaves', 'Allowances that grow, pots that pay, jars that save.'],
]

const FEATURES: [IconName, string, string][] = [
  ['allowance', 'Live allowance', 'Grows every second for your kid abroad.'],
  ['circle', 'Savings circles', 'Save together, take turns getting paid.'],
  ['pot', 'Family pot', 'Siblings chip in for mum and dad.'],
  ['jars', 'Savings jars', 'Put a little aside for big dreams.'],
  ['chores', 'Chores', 'Kids finish a task, get paid on your OK.'],
  ['bill', 'Pay a bill', 'Rent, school, hospital. Paid straight there.'],
  ['invoice', 'Invoices', 'Get paid by clients anywhere.'],
  ['gift', 'Gifts', 'Money that opens on the big day.'],
]

const WHO: [IconName, string, string][] = [
  ['family', 'Working abroad', 'Send home every month without losing a cut.'],
  ['education', 'Parents of students', 'Cover books, rent and emergencies overseas.'],
  ['together', 'Communities', 'Run your savings circle with no one holding the cash.'],
]

const FACTS: [string, string, string][] = [
  ['6.5%', 'average cost to send $200 across borders', 'World Bank, Remittance Prices Worldwide, Q1 2025'],
  ['1 in 3', 'cross-border payment services deliver within an hour', 'FSB progress report, 2025'],
  ['$0', 'to send with Kin. Arrives in a second', 'Kin'],
]

const FAQ: [string, string][] = [
  ['Is it really free?', 'Yes. Sending money to family costs nothing.'],
  ['Is my money safe?', 'Only you can move it. You confirm every payment yourself.'],
  ['Who can I send to?', "Anyone, anywhere. If they're not on Kin yet, send them a link."],
]

const eyebrow = 'font-sans-semibold text-xs uppercase tracking-widest text-muted'
const h2 = 'font-display text-4xl leading-[40px] text-ink'
const card = 'rounded-[28px] border border-line bg-surface'

/** Kin logo + wordmark (web header). */
export function Wordmark() {
  const brand = useCSSVariable('--color-brand')
  return (
    <View className="flex-row items-center gap-2">
      <KinMark color={String(brand)} />
      <Text className="font-display text-4xl leading-[40px] text-brand">kin</Text>
    </View>
  )
}

function Faq({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false)
  return (
    <View className="border-b border-line">
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} className="min-h-14 flex-row items-center justify-between gap-4 py-4">
        <Text className="flex-1 font-sans-semibold text-base text-ink">{q}</Text>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Ico name="chevron" className="text-muted" />
        </View>
      </Pressable>
      {open ? <Text className="pb-4 font-sans text-base text-muted">{a}</Text> : null}
    </View>
  )
}

export function Landing() {
  return (
    <>
      <Wordmark />

      {/* Hero */}
      <View className="gap-5 pt-4">
        <Text className="font-display text-[52px] leading-[54px] tracking-tight text-ink">
          Money for the people you <Text className="text-brand">love</Text>, anywhere.
        </Text>
        <Text className="font-sans text-lg text-muted">Send dollars home in a second. Free, every time. Then set it to save, share and grow on its own.</Text>
        <Text className="font-sans text-sm text-muted">No forms. No fees.</Text>
      </View>
      <View className="items-center py-4">
        {/* web blur-3xl halo; RN has no blur, so a faint disc */}
        <View className="h-[216px] w-[252px] items-center justify-center">
          <View className="absolute h-[198px] w-[234px] rounded-full bg-brand-soft" />
          <Kinko size={180} mood="happy" />
        </View>
        <View className={`-mt-4 w-64 gap-1 p-4 ${card}`}>
          <Text className="font-sans text-sm text-muted">Sent to @mama</Text>
          <Amount value="$50.00" size="md" />
          <View className="mt-1">
            <Chip tone="good">Delivered ✓</Chip>
          </View>
        </View>
      </View>

      {/* Why Kin */}
      <View className="gap-2 pt-10">
        <Text className={eyebrow}>Why Kin</Text>
        <Text className={h2}>Why does $200 take a week to get home?</Text>
        <Text className="font-sans text-lg text-muted">Your bank, a bank in New York, a rate desk, her bank. Every stop takes a cut and a day.</Text>
      </View>
      {FACTS.map(([big, what, src]) => (
        <View key={big} className={`gap-2 p-5 ${card}`}>
          <Text className="font-display text-5xl leading-[48px] text-ink">{big}</Text>
          <Text className="font-sans-semibold text-base text-ink">{what}</Text>
          <Text className="font-sans text-xs text-muted">{src}</Text>
        </View>
      ))}

      {/* How it works */}
      <View className="gap-2 pt-10">
        <Text className={eyebrow}>How it works</Text>
        <Text className={h2}>Three steps. That&apos;s it.</Text>
      </View>
      {STEPS.map(([icon, title, sub], i) => (
        <View key={title} className={`flex-row gap-4 p-5 ${card}`}>
          <IconTile name={icon} tone={i === 0 ? 'brand' : 'neutral'} />
          <View className="flex-1">
            <Text className="font-sans text-sm text-muted">Step {i + 1}</Text>
            <Text className="font-sans-semibold text-base text-ink">{title}</Text>
            <Text className="mt-1 font-sans text-sm text-muted">{sub}</Text>
          </View>
        </View>
      ))}

      {/* Features */}
      <View className="gap-2 pt-10">
        <Text className={eyebrow}>More than sending</Text>
        <Text className={h2}>Money that does the work for you.</Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-3">
        {FEATURES.map(([icon, title, sub]) => (
          <View key={title} className={`w-[48.5%] gap-3 p-4 ${card}`}>
            <IconTile name={icon} size={44} />
            <View>
              <Text className="font-sans-semibold text-base text-ink">{title}</Text>
              <Text className="mt-0.5 font-sans text-sm text-muted">{sub}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Who it's for */}
      <View className="-mx-5 mt-10 gap-6 bg-surface-2 px-5 py-12">
        <Text className={h2}>Built for families across borders.</Text>
        {WHO.map(([icon, title, sub]) => (
          <View key={title} className="flex-row items-start gap-4">
            <View className="size-12 items-center justify-center rounded-2xl bg-surface">
              <Ico name={icon} size={22} />
            </View>
            <View className="flex-1">
              <Text className="font-sans-semibold text-base text-ink">{title}</Text>
              <Text className="mt-1 font-sans text-sm text-muted">{sub}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Trust */}
      <View className="items-center gap-6 py-10">
        <Text className="text-center font-display text-3xl leading-[36px] text-ink">Your money is yours. No fees, delivered in a second.</Text>
        <View className="flex-row flex-wrap justify-center gap-2">
          <Chip icon="safe">Only you can move it</Chip>
          <Chip icon="dollar">Free to send</Chip>
          <Chip icon="check">Delivered ✓</Chip>
        </View>
      </View>

      {/* FAQ */}
      <Text className={h2}>Questions</Text>
      <View className="border-t border-line">
        {FAQ.map(([q, a]) => (
          <Faq key={q} q={q} a={a} />
        ))}
      </View>

      {/* Closing */}
      <View className={`mt-6 items-center gap-4 px-5 py-10 ${card}`}>
        <Kinko size={88} mood="celebrate" />
        <Text className={`${h2} text-center`}>Your family, one tap away.</Text>
      </View>
      <Text className="mt-4 text-center font-sans text-sm text-muted">Kin · Money for the people you love</Text>
    </>
  )
}
