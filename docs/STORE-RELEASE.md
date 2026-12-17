# Releasing the apps to the stores (TG-353)

The phone app has two kinds of build. **Staging** builds talk to `demo.trueglaz.com` and are for testing
(the `Android APK (staging)` and `iOS (TestFlight)` workflows, as before). **Store** builds talk to
`https://trueglaz.com` and are what customers install. Never submit a staging build.

The version customers see is `version` in `apps/mobile/app.json` (now `1.0.0`). The forced-update check
(TG-340) compares that number, so raise it with every store release. The build numbers (iPhone build number,
Android versionCode) come from the workflow run and only ever go up.

## Android (Google Play)

1. **Make the upload key once** and keep the file safe (a password manager, plus a second copy):

   ```bash
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 upload.jks     # macOS: base64 -i upload.jks
   ```

   With Play App Signing (the default when you create the app) Google keeps the real signing key. This
   upload key only proves an upload is yours, and Google can reset it if it is lost.
2. In the web repository: Settings → Environments → `production` → secrets
   `ANDROID_UPLOAD_KEYSTORE_B64` (the base64 text), `ANDROID_UPLOAD_KEYSTORE_PASSWORD`,
   `ANDROID_UPLOAD_KEY_ALIAS` (`upload` above), `ANDROID_UPLOAD_KEY_PASSWORD`, and `GOOGLE_SERVICES_JSON`
   (Firebase config for push). No value goes in chat, Jira or the repository.
3. Actions → **Android release (Play)** → Run workflow → approve. It checks the key opens, builds the
   bundle, and fails if the bundle is signed with the debug key.
4. Download the `trueglaz-play-aab` artifact and upload it in Play Console (internal test first).

## iPhone (App Store)

1. Actions → **iOS (TestFlight)** → Run workflow with **target = production**. It signs with the App Store
   Connect key already set up and uploads to TestFlight (Apple processes it for 10 to 30 minutes).
2. In App Store Connect, pick that build for the version, then submit for review with the review notes
   and the review account.

A **staging** run (target = staging, the default) goes to the same TestFlight app: check the run summary,
which names the server the build talks to, before picking a build for review.

## Before the first submission

The production server must be reachable, because reviewers test against it (deploy/PRODUCTION.md in the
API repository). Until it is, a production build opens but cannot sign anyone in.
