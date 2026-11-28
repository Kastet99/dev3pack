// Devnet USDC this wallet has actually been paid through the app. Practice and
// demo runs never count: the money counter only shows real payouts.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'

const key = (wallet: string) => `fa:earned:${wallet}`
const listeners = new Set<() => void>()
let queue: Promise<unknown> = Promise.resolve()

async function read(wallet: string): Promise<bigint> {
  try {
    return BigInt((await AsyncStorage.getItem(key(wallet))) ?? '0')
  } catch {
    return 0n
  }
}

export function addEarnings(wallet: string, baseUnits: string): Promise<void> {
  const next = queue.then(async () => {
    await AsyncStorage.setItem(key(wallet), String((await read(wallet)) + BigInt(baseUnits)))
    listeners.forEach((listener) => listener())
  })
  queue = next.catch(console.warn)
  return next.catch(console.warn) as Promise<void>
}

/** Base units earned by `wallet`, "0" without one. */
export function useEarnings(wallet: string | null): string {
  const [earned, setEarned] = useState<{ wallet: string; amount: string } | null>(null)
  useEffect(() => {
    if (!wallet) return
    let current = true
    const load = () => void read(wallet).then((amount) => current && setEarned({ wallet, amount: String(amount) }))
    load()
    listeners.add(load)
    return () => {
      current = false
      listeners.delete(load)
    }
  }, [wallet])
  return earned && earned.wallet === wallet ? earned.amount : '0'
}
