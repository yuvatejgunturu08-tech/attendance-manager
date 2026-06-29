import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const srcDir = path.join(__dirname, 'node_modules', '@vladmandic', 'face-api', 'model');
const destDir = path.join(__dirname, 'public', 'models');

const MODEL_FILES = [
  'tiny_face_detector_model-weights_manifest.json',
  'tiny_face_detector_model.bin',
  'face_landmark_68_model-weights_manifest.json',
  'face_landmark_68_model.bin',
  'face_recognition_model-weights_manifest.json',
  'face_recognition_model.bin'
];

if (!fs.existsSync(destDir)) {
  fs.mkdirSync(destDir, { recursive: true });
}

function copyFile(src, dest) {
  fs.copyFileSync(src, dest);
  console.log(`Copied: ${path.basename(dest)}`);
}

function cleanupOldModels() {
  const existingFiles = fs.readdirSync(destDir);
  for (const file of existingFiles) {
    if (!MODEL_FILES.includes(file)) {
      fs.unlinkSync(path.join(destDir, file));
      console.log(`Removed stale model file: ${file}`);
    }
  }
}

async function start() {
  console.log('Preparing face-api.js model files from installed package...');
  cleanupOldModels();

  for (const file of MODEL_FILES) {
    const src = path.join(srcDir, file);
    const dest = path.join(destDir, file);

    if (!fs.existsSync(src)) {
      console.error(`Missing source model file: ${src}`);
      process.exit(1);
    }

    copyFile(src, dest);
  }

  console.log('All face-api.js model files are ready in public/models.');
}

start();
