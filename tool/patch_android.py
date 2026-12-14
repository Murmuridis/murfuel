"""Дописывает разрешения, название, запросы к Waze/Google Maps и иконку в сгенерированный android/ (запускается в CI)."""
import re, pathlib, shutil

p = pathlib.Path('android/app/src/main/AndroidManifest.xml')
s = p.read_text(encoding='utf-8')
perms = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.REQUEST_INSTALL_PACKAGES',
]
add = ''.join(f'    <uses-permission android:name="{x}"/>\n' for x in perms if x not in s)
s = s.replace('<application', add + '    <application', 1)

# Android 11+: чтобы приложение видело Waze и навигаторы, нужны <queries>
QUERIES = '''    <queries>
        <package android:name="com.waze"/>
        <package android:name="com.google.android.apps.maps"/>
        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="geo"/></intent>
        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="waze"/></intent>
        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="google.navigation"/></intent>
        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="https"/></intent>
    </queries>
'''
if '<queries>' in s:
    s = s.replace('<queries>', '<queries>\n        <package android:name="com.waze"/>\n        <package android:name="com.google.android.apps.maps"/>\n        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="geo"/></intent>\n        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="waze"/></intent>\n        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="google.navigation"/></intent>', 1)
else:
    s = s.replace('<application', QUERIES + '    <application', 1)

s = re.sub(r'android:label="[^"]*"', 'android:label="MurFuel"', s, count=1)
p.write_text(s, encoding='utf-8')
print('manifest patched')

for name in ('android/app/build.gradle.kts', 'android/app/build.gradle'):
    g = pathlib.Path(name)
    if not g.exists():
        continue
    t = g.read_text(encoding='utf-8')
    t2 = re.sub(r'compileSdk(Version)?\s*=?\s*[^\n]+', 'compileSdk = 36' if name.endswith('.kts') else 'compileSdk 36', t, count=1)
    g.write_text(t2, encoding='utf-8')
    print(name, 'compileSdk ->', 36, '(changed)' if t2 != t else '(unchanged!)')

KTS = '''// murfuel: все модули собираются с compileSdk 36
subprojects {
    val fix: Project.() -> Unit = {
        val ext = extensions.findByName("android")
        if (ext != null) {
            try {
                ext.javaClass.getMethod("compileSdkVersion", Int::class.javaPrimitiveType)
                    .invoke(ext, 36)
            } catch (e: Exception) {
                println("compileSdk fix skipped for " + name + ": " + e)
            }
        }
    }
    if (state.executed) fix() else afterEvaluate { fix() }
}

'''
GROOVY = '''// murfuel: все модули собираются с compileSdk 36
subprojects { p ->
    def fix = {
        def ext = p.extensions.findByName("android")
        if (ext != null) { ext.compileSdkVersion(36) }
    }
    if (p.state.executed) { fix() } else { p.afterEvaluate { fix() } }
}

'''
for name, block in (('android/build.gradle.kts', KTS), ('android/build.gradle', GROOVY)):
    g = pathlib.Path(name)
    if g.exists():
        g.write_text(block + g.read_text(encoding='utf-8'), encoding='utf-8')
        print(name, 'subprojects compileSdk 36 added')

for d in ('mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'):
    dst = pathlib.Path(f'android/app/src/main/res/mipmap-{d}/ic_launcher.png')
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(f'assets/icon/ic_launcher_{d}.png', dst)
print('icons copied')
