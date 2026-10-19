// Called after "npx cap add android" and "npx cap sync android".
// The bundled QR/barcode camera uses getUserMedia and requires Android CAMERA.
import { readFileSync, writeFileSync } from 'node:fs';
const target = 'android/app/src/main/AndroidManifest.xml';
const raw = readFileSync(target, 'utf8');
let content = raw;
if (!content.includes('android.permission.CAMERA')) {
  const match = /<application\b/;
  if (!match.test(content)) throw new Error('Invalid generated AndroidManifest.xml');
  content = content.replace(match,
    '<uses-permission android:name="android.permission.CAMERA" />\n' +
    '    <uses-feature android:name="android.hardware.camera.any" android:required="false" />\n' +
    '    <application');
}
writeFileSync(target, content);
console.log('PIN Store Android barcode camera manifest ready.');
