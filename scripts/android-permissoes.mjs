// O projeto do Android é criado na hora pelo Capacitor, só com a permissão de internet.
// Sem VIBRATE o navegador do app ignora navigator.vibrate. É uma permissão comum: o Android não pergunta nada à pessoa.
import { readFileSync, writeFileSync } from 'node:fs';
const ARQUIVO = 'android/app/src/main/AndroidManifest.xml', LINHA = '<uses-permission android:name="android.permission.VIBRATE" />';
const xml = readFileSync(ARQUIVO, 'utf8');
if (!xml.includes(LINHA)) {
  if (!xml.includes('</manifest>')) throw new Error(`${ARQUIVO} sem </manifest>`);
  writeFileSync(ARQUIVO, xml.replace('</manifest>', `    ${LINHA}\n</manifest>`));
}
