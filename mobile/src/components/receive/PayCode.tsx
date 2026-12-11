import { Linking } from 'react-native'

/** Open WhatsApp with `text` ready to send; falls back to wa.me (opens the browser) when the app isn't installed. */
export const whatsApp = (text: string) =>
  Linking.openURL(`whatsapp://send?text=${encodeURIComponent(text)}`).catch(() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`))
