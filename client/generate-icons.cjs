const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const SVG_PATH = path.join(__dirname, 'public', 'loopout_icon.svg');

// Web app targets inside client/public and client root
const WEB_TARGETS = [
  { name: 'apple-touch-icon.png', size: 180, isTransparent: true, writeToRoot: true },
  { name: 'favicon-32x32.png', size: 32, isTransparent: true, writeToRoot: true },
  { name: 'favicon-16x16.png', size: 16, isTransparent: true, writeToRoot: true },
  { name: 'logo192.png', size: 192, isTransparent: true },
  { name: 'logo512.png', size: 512, isTransparent: true },
  { name: 'android-chrome-512x512.png', size: 512, isTransparent: true, writeToRoot: true },
  { name: 'maskable.png', size: 512, isTransparent: false, bgColor: '#0F172A', paddingRatio: 0.25, writeToRoot: true },
  // JPG versions in root
  { name: 'logo192.jpg', size: 192, isTransparent: false, bgColor: '#FFFFFF', isJpg: true, writeToRootOnly: true },
  { name: 'logo256.jpg', size: 256, isTransparent: false, bgColor: '#FFFFFF', isJpg: true, writeToRootOnly: true },
  { name: 'logo384.jpg', size: 384, isTransparent: false, bgColor: '#FFFFFF', isJpg: true, writeToRootOnly: true },
  { name: 'logo512.jpg', size: 512, isTransparent: false, bgColor: '#FFFFFF', isJpg: true, writeToRootOnly: true },
];

// Android launcher targets inside client/android/app/src/main/res/
const ANDROID_RES_DIR = path.join(__dirname, 'android', 'app', 'src', 'main', 'res');
const ANDROID_TARGETS = [
  { mipmap: 'mipmap-mdpi', legacySize: 48, foregroundSize: 108 },
  { mipmap: 'mipmap-hdpi', legacySize: 72, foregroundSize: 162 },
  { mipmap: 'mipmap-xhdpi', legacySize: 96, foregroundSize: 216 },
  { mipmap: 'mipmap-xxhdpi', legacySize: 144, foregroundSize: 324 },
  { mipmap: 'mipmap-xxxhdpi', legacySize: 192, foregroundSize: 432 }
];

async function generateWebIcons() {
  console.log('Generating Web and PWA Icons...');
  for (const target of WEB_TARGETS) {
    let s = sharp(SVG_PATH);
    
    if (target.paddingRatio) {
      // For maskable, resize logo smaller and place on background
      const logoSize = Math.round(target.size * (1 - target.paddingRatio));
      const logoBuffer = await sharp(SVG_PATH).resize(logoSize, logoSize).png().toBuffer();
      s = sharp({
        create: {
          width: target.size,
          height: target.size,
          channels: 4,
          background: target.bgColor || '#FFFFFF'
        }
      }).composite([{ input: logoBuffer, blend: 'over' }]);
    } else if (!target.isTransparent) {
      // Non-transparent base background (e.g. apple-touch-icon)
      const logoBuffer = await sharp(SVG_PATH).resize(target.size, target.size).png().toBuffer();
      s = sharp({
        create: {
          width: target.size,
          height: target.size,
          channels: 4,
          background: target.bgColor || '#FFFFFF'
        }
      }).composite([{ input: logoBuffer, blend: 'over' }]);
    } else {
      s = s.resize(target.size, target.size);
    }

    if (target.isJpg) {
      s = s.jpeg({ quality: 90 });
    } else {
      s = s.png();
    }

    const publicPath = path.join(__dirname, 'public', target.name);
    const rootPath = path.join(__dirname, target.name);

    if (!target.writeToRootOnly) {
      await s.toFile(publicPath);
      console.log(`- Generated public/${target.name} (${target.size}x${target.size})`);
    }
    
    if (target.writeToRoot || target.writeToRootOnly) {
      // Create a new instance for the second file write if needed
      let sRoot = sharp(SVG_PATH);
      if (target.paddingRatio) {
        const logoSize = Math.round(target.size * (1 - target.paddingRatio));
        const logoBuffer = await sharp(SVG_PATH).resize(logoSize, logoSize).png().toBuffer();
        sRoot = sharp({
          create: {
            width: target.size,
            height: target.size,
            channels: 4,
            background: target.bgColor || '#FFFFFF'
          }
        }).composite([{ input: logoBuffer, blend: 'over' }]);
      } else if (!target.isTransparent) {
        const logoBuffer = await sharp(SVG_PATH).resize(target.size, target.size).png().toBuffer();
        sRoot = sharp({
          create: {
            width: target.size,
            height: target.size,
            channels: 4,
            background: target.bgColor || '#FFFFFF'
          }
        }).composite([{ input: logoBuffer, blend: 'over' }]);
      } else {
        sRoot = sRoot.resize(target.size, target.size);
      }

      if (target.isJpg) {
        sRoot = sRoot.jpeg({ quality: 90 });
      } else {
        sRoot = sRoot.png();
      }

      await sRoot.toFile(rootPath);
      console.log(`- Generated root ${target.name} (${target.size}x${target.size})`);
    }
  }
}

async function generateAndroidIcons() {
  console.log('Generating Android Mipmap Icons...');
  if (!fs.existsSync(ANDROID_RES_DIR)) {
    console.warn(`Android resource directory not found at ${ANDROID_RES_DIR}, skipping Android asset generation.`);
    return;
  }

  for (const target of ANDROID_TARGETS) {
    const mipmapPath = path.join(ANDROID_RES_DIR, target.mipmap);
    if (!fs.existsSync(mipmapPath)) {
      fs.mkdirSync(mipmapPath, { recursive: true });
    }

    // 1. Legacy Launcher Icon (ic_launcher.png) - Transparent or on white
    const legacyDest = path.join(mipmapPath, 'ic_launcher.png');
    await sharp(SVG_PATH)
      .resize(target.legacySize, target.legacySize)
      .png()
      .toFile(legacyDest);
    console.log(`- Generated ${target.mipmap}/ic_launcher.png (${target.legacySize}x${target.legacySize})`);

    // 2. Round Launcher Icon (ic_launcher_round.png)
    const roundDest = path.join(mipmapPath, 'ic_launcher_round.png');
    await sharp(SVG_PATH)
      .resize(target.legacySize, target.legacySize)
      .png()
      .toFile(roundDest);
    console.log(`- Generated ${target.mipmap}/ic_launcher_round.png (${target.legacySize}x${target.legacySize})`);

    // 3. Adaptive Foreground Icon (ic_launcher_foreground.png)
    const foreDest = path.join(mipmapPath, 'ic_launcher_foreground.png');
    const logoSize = Math.round(target.foregroundSize * 0.66);
    const logoBuffer = await sharp(SVG_PATH).resize(logoSize, logoSize).png().toBuffer();
    
    await sharp({
      create: {
        width: target.foregroundSize,
        height: target.foregroundSize,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 } // transparent background
      }
    })
    .composite([{ input: logoBuffer, blend: 'over' }])
    .png()
    .toFile(foreDest);
    console.log(`- Generated ${target.mipmap}/ic_launcher_foreground.png (${target.foregroundSize}x${target.foregroundSize})`);
  }
}

async function generateIosIcon() {
  const iosIconDir = path.join(__dirname, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset');
  if (!fs.existsSync(iosIconDir)) {
    console.warn(`iOS app icon directory not found at ${iosIconDir}, skipping iOS asset generation.`);
    return;
  }
  const iosIconPath = path.join(iosIconDir, 'AppIcon-512@2x.png');
  await sharp(SVG_PATH).resize(1024, 1024).flatten({ background: '#FFFFFF' }).png().toFile(iosIconPath);
  console.log('- Generated iOS AppIcon-512@2x.png (1024x1024)');
}

async function generateFavicon() {
  const png = await sharp(SVG_PATH).resize(32, 32).png().toBuffer();
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = 32;
  header[7] = 32;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  const ico = Buffer.concat([header, png]);
  fs.writeFileSync(path.join(__dirname, 'favicon.ico'), ico);
  fs.writeFileSync(path.join(__dirname, 'public', 'favicon.ico'), ico);
}

async function generateNativeSplashes() {
  const androidRes = path.join(__dirname, 'android', 'app', 'src', 'main', 'res');
  const iosSplash = path.join(__dirname, 'ios', 'App', 'App', 'Assets.xcassets', 'Splash.imageset');
  const files = fs.readdirSync(androidRes, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name.startsWith('drawable'))
    .map(entry => path.join(androidRes, entry.name, 'splash.png'))
    .filter(file => fs.existsSync(file));
  if (fs.existsSync(iosSplash)) {
    files.push(...fs.readdirSync(iosSplash).filter(name => name.endsWith('.png')).map(name => path.join(iosSplash, name)));
  }
  for (const file of files) {
    const { width, height } = await sharp(file).metadata();
    const unit = Math.min(width, height);
    const size = unit * 0.24;
    const left = (width - size) / 2;
    const top = height / 2 - unit * 0.17;
    const splash = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs><linearGradient id="g" x1="0%" y1="100%" x2="100%" y2="0%"><stop stop-color="#E61E4D"/><stop offset="1" stop-color="#FF6B6B"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="#F8F8F8"/>
      <rect x="${left}" y="${top}" width="${size}" height="${size}" rx="${size * 0.22}" fill="#FFF1F2"/>
      <g transform="translate(${left} ${top}) scale(${size / 160})" fill="none" stroke="url(#g)" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="80" cy="80" r="55" stroke-width="12"/>
        <path d="M80 80C62 58 43 59 43 80s19 22 37 0 37-21 37 0-19 22-37 0Z" stroke-width="8"/>
        <path d="M40 40 20 20" stroke-width="13"/>
      </g>
      <text x="${width / 2}" y="${top + size + unit * 0.075}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="${unit * 0.065}" fill="#20212A">loop<tspan fill="#E61E4D">Out</tspan></text>
      <text x="${width / 2}" y="${top + size + unit * 0.12}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${unit * 0.022}" fill="#64748B">Everything around you, in one place</text>
    </svg>`;
    const output = await sharp(Buffer.from(splash)).png().toBuffer();
    fs.writeFileSync(file, output);
  }
  console.log(`- Generated ${files.length} native splash images`);
}

const LOGO_SVG_PATH = path.join(__dirname, 'public', 'loopout_logo.svg');
const SRC_LOGOS_DIR = path.join(__dirname, 'src', 'logos');

async function generateSrcLogos() {
  console.log('Generating client/src/logos/ assets...');
  if (!fs.existsSync(SRC_LOGOS_DIR)) {
    console.warn(`src/logos directory not found at ${SRC_LOGOS_DIR}, skipping.`);
    return;
  }

  // 1. l.png - generated from the icon SVG
  const lPath = path.join(SRC_LOGOS_DIR, 'l.png');
  await sharp(SVG_PATH)
    .resize(512, 512)
    .png()
    .toFile(lPath);
  console.log('- Generated src/logos/l.png (512x512 from icon)');

  // 2. All other logo files - generated from the full logo with text SVG
  const textLogos = ['lop2.png', 'lou43.png', 'loue3.png', 'loup.png', 'loup33.png', 'loup334.png'];
  for (const filename of textLogos) {
    const filePath = path.join(SRC_LOGOS_DIR, filename);
    await sharp(LOGO_SVG_PATH)
      .resize(800, 800)
      .png()
      .toFile(filePath);
    console.log(`- Generated src/logos/${filename} (800x800 from logo)`);
  }
}

async function main() {
  try {
    await generateWebIcons();
    await generateFavicon();
    await generateAndroidIcons();
    await generateIosIcon();
    await generateNativeSplashes();
    await generateSrcLogos();
    console.log('\nAll assets generated successfully!');
  } catch (err) {
    console.error('Error generating assets:', err);
    process.exit(1);
  }
}

main();
