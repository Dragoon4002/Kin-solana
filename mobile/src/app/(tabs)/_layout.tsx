import { Stack } from 'expo-router'

export const unstable_settings = { initialRouteName: 'home' }

// Zen: no nav strip. Home is the hub; every other tab screen has a back arrow to /home. Paths unchanged
// (/home, /explore, /contacts, /activity, /me).
export default function TabsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />
}
