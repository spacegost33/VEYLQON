"""Configure an Expo-generated Android app for VEYLQON Learn signed releases.
Run after `expo prebuild`. Secrets never enter source control.
"""
import base64
import os
from pathlib import Path

required = ('ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD')
missing = [key for key in required if not os.getenv(key)]
if missing:
    raise SystemExit('Missing GitHub Actions secrets: ' + ', '.join(missing))

app_dir = Path('android/app')
gradle_file = app_dir / 'build.gradle'
if not gradle_file.is_file():
    raise SystemExit('Expected generated android/app/build.gradle')

key_file = app_dir / 'veylqon-learn-release.jks'
key_file.write_bytes(base64.b64decode(os.environ['ANDROID_KEYSTORE_BASE64'], validate=True))
key_file.chmod(0o600)

# Write credentials to a non-committed Gradle properties file, never into logs.
properties_file = Path('android/gradle.properties')
with properties_file.open('a') as handle:
    handle.write('\nVEYLQON_LEARN_RELEASE_STORE_FILE=veylqon-learn-release.jks\n')
    for prop, env in (
        ('VEYLQON_LEARN_RELEASE_STORE_PASSWORD', 'ANDROID_KEYSTORE_PASSWORD'),
        ('VEYLQON_LEARN_RELEASE_KEY_ALIAS', 'ANDROID_KEY_ALIAS'),
        ('VEYLQON_LEARN_RELEASE_KEY_PASSWORD', 'ANDROID_KEY_PASSWORD'),
    ):
        val = os.environ[env]
        if any(ch in val for ch in '\r\n'):
            raise SystemExit(f'Invalid newline in {env}')
        # Gradle properties use backslash escapes; escape special chars.
        val = val.replace('\\', '\\\\').replace('=', '\\=').replace(':', '\\:')
        handle.write(f'{prop}={val}\n')

content = gradle_file.read_text()
needle = 'signingConfigs {'
if content.count(needle) != 1:
    raise SystemExit('Unexpected Android signingConfigs structure; stop rather than produce a debug-signed release')
release_config = '''signingConfigs {
        veylqonLearnRelease {
            storeFile file(VEYLQON_LEARN_RELEASE_STORE_FILE)
            storePassword VEYLQON_LEARN_RELEASE_STORE_PASSWORD
            keyAlias VEYLQON_LEARN_RELEASE_KEY_ALIAS
            keyPassword VEYLQON_LEARN_RELEASE_KEY_PASSWORD
        }
'''
content = content.replace(needle, release_config, 1)
release_marker = 'release {'
start = content.find('buildTypes {')
if start == -1:
    raise SystemExit('Expected buildTypes section')
release = content.find(release_marker, start)
if release == -1:
    raise SystemExit('Expected release buildType')
end = content.find('}', release)
block = content[release:end]
if 'signingConfig signingConfigs.debug' not in block:
    raise SystemExit('Expected debug signing configuration in generated release buildType')
content = content[:release] + block.replace('signingConfig signingConfigs.debug', 'signingConfig signingConfigs.veylqonLearnRelease', 1) + content[end:]
gradle_file.write_text(content)
print('Release signing configuration installed (credentials hidden).')
