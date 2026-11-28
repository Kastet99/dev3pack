// Byte-level checks on a serialized Solana transaction.
//
// The claim transaction arrives already signed by the fee payer and the attestor.
// The player's wallet may only add the player's signature: if it changed a single
// message byte (fee payer, blockhash, extra instructions) those two signatures
// would be void, so we refuse to submit and say why. Parsing the wire format
// directly means nothing is ever re-serialized on the way through the app.

const SIGNATURE_BYTES = 64
const PUBKEY_BYTES = 32

export interface ParsedTransaction {
  signatures: Uint8Array[]
  message: Uint8Array
  /** Account keys that must sign, in signature order. Index 0 is the fee payer. */
  signers: Uint8Array[]
}

export type TransactionProblem =
  | 'malformed'
  | 'player-not-signer'
  | 'player-is-fee-payer'
  | 'missing-server-signature'
  | 'message-changed'
  | 'signature-changed'
  | 'player-signature-missing'

export class TransactionCheckError extends Error {
  constructor(
    readonly problem: TransactionProblem,
    message: string,
  ) {
    super(message)
    this.name = 'TransactionCheckError'
  }
}

function malformed(detail: string): never {
  throw new TransactionCheckError('malformed', `Not a Solana transaction: ${detail}`)
}

function readCompactU16(bytes: Uint8Array, offset: number): [value: number, next: number] {
  let value = 0
  for (let i = 0; i < 3; i++) {
    const byte = bytes[offset + i]
    if (byte === undefined) malformed('truncated length')
    value |= (byte & 0x7f) << (7 * i)
    if ((byte & 0x80) === 0) return [value, offset + i + 1]
  }
  return malformed('length too long')
}

export function parseTransaction(bytes: Uint8Array): ParsedTransaction {
  const [signatureCount, signaturesStart] = readCompactU16(bytes, 0)
  const messageStart = signaturesStart + signatureCount * SIGNATURE_BYTES
  if (signatureCount === 0 || messageStart >= bytes.length) malformed('bad signature section')

  const signatures: Uint8Array[] = []
  for (let i = 0; i < signatureCount; i++) {
    const start = signaturesStart + i * SIGNATURE_BYTES
    signatures.push(bytes.slice(start, start + SIGNATURE_BYTES))
  }
  const message = bytes.slice(messageStart)

  // Versioned messages carry a prefix byte with the high bit set.
  const headerStart = (message[0]! & 0x80) !== 0 ? 1 : 0
  const requiredSignatures = message[headerStart]
  if (requiredSignatures !== signatureCount) malformed('signature count does not match header')

  const [keyCount, keysStart] = readCompactU16(message, headerStart + 3)
  if (keyCount < signatureCount || keysStart + keyCount * PUBKEY_BYTES > message.length) {
    malformed('bad account keys')
  }
  const signers: Uint8Array[] = []
  for (let i = 0; i < signatureCount; i++) {
    const start = keysStart + i * PUBKEY_BYTES
    signers.push(message.slice(start, start + PUBKEY_BYTES))
  }
  return { message, signatures, signers }
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

function isEmptySignature(signature: Uint8Array): boolean {
  return signature.every((value) => value === 0)
}

/** Run before opening the wallet: the player pays nothing and signs exactly one empty slot. */
export function checkClaimBeforeSigning(built: Uint8Array, player: Uint8Array): void {
  const tx = parseTransaction(built)
  const playerIndex = tx.signers.findIndex((key) => bytesEqual(key, player))
  if (playerIndex < 0) {
    throw new TransactionCheckError('player-not-signer', 'This claim was built for a different wallet.')
  }
  if (playerIndex === 0) {
    throw new TransactionCheckError('player-is-fee-payer', 'The claim would charge you the network fee.')
  }
  const unsigned = tx.signatures.some((signature, i) => i !== playerIndex && isEmptySignature(signature))
  if (unsigned) {
    throw new TransactionCheckError('missing-server-signature', 'The server did not finish signing this claim.')
  }
}

/** Run on what the wallet returns, before it is submitted. */
export function checkClaimAfterSigning(built: Uint8Array, signed: Uint8Array, player: Uint8Array): void {
  const before = parseTransaction(built)
  const after = parseTransaction(signed)
  if (!bytesEqual(before.message, after.message)) {
    throw new TransactionCheckError(
      'message-changed',
      'Your wallet changed the transaction, so the reward server would reject it.',
    )
  }
  after.signatures.forEach((signature, i) => {
    if (bytesEqual(after.signers[i]!, player)) {
      if (isEmptySignature(signature)) {
        throw new TransactionCheckError('player-signature-missing', 'Your wallet returned the claim unsigned.')
      }
    } else if (!bytesEqual(signature, before.signatures[i]!)) {
      throw new TransactionCheckError('signature-changed', 'Your wallet replaced one of the server signatures.')
    }
  })
}
