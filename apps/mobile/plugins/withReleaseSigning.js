// Signs the Android RELEASE build with the Play upload key instead of the debug key (TG-353).
//
// `expo prebuild` writes android/app/build.gradle with the release build type signed by the
// debug key, which Google Play refuses. This plugin, used only when the build supplies an upload
// key (ANDROID_UPLOAD_KEYSTORE is set, see app.config.js), adds a `release` signing config that
// reads the key from environment variables and points the release build at it. The key itself
// never enters the repository or the generated project: only the variable names do.
//
// It fails the build, loudly, if the generated file is not the shape it expects. A silent no-op
// would produce an app bundle signed with the debug key, and nobody would notice until Play
// rejected it.
const { withAppBuildGradle } = require('expo/config-plugins')

const RELEASE_CONFIG = `
        release {
            storeFile file(System.getenv('ANDROID_UPLOAD_KEYSTORE'))
            storePassword System.getenv('ANDROID_UPLOAD_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_UPLOAD_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_UPLOAD_KEY_PASSWORD')
        }`

const DEBUG_SIGNED_RELEASE =
  /(release\s*\{\s*(?:\/\/[^\n]*\n\s*)*)signingConfig signingConfigs\.debug/

function patch(contents) {
  if (contents.includes('ANDROID_UPLOAD_KEYSTORE')) return contents // already applied
  const withConfig = contents.replace(/(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/, `$1${RELEASE_CONFIG}`)
  if (withConfig === contents) throw new Error('withReleaseSigning: no signingConfigs.debug block found in android/app/build.gradle')
  const out = withConfig.replace(DEBUG_SIGNED_RELEASE, '$1signingConfig signingConfigs.release')
  if (out === withConfig) throw new Error('withReleaseSigning: the release build type is not signed with the debug key as expected')
  return out
}

module.exports = (config) =>
  withAppBuildGradle(config, (cfg) => {
    for (const name of ['ANDROID_UPLOAD_KEYSTORE', 'ANDROID_UPLOAD_KEYSTORE_PASSWORD', 'ANDROID_UPLOAD_KEY_ALIAS', 'ANDROID_UPLOAD_KEY_PASSWORD']) {
      if (!process.env[name]) throw new Error(`withReleaseSigning: ${name} is not set`)
    }
    cfg.modResults.contents = patch(cfg.modResults.contents)
    return cfg
  })

module.exports.patch = patch
