import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createInflateRaw } from 'zlib'
import mammoth from 'mammoth'

// ─── Size limits ─────────────────────────────────────────────────────────────

// 4 MB file cap — leaves ~0.5 MB headroom below the Vercel serverless 4.5 MB
// request-body limit for multipart framing (boundary + per-part headers ~1 KB).
const MAX_FILE_BYTES = 4 * 1024 * 1024
// 4.5 MB: Vercel serverless platform cap for request bodies. Requests larger
// than this are rejected by the platform before the function runs. We mirror it
// here so the declared-Content-Length early-exit uses the same threshold.
const MAX_BODY_BYTES = Math.round(4.5 * 1024 * 1024)

// ─── Allowed types ───────────────────────────────────────────────────────────

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx'])
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])

// ─── File signatures ─────────────────────────────────────────────────────────

// %PDF → 0x25 0x50 0x44 0x46
const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46])
// PK\x03\x04 → standard ZIP local-file-header signature
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04])

/** Returns 'pdf', 'zip', or null based on the first four bytes. */
function detectMagic(buf: Buffer): 'pdf' | 'zip' | null {
  if (buf.length < 4) return null
  if (buf.subarray(0, 4).equals(PDF_MAGIC)) return 'pdf'
  if (buf.subarray(0, 4).equals(ZIP_MAGIC)) return 'zip'
  return null
}

// ─── Bounded DOCX archive validation ─────────────────────────────────────────
//
// A DOCX file is a ZIP archive (OOXML). Without decompression limits, mammoth
// (which uses jszip internally) will inflate every entry without bound, making
// it possible for a crafted 4 MB compressed file to expand to hundreds of MB.
//
// This validator reads the ZIP central directory (always reliable — unlike local
// file headers, it is never zeroed for data-descriptor entries), then actually
// decompresses every deflated entry through a streaming inflater that aborts at
// DOCX_MAX_ENTRY_BYTES. It does not rely solely on header metadata.

const ZIP_SIG_LOCAL   = 0x04034b50
const ZIP_SIG_CD      = 0x02014b50
const ZIP_SIG_EOCD    = 0x06054b50
const ZIP_METHOD_STORE   = 0
const ZIP_METHOD_DEFLATE = 8

const DOCX_MAX_ENTRIES      = 100
const DOCX_MAX_ENTRY_BYTES  = 10 * 1024 * 1024  // per-entry decompressed cap
const DOCX_MAX_TOTAL_BYTES  = 20 * 1024 * 1024  // total decompressed cap

// These two paths are required by the OOXML spec in every valid DOCX package.
const REQUIRED_DOCX_ENTRIES = ['[Content_Types].xml', 'word/document.xml']

/**
 * Decompress a raw-deflate buffer, stopping early if output exceeds maxBytes.
 * Uses the streaming API so the limit is enforced during decompression, not after.
 */
function inflateRawBounded(compressed: Buffer, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const infl = createInflateRaw()
    const chunks: Buffer[] = []
    let total = 0

    infl.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > maxBytes) {
        infl.destroy()
        reject(new Error('Entry decompressed beyond limit'))
        return
      }
      chunks.push(chunk)
    })
    infl.on('end', () => resolve(Buffer.concat(chunks)))
    infl.on('error', reject)
    infl.end(compressed)
  })
}

/** Scan backward for the EOCD signature. Returns offset or -1. */
function findEocdOffset(buf: Buffer): number {
  // ZIP comment is at most 65535 bytes; EOCD fixed part is 22 bytes.
  const minScan = Math.max(0, buf.length - 65535 - 22)
  for (let i = buf.length - 22; i >= minScan; i--) {
    if (buf.readUInt32LE(i) === ZIP_SIG_EOCD) return i
  }
  return -1
}

interface ZipEntry {
  name: string
  method: number
  compSize: number
  localHeaderOffset: number
}

/** Parse the central directory. Returns null if the structure is unreadable. */
function parseCentralDirectory(buf: Buffer): ZipEntry[] | null {
  const eocd = findEocdOffset(buf)
  if (eocd < 0) return null

  const cdOffset = buf.readUInt32LE(eocd + 16)
  const cdSize   = buf.readUInt32LE(eocd + 12)
  if (cdOffset + cdSize > buf.length) return null

  const entries: ZipEntry[] = []
  let pos = cdOffset

  while (pos + 46 <= cdOffset + cdSize) {
    if (buf.readUInt32LE(pos) !== ZIP_SIG_CD) break

    const method      = buf.readUInt16LE(pos + 10)
    const compSize    = buf.readUInt32LE(pos + 20)
    const fnLen       = buf.readUInt16LE(pos + 28)
    const extraLen    = buf.readUInt16LE(pos + 30)
    const commentLen  = buf.readUInt16LE(pos + 32)
    const localOffset = buf.readUInt32LE(pos + 42)

    if (pos + 46 + fnLen > buf.length) break
    const name = buf.subarray(pos + 46, pos + 46 + fnLen).toString('utf8')

    entries.push({ name, method, compSize, localHeaderOffset: localOffset })
    pos += 46 + fnLen + extraLen + commentLen
  }

  return entries
}

/**
 * Find the byte offset where an entry's compressed data begins, using the
 * local file header at localHeaderOffset to skip the filename/extra fields.
 * Returns null if the header is unreadable or its signature is wrong.
 */
function dataStart(buf: Buffer, localHeaderOffset: number): number | null {
  if (localHeaderOffset + 30 > buf.length) return null
  if (buf.readUInt32LE(localHeaderOffset) !== ZIP_SIG_LOCAL) return null
  const fnLen    = buf.readUInt16LE(localHeaderOffset + 26)
  const extraLen = buf.readUInt16LE(localHeaderOffset + 28)
  return localHeaderOffset + 30 + fnLen + extraLen
}

type DocxValidation = { valid: true } | { valid: false; reason: string }

/**
 * Validate a ZIP buffer as a DOCX archive with hard decompression limits.
 *
 * Steps:
 *  1. Parse the central directory (reliable entry list, never zeroed).
 *  2. Reject if entry count exceeds DOCX_MAX_ENTRIES.
 *  3. Reject if required DOCX paths are absent.
 *  4. For every file entry: decompress (streaming, bounded) and accumulate size.
 *  5. Reject if any single entry or the running total exceeds the caps.
 *
 * This satisfies the requirement not to rely solely on ZIP header metadata:
 * actual decompressed sizes are measured by the streaming inflater.
 */
async function validateDocxArchive(buf: Buffer): Promise<DocxValidation> {
  const entries = parseCentralDirectory(buf)
  if (!entries) return { valid: false, reason: 'File is not a valid archive.' }

  // Skip directory entries (names ending with '/', zero content)
  const files = entries.filter(e => !e.name.endsWith('/'))

  if (files.length > DOCX_MAX_ENTRIES) {
    return { valid: false, reason: 'Archive has too many entries.' }
  }

  const foundNames = new Set(files.map(e => e.name))
  for (const req of REQUIRED_DOCX_ENTRIES) {
    if (!foundNames.has(req)) {
      return { valid: false, reason: 'File is missing required DOCX structure.' }
    }
  }

  let totalDecompressed = 0

  for (const entry of files) {
    if (entry.method === ZIP_METHOD_STORE) {
      // Stored: compressed = uncompressed; no inflation needed.
      if (entry.compSize > DOCX_MAX_ENTRY_BYTES) {
        return { valid: false, reason: 'Archive entry exceeds the size limit.' }
      }
      totalDecompressed += entry.compSize
    } else if (entry.method === ZIP_METHOD_DEFLATE) {
      const start = dataStart(buf, entry.localHeaderOffset)
      if (start === null) return { valid: false, reason: 'Archive structure is corrupt.' }
      if (start + entry.compSize > buf.length) {
        return { valid: false, reason: 'Archive structure is truncated.' }
      }

      const compressed = buf.subarray(start, start + entry.compSize)
      let inflated: Buffer
      try {
        inflated = await inflateRawBounded(compressed, DOCX_MAX_ENTRY_BYTES)
      } catch {
        // inflateRawBounded rejects if the entry expands beyond the cap,
        // or if the compressed data is malformed.
        return { valid: false, reason: 'Archive contains oversized or unreadable data.' }
      }
      totalDecompressed += inflated.length
    } else {
      // Unsupported method (bzip2, LZMA, etc.)
      return { valid: false, reason: 'Archive uses an unsupported compression method.' }
    }

    if (totalDecompressed > DOCX_MAX_TOTAL_BYTES) {
      return { valid: false, reason: 'Archive total decompressed size exceeds the processing limit.' }
    }
  }

  return { valid: true }
}

// ─── pdf-parse loader (lazy, cached) ─────────────────────────────────────────

let pdfParseCache: ((buf: Buffer) => Promise<{ text: string }>) | null = null

async function getPdfParse() {
  if (pdfParseCache) return pdfParseCache
  try {
    // pdf-parse v2.4+ ships a node-specific export
    // @ts-ignore – dynamic module with non-standard export shapes
    const mod = await import('pdf-parse/node')
    // @ts-ignore
    pdfParseCache = mod.default || mod.parse || mod
    return pdfParseCache!
  } catch {
    // @ts-ignore
    const mod = await import('pdf-parse')
    // @ts-ignore
    pdfParseCache = mod.default || mod
    return pdfParseCache!
  }
}

// ─── Text → Markdown conversion ───────────────────────────────────────────────

function convertToMarkdown(text: string): string {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0)
  let markdown = '# Resume\n\n'
  let currentSection = ''

  for (const line of lines) {
    if (
      line.toUpperCase() === line &&
      line.length < 50 &&
      line.length > 2 &&
      !line.match(/^\d/)
    ) {
      currentSection = line
      markdown += `\n## ${line}\n\n`
    } else if (line.endsWith(':') && line.length < 50) {
      currentSection = line.slice(0, -1)
      markdown += `\n## ${currentSection}\n\n`
    } else if (line.match(/^[•\-\*\+]\s/)) {
      markdown += `${line}\n`
    } else if (line.match(/\d{4}\s*[-–]\s*(\d{4}|present|current)/i)) {
      markdown += `**${line}**\n\n`
    } else {
      if (line.length < 60 && currentSection) {
        markdown += `**${line}**\n\n`
      } else {
        markdown += `${line}\n\n`
      }
    }
  }

  return markdown
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function reject(message: string, status: number) {
  return NextResponse.json({ error: message }, { status })
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  // 1. Authenticate — before reading any part of the request body.
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return reject('Authentication required.', 401)
  }

  // 2. Applications gate — sole caller is the apply page; no workflow exceptions
  //    needed because middleware redirects all staff away from /apply.
  const { data: appsOpen, error: rpcError } = await supabase.rpc('is_applications_open')
  if (rpcError || !appsOpen) {
    return reject('Applications are not currently open.', 403)
  }

  // 3. Early body-size rejection on declared Content-Length.
  //    Not authoritative (header may be absent or spoofed); the definitive
  //    check is step 7 on file.size after formData() is parsed.
  const rawContentLength = request.headers.get('content-length')
  if (rawContentLength !== null) {
    const declared = parseInt(rawContentLength, 10)
    if (!Number.isNaN(declared) && declared > MAX_BODY_BYTES) {
      return reject('Request body too large. File must be 4 MB or smaller.', 413)
    }
  }

  // 4. Parse multipart body.
  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return reject('Invalid request body.', 400)
  }

  const file = formData.get('file')
  if (!(file instanceof File)) {
    return reject('No file provided.', 400)
  }

  // 5. Extension allowlist.
  const nameLower = file.name.toLowerCase()
  const dotIdx = nameLower.lastIndexOf('.')
  const ext = dotIdx >= 0 ? nameLower.slice(dotIdx) : ''
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return reject('Unsupported file type. Please upload a PDF or DOCX file.', 415)
  }

  // 6. MIME type allowlist (defense-in-depth; magic bytes below are authoritative).
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return reject('Unsupported file type. Please upload a PDF or DOCX file.', 415)
  }

  // 7. File size checks — before calling arrayBuffer().
  if (file.size === 0) {
    return reject('The uploaded file is empty.', 400)
  }
  if (file.size > MAX_FILE_BYTES) {
    return reject('File must be 4 MB or smaller.', 413)
  }

  // 8. Read into memory.
  const buffer = Buffer.from(await file.arrayBuffer())

  // 9. Magic-byte check.
  const magic = detectMagic(buffer)
  if (magic === null) {
    return reject('File content does not match a supported format.', 415)
  }

  // Consistency: magic must match the declared MIME type (and therefore extension).
  const expectPdf = file.type === 'application/pdf'
  if (expectPdf !== (magic === 'pdf')) {
    return reject('File content does not match the declared file type.', 415)
  }

  // 10. DOCX archive validation — bounded decompression via central directory +
  //     streaming inflater. Runs before mammoth to enforce the expansion limits.
  if (magic === 'zip') {
    const docxCheck = await validateDocxArchive(buffer)
    if (!docxCheck.valid) {
      return reject(docxCheck.reason ?? 'The DOCX file could not be validated.', 415)
    }
  }

  // 11. Parse and convert — internal errors are suppressed before returning.
  //     A parse failure here (422) is caught by the apply page's try/catch and
  //     does not block submission: the applicant can still submit with the file URL.
  let text = ''
  try {
    if (magic === 'pdf') {
      const pdfParse = await getPdfParse()
      const pdfData = await pdfParse(buffer)
      text = pdfData?.text ?? ''
    } else {
      const result = await mammoth.extractRawText({ buffer })
      text = result.value ?? ''
    }
  } catch {
    return reject(
      'The file could not be parsed. Ensure it is not password-protected or corrupted.',
      422
    )
  }

  if (!text.trim()) {
    return reject(
      'No extractable text was found. Ensure the file is not a scanned image or empty.',
      422
    )
  }

  return NextResponse.json({ markdown: convertToMarkdown(text) })
}
