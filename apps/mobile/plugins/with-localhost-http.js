// Plain HTTP stays blocked, except to the phone itself: that covers a laptop API
// forwarded with `adb reverse` and the local socket wallets use.
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')
const fs = require('fs')
const path = require('path')

const XML = (allowAll) => `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="${allowAll}" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`

module.exports = function withLocalhostHttp(config) {
  // An http:// API URL (laptop on the LAN) needs cleartext to any host.
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || ''
  const allowAll = apiUrl.startsWith('http://')
  config = withDangerousMod(config, [
    'android',
    (mod) => {
      const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'network_security_config.xml'), XML(allowAll))
      return mod
    },
  ])
  return withAndroidManifest(config, (mod) => {
    mod.modResults.manifest.application[0].$['android:networkSecurityConfig'] = '@xml/network_security_config'
    return mod
  })
}
