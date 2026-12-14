import { useEffect } from 'react'
import { Platform } from 'react-native'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { toMobile } from './social/inbox'

// Push for the installed app: permission + Expo push token, and tap → open the screen in data.url.
// Server sends via Expo (app/src/lib/server/push.ts sendExpo).

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

/** Asks for notification permission, then returns the Expo push token — or null when not allowed, not a real device,
 * or the build has no EAS projectId / FCM (alerts then arrive in Kin's Notifications only). */
export async function getPushToken(): Promise<string | null> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
  if (!Device.isDevice) return null
  if (Platform.OS === 'android') {
    // eslint-disable-next-line import/namespace -- re-exported enum; tsc resolves it, the lint resolver doesn't
    await Notifications.setNotificationChannelAsync('default', { name: 'Alerts', importance: Notifications.AndroidImportance.HIGH })
  }
  let { granted } = await Notifications.getPermissionsAsync()
  if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted
  if (!granted || !projectId) return null
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data
  } catch {
    return null
  }
}

/** Mount once (root layout): tapping a notification opens its data.url (also on cold start). */
export function usePushRouting() {
  const res = Notifications.useLastNotificationResponse()
  useEffect(() => {
    const url = res?.notification.request.content.data?.url
    if (typeof url === 'string' && url.startsWith('/')) router.push(toMobile(url)) // web urls: unknown screens open Home
  }, [res])
}
