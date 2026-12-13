import '../global.css'

import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif'
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppIdentity, createSolanaDevnet, MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { Uniwind } from 'uniwind'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { WalletBridge, walletCache } from '../lib/chain/account'
import { usePushRouting } from '../lib/push'
import { RPC_URL } from '../lib/chain/chain'

// Devnet only (lib/chain/chain.ts). The wallet app shows this identity when asked to connect or approve.
const devnet = { ...createSolanaDevnet(), url: RPC_URL }
export const identity: AppIdentity = { name: 'Kin', uri: 'https://getkin.space', icon: 'favicon.ico' }
const queryClient = new QueryClient()
Uniwind.setTheme('light') // light only, whatever the phone's setting

function PushRouting() {
  usePushRouting()
  return null
}

export default function Layout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    InstrumentSerif_400Regular,
  })
  if (!fontsLoaded) return null
  return (
    <QueryClientProvider client={queryClient}>
      <MobileWalletProvider cluster={devnet} identity={identity} cache={walletCache}>
        <WalletBridge />
        <PushRouting />
        {/* dark page → light icons */}
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false }} />
      </MobileWalletProvider>
    </QueryClientProvider>
  )
}
