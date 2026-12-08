import { writeFile, mkdir, readFile } from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const PRIVATE_SUBFOLDERS = new Set(['documents', 'payments']);
const PRIVATE_BUCKET = 'private-documents';

let supabaseAdminClient: SupabaseClient | null = null;
let bucketEnsured = false;

function getSupabaseAdmin(): SupabaseClient | null {
  if (supabaseAdminClient) return supabaseAdminClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  supabaseAdminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabaseAdminClient;
}

async function ensurePrivateBucket(client: SupabaseClient): Promise<void> {
  if (bucketEnsured) return;
  const { data: buckets } = await client.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === PRIVATE_BUCKET);
  if (!exists) {
    await client.storage.createBucket(PRIVATE_BUCKET, {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
      allowedMimeTypes: Object.keys(ALLOWED_MIME_TYPES),
    });
  }
  bucketEnsured = true;
}

/** Validates image magic bytes to prevent MIME spoofing & SVG/HTML uploads */
export function detectImageMimeType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // GIF: GIF87a / GIF89a
  const gifSig = buffer.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return 'image/gif';
  }
  return null;
}

function sanitizeSubfolder(subfolder: string): string {
  const cleaned = subfolder.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'general';
}

function resolveContainedPath(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Invalid storage path');
  }
  return resolvedTarget;
}

async function storeBuffer(
  buffer: Buffer,
  mimeType: string,
  subfolder: string
): Promise<string> {
  const safeSubfolder = sanitizeSubfolder(subfolder);
  const ext = ALLOWED_MIME_TYPES[mimeType];
  if (!ext) {
    throw new Error('Format gambar tidak didukung');
  }

  const randomHash = crypto.randomBytes(8).toString('hex');
  const safeName = `${Date.now()}-${randomHash}${ext}`;
  const isPrivate = PRIVATE_SUBFOLDERS.has(safeSubfolder);

  if (isPrivate) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      try {
        await ensurePrivateBucket(supabase);
        const storagePath = `${safeSubfolder}/${safeName}`;
        const { error } = await supabase.storage
          .from(PRIVATE_BUCKET)
          .upload(storagePath, buffer, {
            contentType: mimeType,
            upsert: false,
          });
        if (!error) {
          return `/api/files/private/${safeSubfolder}/${safeName}`;
        }
        console.error('Supabase private upload failed, falling back to local private dir:', error.message);
      } catch (err) {
        console.error('Supabase storage error, falling back to local private dir:', err);
      }
    }

    // Local private storage outside public/ (served only via /api/files/private/*)
    const privateBase = path.resolve(process.cwd(), 'storage', 'private');
    const targetDir = resolveContainedPath(privateBase, safeSubfolder);
    await mkdir(targetDir, { recursive: true });
    const filePath = resolveContainedPath(targetDir, safeName);
    await writeFile(filePath, buffer);
    return `/api/files/private/${safeSubfolder}/${safeName}`;
  }

  // Non-sensitive public assets (e.g. car catalog photos)
  const publicBase = path.resolve(process.cwd(), 'public', 'uploads');
  const targetDir = resolveContainedPath(publicBase, safeSubfolder);
  await mkdir(targetDir, { recursive: true });
  const filePath = resolveContainedPath(targetDir, safeName);
  await writeFile(filePath, buffer);
  return `/uploads/${safeSubfolder}/${safeName}`;
}

/**
 * Validates magic bytes and stores a File/Blob.
 * Sensitive subfolders ('documents', 'payments') are stored privately.
 */
export async function saveUploadedFile(
  file: File | Blob,
  subfolder: string = 'general'
): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const detectedMime = detectImageMimeType(buffer);
  if (!detectedMime || !ALLOWED_MIME_TYPES[detectedMime]) {
    throw new Error('File bukan gambar valid (JPG, PNG, WEBP, atau GIF)');
  }
  return storeBuffer(buffer, detectedMime, subfolder);
}

/**
 * Validates and stores a Base64 data URL (e.g. "data:image/png;base64,...").
 * Sensitive subfolders ('documents', 'payments') are stored privately.
 */
export async function saveBase64Image(
  dataUrlOrPath: string | null | undefined,
  subfolder: string = 'general'
): Promise<string | null> {
  if (!dataUrlOrPath) return null;

  if (!dataUrlOrPath.startsWith('data:image/')) {
    return dataUrlOrPath;
  }

  const matches = dataUrlOrPath.match(/^data:([A-Za-z0-9.+\/-]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) {
    throw new Error('Format data gambar base64 tidak valid');
  }

  const buffer = Buffer.from(matches[2], 'base64');
  const detectedMime = detectImageMimeType(buffer);
  if (!detectedMime || !ALLOWED_MIME_TYPES[detectedMime]) {
    throw new Error('Konten gambar tidak valid (hanya mendukung JPG, PNG, WEBP, GIF)');
  }

  return storeBuffer(buffer, detectedMime, subfolder);
}

/**
 * Reads a private file from Supabase Storage or local storage/private.
 */
export async function readPrivateFile(
  subfolder: string,
  filename: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeSubfolder = sanitizeSubfolder(subfolder);
  if (!PRIVATE_SUBFOLDERS.has(safeSubfolder)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const storagePath = `${safeSubfolder}/${filename}`;
    const { data, error } = await supabase.storage
      .from(PRIVATE_BUCKET)
      .download(storagePath);
    if (!error && data) {
      const buf = Buffer.from(await data.arrayBuffer());
      const mimeType = detectImageMimeType(buf) || 'application/octet-stream';
      return { buffer: buf, mimeType };
    }
  }

  try {
    const privateBase = path.resolve(process.cwd(), 'storage', 'private');
    const filePath = resolveContainedPath(privateBase, safeSubfolder, filename);
    const buf = await readFile(filePath);
    const mimeType = detectImageMimeType(buf) || 'application/octet-stream';
    return { buffer: buf, mimeType };
  } catch {
    return null;
  }
}
