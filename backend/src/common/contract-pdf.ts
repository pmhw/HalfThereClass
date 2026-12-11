import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
// pdfkit 为 CJS，避免 default 互操作问题
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');

type PdfOpts = {
  title: string;
  bodyMd: string;
  semesterName?: string;
  teacherName?: string;
  signPath?: string | null;
  /** 已解析的签名 data URI 或本地文件路径 */
  signDataUri?: string | null;
};

function fontCandidates() {
  const cwd = process.cwd();
  return [
    join(cwd, 'assets/fonts/SimHei.ttf'),
    join(cwd, 'dist/assets/fonts/SimHei.ttf'),
    join(cwd, 'backend/assets/fonts/SimHei.ttf'),
    '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',
    'C:/Windows/Fonts/simhei.ttf',
    'C:/Windows/Fonts/msyh.ttc',
  ];
}

export function resolveContractFont(): string | null {
  for (const path of fontCandidates()) {
    if (existsSync(path)) return path;
  }
  return null;
}

/** SimHei 缺字形时会显示方块；把常见符号换成字体里有的 */
function sanitizeForSimHei(text: string) {
  return String(text || '')
    .replace(/\u2022/g, '·') // • bullet → middot
    .replace(/[✓✔☑]/g, '√')
    .replace(/[✕✖✗×]/g, '×')
    .replace(/[□▢▣]/g, '□')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '');
}

/** 把 Markdown 拆成 PDF 可画的块（标题/段落/列表） */
function parseBlocks(source: string) {
  const lines = String(source || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: Array<{ type: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'quote'; text: string }> = [];
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const h = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (h) {
      const level = h[1].length;
      blocks.push({ type: level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3', text: stripInline(h[2]) });
      continue;
    }
    const li = /^[-*+]\s+(.+)$/.exec(line.trim()) || /^\d+\.\s+(.+)$/.exec(line.trim());
    if (li) {
      blocks.push({ type: 'li', text: stripInline(li[1]) });
      continue;
    }
    if (/^>\s?/.test(line.trim())) {
      blocks.push({ type: 'quote', text: stripInline(line.trim().replace(/^>\s?/, '')) });
      continue;
    }
    blocks.push({ type: 'p', text: stripInline(line.trim()) });
  }
  return blocks;
}

function stripInline(text: string) {
  return sanitizeForSimHei(
    String(text || '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/&nbsp;/g, ' ')
      .trim(),
  );
}

/** 文件名安全片段：去掉路径与非法字符 */
export function safeFilePart(name: string, fallback = '教师') {
  const text = String(name || '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '')
    .replace(/\s+/g, '')
    .slice(0, 30)
    .trim();
  return text || fallback;
}

export function contractPdfFileName(teacherName?: string, contractId?: number) {
  const who = safeFilePart(teacherName || '', '教师');
  const id = contractId ? `-${contractId}` : '';
  return `${who}-教师服务合同${id}.pdf`;
}

async function loadSignBuffer(opts: PdfOpts): Promise<Buffer | null> {
  const dataUri = String(opts.signDataUri || '').trim();
  if (dataUri.startsWith('data:')) {
    const m = /^data:[^;]+;base64,(.+)$/i.exec(dataUri);
    if (m?.[1]) return Buffer.from(m[1], 'base64');
  }
  const path = String(opts.signPath || '').trim().replace(/^\//, '');
  if (!path || !path.startsWith('uploads/signs/')) return null;
  try {
    const buf = await readFile(join(process.cwd(), path));
    return buf?.length ? buf : null;
  } catch {
    return null;
  }
}

export async function buildContractPdf(opts: PdfOpts): Promise<Buffer> {
  const font = resolveContractFont();
  if (!font) {
    throw new Error('缺少中文字体（请放置 backend/assets/fonts/SimHei.ttf）');
  }
  const signBuf = await loadSignBuffer(opts);
  const blocks = parseBlocks(opts.bodyMd);
  const title = sanitizeForSimHei(opts.title || '教师服务合同');

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 48, bottom: 48, left: 52, right: 52 },
      info: {
        Title: title,
        Author: opts.teacherName ? sanitizeForSimHei(opts.teacherName) : '诺维思',
        Creator: 'HalfThereClass',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c as Buffer));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      doc.font(font);
      doc.fontSize(18).text(title, { align: 'center' });
      doc.moveDown(0.4);
      if (opts.semesterName) {
        doc
          .fontSize(10)
          .fillColor('#667085')
          .text(`适用学期：${sanitizeForSimHei(opts.semesterName)}`, { align: 'center' });
        doc.fillColor('#111111');
      }
      doc.moveDown(0.8);

      for (const block of blocks) {
        if (block.type === 'h1') {
          doc.moveDown(0.4);
          doc.fontSize(14).text(block.text, { align: 'left' });
          doc.moveDown(0.25);
        } else if (block.type === 'h2') {
          doc.moveDown(0.35);
          doc.fontSize(12).text(block.text, { align: 'left' });
          doc.moveDown(0.2);
        } else if (block.type === 'h3') {
          doc.moveDown(0.25);
          doc.fontSize(11).text(block.text, { align: 'left' });
          doc.moveDown(0.15);
        } else if (block.type === 'li') {
          // 用「·」代替「•」，SimHei 有字形，不会出左侧方块
          doc.fontSize(10.5).text(`· ${block.text}`, {
            align: 'left',
            lineGap: 2,
            indent: 0,
            paragraphGap: 2,
          });
        } else if (block.type === 'quote') {
          doc.fontSize(10).fillColor('#475569').text(block.text, { align: 'left', indent: 12, lineGap: 2 });
          doc.fillColor('#111111');
        } else {
          doc.fontSize(10.5).text(block.text, { align: 'left', lineGap: 3, paragraphGap: 4 });
        }
      }

      if (signBuf) {
        doc.moveDown(1.2);
        doc.fontSize(11).text('乙方签名：');
        doc.moveDown(0.3);
        try {
          const maxW = 220;
          doc.image(signBuf, { fit: [maxW, 100] });
        } catch {
          doc.fontSize(10).fillColor('#98a2b3').text('（签名图片无法嵌入）');
          doc.fillColor('#111111');
        }
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
