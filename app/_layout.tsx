import {
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope'
import { Stack, router } from 'expo-router'
import { usePreventScreenCapture } from 'expo-screen-capture'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useReducer, useState } from 'react'
import { ActivityIndicator, AppState, Text, View, useColorScheme } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { LockScreen } from '../src/settings'
import { Context, Ctx, dark, light } from '../src/ui'
import { Vault, client, get, init } from '../src/vault'

export default function Layout() {
  const [ready, fontError] = useFonts({
    Regular: Manrope_500Medium,
    Semi: Manrope_600SemiBold,
    Bold: Manrope_700Bold,
    Heavy: Manrope_800ExtraBold,
  })
  const [v, set] = useState<Vault>(),
    [failed, fail] = useState(''),
    [locked, lock] = useState(false),
    [hidden, hide] = useState(false)
  const [, refresh] = useReducer((x) => x + 1, 0)
  const system = useColorScheme()
  usePreventScreenCapture()
  useEffect(() => {
    init()
      .then((vault) => {
        lock(!!get('pin'))
        set(vault)
      })
      .catch((e) => fail(e.message))
  }, [])
  const sync = useCallback(async () => {
    if (!v || v.syncing || v.id === 'local') return
    const task = v.sync()
    refresh()
    await task
    refresh()
  }, [v])
  useEffect(() => {
    if (!v) return
    void sync()
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void sync()
    }, 45000)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') {
        if (get('pin')) lock(true)
        client?.auth.stopAutoRefresh()
      }
      if (s === 'active') {
        client?.auth.startAutoRefresh()
        void sync()
      }
    })
    return () => {
      clearInterval(interval)
      sub.remove()
    }
  }, [v, sync])
  if (!v || !ready)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: '#143D32',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 30,
        }}
      >
        {failed || fontError ? (
          <Text style={{ color: 'white' }}>Ledger could not open. {failed || fontError?.message}</Text>
        ) : (
          <ActivityIndicator color="#c2e7a8" />
        )}
      </View>
    )
  const theme = get('theme'),
    c = theme === 'Dark' || ((!theme || theme === 'System') && system === 'dark') ? dark : light
  const context: Ctx = {
    c,
    v,
    b: v.book,
    hidden,
    hide: () => hide(!hidden),
    sync,
    refresh,
    lock: () => lock(true),
    reload: async () => {
      const vault = await init()
      router.dismissAll()
      router.replace('/')
      set(vault)
    },
    save: (items, image, id) => {
      v.commit(items, image, id)
      refresh()
      void sync()
    },
  }
  return (
    <SafeAreaProvider>
      <Context.Provider value={context}>
        <StatusBar style={c === dark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: c.bg },
            animation: 'slide_from_right',
          }}
        />
        {locked && <LockScreen unlock={() => lock(false)} />}
      </Context.Provider>
    </SafeAreaProvider>
  )
}
