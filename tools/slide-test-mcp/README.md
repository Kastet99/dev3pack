# Slide test tool for agents

An MCP server that lets Claude (or another MCP client) pay to test two versions of a slide on real
people: Founder Arena players pick one, say why, and are paid for it. Payment is
[x402](https://github.com/x402-foundation/x402) v2, `exact` scheme, **Solana devnet USDC only**.

## Set up

```sh
cd tools/slide-test-mcp
npm install
node index.mjs keygen   # new wallet in ~/.founder-arena/wallet.json
```

Send devnet USDC to the printed address (<https://faucet.circle.com>, Solana Devnet). No SOL is needed.

Add the server and the skill for all your projects (run from the repository root):

```sh
claude mcp add --scope user founder-arena -- node "$PWD/tools/slide-test-mcp/index.mjs"
cp -R tools/slide-test-mcp/skills/deck-test ~/.claude/skills/
```

Then ask: "сделай мне деку и проверь на людях слайд с проблемой".

## Settings (environment only, a prompt cannot change them)

| Variable | Default | |
|---|---|---|
| `SLIDE_TEST_SERVER` | `https://founder-arena-eta.vercel.app` | Server that sells tests |
| `SLIDE_TEST_MAX_USDC` | `1` | Most one test may cost |
| `SLIDE_TEST_KEYPAIR` | `~/.founder-arena/wallet.json` | Paying wallet (solana-keygen format) |
| `SLIDE_TEST_HOME` | `~/.founder-arena` | Wallet and order book |
| `SOLANA_RPC_URL` | `https://api.devnet.solana.com` | |

Pass them with `claude mcp add -e NAME=value`.

## Tools

`slide_test_wallet`, `quote_slide_test`, `run_slide_test`, `slide_test_results`, `list_slide_tests`.

## Server side

`POST /api/slide-tests` needs `AGENT_ORDERS=1` and the same chain settings as the rest of the app.
`X402_FACILITATOR_URL` defaults to `https://x402.org/facilitator`.

The payment goes to the operator wallet, which at once funds a campaign vault whose refund wallet is
the payer. Between those two transactions the server holds the money. Unspent rewards are returned
when results are read after the test has ended.

## Limits

- The number of votes is a ceiling, not a promise: it depends on who plays before the deadline.
- A wallet is not proof of a person.
- If settlement succeeds but the server loses the facilitator's answer, the order is not published;
  the buyer gets a 409 with the order id and the operator has to settle it by hand.
- Slides are shown to strangers. Do not test material that must stay private.
