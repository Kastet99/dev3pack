import { Keypair, SystemProgram, Transaction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkClaimAfterSigning, checkClaimBeforeSigning, parseTransaction, TransactionCheckError } from '@/src/wallet/tx'

const payer = Keypair.generate()
const attestor = Keypair.generate()
const player = Keypair.generate()
const playerKey = player.publicKey.toBytes()
const BLOCKHASH = '11111111111111111111111111111112'

const instruction = () => ({
  programId: SystemProgram.programId,
  keys: [
    { pubkey: attestor.publicKey, isSigner: true, isWritable: false },
    { pubkey: player.publicKey, isSigner: true, isWritable: false },
  ],
  data: Buffer.from([1, 2, 3]),
})

function legacy(feePayer = payer, blockhash = BLOCKHASH) {
  const tx = new Transaction({ feePayer: feePayer.publicKey, recentBlockhash: blockhash }).add(instruction())
  return tx
}

const serialize = (tx: Transaction) => new Uint8Array(tx.serialize({ requireAllSignatures: false, verifySignatures: false }))

function builtLegacy() {
  const tx = legacy()
  tx.partialSign(payer, attestor)
  return serialize(tx)
}

function built(version: 'legacy' | 'v0') {
  if (version === 'legacy') return builtLegacy()
  const message = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash: BLOCKHASH,
    instructions: [instruction()],
  }).compileToV0Message()
  const tx = new VersionedTransaction(message)
  tx.sign([payer, attestor])
  return tx.serialize()
}

function walletSigns(bytes: Uint8Array) {
  const tx = VersionedTransaction.deserialize(bytes)
  tx.sign([player])
  return tx.serialize()
}

const problem = (code: string) => (error: unknown) => error instanceof TransactionCheckError && error.problem === code

for (const version of ['legacy', 'v0'] as const) {
  test(`${version}: the player signature is the only change that passes`, () => {
    const unsigned = built(version)
    checkClaimBeforeSigning(unsigned, playerKey)
    checkClaimAfterSigning(unsigned, walletSigns(unsigned), playerKey)
    assert.equal(parseTransaction(unsigned).signers.length, 3)
  })
}

test('a replaced blockhash is refused', () => {
  const before = builtLegacy()
  const other = legacy(payer, '11111111111111111111111111111113')
  other.partialSign(payer, attestor, player)
  assert.throws(() => checkClaimAfterSigning(before, serialize(other), playerKey), problem('message-changed'))
})

test('a replaced fee payer is refused', () => {
  const before = builtLegacy()
  const swapped = legacy(Keypair.generate())
  assert.throws(() => checkClaimAfterSigning(before, serialize(swapped), playerKey), problem('message-changed'))
})

test('an unsigned return is refused', () => {
  const before = builtLegacy()
  assert.throws(() => checkClaimAfterSigning(before, before, playerKey), problem('player-signature-missing'))
})

test('a dropped server signature is refused', () => {
  const before = builtLegacy()
  const signed = walletSigns(before).slice()
  signed.fill(0, 1, 65)
  assert.throws(() => checkClaimAfterSigning(before, signed, playerKey), problem('signature-changed'))
})

test('claims for another wallet, unpaid by the server, or charging the player are refused before signing', () => {
  assert.throws(
    () => checkClaimBeforeSigning(builtLegacy(), Keypair.generate().publicKey.toBytes()),
    problem('player-not-signer'),
  )
  assert.throws(() => checkClaimBeforeSigning(serialize(legacy()), playerKey), problem('missing-server-signature'))
  const own = legacy(player)
  own.partialSign(attestor)
  assert.throws(() => checkClaimBeforeSigning(serialize(own), playerKey), problem('player-is-fee-payer'))
})

test('the mock chain placeholder is not mistaken for a transaction', () => {
  const mock = new Uint8Array(Buffer.from(`mock:${player.publicKey.toBase58()}:quest`))
  assert.throws(() => parseTransaction(mock), problem('malformed'))
  assert.throws(() => parseTransaction(new Uint8Array()), problem('malformed'))
})
