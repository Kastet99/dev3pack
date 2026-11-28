// Dynamic parts of the Expo config. Static values live in app.json.
// Expo loads `.env` before evaluating this file.
module.exports = ({ config }) => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || 'https://founder-arena-eta.vercel.app'
  return {
    ...config,
    plugins: [
      ...config.plugins,
      './plugins/with-low-memory-build',
      './plugins/with-localhost-http',
      [
        'expo-build-properties',
        {
          android: {
            // arm64 covers Seeker and every current phone, and keeps build time and APK size down.
            buildArchs: ['arm64-v8a'],
            // Plain HTTP is only needed while the API runs on a laptop (LAN or `adb reverse`).
            // An https:// API URL, or EXPO_PUBLIC_ALLOW_HTTP=0, turns it off.
            usesCleartextTraffic: process.env.EXPO_PUBLIC_ALLOW_HTTP !== '0' && !apiUrl.startsWith('https://'),
          },
        },
      ],
    ],
  }
}
