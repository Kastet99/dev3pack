# Founder Arena mobile

Expo Android player for Founder Arena. Players walk city, enter Design Studio, choose between two founder cards, optionally record reason, and claim devnet-USDC participation reward through Mobile Wallet Adapter.

## Run locally

```sh
npm install
cp .env.example .env
# Point this at LAN-reachable API for physical device.
# EXPO_PUBLIC_API_URL=http://192.168.x.x:3000
npm start
```

For Android development build, use `npm run android`. Signed release APK is built with `npm run apk`; this serializes Gradle through `../../scripts/heavy.sh` on this repository's development machine.

`EXPO_PUBLIC_*` values are bundled into APK. Never put keys or server credentials in `.env`.

## Tests

```sh
npm test
npx tsc --noEmit
npm run lint:check
```

## Device acceptance flow

1. Install release APK and open it on same Wi-Fi network as API.
2. Confirm city map, route, locked buildings, Design Studio, duel screen and audio controls render.
3. Connect devnet wallet, vote, then claim with fresh wallet that has no SOL.
4. Confirm rejected signature sends no transaction; confirm retry behavior for expiry and lost connection.
5. Test microphone consent, transcription and local audio deletion only with enabled transcription service.

App supports clearly labelled practice mode when API has `CHAIN_MOCK=1`. Practice mode must not be presented as on-chain payment.
