import { transact } from '@solana-mobile/mobile-wallet-adapter-protocol'
import { SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { fromUint8Array, toUint8Array, useAuthorization, useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useCallback, useMemo } from 'react'
import { checkClaimAfterSigning, checkClaimBeforeSigning } from './tx'

/**
 * Mobile Wallet Adapter, as the game needs it: connect, disconnect, prove the
 * connection with a message signature, and add the player's signature to a
 * transaction the server has already signed.
 */
export function useWallet() {
  const mobile = useMobileWallet()
  const { account, connect, connection, disconnect, signMessages } = mobile
  // The context object doubles as the authorization store the hook needs.
  const { authorizeSession } = useAuthorization(mobile)

  /** Asks the wallet to sign exactly these bytes and returns the signed bytes. */
  const signBytes = useCallback(
    async (txBase64: string): Promise<string> => {
      if (!account) throw new Error('Connect a wallet first.')
      // Raw protocol `transact`: the exact bytes go to the wallet, with no
      // client-side re-serialization that could alter the message.
      const signed = await transact(async (wallet) => {
        const selected = await authorizeSession(wallet as Parameters<typeof authorizeSession>[0])
        if (selected.addressBase64 !== account.addressBase64) {
          throw new Error('The wallet switched accounts. Reconnect and try again.')
        }
        const result = await wallet.signTransactions({ payloads: [txBase64] })
        return result.signed_payloads[0]
      })
      if (!signed) throw new Error('The wallet returned no signed transaction.')
      return signed
    },
    [account, authorizeSession],
  )

  const signClaim = useCallback(
    async (txBase64: string): Promise<string> => {
      if (!account) throw new Error('Connect a wallet first.')
      const player = account.publicKey.toBytes()
      const built = toUint8Array(txBase64)
      checkClaimBeforeSigning(built, player)
      const signed = await signBytes(txBase64)
      checkClaimAfterSigning(built, toUint8Array(signed), player)
      return signed
    },
    [account, signBytes],
  )

  /** Signs a zero-value self transfer on devnet and never sends it: a wallet check. */
  const signTestTransaction = useCallback(async (): Promise<string> => {
    if (!account) throw new Error('Connect a wallet first.')
    const { blockhash } = await connection.getLatestBlockhash()
    const message = new TransactionMessage({
      payerKey: account.publicKey,
      recentBlockhash: blockhash,
      instructions: [
        SystemProgram.transfer({ fromPubkey: account.publicKey, toPubkey: account.publicKey, lamports: 0 }),
      ],
    }).compileToLegacyMessage()
    const unsigned = fromUint8Array(new VersionedTransaction(message).serialize())
    const signed = VersionedTransaction.deserialize(toUint8Array(await signBytes(unsigned)))
    if (signed.signatures[0]!.every((byte) => byte === 0)) throw new Error('The wallet returned it unsigned.')
    return `Signed, not sent: ${fromUint8Array(signed.signatures[0]!).slice(0, 16)}…`
  }, [account, connection, signBytes])

  const signTestMessage = useCallback(async (): Promise<string> => {
    const message = new TextEncoder().encode(`Founder Arena sign-in check ${new Date().toISOString()}`)
    const signed = await signMessages(message)
    return fromUint8Array(signed.slice(-64))
  }, [signMessages])

  return useMemo(
    () => ({
      address: account?.publicKey.toBase58() ?? null,
      label: account?.label ?? null,
      connect,
      disconnect,
      signClaim,
      signTestMessage,
      signTestTransaction,
    }),
    [account, connect, disconnect, signClaim, signTestMessage, signTestTransaction],
  )
}
