import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { Pressable, Text } from 'react-native'

/** Small pill that copies `text` and flips to "Copied" for 1.5s. */
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    await Clipboard.setStringAsync(text)
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Copy account" onPress={copy} className="h-12 px-5 rounded-full bg-surface-2 items-center justify-center active:opacity-70">
      <Text className="font-sans-semibold text-sm text-ink">{copied ? 'Copied' : 'Copy'}</Text>
    </Pressable>
  )
}
