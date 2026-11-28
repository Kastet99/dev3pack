// Connect button behaviour, with a message the player can act on.
import { useCallback, useState } from 'react'
import { describeWalletError } from './errors'
import { useWallet } from './use-wallet'

export function useConnect() {
  const { connect } = useWallet()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = useCallback(() => {
    if (busy) return
    setBusy(true)
    setError('')
    connect()
      .catch((cause) => {
        const problem = describeWalletError(cause)
        setError(problem.kind === 'rejected' ? 'Connection was cancelled in the wallet.' : problem.message)
      })
      .finally(() => setBusy(false))
  }, [busy, connect])
  return { connect: run, busy, error }
}
