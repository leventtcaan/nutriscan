import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const androidDir = fileURLToPath(new URL('../android/', import.meta.url));
const windows = process.platform === 'win32';
const wrapper = windows ? 'gradlew.bat' : './gradlew';
if (!existsSync(join(androidDir, wrapper))) {
  console.error('Önce npm run prebuild:android çalıştırın.');
  process.exit(1);
}

const buildEnv = { ...process.env };
if (windows) {
  // Global ortam ayarlarını değiştirmeden Android Studio'nun yaygın kurulumunu kullan.
  const sdkRoot = join(process.env.USERPROFILE ?? '', 'AppData', 'Local', 'Android', 'Sdk');
  const studioJdk = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Android', 'Android Studio', 'jbr');
  if (!buildEnv.ANDROID_HOME && existsSync(sdkRoot)) buildEnv.ANDROID_HOME = sdkRoot;
  if (!buildEnv.JAVA_HOME && existsSync(studioJdk)) buildEnv.JAVA_HOME = studioJdk;
}

const command = windows ? process.env.ComSpec ?? 'cmd.exe' : wrapper;
const args = windows ? ['/d', '/s', '/c', 'gradlew.bat assembleDebug'] : ['assembleDebug'];
const result = spawnSync(command, args, { cwd: androidDir, env: buildEnv, stdio: 'inherit' });
if (result.error) console.error('Android derleme aracı başlatılamadı:', result.error.message);
process.exit(result.status ?? 1);
