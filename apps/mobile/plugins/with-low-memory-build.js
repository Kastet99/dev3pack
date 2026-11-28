// Keeps a local release build inside 8 GB of RAM: a small Gradle heap, three
// workers, no parallel projects, capped native compile jobs and no release lint.
const { withGradleProperties, withProjectBuildGradle } = require('expo/config-plugins')

const PROPERTIES = {
  'org.gradle.jvmargs': '-Xmx2g -XX:MaxMetaspaceSize=768m',
  'org.gradle.parallel': 'false',
  'org.gradle.workers.max': '3',
  'kotlin.daemon.jvmargs': '-Xmx1g',
}

const MARKER = '// founder-arena: low-memory build'
const GRADLE = `${MARKER}
subprojects { sub ->
  ['com.android.application', 'com.android.library'].each { pluginId ->
    sub.pluginManager.withPlugin(pluginId) {
      sub.android.defaultConfig.externalNativeBuild.cmake.arguments(
        '-DCMAKE_JOB_POOLS=compile=2;link=1',
        '-DCMAKE_JOB_POOL_COMPILE=compile',
        '-DCMAKE_JOB_POOL_LINK=link')
      sub.android.lint.checkReleaseBuilds = false
    }
  }
}

`

module.exports = function withLowMemoryBuild(config) {
  config = withGradleProperties(config, (mod) => {
    mod.modResults = mod.modResults.filter((item) => !(item.type === 'property' && item.key in PROPERTIES))
    for (const [key, value] of Object.entries(PROPERTIES)) {
      mod.modResults.push({ type: 'property', key, value })
    }
    return mod
  })
  return withProjectBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes(MARKER)) {
      // Before the first plugin is applied, so every module sees the settings in time.
      mod.modResults.contents = mod.modResults.contents.replace(/^apply plugin:/m, `${GRADLE}apply plugin:`)
    }
    return mod
  })
}
