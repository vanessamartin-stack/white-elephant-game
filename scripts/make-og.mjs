// Renders scripts/og-image.svg to public/og-image.png (1200x630 link preview).
import sharp from 'sharp';
const info = await sharp('scripts/og-image.svg').png().toFile('public/og-image.png');
console.log(info.width, info.height, info.size);
