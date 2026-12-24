"""Configure a production Shop APK with its own protected signing identity."""
import base64
import os
from pathlib import Path

required = ('ANDROID_KEYSTORE_BASE64','ANDROID_KEYSTORE_PASSWORD','ANDROID_KEY_ALIAS','ANDROID_KEY_PASSWORD')
if any(not os.getenv(key) for key in required):
    raise SystemExit('Configure the dedicated Shop Android signing secrets first.')
app = Path('android/app')
key = app / 'veylqon-shop-release.jks'
key.write_bytes(base64.b64decode(os.environ['ANDROID_KEYSTORE_BASE64'], validate=True))
key.chmod(0o600)
props = Path('android/gradle.properties')
with props.open('a') as out:
    out.write('\nVEYLQON_SHOP_STORE_FILE=veylqon-shop-release.jks\n')
    for prop, env in (('VEYLQON_SHOP_STORE_PASSWORD','ANDROID_KEYSTORE_PASSWORD'),('VEYLQON_SHOP_KEY_ALIAS','ANDROID_KEY_ALIAS'),('VEYLQON_SHOP_KEY_PASSWORD','ANDROID_KEY_PASSWORD')):
        value = os.environ[env]
        if any(ch in value for ch in '\r\n'):
            raise SystemExit('Android signing secret contains a newline')
        value = value.replace('\\','\\\\').replace('=','\\=').replace(':','\\:')
        out.write(f'{prop}={value}\n')
gradle = app / 'build.gradle'
source = gradle.read_text()
if source.count('signingConfigs {') != 1:
    raise SystemExit('Unexpected generated signing configuration')
source = source.replace('signingConfigs {', '''signingConfigs {
        veylqonShopRelease {
            storeFile file(VEYLQON_SHOP_STORE_FILE)
            storePassword VEYLQON_SHOP_STORE_PASSWORD
            keyAlias VEYLQON_SHOP_KEY_ALIAS
            keyPassword VEYLQON_SHOP_KEY_PASSWORD
        }
''',1)
start = source.find('buildTypes {')
release = source.find('release {',start)
end = source.find('}',release)
if min(start,release,end)<0 or 'signingConfig signingConfigs.debug' not in source[release:end]:
    raise SystemExit('Unexpected generated release build; refuse debug-signed production')
source = source[:release] + source[release:end].replace('signingConfig signingConfigs.debug','signingConfig signingConfigs.veylqonShopRelease',1) + source[end:]
gradle.write_text(source)
print('Configured dedicated Shop release signer (credentials hidden).')
