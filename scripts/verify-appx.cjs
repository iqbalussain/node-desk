const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const appxName = (pkg.build.appx.artifactName || 'NodeDeskERP-${version}.appx').replace(
  '${version}',
  pkg.version
);
const appxPath = path.join(rootDir, 'release', appxName);

if (!fs.existsSync(appxPath)) {
  console.error(`FAIL: Appx package not found at ${appxPath}`);
  process.exit(1);
}

const sha256 = (filePath) =>
  crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');

// Collect hashes of any default electron-builder / app-builder-lib placeholder PNGs
const defaultHashes = new Map();
const searchDirs = [
  path.join(rootDir, 'node_modules', 'app-builder-lib'),
  path.join(rootDir, 'node_modules', 'electron-builder'),
];
const walk = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name.toLowerCase().endsWith('.png') && full.toLowerCase().includes('appx')) {
      defaultHashes.set(sha256(full), full);
    }
  }
};
searchDirs.forEach(walk);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodedesk-appx-verify-'));
let failed = false;

try {
  // Unpack .appx (ZIP format) via built-in .NET ZipFile
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${appxPath.replace(/'/g, "''")}', '${tmpDir.replace(/'/g, "''")}')`,
    ],
    { stdio: 'inherit' }
  );

  // 1. Validate AppxManifest.xml
  const manifestPath = path.join(tmpDir, 'AppxManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    console.error('FAIL: AppxManifest.xml missing from package.');
    failed = true;
  } else {
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    const checks = [
      [`Name="${pkg.build.appx.identityName}"`, 'Identity Name'],
      [`Publisher="${pkg.build.appx.publisher}"`, 'Identity Publisher'],
      [`<DisplayName>${pkg.build.appx.displayName}</DisplayName>`, 'DisplayName'],
      [
        `<PublisherDisplayName>${pkg.build.appx.publisherDisplayName}</PublisherDisplayName>`,
        'PublisherDisplayName',
      ],
      [`Version="${pkg.version}.0"`, 'Package Version'],
    ];
    for (const [needle, label] of checks) {
      if (!manifest.includes(needle)) {
        console.error(`FAIL: AppxManifest.xml missing expected ${label} (${needle})`);
        failed = true;
      } else {
        console.log(`PASS: AppxManifest.xml ${label} verified`);
      }
    }
  }

  // 2. Validate assets/*.png
  const assetsDir = path.join(tmpDir, 'assets');
  if (!fs.existsSync(assetsDir)) {
    console.error('FAIL: assets/ directory missing from .appx package.');
    failed = true;
  } else {
    const pngs = fs.readdirSync(assetsDir).filter((f) => f.toLowerCase().endsWith('.png'));
    const requiredBases = [
      'StoreLogo',
      'Square44x44Logo',
      'Square150x150Logo',
      'Wide310x150Logo',
    ];
    for (const base of requiredBases) {
      const present = pngs.some((f) => f.toLowerCase().startsWith(base.toLowerCase()));
      if (!present) {
        console.error(`FAIL: Required tile family "${base}" missing from assets/`);
        failed = true;
      }
    }

    const customSourceHashes = new Set();
    const buildAppxDir = path.join(rootDir, 'build', 'appx');
    if (fs.existsSync(buildAppxDir)) {
      for (const f of fs.readdirSync(buildAppxDir)) {
        if (f.toLowerCase().endsWith('.png')) {
          customSourceHashes.add(sha256(path.join(buildAppxDir, f)));
        }
      }
    }

    for (const file of pngs) {
      const full = path.join(assetsDir, file);
      const size = fs.statSync(full).size;
      const hash = sha256(full);

      if (size < 200) {
        console.error(`FAIL: Tile ${file} is suspiciously small (${size} bytes).`);
        failed = true;
      }
      if (defaultHashes.has(hash)) {
        console.error(
          `FAIL: Tile ${file} matches default placeholder (${defaultHashes.get(hash)})!`
        );
        failed = true;
      }
      if (customSourceHashes.size > 0 && !customSourceHashes.has(hash)) {
        console.error(
          `FAIL: Tile ${file} does not match any custom-generated PNG in build/appx/ (possible default tile!).`
        );
        failed = true;
      }
    }

    console.log(`PASS: Verified ${pngs.length} PNG tile assets in .appx/assets/ — zero defaults.`);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

if (failed) {
  console.error('\nAPPX VERIFICATION FAILED.');
  process.exit(1);
}
console.log(`\nAPPX VERIFICATION PASSED: ${appxName}`);
