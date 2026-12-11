import * as Haptics from 'expo-haptics'
import { Pressable, Text, View } from 'react-native'
import { Ico } from '../Ico'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'] as const

/** Next amount string after a key press: ≤2 decimals, ≤9 whole digits, no leading zeros. */
export function press(v: string, k: string): string {
  if (k === '⌫') return v.slice(0, -1)
  if (k === '.') return v.includes('.') ? v : (v || '0') + '.'
  const [whole, frac] = v.split('.')
  if (frac !== undefined) return frac.length >= 2 ? v : v + k
  if (whole === '0') return k
  return whole.length >= 9 ? v : v + k
}

/** 3×4 number pad for amount entry (web components/core/Keypad.tsx). */
export function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <View className="flex-row flex-wrap">
      {KEYS.map((k) => (
        <View key={k} className="w-1/3 p-0.5">
          <Pressable
            onPress={() => (void Haptics.selectionAsync(), onChange(press(value, k)))}
            accessibilityRole="button"
            accessibilityLabel={k === '⌫' ? 'Delete' : k === '.' ? 'Decimal point' : k}
            className="h-16 items-center justify-center rounded-2xl active:scale-95 active:bg-surface-2"
          >
            {k === '⌫' ? <Ico name="backspace" size={26} /> : <Text className="font-sans-semibold text-2xl text-ink">{k}</Text>}
          </Pressable>
        </View>
      ))}
    </View>
  )
}
