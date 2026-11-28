// x402 v2, `exact` scheme on Solana devnet. https://github.com/x402-foundation/x402
// The facilitator pays the network fee and submits the buyer's token transfer.
import { decodePaymentSignatureHeader, encodePaymentRequiredHeader, encodePaymentResponseHeader } from "@x402/core/http";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { PaymentPayload, PaymentRequirements, SettleResponse } from "@x402/core/types";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { USDC_DEVNET_MINT } from "@/contracts/api";
import { HttpError, json } from "./http";

export const NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"; // devnet

let ready: Promise<x402ResourceServer> | undefined;

function server(): Promise<x402ResourceServer> {
  return (ready ??= (async () => {
    const url = process.env.X402_FACILITATOR_URL || "https://x402.org/facilitator";
    const made = new x402ResourceServer(new HTTPFacilitatorClient({ url })).register(NETWORK, new ExactSvmScheme());
    await made.initialize();
    return made;
  })().catch((error) => {
    ready = undefined;
    console.error("[x402] facilitator unavailable", error);
    throw new HttpError(502, "the payment facilitator is unavailable");
  }));
}

export async function requirementsFor(payTo: string, amount: bigint): Promise<PaymentRequirements[]> {
  return (await server()).buildPaymentRequirements({
    scheme: "exact",
    network: NETWORK,
    payTo,
    price: { amount: amount.toString(), asset: process.env.ARENA_MINT || USDC_DEVNET_MINT },
    maxTimeoutSeconds: 60,
  });
}

/** The 402 answer: requirements in the PAYMENT-REQUIRED header, repeated in the body for people. */
export async function paymentRequired(
  requirements: PaymentRequirements[],
  resource: { url: string; description: string },
  error = "PAYMENT-SIGNATURE header is required",
): Promise<Response> {
  const required = await (await server()).createPaymentRequiredResponse(
    requirements,
    { ...resource, mimeType: "application/json" },
    error,
  );
  const response = json(required, 402);
  response.headers.set("PAYMENT-REQUIRED", encodePaymentRequiredHeader(required));
  return response;
}

export interface Payment {
  payload: PaymentPayload;
  requirements: PaymentRequirements;
  /** The buyer's signed transaction; identifies this payment. */
  transaction: string;
}

/** Null when the header is not a payment for exactly these requirements. */
export async function readPayment(header: string, requirements: PaymentRequirements[]): Promise<Payment | null> {
  let payload: PaymentPayload;
  try {
    payload = decodePaymentSignatureHeader(header);
  } catch {
    return null;
  }
  const matched = (await server()).findMatchingRequirements(requirements, payload);
  const transaction = payload.payload?.transaction;
  if (!matched || typeof transaction !== "string") return null;
  return { payload, requirements: matched, transaction };
}

/** Checks the payment without moving money. Returns the reason it fails, or null. */
export async function verify({ payload, requirements }: Payment): Promise<string | null> {
  try {
    const result = await (await server()).verifyPayment(payload, requirements);
    return result.isValid ? null : (result.invalidReason ?? "invalid payment");
  } catch (error) {
    console.error("[x402] verify failed", error);
    throw new HttpError(502, "could not verify the payment; nothing was charged");
  }
}

/** Moves the money. */
export async function settle({ payload, requirements }: Payment): Promise<SettleResponse> {
  let result: SettleResponse;
  try {
    result = await (await server()).settlePayment(payload, requirements);
  } catch (error) {
    console.error("[x402] settle failed", error);
    throw new HttpError(502, "settlement did not answer; resend the same PAYMENT-SIGNATURE, do not create a new one");
  }
  return result;
}

export const settlementHeader = (settlement: SettleResponse) => encodePaymentResponseHeader(settlement);
