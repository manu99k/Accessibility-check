import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  decodePDFRawStream,
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';
import type {
  AuditContext,
  AuditProgress,
  BoundingBox,
  DocumentProfile,
  ExtractedFigureInfo,
  ExtractedFontInfo,
  ExtractedFormField,
  ExtractedJsAction,
  ExtractedLinkInfo,
  ExtractedStructNode,
  ExtractedTextRun,
  LowContrastTextSample,
  PageAuditData,
  RawCatalogInspect,
  ReadingOrderItem,
} from '../types/audit';
import {
  detectTextLanguage,
  normalizeDeclaredLangCode,
  resolveFieldLanguageTag,
} from './languageDetector';
import {
  flattenStructNodes,
  mergeBoundingBoxes,
  STANDARD_PDF_STRUCTURE_ROLES,
} from './rules/helpers';

// Configure pdfjs worker URL for both main-thread viewer and audit worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const STANDARD_14_FONTS = new Set([
  'Courier',
  'Courier-Bold',
  'Courier-Oblique',
  'Courier-BoldOblique',
  'Helvetica',
  'Helvetica-Bold',
  'Helvetica-Oblique',
  'Helvetica-BoldOblique',
  'Times-Roman',
  'Times-Bold',
  'Times-Italic',
  'Times-BoldItalic',
  'Symbol',
  'ZapfDingbats',
]);

export class PdfAuditError extends Error {
  code: 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD' | 'CORRUPT_PDF';
  constructor(code: 'PASSWORD_REQUIRED' | 'INCORRECT_PASSWORD' | 'CORRUPT_PDF', message: string) {
    super(message);
    this.code = code;
  }
}

function pdfStringToText(obj: unknown): string {
  if (!obj) return '';
  if (obj instanceof PDFString) return obj.decodeText();
  if (obj instanceof PDFHexString) return obj.decodeText();
  if (obj instanceof PDFName) return obj.decodeText();
  return String(obj);
}

function pdfBoolToBoolean(obj: unknown): boolean | null {
  if (obj instanceof PDFBool) return obj.asBoolean();
  return null;
}

function extractPdfHeaderVersion(bytes: Uint8Array): string {
  const headerSlice = bytes.slice(0, 64);
  let header = '';
  for (let i = 0; i < headerSlice.length; i++) {
    header += String.fromCharCode(headerSlice[i]);
  }
  const match = /%PDF-(\d+\.\d+)/.exec(header);
  return match ? match[1] : 'Unknown';
}

function parseXmpFields(xmpXml: string): { xmpTitle: string | null; pdfUaPart: string | null } {
  if (!xmpXml) return { xmpTitle: null, pdfUaPart: null };

  let xmpTitle: string | null = null;
  const dcTitleBlock = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(xmpXml);
  if (dcTitleBlock) {
    const liMatch = /<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/i.exec(dcTitleBlock[1]);
    const raw = (liMatch ? liMatch[1] : dcTitleBlock[1]).replace(/<[^>]+>/g, '').trim();
    if (raw) xmpTitle = decodeXmlEntities(raw);
  }

  let pdfUaPart: string | null = null;
  const uaAttrMatch = /pdfuaid:part\s*=\s*["']([^"']+)["']/i.exec(xmpXml);
  const uaTagMatch = /<pdfuaid:part[^>]*>([^<]+)<\/pdfuaid:part>/i.exec(xmpXml);
  if (uaAttrMatch) pdfUaPart = uaAttrMatch[1].trim();
  else if (uaTagMatch) pdfUaPart = uaTagMatch[1].trim();

  return { xmpTitle, pdfUaPart };
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

function contrastRatioAgainstWhite(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 21;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (1.0 + 0.05) / (lum + 0.05);
}

function parseOpFillColorToHex(
  fn: number,
  args: unknown[] | undefined,
  ops: typeof pdfjsLib.OPS
): string | null {
  if (!args || args.length === 0) return null;
  if (fn === ops.setFillRGBColor) {
    const first = args[0];
    if (typeof first === 'string' && /^#[0-9a-f]{6}$/i.test(first)) {
      return first.toLowerCase();
    }
    if (first && typeof (first as ArrayLike<number>).length === 'number' && (first as ArrayLike<number>).length >= 3) {
      const arr = first as ArrayLike<number>;
      const scale = arr[0] <= 1 && arr[1] <= 1 && arr[2] <= 1 ? 255 : 1;
      return rgbToHex(arr[0] * scale, arr[1] * scale, arr[2] * scale);
    }
    if (args.length >= 3 && typeof args[0] === 'number' && typeof args[1] === 'number' && typeof args[2] === 'number') {
      const scale = args[0] <= 1 && args[1] <= 1 && args[2] <= 1 ? 255 : 1;
      return rgbToHex(args[0] * scale, args[1] * scale, args[2] * scale);
    }
  } else if (fn === ops.setFillGray && typeof args[0] === 'number') {
    const v = args[0] <= 1 ? args[0] * 255 : args[0];
    return rgbToHex(v, v, v);
  } else if (fn === ops.setFillCMYKColor && args.length >= 4) {
    const [c, m, y, k] = args.map((v) => Number(v) || 0);
    const r = 255 * (1 - c) * (1 - k);
    const g = 255 * (1 - m) * (1 - k);
    const b = 255 * (1 - y) * (1 - k);
    return rgbToHex(r, g, b);
  }
  return null;
}

function gatherNodeMcidsLocal(node: ExtractedStructNode): string[] {
  const out = [...node.mcids];
  for (const c of node.children) out.push(...gatherNodeMcidsLocal(c));
  return out;
}

function gatherNodeObjrsLocal(node: ExtractedStructNode): string[] {
  const out = [...node.objrIds];
  for (const c of node.children) out.push(...gatherNodeObjrsLocal(c));
  return out;
}

function detectCircularRoleMap(roleMap: Record<string, string>): boolean {
  for (const startKey of Object.keys(roleMap)) {
    const visited = new Set<string>([startKey]);
    let current = roleMap[startKey];
    let steps = 0;
    while (current && roleMap[current] && steps < 30) {
      if (visited.has(current)) return true;
      visited.add(current);
      current = roleMap[current];
      steps += 1;
    }
  }
  return false;
}

function pdfRectToBBox(
  rect: [number, number, number, number],
  viewport: pdfjsLib.PageViewport
): BoundingBox {
  const p1 = viewport.convertToViewportPoint(rect[0], rect[1]);
  const p2 = viewport.convertToViewportPoint(rect[2], rect[3]);
  const minX = Math.min(p1[0], p2[0]);
  const maxX = Math.max(p1[0], p2[0]);
  const minY = Math.min(p1[1], p2[1]);
  const maxY = Math.max(p1[1], p2[1]);
  const xPct = Math.max(0, Math.min(100, (minX / viewport.width) * 100));
  const yPct = Math.max(0, Math.min(100, (minY / viewport.height) * 100));
  const wPct = Math.max(0.5, Math.min(100 - xPct, ((maxX - minX) / viewport.width) * 100));
  const hPct = Math.max(0.5, Math.min(100 - yPct, ((maxY - minY) / viewport.height) * 100));
  return { xPct, yPct, wPct, hPct, pdfRect: rect };
}

function extractJsAlerts(script: string): string[] {
  if (!script) return [];
  const alerts: string[] = [];
  const regex = /app\.alert\s*\(\s*(?:(?:cMsg\s*:\s*)?(['"])((?:\\.|(?!\1).)*)\1|\{[^}]*cMsg\s*:\s*(['"])((?:\\.|(?!\3).)*)\3)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(script)) !== null) {
    const str = (m[2] || m[4] || '').replace(/\\n/g, ' ').replace(/\\'/g, "'").replace(/\\"/g, '"').trim();
    if (str) alerts.push(str);
  }
  return alerts;
}

function readActionDictJs(
  actionObj: unknown,
  context: PDFDocument['context'],
  trigger: string,
  fieldName?: string,
  pageNumber?: number
): ExtractedJsAction | null {
  const dict =
    actionObj instanceof PDFRef
      ? context.lookupMaybe(actionObj, PDFDict)
      : actionObj instanceof PDFDict
        ? actionObj
        : null;
  if (!dict) return null;

  const sObj = dict.lookup(PDFName.of('S'));
  const actionType = sObj instanceof PDFName ? sObj.decodeText() : '';
  const jsObj = dict.lookup(PDFName.of('JS'));

  let script = '';
  if (jsObj instanceof PDFRawStream) {
    try {
      const decoded = decodePDFRawStream(jsObj).decode();
      script = new TextDecoder('utf-8', { fatal: false }).decode(decoded);
    } catch {
      script = '';
    }
  } else if (jsObj) {
    script = pdfStringToText(jsObj);
  }

  if (!script.trim() && actionType !== 'JavaScript') {
    return null;
  }

  return {
    trigger,
    script: script.trim(),
    alerts: extractJsAlerts(script),
    fieldName,
    pageNumber,
  };
}

function extractAaJsActions(
  ownerDict: PDFDict,
  context: PDFDocument['context'],
  prefix: string,
  fieldName?: string,
  pageNumber?: number
): ExtractedJsAction[] {
  const out: ExtractedJsAction[] = [];
  const triggers = ['V', 'F', 'K', 'C', 'Bl', 'Fo', 'E', 'X', 'D', 'U', 'WS', 'DS', 'WC', 'WP', 'DP', 'O'];

  const aObj = ownerDict.get(PDFName.of('A'));
  if (aObj) {
    const act = readActionDictJs(aObj, context, `${prefix}/A`, fieldName, pageNumber);
    if (act) out.push(act);
  }

  const aaDict = ownerDict.lookupMaybe(PDFName.of('AA'), PDFDict);
  if (aaDict) {
    for (const trig of triggers) {
      const trigObj = aaDict.get(PDFName.of(trig));
      if (trigObj) {
        const act = readActionDictJs(trigObj, context, `${prefix}/AA/${trig}`, fieldName, pageNumber);
        if (act) out.push(act);
      }
    }
  }

  return out;
}

interface RawPageSupplement {
  tabsEntry: string | null;
  fonts: ExtractedFontInfo[];
  annots: Array<{
    subtype: string;
    rect: [number, number, number, number] | null;
    contents: string;
    t: string;
    tu: string;
    ft: string;
    ff: number;
    ca: string;
    options: string[];
    structParent: number | null;
    jsActions: ExtractedJsAction[];
  }>;
}

interface RawPdfInspection {
  pdfVersion: string;
  isEncrypted: boolean;
  hasMarkInfo: boolean;
  markInfoMarked: boolean | null;
  markInfoSuspects: boolean | null;
  hasStructTreeRoot: boolean;
  displayDocTitle: boolean | null;
  lang: string | null;
  xmpTitle: string | null;
  pdfUaPart: string | null;
  hasAcroForm: boolean;
  acroFormFieldCount: number;
  isXFA: boolean;
  xfaEntryType?: string;
  documentJsActions: ExtractedJsAction[];
  catalogInspect: RawCatalogInspect;
  pageSupplements: RawPageSupplement[];
}

async function inspectWithPdfLib(bytes: Uint8Array): Promise<RawPdfInspection | null> {
  try {
    const headerVersion = extractPdfHeaderVersion(bytes);
    const pdfDoc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });

    const context = pdfDoc.context;
    const catalog = pdfDoc.catalog;

    const versionObj = catalog.get(PDFName.of('Version'));
    const catalogVersion = versionObj instanceof PDFName ? versionObj.decodeText() : null;

    // MarkInfo
    const markInfoDict = catalog.lookupMaybe(PDFName.of('MarkInfo'), PDFDict);
    const hasMarkInfo = Boolean(markInfoDict);
    const markInfoMarked = markInfoDict ? pdfBoolToBoolean(markInfoDict.get(PDFName.of('Marked'))) : null;
    const markInfoSuspects = markInfoDict ? pdfBoolToBoolean(markInfoDict.get(PDFName.of('Suspects'))) : null;

    // Lang
    const langObj = catalog.lookup(PDFName.of('Lang'));
    const lang = langObj ? pdfStringToText(langObj).trim() || null : null;

    // ViewerPreferences /DisplayDocTitle
    const viewerPrefs = catalog.lookupMaybe(PDFName.of('ViewerPreferences'), PDFDict);
    const displayDocTitle = viewerPrefs
      ? pdfBoolToBoolean(viewerPrefs.get(PDFName.of('DisplayDocTitle')))
      : null;

    // Metadata XMP
    let xmpTitle: string | null = null;
    let pdfUaPart: string | null = null;
    const metadataRef = catalog.get(PDFName.of('Metadata'));
    const metadataStream = metadataRef ? context.lookup(metadataRef) : null;
    if (metadataStream instanceof PDFRawStream) {
      try {
        const decoded = decodePDFRawStream(metadataStream).decode();
        const xmlText = new TextDecoder('utf-8', { fatal: false }).decode(decoded);
        const parsedXmp = parseXmpFields(xmlText);
        xmpTitle = parsedXmp.xmpTitle;
        pdfUaPart = parsedXmp.pdfUaPart;
      } catch {
        // Ignore undecodable XMP stream
      }
    }

    // Catalog & Names JavaScript Actions
    const documentJsActions: ExtractedJsAction[] = [
      ...extractAaJsActions(catalog, context, '/Catalog'),
    ];
    const openAct = catalog.get(PDFName.of('OpenAction'));
    if (openAct) {
      const openJs = readActionDictJs(openAct, context, '/Catalog/OpenAction');
      if (openJs) documentJsActions.push(openJs);
    }
    const namesDict = catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
    const jsNameTree = namesDict?.lookupMaybe(PDFName.of('JavaScript'), PDFDict);
    const jsNamesArr = jsNameTree?.lookupMaybe(PDFName.of('Names'), PDFArray);
    if (jsNamesArr) {
      for (let jIdx = 0; jIdx + 1 < jsNamesArr.size(); jIdx += 2) {
        const scriptName = pdfStringToText(jsNamesArr.get(jIdx));
        const jsAct = readActionDictJs(
          jsNamesArr.get(jIdx + 1),
          context,
          `/Catalog/Names/JavaScript/${scriptName || jIdx}`
        );
        if (jsAct) documentJsActions.push(jsAct);
      }
    }

    // AcroForm & XFA
    const acroFormDict = catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
    const hasAcroForm = Boolean(acroFormDict);
    let acroFormFieldCount = 0;
    let isXFA = false;
    let xfaEntryType: string | undefined;

    if (acroFormDict) {
      const fieldsArr = acroFormDict.lookupMaybe(PDFName.of('Fields'), PDFArray);
      acroFormFieldCount = fieldsArr ? fieldsArr.size() : 0;
      const xfaObj = acroFormDict.lookup(PDFName.of('XFA'));
      if (xfaObj) {
        isXFA = true;
        if (xfaObj instanceof PDFArray) xfaEntryType = `XFA Array (${xfaObj.size()} segments)`;
        else if (xfaObj instanceof PDFRawStream) xfaEntryType = 'XFA Stream';
        else xfaEntryType = 'XFA Dictionary';
      }
    }

    // StructTreeRoot + RoleMap + Raw Attrs
    const structRoot = catalog.lookupMaybe(PDFName.of('StructTreeRoot'), PDFDict);
    const hasStructTreeRoot = Boolean(structRoot);
    const roleMap: Record<string, string> = {};
    const invalidRoleMapTargets: Array<{ customRole: string; mappedRole: string }> = [];
    const rawFigures: RawCatalogInspect['rawFigures'] = [];
    let rawLangNodesCount = 0;
    let rawFormStructNodesCount = 0;

    if (structRoot) {
      const roleMapDict = structRoot.lookupMaybe(PDFName.of('RoleMap'), PDFDict);
      if (roleMapDict) {
        for (const [k, v] of roleMapDict.entries()) {
          const customRole = k.decodeText();
          const mappedRole = v instanceof PDFName ? v.decodeText() : pdfStringToText(v);
          roleMap[customRole] = mappedRole;
        }
      }
      const circular = detectCircularRoleMap(roleMap);
      if (!circular) {
        for (const [customRole, mapped] of Object.entries(roleMap)) {
          let resolved = mapped;
          let hops = 0;
          while (roleMap[resolved] && hops < 12) {
            resolved = roleMap[resolved];
            hops += 1;
          }
          if (!STANDARD_PDF_STRUCTURE_ROLES.has(resolved)) {
            invalidRoleMapTargets.push({ customRole, mappedRole: resolved });
          }
        }
      }

      // Bounded traversal of raw StructTreeRoot for Alt, ActualText, Lang, Form tags
      const visitedRefs = new Set<string>();
      const queue: Array<{ obj: unknown; path: string }> = [
        { obj: structRoot.get(PDFName.of('K')), path: '/Document' },
      ];
      let nodesVisited = 0;
      const MAX_RAW_NODES = 12000;

      while (queue.length > 0 && nodesVisited < MAX_RAW_NODES) {
        const item = queue.shift()!;
        if (!item.obj) continue;

        let resolved: unknown = item.obj;
        if (resolved instanceof PDFRef) {
          const refKey = `${resolved.objectNumber}:${resolved.generationNumber}`;
          if (visitedRefs.has(refKey)) continue;
          visitedRefs.add(refKey);
          resolved = context.lookup(resolved);
        }

        if (resolved instanceof PDFArray) {
          for (let idx = 0; idx < resolved.size(); idx++) {
            queue.push({ obj: resolved.get(idx), path: item.path });
          }
          continue;
        }

        if (resolved instanceof PDFDict) {
          nodesVisited += 1;
          const sObj = resolved.get(PDFName.of('S'));
          if (sObj instanceof PDFName) {
            const rawRole = sObj.decodeText();
            const mappedRole = roleMap[rawRole] ?? rawRole;
            const nodePath = `${item.path}/${rawRole}`;

            const nodeLang = resolved.lookup(PDFName.of('Lang'));
            if (nodeLang && pdfStringToText(nodeLang).trim()) {
              rawLangNodesCount += 1;
            }
            if (mappedRole === 'Form') {
              rawFormStructNodesCount += 1;
            }
            if (mappedRole === 'Figure') {
              const alt = pdfStringToText(resolved.lookup(PDFName.of('Alt'))).trim();
              const actualText = pdfStringToText(resolved.lookup(PDFName.of('ActualText'))).trim();
              rawFigures.push({ alt, actualText, path: nodePath });
            }

            const kids = resolved.get(PDFName.of('K'));
            if (kids) {
              queue.push({ obj: kids, path: nodePath });
            }
          }
        }
      }
    }

    const circularRoleMap = detectCircularRoleMap(roleMap);

    // Pages inspection
    const pages = pdfDoc.getPages();
    const pageSupplements: RawPageSupplement[] = [];

    for (let i = 0; i < pages.length; i++) {
      const pageDict = pages[i].node;
      const tabsObj = pageDict.lookup(PDFName.of('Tabs'));
      const tabsEntry = tabsObj instanceof PDFName ? tabsObj.decodeText() : null;

      // Fonts
      const fonts: ExtractedFontInfo[] = [];
      const resources = pageDict.lookupMaybe(PDFName.of('Resources'), PDFDict);
      const fontDict = resources?.lookupMaybe(PDFName.of('Font'), PDFDict);
      if (fontDict) {
        for (const [fontKey, fontVal] of fontDict.entries()) {
          const fDict =
            fontVal instanceof PDFRef ? context.lookupMaybe(fontVal, PDFDict) : fontVal instanceof PDFDict ? fontVal : null;
          if (!fDict) continue;
          const subtypeObj = fDict.get(PDFName.of('Subtype'));
          const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : 'Unknown';
          const baseFontObj = fDict.get(PDFName.of('BaseFont'));
          const baseFont = baseFontObj instanceof PDFName ? baseFontObj.decodeText() : fontKey.decodeText();
          const hasToUnicode = Boolean(fDict.get(PDFName.of('ToUnicode')));
          const encObj = fDict.get(PDFName.of('Encoding'));
          const encoding = encObj instanceof PDFName ? encObj.decodeText() : encObj ? 'CustomDict' : null;

          let isEmbedded = false;
          let descriptor = fDict.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
          if (!descriptor && subtype === 'Type0') {
            const descArr = fDict.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray);
            if (descArr && descArr.size() > 0) {
              const cidFont = context.lookupMaybe(descArr.get(0), PDFDict);
              descriptor = cidFont?.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
            }
          }
          if (descriptor) {
            isEmbedded = Boolean(
              descriptor.get(PDFName.of('FontFile')) ||
                descriptor.get(PDFName.of('FontFile2')) ||
                descriptor.get(PDFName.of('FontFile3'))
            );
          } else if (subtype === 'Type3') {
            isEmbedded = true;
          }

          const isStandard14 = STANDARD_14_FONTS.has(baseFont.replace(/^[^+]+\+/, ''));
          fonts.push({
            pageNumber: i + 1,
            name: fontKey.decodeText(),
            baseFont,
            subtype,
            isEmbedded,
            hasToUnicode,
            encoding,
            isStandard14,
          });
        }
      }

      // Raw Annotations (including inherited AcroForm parent attributes)
      const annots: RawPageSupplement['annots'] = [];
      const annotsArr = pageDict.Annots();
      if (annotsArr) {
        for (let aIdx = 0; aIdx < annotsArr.size(); aIdx++) {
          const aDict = context.lookupMaybe(annotsArr.get(aIdx), PDFDict);
          if (!aDict) continue;
          const subtypeObj = aDict.get(PDFName.of('Subtype'));
          const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : '';

          const parentDict = aDict.lookupMaybe(PDFName.of('Parent'), PDFDict);

          const rectArr = aDict.lookupMaybe(PDFName.of('Rect'), PDFArray);
          let rect: [number, number, number, number] | null = null;
          if (rectArr && rectArr.size() >= 4) {
            const nums = [0, 1, 2, 3].map((k) => {
              const n = rectArr.get(k);
              return n instanceof PDFNumber ? n.asNumber() : 0;
            });
            rect = [nums[0], nums[1], nums[2], nums[3]];
          }

          const contents = pdfStringToText(aDict.lookup(PDFName.of('Contents'))).trim();
          const t = pdfStringToText(aDict.lookup(PDFName.of('T')) ?? parentDict?.lookup(PDFName.of('T'))).trim();
          const tu = pdfStringToText(aDict.lookup(PDFName.of('TU')) ?? parentDict?.lookup(PDFName.of('TU'))).trim();
          const ftObj = aDict.lookup(PDFName.of('FT')) ?? parentDict?.lookup(PDFName.of('FT'));
          const ft = ftObj instanceof PDFName ? ftObj.decodeText() : '';
          const ffObj = aDict.lookup(PDFName.of('Ff')) ?? parentDict?.lookup(PDFName.of('Ff'));
          const ff = ffObj instanceof PDFNumber ? ffObj.asNumber() : 0;

          const mkDict = aDict.lookupMaybe(PDFName.of('MK'), PDFDict);
          const ca = mkDict ? pdfStringToText(mkDict.lookup(PDFName.of('CA'))).trim() : '';

          const options: string[] = [];
          const optArr =
            aDict.lookupMaybe(PDFName.of('Opt'), PDFArray) ??
            parentDict?.lookupMaybe(PDFName.of('Opt'), PDFArray);
          if (optArr) {
            for (let o = 0; o < optArr.size(); o++) {
              const item = optArr.get(o);
              if (item instanceof PDFArray && item.size() > 0) {
                options.push(pdfStringToText(item.get(0)));
              } else {
                options.push(pdfStringToText(item));
              }
            }
          }

          const spObj = aDict.get(PDFName.of('StructParent'));
          const structParent = spObj instanceof PDFNumber ? spObj.asNumber() : null;

          const widgetJsActions = [
            ...extractAaJsActions(aDict, context, `/Widget(${t || aIdx})`, t || undefined, i + 1),
            ...(parentDict
              ? extractAaJsActions(parentDict, context, `/Field(${t || aIdx})`, t || undefined, i + 1)
              : []),
          ];

          annots.push({
            subtype,
            rect,
            contents,
            t,
            tu,
            ft,
            ff,
            ca,
            options,
            structParent,
            jsActions: widgetJsActions,
          });
        }
      }

      pageSupplements.push({ tabsEntry, fonts, annots });
    }

    return {
      pdfVersion: catalogVersion || headerVersion,
      isEncrypted: pdfDoc.isEncrypted,
      hasMarkInfo,
      markInfoMarked,
      markInfoSuspects,
      hasStructTreeRoot,
      displayDocTitle,
      lang,
      xmpTitle,
      pdfUaPart,
      hasAcroForm,
      acroFormFieldCount,
      isXFA,
      xfaEntryType,
      documentJsActions,
      catalogInspect: {
        roleMap,
        hasCircularRoleMap: circularRoleMap,
        invalidRoleMapTargets,
        rawFigures,
        rawLangNodesCount,
        rawFormStructNodesCount,
      },
      pageSupplements,
    };
  } catch {
    return null;
  }
}

interface PdfJsStructContent {
  type: string;
  id: string;
}

interface PdfJsStructNode {
  children: Array<PdfJsStructNode | PdfJsStructContent>;
  role: string;
  structId?: string;
  rowSpan?: number;
  colSpan?: number;
  headers?: string[];
  scope?: 'Row' | 'Column' | 'Both';
  alt?: string;
  actualText?: string;
  lang?: string;
}

function convertPdfJsStructNode(
  node: PdfJsStructNode,
  pageNumber: number,
  parentPath: string,
  mcidToRole: Map<string, string>,
  objrToRole: Map<string, string>,
  roleSeq: string[],
  rawAltQueue: Array<{ alt: string; actualText: string; path: string }>
): ExtractedStructNode {
  const path = `${parentPath}/${node.role}`;
  if (node.role !== 'Root') {
    roleSeq.push(node.role);
  }

  const mcids: string[] = [];
  const objrIds: string[] = [];
  const children: ExtractedStructNode[] = [];

  for (const child of node.children || []) {
    if ('role' in child) {
      children.push(
        convertPdfJsStructNode(child, pageNumber, path, mcidToRole, objrToRole, roleSeq, rawAltQueue)
      );
    } else if (child.type === 'content' && child.id) {
      mcids.push(child.id);
      mcidToRole.set(child.id, path);
    } else if (child.type === 'object' && child.id) {
      objrIds.push(child.id);
      objrToRole.set(child.id, path);
    }
  }

  let alt: string | undefined;
  let actualText: string | undefined;
  const anyNode = node as unknown as { alt?: string; actualText?: string; lang?: string };
  if (anyNode.alt) alt = anyNode.alt;
  if (anyNode.actualText) actualText = anyNode.actualText;

  if (node.role === 'Figure' && !alt && !actualText && rawAltQueue.length > 0) {
    const rawMatch = rawAltQueue.shift();
    if (rawMatch) {
      alt = rawMatch.alt || undefined;
      actualText = rawMatch.actualText || undefined;
    }
  }

  return {
    role: node.role,
    pageNumber,
    alt,
    actualText,
    lang: anyNode.lang,
    structId: node.structId,
    scope: node.scope,
    rowSpan: node.rowSpan,
    colSpan: node.colSpan,
    headers: node.headers,
    mcids,
    objrIds,
    path,
    childrenCount: children.length,
    children,
  };
}

function findNearbyLabel(
  fieldBox: BoundingBox,
  textRuns: ExtractedTextRun[]
): string {
  // Look for text immediately to the left or slightly above the widget
  const candidates: Array<{ dist: number; text: string }> = [];
  const fieldCenterY = fieldBox.yPct + fieldBox.hPct / 2;

  for (const run of textRuns) {
    const txt = run.str.trim();
    if (!txt || txt.length < 2) continue;
    const runRight = run.bbox.xPct + run.bbox.wPct;
    const runCenterY = run.bbox.yPct + run.bbox.hPct / 2;

    // Same row to the left
    const sameRowLeft =
      Math.abs(runCenterY - fieldCenterY) <= Math.max(2.2, fieldBox.hPct * 0.8) &&
      runRight <= fieldBox.xPct + 2 &&
      fieldBox.xPct - runRight <= 28;

    // Directly above
    const aboveField =
      run.bbox.yPct + run.bbox.hPct <= fieldBox.yPct + 1 &&
      fieldBox.yPct - (run.bbox.yPct + run.bbox.hPct) <= 4.5 &&
      Math.abs(run.bbox.xPct - fieldBox.xPct) <= 12;

    if (sameRowLeft || aboveField) {
      const dist = Math.hypot(fieldBox.xPct - runRight, fieldCenterY - runCenterY);
      candidates.push({ dist, text: txt });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);
  return candidates
    .slice(0, 3)
    .map((c) => c.text)
    .join(' ')
    .replace(/[:*]+$/, '')
    .trim();
}

export async function parsePdfForAudit(
  bytes: Uint8Array,
  fileName: string,
  password?: string,
  onProgress?: (progress: AuditProgress) => void
): Promise<AuditContext> {
  onProgress?.({ phase: 'profiling', label: 'Reading PDF catalog, XMP metadata, and dictionaries...', percent: 5 });

  // Copy bytes because pdfjs transfers ArrayBuffer to its internal worker
  const pdfJsBytes = bytes.slice();
  const pdfLibBytes = bytes.slice();

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask;
  let pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  try {
    loadingTask = pdfjsLib.getDocument({
      data: pdfJsBytes,
      password: password || undefined,
      stopAtErrors: false,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    });
    pdfJsDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const pdfErr = err as { name?: string; code?: number; message?: string };
    if (pdfErr?.name === 'PasswordException') {
      if (pdfErr.code === 2) {
        throw new PdfAuditError('INCORRECT_PASSWORD', 'The password entered for this PDF is incorrect.');
      }
      throw new PdfAuditError('PASSWORD_REQUIRED', 'This PDF is password-protected. Enter the password to unlock and audit it.');
    }
    throw new PdfAuditError(
      'CORRUPT_PDF',
      pdfErr?.message || 'Unable to parse this file. It may be corrupted or not a valid PDF document.'
    );
  }

  const rawInspect = await inspectWithPdfLib(pdfLibBytes);

  onProgress?.({ phase: 'profiling', label: 'Inspecting permissions, outlines, and metadata...', percent: 15 });

  const [metaResult, markInfoResult, permissionsResult, outlineResult, attachmentsResult] = await Promise.all([
    pdfJsDoc.getMetadata().catch(() => null),
    pdfJsDoc.getMarkInfo().catch(() => null),
    pdfJsDoc.getPermissions().catch(() => null),
    pdfJsDoc.getOutline().catch(() => null),
    pdfJsDoc.getAttachments().catch(() => null),
  ]);
  const embeddedFileNames = attachmentsResult ? Array.from(attachmentsResult.keys()) : [];

  const infoObj = (metaResult?.info ?? {}) as Record<string, unknown>;
  const xmpMeta = metaResult?.metadata;

  const infoTitle = typeof infoObj.Title === 'string' && infoObj.Title.trim() ? infoObj.Title.trim() : null;
  const xmpTitleFromJs = xmpMeta?.get('dc:title') || null;
  const effectiveXmpTitle = rawInspect?.xmpTitle || xmpTitleFromJs || null;
  const pdfUaPartFromJs = xmpMeta?.get('pdfuaid:part') || null;
  const effectivePdfUaPart = rawInspect?.pdfUaPart || pdfUaPartFromJs || null;

  const outlineTitles: string[] = [];
  const countOutlines = (items: Array<{ title?: string; items?: unknown[] }> | null | undefined): number => {
    if (!items || !items.length) return 0;
    let total = 0;
    for (const item of items) {
      total += 1;
      if (item.title && outlineTitles.length < 25) outlineTitles.push(item.title);
      if (Array.isArray(item.items)) {
        total += countOutlines(item.items as Array<{ title?: string; items?: unknown[] }>);
      }
    }
    return total;
  };
  const outlineCount = countOutlines(outlineResult);

  // Bit 10 (512 in PDF /P, pdfjs PermissionFlag.COPY_FOR_ACCESSIBILITY = 0x0200 = 512)
  let permissionsAllowAccessibility: boolean | null = null;
  if (permissionsResult !== null) {
    permissionsAllowAccessibility = permissionsResult.has(pdfjsLib.PermissionFlag.COPY_FOR_ACCESSIBILITY);
  }

  const hasStructTreeRoot = rawInspect?.hasStructTreeRoot ?? false;
  const markInfoMarked = markInfoResult?.Marked ?? rawInspect?.markInfoMarked ?? null;
  const markInfoSuspects = markInfoResult?.Suspects ?? rawInspect?.markInfoSuspects ?? null;
  const hasMarkInfo = Boolean(markInfoResult) || Boolean(rawInspect?.hasMarkInfo);

  const pageCount = pdfJsDoc.numPages;
  const rawAltQueue = [...(rawInspect?.catalogInspect.rawFigures ?? [])];

  const pages: PageAuditData[] = [];
  const scannedPageNumbers: number[] = [];

  for (let pNum = 1; pNum <= pageCount; pNum++) {
    const pct = 18 + Math.round((pNum / pageCount) * 45);
    onProgress?.({
      phase: 'pages',
      label: `Extracting structure, text, fonts, and annotations (Page ${pNum} of ${pageCount})`,
      percent: pct,
      currentPage: pNum,
      totalPages: pageCount,
    });

    const page = await pdfJsDoc.getPage(pNum);
    const viewport = page.getViewport({ scale: 1 });
    const supplement = rawInspect?.pageSupplements[pNum - 1];

    const [textContent, structTree, opList, annotations] = await Promise.all([
      page.getTextContent({ includeMarkedContent: true }).catch(() => null),
      page.getStructTree().catch(() => null),
      page.getOperatorList().catch(() => null),
      page.getAnnotations({ intent: 'any' }).catch(() => []),
    ]);

    const mcidToRole = new Map<string, string>();
    const objrToRole = new Map<string, string>();
    const structRoleSequence: string[] = [];

    const convertedStructTree = structTree
      ? convertPdfJsStructNode(
          structTree as unknown as PdfJsStructNode,
          pNum,
          '',
          mcidToRole,
          objrToRole,
          structRoleSequence,
          rawAltQueue
        )
      : null;

    // Walk text items + marked content state
    const textRuns: ExtractedTextRun[] = [];
    let totalTextChars = 0;
    let untaggedTextChars = 0;
    let artifactTextChars = 0;
    const mcStack: Array<{ id: string | null; isArtifact: boolean }> = [];

    if (textContent?.items) {
      for (const item of textContent.items) {
        if ('type' in item) {
          if (item.type === 'beginMarkedContent' || item.type === 'beginMarkedContentProps') {
            const mcId = item.id || null;
            const isArtifact =
              typeof (item as unknown as { tag?: string }).tag === 'string' &&
              (item as unknown as { tag?: string }).tag === 'Artifact';
            mcStack.push({ id: mcId, isArtifact });
          } else if (item.type === 'endMarkedContent') {
            mcStack.pop();
          }
          continue;
        }

        const str = item.str ?? '';
        if (!str.trim()) continue;

        const currentMc = mcStack.length > 0 ? mcStack[mcStack.length - 1] : null;
        const activeMcid = mcStack.slice().reverse().find((m) => m.id)?.id ?? currentMc?.id ?? null;
        const inArtifact = mcStack.some((m) => m.isArtifact);

        // Compute bounding box from item.transform + width/height
        const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
        const x = tx[4];
        const y = tx[5];
        const h = Math.max(8, item.height * viewport.scale || Math.hypot(tx[2], tx[3]) || 10);
        const w = Math.max(4, item.width * viewport.scale);
        const xPct = Math.max(0, Math.min(100, (x / viewport.width) * 100));
        const yPct = Math.max(0, Math.min(100, ((y - h) / viewport.height) * 100));
        const wPct = Math.max(0.5, Math.min(100 - xPct, (w / viewport.width) * 100));
        const hPct = Math.max(0.5, Math.min(100 - yPct, (h / viewport.height) * 100));

        const charLen = str.trim().length;
        totalTextChars += charLen;
        if (inArtifact) {
          artifactTextChars += charLen;
        } else if (!activeMcid || (convertedStructTree && !mcidToRole.has(activeMcid))) {
          untaggedTextChars += charLen;
        }

        textRuns.push({
          str,
          bbox: { xPct, yPct, wPct, hPct },
          fontName: item.fontName,
          mcid: activeMcid,
          inArtifact,
          hasReplacementChar: str.includes('\uFFFD'),
        });
      }
    }

    // Walk operator list for image count, untagged images, Figure bounding boxes, and text fill colors
    let imageCount = 0;
    let untaggedImageCount = 0;
    const imageBboxByMcSuffix = new Map<string, BoundingBox>();
    const textColorByMcSuffix = new Map<string, string>();
    const textOpColorsSequential: string[] = [];
    if (opList?.fnArray) {
      const opMcStack: Array<{ mcSuffix: string | null; isArtifact: boolean }> = [];
      const ctmStack: number[][] = [];
      const fillColorStack: string[] = [];
      let currentCtm: number[] = [...viewport.transform];
      let currentFillHex = '#000000';

      for (let idx = 0; idx < opList.fnArray.length; idx++) {
        const fn = opList.fnArray[idx];
        const args = opList.argsArray[idx];
        if (fn === pdfjsLib.OPS.save) {
          ctmStack.push([...currentCtm]);
          fillColorStack.push(currentFillHex);
        } else if (fn === pdfjsLib.OPS.restore) {
          const prev = ctmStack.pop();
          if (prev) currentCtm = prev;
          const prevColor = fillColorStack.pop();
          if (prevColor) currentFillHex = prevColor;
        } else if (fn === pdfjsLib.OPS.transform && Array.isArray(args) && args.length >= 6) {
          currentCtm = pdfjsLib.Util.transform(currentCtm, args as number[]);
        } else if (
          fn === pdfjsLib.OPS.setFillRGBColor ||
          fn === pdfjsLib.OPS.setFillGray ||
          fn === pdfjsLib.OPS.setFillCMYKColor
        ) {
          const parsedHex = parseOpFillColorToHex(fn, args, pdfjsLib.OPS);
          if (parsedHex) currentFillHex = parsedHex;
        } else if (fn === pdfjsLib.OPS.showText || fn === pdfjsLib.OPS.showSpacedText) {
          const activeMc = opMcStack.slice().reverse().find((m) => Boolean(m.mcSuffix))?.mcSuffix ?? null;
          if (activeMc && !textColorByMcSuffix.has(activeMc)) {
            textColorByMcSuffix.set(activeMc, currentFillHex);
          }
          textOpColorsSequential.push(currentFillHex);
        } else if (fn === pdfjsLib.OPS.beginMarkedContent || fn === pdfjsLib.OPS.beginMarkedContentProps) {
          const tag = typeof args?.[0] === 'string' ? args[0] : '';
          const rawProp = args?.[1];
          const mcidNum =
            typeof rawProp === 'number'
              ? rawProp
              : typeof (rawProp as { mcid?: unknown } | undefined)?.mcid === 'number'
                ? (rawProp as { mcid: number }).mcid
                : undefined;
          const mcSuffix = mcidNum !== undefined ? `_mc${mcidNum}` : null;
          opMcStack.push({ mcSuffix, isArtifact: tag === 'Artifact' });
        } else if (fn === pdfjsLib.OPS.endMarkedContent) {
          opMcStack.pop();
        } else if (
          fn === pdfjsLib.OPS.paintImageXObject ||
          fn === pdfjsLib.OPS.paintInlineImageXObject ||
          fn === pdfjsLib.OPS.paintImageMaskXObject
        ) {
          imageCount += 1;
          const inArtifact = opMcStack.some((m) => m.isArtifact);
          const activeMc = opMcStack.slice().reverse().find((m) => Boolean(m.mcSuffix))?.mcSuffix ?? null;
          if (!inArtifact && !activeMc && !convertedStructTree) {
            untaggedImageCount += 1;
          } else if (!inArtifact && convertedStructTree && opMcStack.length === 0) {
            untaggedImageCount += 1;
          }

          if (activeMc && viewport.width > 0 && viewport.height > 0) {
            // In PDF image space, unit square [0,0]..[1,1] transforms via currentCtm in place
            const corners: Array<[number, number]> = [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 1],
            ];
            for (const pt of corners) {
              pdfjsLib.Util.applyTransform(pt, currentCtm);
            }
            const xs = corners.map((c) => c[0]);
            const ys = corners.map((c) => c[1]);
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            const xPct = Math.max(0, Math.min(100, (minX / viewport.width) * 100));
            const yPct = Math.max(0, Math.min(100, (minY / viewport.height) * 100));
            const wPct = Math.max(1, Math.min(100 - xPct, ((maxX - minX) / viewport.width) * 100));
            const hPct = Math.max(1, Math.min(100 - yPct, ((maxY - minY) / viewport.height) * 100));
            imageBboxByMcSuffix.set(activeMc, { xPct, yPct, wPct, hPct });
          }
        }
      }
    }

    // Enrich textRuns with boldness and foreground color + collect low-contrast samples
    const boldFontNames = new Set<string>();
    for (const f of supplement?.fonts ?? []) {
      if (/bold|black|heavy|semibold|demibold/i.test(`${f.baseFont} ${f.name}`)) {
        boldFontNames.add(f.name);
      }
    }
    const textStyles = (textContent as { styles?: Record<string, { fontFamily?: string }> } | null)?.styles;
    const lowContrastSamples: LowContrastTextSample[] = [];
    const seenLowContrastKeys = new Set<string>();

    for (const run of textRuns) {
      const styleFamily = textStyles?.[run.fontName]?.fontFamily ?? '';
      run.isBold =
        boldFontNames.has(run.fontName) ||
        /bold|black|heavy|semibold|demibold/i.test(`${run.fontName} ${styleFamily}`);

      if (run.mcid) {
        const suffixIdx = run.mcid.lastIndexOf('_mc');
        const suffix = suffixIdx >= 0 ? run.mcid.slice(suffixIdx) : run.mcid;
        const hex = textColorByMcSuffix.get(suffix);
        if (hex) {
          run.fillColorHex = hex;
          if (!run.inArtifact && run.str.trim().length >= 3) {
            const ratio = contrastRatioAgainstWhite(hex);
            if (ratio < 4.5) {
              const sampleKey = `${hex}-${Math.round(run.bbox.yPct / 3)}`;
              if (!seenLowContrastKeys.has(sampleKey) && lowContrastSamples.length < 15) {
                seenLowContrastKeys.add(sampleKey);
                lowContrastSamples.push({
                  pageNumber: pNum,
                  colorHex: hex,
                  ratioAgainstWhite: Number(ratio.toFixed(2)),
                  snippet: run.str.trim().slice(0, 70),
                  bbox: run.bbox,
                });
              }
            }
          }
        }
      }
    }

    const isScannedPage = totalTextChars === 0 && imageCount > 0;
    if (isScannedPage) {
      scannedPageNumbers.push(pNum);
    }

    // Collect Figures from struct tree
    const figures: ExtractedFigureInfo[] = [];
    const gatherSubtreeMcids = (node: ExtractedStructNode): string[] => {
      const list = [...node.mcids];
      for (const ch of node.children) {
        list.push(...gatherSubtreeMcids(ch));
      }
      return list;
    };
    const collectFigures = (n: ExtractedStructNode | null) => {
      if (!n) return;
      if (n.role === 'Figure') {
        const allMcids = gatherSubtreeMcids(n);
        let figBbox: BoundingBox | undefined;
        for (const mcid of allMcids) {
          const suffixIdx = mcid.lastIndexOf('_mc');
          const suffix = suffixIdx >= 0 ? mcid.slice(suffixIdx) : mcid;
          const imgBox = imageBboxByMcSuffix.get(suffix);
          if (imgBox) {
            figBbox = imgBox;
            break;
          }
        }
        if (!figBbox && allMcids.length > 0) {
          const runBoxes = textRuns
            .filter((r) => r.mcid && allMcids.includes(r.mcid))
            .map((r) => r.bbox);
          if (runBoxes.length > 0) {
            const minX = Math.min(...runBoxes.map((b) => b.xPct));
            const minY = Math.min(...runBoxes.map((b) => b.yPct));
            const maxX = Math.max(...runBoxes.map((b) => b.xPct + b.wPct));
            const maxY = Math.max(...runBoxes.map((b) => b.yPct + b.hPct));
            figBbox = {
              xPct: minX,
              yPct: minY,
              wPct: Math.max(1, maxX - minX),
              hPct: Math.max(1, maxY - minY),
            };
          }
        }
        figures.push({
          pageNumber: pNum,
          structPath: n.path,
          alt: n.alt ?? '',
          actualText: n.actualText ?? '',
          hasMcid: allMcids.length > 0,
          bbox: figBbox,
        });
      }
      n.children.forEach(collectFigures);
    };
    collectFigures(convertedStructTree);

    // Collect Links, Form Widgets, & Multimedia annotations
    const links: ExtractedLinkInfo[] = [];
    const formFields: ExtractedFormField[] = [];
    const multimediaAnnots: Array<{ subtype: string; bbox: BoundingBox }> = [];
    const rawAnnots = supplement?.annots ?? [];

    annotations.forEach((annot: Record<string, unknown>, aIdx: number) => {
      const rawA = rawAnnots[aIdx];
      const subtype = (annot.subtype as string) || rawA?.subtype || '';
      const rect = (annot.rect as [number, number, number, number]) || rawA?.rect || [0, 0, 100, 20];
      const bbox = pdfRectToBBox(rect, viewport);
      const annotId = (annot.id as string) || `annot-${pNum}-${aIdx}`;
      const structPath = objrToRole.get(annotId);

      if (subtype === 'Link') {
        // Extract overlapping visible link text
        const overlappingRuns = textRuns.filter((r) => {
          const rx = r.bbox.xPct + r.bbox.wPct / 2;
          const ry = r.bbox.yPct + r.bbox.hPct / 2;
          return (
            rx >= bbox.xPct - 1 &&
            rx <= bbox.xPct + bbox.wPct + 1 &&
            ry >= bbox.yPct - 1 &&
            ry <= bbox.yPct + bbox.hPct + 1
          );
        });
        const visibleText = overlappingRuns.map((r) => r.str).join(' ').trim();
        const url = (annot.url as string) || (annot.unsafeUrl as string) || '';
        const contents = ((annot.contentsObj as { str?: string } | undefined)?.str || rawA?.contents || '').trim();

        links.push({
          pageNumber: pNum,
          id: annotId,
          url,
          contents,
          text: visibleText,
          bbox,
          inStructTree: Boolean(structPath && structPath.includes('/Link')),
          structPath,
        });
      } else if (subtype === 'Widget') {
        const fieldName = ((annot.fieldName as string) || rawA?.t || '').trim();
        const tu = ((annot.alternativeText as string) || rawA?.tu || '').trim();
        const fieldType = ((annot.fieldType as string) || rawA?.ft || '').trim();
        const fieldFlags = typeof annot.fieldFlags === 'number' ? annot.fieldFlags : rawA?.ff ?? 0;
        const isPushButton = Boolean(annot.pushButton) || (fieldType === 'Btn' && Boolean(fieldFlags & (1 << 16)));
        const isRadio = Boolean(annot.radioButton) || (fieldType === 'Btn' && Boolean(fieldFlags & (1 << 15)));
        const isCheckBox = Boolean(annot.checkBox) || (fieldType === 'Btn' && !isPushButton && !isRadio);
        const isRequired = Boolean(annot.required) || Boolean(fieldFlags & (1 << 1));
        const isReadOnly = Boolean(annot.readOnly) || Boolean(fieldFlags & 1);
        const buttonCaption = ((annot.buttonValue as string) || rawA?.ca || '').trim();
        const options = rawA?.options ?? [];

        const nearbyLabel = findNearbyLabel(bbox, textRuns);
        const docFallbackPack = normalizeDeclaredLangCode(rawInspect?.lang) ?? 'en';
        const labelCandidate = `${nearbyLabel} ${buttonCaption} ${options.join(' ')}`.trim();
        const langRes = resolveFieldLanguageTag(labelCandidate, tu, docFallbackPack);

        formFields.push({
          pageNumber: pNum,
          annotId,
          name: fieldName,
          tu,
          fieldType: fieldType || 'Unknown',
          isPushButton,
          isRadio,
          isCheckBox,
          isRequired,
          isReadOnly,
          buttonCaption,
          options,
          bbox,
          inStructTreeAsForm: Boolean(structPath && structPath.includes('/Form')),
          structPath,
          nearbyLabel,
          tabIndexInAnnots: aIdx,
          detectedLanguage: langRes.fieldLang,
          labelLanguage: langRes.labelDet.language,
          tooltipLanguage: langRes.tooltipDet.language,
          hasLanguageMismatch: langRes.hasLangMismatch,
          languageMismatchDetail: langRes.mismatchDetail,
          jsActions: rawA?.jsActions ?? [],
        });
      } else if (['Screen', 'RichMedia', 'Movie', 'Sound', '3D'].includes(subtype)) {
        multimediaAnnots.push({ subtype, bbox });
      }
    });

    const pageFullText = textRuns.map((r) => r.str).join(' ');
    const pageLangDet = detectTextLanguage(
      pageFullText,
      normalizeDeclaredLangCode(rawInspect?.lang) ?? 'en'
    );

    // Build page logical reading order sequence (tag-tree order for tagged PDFs, stream order fallback for untagged)
    const readingOrderItems: ReadingOrderItem[] = [];
    if (convertedStructTree) {
      const figBoxByPath = new Map<string, BoundingBox>();
      for (const fg of figures) {
        if (fg.bbox) figBoxByPath.set(fg.structPath, fg.bbox);
      }
      const linkById = new Map<string, ExtractedLinkInfo>();
      for (const lk of links) linkById.set(lk.id, lk);
      const formById = new Map<string, ExtractedFormField>();
      for (const ff of formFields) formById.set(ff.annotId, ff);

      const BLOCK_ROLES = new Set([
        'H',
        'H1',
        'H2',
        'H3',
        'H4',
        'H5',
        'H6',
        'P',
        'Figure',
        'Table',
        'L',
        'Caption',
        'BlockQuote',
        'Note',
        'Form',
        'Formula',
        'TOC',
      ]);

      const walkReadingOrder = (node: ExtractedStructNode) => {
        if (BLOCK_ROLES.has(node.role)) {
          const allMcids = new Set(gatherNodeMcidsLocal(node));
          const allObjrs = gatherNodeObjrsLocal(node);
          const matchingRuns = textRuns.filter((r) => r.mcid && allMcids.has(r.mcid));
          const boxes: BoundingBox[] = matchingRuns.map((r) => r.bbox);

          if (node.role === 'Figure') {
            const fb = figBoxByPath.get(node.path);
            if (fb) boxes.push(fb);
          }
          for (const oid of allObjrs) {
            const ff = formById.get(oid);
            if (ff) boxes.push(ff.bbox);
            const lk = linkById.get(oid);
            if (lk) boxes.push(lk.bbox);
          }

          let snippet = '';
          if (node.role === 'Figure') {
            const altVal = (node.alt || node.actualText || '').trim();
            snippet = altVal ? `Alt: "${altVal.slice(0, 70)}"` : '(Missing Alt text)';
          } else if (node.role === 'Table') {
            const textPreview = matchingRuns.map((r) => r.str.trim()).filter(Boolean).join(' ');
            snippet = textPreview ? `Table: ${textPreview.slice(0, 70)}` : 'Table block';
          } else if (node.role === 'L') {
            const textPreview = matchingRuns.map((r) => r.str.trim()).filter(Boolean).join(' ');
            snippet = textPreview ? `List: ${textPreview.slice(0, 70)}` : 'List block';
          } else if (node.role === 'Form') {
            const ff = allObjrs.map((o) => formById.get(o)).find(Boolean);
            snippet = ff ? `Field: ${ff.tu || ff.nearbyLabel || ff.name || 'Unnamed control'}` : 'Form field';
          } else {
            snippet = matchingRuns.map((r) => r.str.trim()).filter(Boolean).join(' ').slice(0, 80);
          }

          const merged = mergeBoundingBoxes(boxes);
          if (snippet || merged || node.role === 'Figure') {
            readingOrderItems.push({
              index: readingOrderItems.length + 1,
              pageNumber: pNum,
              role: node.role,
              snippet: snippet || `<${node.role}>`,
              path: node.path,
              bbox: merged,
            });
          }

          // For Table/L/P, still surface nested Figures or Form controls inside them
          if (node.role === 'Table' || node.role === 'L' || node.role === 'P') {
            for (const c of node.children) {
              if (c.role === 'Figure' || c.role === 'Form') {
                walkReadingOrder(c);
              } else if (node.role === 'Table' || node.role === 'L') {
                for (const nested of flattenStructNodes(c)) {
                  if (nested.role === 'Figure' || nested.role === 'Form') {
                    walkReadingOrder(nested);
                  }
                }
              }
            }
          }
          return;
        }

        for (const child of node.children) {
          walkReadingOrder(child);
        }
      };

      walkReadingOrder(convertedStructTree);

      // Flag unexpected upward vertical jumps across consecutive items unless column transition
      for (let i = 1; i < readingOrderItems.length; i++) {
        const prev = readingOrderItems[i - 1];
        const curr = readingOrderItems[i];
        if (!prev.bbox || !curr.bbox) continue;
        if (curr.bbox.yPct < prev.bbox.yPct - 8) {
          const prevCenterX = prev.bbox.xPct + prev.bbox.wPct / 2;
          const currCenterX = curr.bbox.xPct + curr.bbox.wPct / 2;
          const isLeftToRightColumnJump =
            prevCenterX < currCenterX - 18 && curr.bbox.xPct > prev.bbox.xPct + 12;
          if (!isLeftToRightColumnJump) {
            curr.hasOrderWarning = true;
            curr.warningReason = `Order jumps upward from y=${Math.round(prev.bbox.yPct)}% (#${prev.index}) to y=${Math.round(curr.bbox.yPct)}% (#${curr.index}) — verify top-to-bottom / column / sidebar flow.`;
          }
        }
      }
    } else {
      // Untagged fallback: group text runs into visual lines in raw stream order
      const lineGroups: Array<{ yPct: number; runs: ExtractedTextRun[] }> = [];
      for (const run of textRuns) {
        const last = lineGroups[lineGroups.length - 1];
        if (last && Math.abs(last.yPct - run.bbox.yPct) <= 1.2) {
          last.runs.push(run);
        } else {
          lineGroups.push({ yPct: run.bbox.yPct, runs: [run] });
        }
      }
      for (const grp of lineGroups.slice(0, 40)) {
        const text = grp.runs.map((r) => r.str.trim()).filter(Boolean).join(' ').slice(0, 80);
        if (!text) continue;
        readingOrderItems.push({
          index: readingOrderItems.length + 1,
          pageNumber: pNum,
          role: 'Untagged Text',
          snippet: text,
          path: `/Page[${pNum}]/Stream`,
          bbox: mergeBoundingBoxes(grp.runs.map((r) => r.bbox)),
          hasOrderWarning: true,
          warningReason: 'Untagged PDF: no logical reading order tags exist.',
        });
      }
    }

    pages.push({
      pageNumber: pNum,
      widthPt: viewport.width,
      heightPt: viewport.height,
      rotation: page.rotate,
      tabsEntry: supplement?.tabsEntry ?? null,
      detectedLanguage: pageLangDet.language,
      textRuns,
      fullText: pageFullText,
      totalTextChars,
      untaggedTextChars,
      artifactTextChars,
      imageCount,
      untaggedImageCount,
      hasLargeFullPageImage: isScannedPage,
      annotationCount: annotations.length,
      multimediaAnnots,
      links,
      formFields,
      fonts: supplement?.fonts ?? [],
      structTreeRoot: convertedStructTree,
      structRoleSequence,
      figures,
      readingOrderItems,
      lowContrastSamples,
    });

    page.cleanup();
  }

  const totalFormFields = pages.reduce((sum, p) => sum + p.formFields.length, 0);
  const hasAcroForm = (rawInspect?.hasAcroForm ?? false) || totalFormFields > 0;
  const isXFA = rawInspect?.isXFA ?? false;
  const isTagged = Boolean(hasStructTreeRoot && markInfoMarked === true);

  const combinedDocText = pages
    .slice(0, 12)
    .map((p) => p.fullText)
    .join(' ');
  const docLangDet = detectTextLanguage(
    combinedDocText,
    normalizeDeclaredLangCode(rawInspect?.lang) ?? 'en'
  );
  const hasEnPages = pages.some((p) => p.detectedLanguage === 'EN' || p.detectedLanguage === 'BILINGUAL');
  const hasFrPages = pages.some((p) => p.detectedLanguage === 'FR' || p.detectedLanguage === 'BILINGUAL');
  const effectiveDocDetectedLang =
    docLangDet.language === 'BILINGUAL' || (hasEnPages && hasFrPages)
      ? 'BILINGUAL'
      : docLangDet.language;

  const languagePackUsed: 'en' | 'fr' | 'en+fr' =
    effectiveDocDetectedLang === 'BILINGUAL'
      ? 'en+fr'
      : effectiveDocDetectedLang === 'FR' || normalizeDeclaredLangCode(rawInspect?.lang) === 'fr'
        ? 'fr'
        : 'en';

  const docJsActions = rawInspect?.documentJsActions ?? [];

  const headingLevels: string[] = [];
  for (const page of pages) {
    for (const n of flattenStructNodes(page.structTreeRoot)) {
      if (n.role === 'H' || /^H[1-6]$/.test(n.role)) {
        headingLevels.push(n.role);
      }
    }
  }

  const profile: DocumentProfile = {
    fileName,
    fileSizeBytes: bytes.byteLength,
    pdfVersion: rawInspect?.pdfVersion ?? 'Unknown',
    pageCount,
    isTagged,
    hasMarkInfo,
    markInfoMarked,
    markInfoSuspects,
    hasStructTreeRoot: hasStructTreeRoot || pages.some((p) => Boolean(p.structTreeRoot)),
    isScannedOrImageOnly: scannedPageNumbers.length > 0,
    scannedPageNumbers,
    hasAcroForm,
    acroFormFieldCount: Math.max(rawInspect?.acroFormFieldCount ?? 0, totalFormFields),
    isXFA,
    xfaEntryType: rawInspect?.xfaEntryType,
    hasEmbeddedFiles: embeddedFileNames.length > 0,
    embeddedFileNames,
    multimediaAnnotationCount: pages.reduce((sum, p) => sum + p.multimediaAnnots.length, 0),
    isEncrypted: rawInspect?.isEncrypted ?? permissionsResult !== null,
    permissionsAllowAccessibility,
    title: infoTitle,
    xmpTitle: effectiveXmpTitle,
    displayDocTitle: rawInspect?.displayDocTitle ?? null,
    lang: rawInspect?.lang ?? null,
    detectedLanguage: effectiveDocDetectedLang,
    languagePackUsed,
    documentJsActionCount:
      docJsActions.length +
      pages.reduce(
        (sum, p) => sum + p.formFields.reduce((fSum, f) => fSum + f.jsActions.length, 0),
        0
      ),
    hasPdfUaIdentifier: Boolean(effectivePdfUaPart),
    pdfUaPart: effectivePdfUaPart,
    hasOutlines: outlineCount > 0,
    outlineCount,
    producer: typeof infoObj.Producer === 'string' ? infoObj.Producer : null,
    creator: typeof infoObj.Creator === 'string' ? infoObj.Creator : null,
    auditMode: isXFA ? 'dynamic-xfa-limited' : 'static',
  };

  await loadingTask.destroy().catch(() => undefined);

  return {
    profile,
    pages,
    catalogInspect: rawInspect?.catalogInspect ?? {
      roleMap: {},
      hasCircularRoleMap: false,
      invalidRoleMapTargets: [],
      rawFigures: [],
      rawLangNodesCount: 0,
      rawFormStructNodesCount: 0,
    },
    outlineTitles,
    documentJsActions: docJsActions,
    headingHierarchySummary: {
      levels: headingLevels,
      totalCount: headingLevels.length,
    },
  };
}
