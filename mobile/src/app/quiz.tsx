import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Loading } from '../components/programs/kit'
import { Amount, Button, Chip, ErrorText, Screen } from '../components/ui'
import { usd } from '../lib/market'
import { claimQuiz, QUIZ_PRIZE, quiz, quizClaimed, useBook, useMarkets, type Question } from '../lib/practice'
import { useRates } from '../lib/rates'

// Daily money quiz: 5 questions built from live CoinGecko prices. Right answers add practice cash, once a day.

export default function Quiz() {
  useRates()
  const book = useBook()
  const markets = useMarkets()
  const [qs, setQs] = useState<Question[] | null>(null)
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [right, setRight] = useState(0)
  const [won, setWon] = useState<number | null>(null)
  if (!qs && markets.data) setQs(quiz(markets.data, usd)) // freeze the questions: the 60 s price refresh mustn't change them mid-quiz

  const q = qs?.[at]
  const finished = !!qs && at >= qs.length
  const claimed = quizClaimed(book)

  function choose(i: number) {
    if (picked !== null || !q) return
    setPicked(i)
    if (i === q.answer) setRight((r) => r + 1)
    Haptics.notificationAsync(i === q.answer ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {})
  }
  function next() {
    setPicked(null)
    setAt((a) => a + 1)
    if (qs && at + 1 >= qs.length) setWon(claimQuiz(right))
  }

  const footer = finished ? (
    <Button title="Spend it in Practice" onPress={() => router.replace('/practice')} />
  ) : q ? (
    <Button title={at + 1 < (qs?.length ?? 0) ? 'Next question' : 'See my score'} disabled={picked === null} onPress={next} />
  ) : null

  return (
    <Screen credit title="Money quiz" back="/trading" footer={footer}>
      {markets.isError ? <ErrorText>{"Couldn't load prices. Try again in a moment."}</ErrorText> : !qs ? <Loading /> : null}

      {q ? (
        <View className="gap-4">
          <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">{`Question ${at + 1} of ${qs!.length}`}</Text>
          <Text className="font-sans-bold text-2xl text-ink">{q.q}</Text>
          <View className="gap-2">
            {q.options.map((o, i) => {
              const tone = picked === null ? 'bg-surface' : i === q.answer ? 'bg-good-soft' : i === picked ? 'bg-bad-soft' : 'bg-surface'
              return (
                <Pressable key={o} accessibilityRole="button" onPress={() => choose(i)} className={`h-14 justify-center rounded-2xl px-4 active:scale-[0.98] ${tone}`}>
                  <Text className="font-sans-semibold text-base text-ink">{o}</Text>
                </Pressable>
              )
            })}
          </View>
          {picked !== null ? <Chip tone={picked === q.answer ? 'good' : 'bad'}>{picked === q.answer ? 'Right!' : 'Not this time'}</Chip> : null}
        </View>
      ) : null}

      {finished ? (
        <View className="items-center gap-3 py-6">
          <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Your score</Text>
          <Amount value={`${right} / ${qs!.length}`} size="xl" />
          <Text className="text-center font-sans text-sm text-muted">
            {won ? `${usd(won)} of practice cash added.` : won === 0 && right ? "You've already claimed today's prize. Come back tomorrow." : 'No prize this time. Come back tomorrow.'}
          </Text>
        </View>
      ) : null}

      {!finished && qs ? (
        <Text className="font-sans text-xs text-muted">
          {claimed ? 'Prize already claimed today: play for fun.' : `Each right answer adds ${usd(QUIZ_PRIZE)} of practice cash (once a day). Not real money.`}
        </Text>
      ) : null}
    </Screen>
  )
}
