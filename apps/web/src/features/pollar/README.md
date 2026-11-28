# Pollar campaign funding

```tsx
import { PollarFunding } from "@/features/pollar";

<PollarFunding fundingOwner={result.fundingOwner} amount={String(total)} mint={USDC_DEVNET_MINT} />
```

* `amount`: integer base units (USDC has 6 decimals), normally `reward * maxClaims`.
* `onFunded(hash)`: optional, called once the payment is submitted. Confirm the money arrived with
  `chain().getVaultBalance(campaignAddress)`.
* Needs `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` (a `pub_testnet_` key), Solana enabled for the app and
  the web origin allowed in the Pollar dashboard. Without a testnet key it shows manual instructions.

Flow: sign in with Pollar, then send the tokens from the Pollar Solana wallet to `fundingOwner` with
`sendPayment({ chain: "SOLANA", destination, amount, mint })`.

## Dashboard setup (from docs.pollar.xyz, not yet tried by us)

1. **Wallets > Settings > Enabled chains**: enable Solana.
2. **Tokens**: enable devnet USDC. If it is marked **sponsor transfers**, Pollar's gas wallet pays the
   fee and creates the recipient's token account; otherwise the sending wallet may need devnet SOL.
3. **Developers > Websites**: allow the web origin (for example `http://localhost:3000`).

The sending wallet needs devnet USDC.
Not yet run against a live Pollar key; see `chain/README.md`.
