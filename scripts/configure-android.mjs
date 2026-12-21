import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const androidDir = path.resolve('android');
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const rawDir = path.join(resDir, 'raw');
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
const stringsPath = path.join(resDir, 'values', 'strings.xml');
const bgColorPath = path.join(resDir, 'values', 'ic_launcher_background.xml');

const iconMaster = path.resolve('resources', 'icon-1024.png');
const foregroundMaster = path.resolve('resources', 'ic_launcher_foreground.png');
const soundsDir = path.resolve('public', 'sounds');

if (!fs.existsSync(androidDir)) {
  console.error('Android project folder not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Add Android alarm, full-screen intent, & notification permissions
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const permissions = [
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
    'android.permission.USE_FULL_SCREEN_INTENT',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.VIBRATE',
    'android.permission.WAKE_LOCK',
  ];

  const missing = permissions.filter((p) => !manifest.includes(p));
  if (missing.length > 0) {
    const tags = missing
      .map((p) => `    <uses-permission android:name="${p}" />`)
      .join('\n');
    manifest = manifest.replace('<application', `${tags}\n\n    <application`);
    console.log(`Added permissions: ${missing.join(', ')}`);
  }

  // Allow full-screen alarm & Azan alerts to wake over the lock screen
  manifest = manifest.replace(/<activity\b([^>]*android:name="[^"]*MainActivity"[^>]*)>/, (match, attrs) => {
    let next = attrs;
    if (!next.includes('android:showWhenLocked')) next += '\n            android:showWhenLocked="true"';
    if (!next.includes('android:turnScreenOn')) next += '\n            android:turnScreenOn="true"';
    return `<activity${next}>`;
  });

  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

// 2. Ensure app display name is properly XML-escaped for Android AAPT2
if (fs.existsSync(stringsPath)) {
  let strings = fs.readFileSync(stringsPath, 'utf8');
  strings = strings
    .replace(
      /<string name="app_name">.*?<\/string>/,
      `<string name="app_name">IT\\'S MAIPAINT PLANNER</string>`,
    )
    .replace(
      /<string name="title_activity_main">.*?<\/string>/,
      `<string name="title_activity_main">IT\\'S MAIPAINT PLANNER</string>`,
    );
  fs.writeFileSync(stringsPath, strings, 'utf8');
  console.log('Updated Android app_name.');
}

// 3. Copy all 60-second loud alarm MP3 ringtones into android/app/src/main/res/raw/
if (fs.existsSync(soundsDir)) {
  fs.mkdirSync(rawDir, { recursive: true });
  const files = fs.readdirSync(soundsDir).filter((f) => f.endsWith('.mp3'));
  for (const file of files) {
    fs.copyFileSync(path.join(soundsDir, file), path.join(rawDir, file));
  }
  console.log(`Copied ${files.length} alarm ringtones to res/raw/: ${files.join(', ')}`);
} else {
  console.warn('No public/sounds directory found — skipping raw alarm ringtones.');
}

// 4. Set launcher adaptive icon background to royal blue #3B82F6
fs.mkdirSync(path.dirname(bgColorPath), { recursive: true });
fs.writeFileSync(
  bgColorPath,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#3B82F6</color>\n</resources>\n`,
  'utf8',
);

// 5. Generate mipmap launcher icons & status bar icon using ImageMagick if available
let hasConvert = false;
try {
  execSync('which convert', { stdio: 'ignore' });
  hasConvert = true;
} catch {
  hasConvert = false;
}

if (hasConvert && fs.existsSync(iconMaster)) {
  const densities = [
    { name: 'mdpi', launcher: 48, fg: 108, stat: 24 },
    { name: 'hdpi', launcher: 72, fg: 162, stat: 36 },
    { name: 'xhdpi', launcher: 96, fg: 216, stat: 48 },
    { name: 'xxhdpi', launcher: 144, fg: 324, stat: 72 },
    { name: 'xxxhdpi', launcher: 192, fg: 432, stat: 96 },
  ];

  for (const d of densities) {
    const mipmap = path.join(resDir, `mipmap-${d.name}`);
    const drawable = path.join(resDir, `drawable-${d.name}`);
    fs.mkdirSync(mipmap, { recursive: true });
    fs.mkdirSync(drawable, { recursive: true });

    execSync(
      `convert "${iconMaster}" -resize ${d.launcher}x${d.launcher} "${path.join(mipmap, 'ic_launcher.png')}"`,
    );
    execSync(
      `convert "${iconMaster}" -resize ${d.launcher}x${d.launcher} \\( +clone -alpha extract -draw "fill black polygon 0,0 0,${d.launcher} ${d.launcher},${d.launcher} ${d.launcher},0 fill white circle ${d.launcher / 2},${d.launcher / 2} ${d.launcher / 2},0" \\) -alpha off -compose copy_opacity -composite "${path.join(mipmap, 'ic_launcher_round.png')}"`,
    );

    if (fs.existsSync(foregroundMaster)) {
      execSync(
        `convert "${foregroundMaster}" -resize ${d.fg}x${d.fg} "${path.join(mipmap, 'ic_launcher_foreground.png')}"`,
      );
      execSync(
        `convert "${foregroundMaster}" -resize ${d.stat}x${d.stat} -alpha set -channel RGB -evaluate set 100% +channel PNG32:"${path.join(drawable, 'ic_stat_maipaint.png')}"`,
      );
    }
  }
  console.log('Generated Android launcher and notification icons.');
} else {
  console.warn('ImageMagick `convert` or master icon missing — keeping default Capacitor icons.');
}
