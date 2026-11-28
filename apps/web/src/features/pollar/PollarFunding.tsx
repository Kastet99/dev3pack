"use client";

// Funds a campaign with a plain token transfer from the creator's Pollar wallet (devnet only).
// Self-contained: brings its own PollarProvider. See README.md next to this file.
import "@pollar/react/styles.css";
import { PollarProvider, usePollar } from "@pollar/react";
import { useState, useSyncExternalStore } from "react";

export interface PollarFundingProps {
  /** Owner address that receives the tokens (`fundingOwner` from POST /api/campaigns). */
  fundingOwner: string;
  /** Integer base units as a string, e.g. "5000000" for 5 USDC. */
  amount: string;
  mint: string;
  /** Only used to display the amount. */
  decimals?: number;
  symbol?: string;
  onFunded?: (hash: string) => void;
}

const API_KEY = process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY ?? "";

const explorer = (hash: string) => `https://explorer.solana.com/tx/${hash}?cluster=devnet`;

function display(amount: string, decimals: number): string {
  const digits = amount.padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

const noSubscription = () => () => {};

export function PollarFunding(props: PollarFundingProps) {
  // The SDK reads browser storage, so it is not rendered on the server.
  const inBrowser = useSyncExternalStore(noSubscription, () => true, () => false);
  const { amount, decimals = 6, symbol = "USDC", fundingOwner, mint } = props;
  const valid = /^[1-9]\d*$/.test(amount);

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-current/20 p-4 text-sm">
      <h3 className="text-base font-semibold">
        Fund the campaign: {valid ? display(amount, decimals) : "?"} {symbol} (devnet)
      </h3>
      <dl className="break-all font-mono text-xs opacity-80">
        <dt className="font-sans">Send to owner</dt>
        <dd className="mb-1">{fundingOwner}</dd>
        <dt className="font-sans">Token mint</dt>
        <dd>{mint}</dd>
      </dl>
      {!valid ? (
        <p role="alert">Amount must be a positive whole number of base units.</p>
      ) : !API_KEY.startsWith("pub_testnet_") ? (
        <p role="alert">
          Pollar funding is off: set NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY to a pub_testnet_ key. You can still send the
          tokens to the owner above from any devnet wallet.
        </p>
      ) : inBrowser ? (
        <PollarProvider client={{ apiKey: API_KEY, stellarNetwork: "testnet" }}>
          {/* A new target resets the send state. */}
          <Send key={`${fundingOwner}:${mint}:${amount}`} {...props} />
        </PollarProvider>
      ) : (
        <p>Loading wallet…</p>
      )}
    </section>
  );
}

type State =
  | { step: "idle" }
  | { step: "sending" }
  | { step: "sent"; hash: string; confirmed: boolean }
  | { step: "failed"; message: string; hash?: string };

function Send({ fundingOwner, amount, mint, onFunded }: PollarFundingProps) {
  const { configStatus, isAuthenticated, wallets, openLoginModal, logout, sendPayment } = usePollar();
  const [state, setState] = useState<State>({ step: "idle" });
  const wallet = wallets.find((w) => w.chain === "SOLANA");

  async function send() {
    setState({ step: "sending" });
    try {
      const outcome = await sendPayment({ chain: "SOLANA", destination: fundingOwner, amount, mint });
      if (outcome.status === "success" || outcome.status === "pending") {
        setState({ step: "sent", hash: outcome.hash, confirmed: outcome.status === "success" });
        onFunded?.(outcome.hash);
      } else if (outcome.status === "cosign_pending") {
        setState({ step: "failed", message: "This wallet needs a second approval. Finish it in Pollar." });
      } else {
        setState({
          step: "failed",
          message: outcome.message ?? outcome.details ?? outcome.code ?? "Payment failed",
          hash: outcome.hash,
        });
      }
    } catch (error) {
      setState({ step: "failed", message: error instanceof Error ? error.message : "Payment failed" });
    }
  }

  const button = "self-start rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50";

  if (configStatus === "loading") return <p>Connecting to Pollar…</p>;
  if (configStatus === "error") {
    return <p role="alert">Pollar did not load. Check the key and that this web origin is allowed in its dashboard.</p>;
  }
  if (!isAuthenticated) {
    return (
      <button type="button" className={button} onClick={openLoginModal}>
        Sign in with Pollar
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {wallet ? (
        <p className="break-all">
          Paying from <span className="font-mono text-xs">{wallet.address}</span>. It needs the tokens above on devnet.
        </p>
      ) : (
        <p role="alert">This account has no Solana wallet. Enable Solana for the app in the Pollar dashboard.</p>
      )}
      <button
        type="button"
        className={button}
        disabled={!wallet || state.step === "sending" || state.step === "sent"}
        onClick={send}
      >
        {state.step === "sending" ? "Sending…" : state.step === "sent" ? "Sent" : "Send with Pollar"}
      </button>
      <div aria-live="polite">
        {state.step === "sent" && (
          <p>
            {state.confirmed ? "Confirmed." : "Submitted, waiting for confirmation."}{" "}
            <a className="underline" href={explorer(state.hash)} target="_blank" rel="noreferrer">
              View on Explorer
            </a>
          </p>
        )}
        {state.step === "failed" && (
          <p role="alert">
            {state.message}{" "}
            {state.hash && (
              // Check this before retrying, so the campaign is not funded twice.
              <a className="underline" href={explorer(state.hash)} target="_blank" rel="noreferrer">
                Check on Explorer before retrying
              </a>
            )}
          </p>
        )}
      </div>
      <button type="button" className="self-start text-xs underline opacity-70" onClick={logout}>
        Sign out
      </button>
    </div>
  );
}
