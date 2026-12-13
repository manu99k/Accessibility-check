import type { AuditContext, AuditFinding, AuditRule, BoundingBox } from '../../types/audit';
import { createFinding, mergeBoundingBoxes } from './helpers';

function countSyllablesApprox(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-zàâäéèêëîïôöùûüç]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:e|es|ed)$/i, '');
  const groups = trimmed.match(/[aeiouyàâäéèêëîïôöùûü]+/gi);
  return Math.max(1, groups ? groups.length : 1);
}

function computeReadabilityMetrics(text: string): {
  wordCount: number;
  sentenceCount: number;
  avgWordsPerSentence: number;
  estimatedGrade: number;
} {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { wordCount: 0, sentenceCount: 0, avgWordsPerSentence: 0, estimatedGrade: 0 };
  }
  const words = cleaned.match(/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/g) ?? [];
  const rawSentences = cleaned.split(/[.!?]+/).filter((s) => s.trim().split(/\s+/).length >= 3);
  const sentenceCount = Math.max(1, rawSentences.length);
  const wordCount = words.length;
  if (wordCount === 0) {
    return { wordCount: 0, sentenceCount: 0, avgWordsPerSentence: 0, estimatedGrade: 0 };
  }
  const syllables = words.reduce((sum, w) => sum + countSyllablesApprox(w), 0);
  const avgWordsPerSentence = wordCount / sentenceCount;
  const avgSyllablesPerWord = syllables / wordCount;
  const rawGrade = 0.39 * avgWordsPerSentence + 11.8 * avgSyllablesPerWord - 15.59;
  const estimatedGrade = Math.max(1, Math.min(18, Number(rawGrade.toFixed(1))));
  return {
    wordCount,
    sentenceCount,
    avgWordsPerSentence: Number(avgWordsPerSentence.toFixed(1)),
    estimatedGrade,
  };
}

interface SensoryMatch {
  pageNumber: number;
  phrase: string;
  cueType: 'Color' | 'Shape / Size' | 'Location / Direction';
  bbox?: BoundingBox;
}

const SENSORY_PATTERNS: Array<{
  cueType: SensoryMatch['cueType'];
  regex: RegExp;
}> = [
  {
    cueType: 'Color',
    regex:
      /\b(?:the\s+)?(red|green|blue|yellow|orange|purple|pink|gray|grey|black|white)\s+(?:button|link|icon|box|field|fields|text|arrow|circle|square|tab|section|item|items|border|highlight)\b(?!(?:\s+(?:labeled|labelled|named|called|marked|titled|with\s+the\s+label)\b|\s*["'«]))/gi,
  },
  {
    cueType: 'Color',
    regex:
      /\b(?:in|highlighted\s+in|marked\s+in|shown\s+in|en)\s+(red|green|blue|yellow|orange|rouge|vert|bleu|jaune)\b(?!(?:\s+(?:and\s+marked|with\s+an?\s+asterisk|et\s+marqué)\b))/gi,
  },
  {
    cueType: 'Color',
    regex:
      /\b(?:le\s+)?(bouton|lien|champ|cadre|texte)\s+(rouge|vert|bleu|jaune|orange|gris)\b(?!(?:\s+(?:intitulé|nommé|étiqueté)\b|\s*["'«]))/gi,
  },
  {
    cueType: 'Shape / Size',
    regex:
      /\b(?:the\s+)?(round|circular|square|triangular|oval|small|little|tiny|large|big|thick|thin)\s+(?:button|icon|arrow|symbol|badge|dot|circle|box)\b(?!(?:\s+(?:labeled|labelled|named|called)\b|\s*["'«]))/gi,
  },
  {
    cueType: 'Shape / Size',
    regex:
      /\b(?:le|la)\s+(bouton\s+rond|petite?\s+flèche|icône\s+carrée|grand\s+bouton)\b(?!(?:\s+(?:intitulé|nommé)\b|\s*["'«]))/gi,
  },
  {
    cueType: 'Location / Direction',
    regex:
      /\b(?:click|press|select|use|tap|see|cliquez\s+sur|appuyez\s+sur|sélectionnez)\s+(?:the\s+|le\s+|la\s+)?(?:button|link|icon|box|control|bouton|lien|icône)?\s*(?:on\s+the\s+(?:left|right)|at\s+the\s+(?:top|bottom)(?:\s+(?:left|right))?|above|below|à\s+(?:gauche|droite)|ci-dessus|ci-dessous)\b(?!(?:\s+(?:labeled|labelled|named|called|of\s+the\s+\w+\s+panel|intitulé)\b|\s*["'«]))/gi,
  },
];

export const qaContentRules: AuditRule[] = [
  {
    id: 'qa-contrast-text-graphics',
    title: 'Color Contrast (Text 4.5:1 & Graphics / UI Controls 3:1)',
    category: 'Manual Checklist',
    wcagSC: ['1.4.3', '1.4.11', '1.3.4'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['G18', 'G145', 'G195'],
    matterhornCheckpoint: '04-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.4.3 / 10.1.4.11 / 10.1.3.4',
    section508Ref: 'E205.4 / 1.4.3, 1.4.11, 1.3.4',
    severity: 'Serious',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const samples = context.pages.flatMap((p) => p.lowContrastSamples);
      const nonWhiteSamples = samples.filter((s) => s.colorHex !== '#ffffff');
      const whiteSamples = samples.filter((s) => s.colorHex === '#ffffff');
      const mixedOrientations =
        new Set(context.pages.map((p) => (p.widthPt > p.heightPt ? 'L' : 'P'))).size > 1;

      if (nonWhiteSamples.length > 0) {
        const worst = nonWhiteSamples[0];
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 72,
            reviewReasonCode: 'CONFLICTING_SIGNALS',
            toolSuggestedVerdict: 'Fail',
            pageNumber: worst.pageNumber,
            elementPath: `/Page[${worst.pageNumber}]/TextColor`,
            boundingBox: worst.bbox,
            evidence: `Detected ${nonWhiteSamples.length} light-colored text run(s) whose contrast against white is < 4.5:1. Sample: Page ${worst.pageNumber} color ${worst.colorHex} (${worst.ratioAgainstWhite}:1 vs #ffffff) on "${worst.snippet}"`,
            whatsWrong: `Light foreground text color (${worst.colorHex}, ~${worst.ratioAgainstWhite}:1 on white) may fail WCAG 1.4.3 contrast (4.5:1 normal / 3:1 large text). Also verify graphics and UI borders meet 3:1 (1.4.11).`,
            whyUnsure:
              'If this text sits over a dark shaded box or colored banner rather than white paper, its true contrast against the actual rendered background may pass.',
            reviewQuestion: `Check "${worst.snippet}" (${worst.colorHex}) and all graphics/UI borders with a contrast checker—does foreground vs actual background meet 4.5:1 for normal text (3:1 for large text, graphics & UI borders)?`,
            reviewChecklist: [
              'Sample foreground vs actual background color for normal text (>= 4.5:1) and large text >= 18pt or 14pt bold (>= 3:1).',
              'Sample non-text UI borders (form inputs, checkboxes, focus rings) and meaningful chart/icon graphics (>= 3:1).',
            ],
            userImpact:
              'Low-contrast text, faint form borders, or pale icons/chart elements are unreadable for users with low vision or color blindness.',
            howToFix: {
              acrobatPro:
                'Darken light foreground text or lighten dark backgrounds in Edit PDF or the source file so text hits >= 4.5:1 and UI/graphics hit >= 3:1.',
              word: 'Replace pale gray/pastel fonts and faint table/control borders with high-contrast colors.',
              inDesign: 'Check foreground/background swatches with a contrast ratio tool before exporting.',
            },
          }),
        ];
      }

      return [
        createFinding(this, {
          status: 'Needs Human Review',
          confidence: 0,
          reviewReasonCode: 'NOT_AUTOMATABLE',
          toolSuggestedVerdict: 'Needs Human Review',
          elementPath: '/Pages',
          evidence: `Pages=${context.profile.pageCount}, Light-on-dark/white runs=${whiteSamples.length}, Mixed orientations=${mixedOrientations}. Visual foreground/background compositing requires pixel contrast sampling.`,
          whatsWrong:
            'Foreground vs background color contrast for text (4.5:1 normal / 3:1 large) and graphics/UI elements (3:1) requires visual contrast verification.',
          whyUnsure:
            'PDF content streams can layer shading, gradients, or images behind text and form widgets, requiring visual color sampling against the rendered background.',
          reviewQuestion:
            'Do all text elements (>= 4.5:1 normal, >= 3:1 large) and all meaningful graphics, icons, charts, and form borders (>= 3:1) pass contrast requirements?',
          reviewChecklist: [
            'Compare foreground text color vs actual background color (4.5:1 normal text; 3:1 large text >= 18pt or 14pt bold).',
            'Compare non-text graphics, icons, chart bars, and form field borders/controls vs adjacent background (>= 3:1).',
          ],
          userImpact:
            'Insufficient contrast prevents users with low vision, aging eyesight, or glare conditions from reading text or spotting UI boundaries.',
          howToFix: {
            acrobatPro: 'Adjust foreground/background colors in the source file or Acrobat Edit PDF to meet 4.5:1 (text) and 3:1 (UI/graphics).',
            word: 'Use high-contrast text and dark form/table outlines.',
            inDesign: 'Verify color contrast across all swatches, overlays, and vector graphics.',
          },
        }),
      ];
    },
  },
  {
    id: 'qa-sensory-descriptors',
    title: 'No Sensory-Only Descriptors (Color, Shape, Size, Location)',
    category: 'Manual Checklist',
    wcagSC: ['1.3.3', '1.4.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['G96', 'G14'],
    matterhornCheckpoint: '04-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.3.3 / 10.1.4.1',
    section508Ref: 'E205.4 / 1.3.3, 1.4.1',
    severity: 'Moderate',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const matches: SensoryMatch[] = [];
      for (const page of context.pages) {
        const lines: Array<{ yPct: number; text: string; boxes: BoundingBox[] }> = [];
        for (const run of page.textRuns) {
          if (run.inArtifact || !run.str.trim()) continue;
          const prev = lines[lines.length - 1];
          if (prev && Math.abs(prev.yPct - run.bbox.yPct) <= 1.2) {
            prev.text = `${prev.text} ${run.str.trim()}`;
            prev.boxes.push(run.bbox);
          } else {
            lines.push({ yPct: run.bbox.yPct, text: run.str.trim(), boxes: [run.bbox] });
          }
        }

        for (const line of lines) {
          for (const pat of SENSORY_PATTERNS) {
            pat.regex.lastIndex = 0;
            const m = pat.regex.exec(line.text);
            if (m) {
              matches.push({
                pageNumber: page.pageNumber,
                phrase: m[0].trim(),
                cueType: pat.cueType,
                bbox: mergeBoundingBoxes(line.boxes),
              });
              break;
            }
          }
        }
      }

      if (matches.length > 0) {
        const first = matches[0];
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 78,
            reviewReasonCode: 'SUBJECTIVE',
            toolSuggestedVerdict: 'Fail',
            pageNumber: first.pageNumber,
            elementPath: `/Page[${first.pageNumber}]/Text`,
            boundingBox: first.bbox,
            evidence: `Found ${matches.length} potential sensory-only instruction(s): ${matches
              .slice(0, 4)
              .map((m) => `P${m.pageNumber} [${m.cueType}] "${m.phrase}"`)
              .join('; ')}`,
            whatsWrong: `Instruction "${first.phrase}" appears to rely on a single sensory characteristic (${first.cueType}) without naming the control's visible label (e.g. say "the red button labeled Submit", not just "the red button").`,
            whyUnsure:
              'The adjacent sentence may specify the visible text label or combine multiple cues; human review confirms whether the reference works without vision/color.',
            reviewQuestion: `Does "${first.phrase}" rely solely on ${first.cueType.toLowerCase()} without naming the button/field label or combining cues?`,
            reviewChecklist: [
              'Avoid saying only "the red button", "on the right", or "round icon".',
              'Include the visible label or combine cues (e.g. "the red button labeled Submit" or "the round button at the bottom right labeled Next").',
              'Confirm color alone is not the only way required fields, errors, or chart series are distinguished (1.4.1).',
            ],
            userImpact:
              'Blind, low-vision, and color-blind users cannot follow instructions like "click the green button" or "see box on the right" unless the control label is also stated.',
            howToFix: {
              acrobatPro: 'Update instruction text to include the exact visible label/name alongside any color, shape, size, or location hint.',
              word: 'Rewrite sensory-only references to name the target control or section title explicitly.',
              inDesign: 'Pair visual/color cues with explicit text labels in body copy, callouts, and chart legends.',
            },
          }),
        ];
      }

      return [
        createFinding(this, {
          status: 'Needs Human Review',
          confidence: 70,
          reviewReasonCode: 'SUBJECTIVE',
          toolSuggestedVerdict: 'Pass',
          elementPath: '/Pages',
          evidence: '0 bare sensory-only text patterns ("red button", "round icon", "click below") detected in extracted prose; manual check required for charts/diagrams/forms.',
          whatsWrong:
            'No obvious sensory-only phrasing detected in text, but confirm visually that instructions, required/error states, and chart legends do not rely on color, shape, size, or location alone.',
          whyUnsure:
            'Automated phrase matching cannot inspect embedded graphics, chart legends, or nuanced multi-sentence visual references.',
          reviewQuestion:
            'Do all instructions, form states, and diagrams avoid relying on a single sensory cue (color, shape, size, or location) alone?',
          reviewChecklist: [
            'Verify buttons/controls referenced in instructions state their visible label (e.g. "the red button labeled Submit").',
            'Verify errors, links, and charts use text/symbols/patterns in addition to color (1.4.1).',
          ],
          userImpact:
            'Relying on color, shape, or position alone excludes screen reader and color-blind users.',
          howToFix: {
            acrobatPro: 'Add visible text labels, patterns, or explicit section names wherever color or position conveys meaning.',
            word: 'Pair color/location references with explicit control or section names.',
            inDesign: 'Include text labels and patterns alongside color-coded visuals.',
          },
        }),
      ];
    },
  },
  {
    id: 'qa-keyboard-native-interference',
    title: 'Keyboard Navigation & Native PDF Reader Functionality (No Script Interference)',
    category: 'Manual Checklist',
    wcagSC: ['2.1.1', '2.1.2', '2.1.4', '2.4.7', '1.4.13'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Operable',
    wcagTechniques: ['G21', 'G149', 'PDF3'],
    matterhornCheckpoint: '28-005',
    pdfuaClause: '7.18',
    en301549Clause: '10.2.1.1 / 10.2.1.2 / 10.2.1.4 / 10.2.4.7 / 10.1.4.13',
    section508Ref: 'E205.4 / 2.1.1, 2.1.2, 2.1.4, 2.4.7, 1.4.13',
    severity: 'Serious',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const interactiveCount = context.pages.reduce(
        (sum, p) => sum + p.links.length + p.formFields.length,
        0
      );
      const allJs = [
        ...context.documentJsActions,
        ...context.pages.flatMap((p) => p.formFields.flatMap((f) => f.jsActions)),
      ];
      const interferingScripts = allJs.filter((js) =>
        /setFocus|pageNum\s*=|app\.alert|Keystroke|Focus|Blur/i.test(`${js.trigger} ${js.script}`)
      );

      if (interferingScripts.length > 0) {
        const first = interferingScripts[0];
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 80,
            reviewReasonCode: 'CONFLICTING_SIGNALS',
            toolSuggestedVerdict: 'Fail',
            pageNumber: first.pageNumber,
            elementPath: first.fieldName ? `/AcroForm/${first.fieldName}/AA` : '/Catalog/OpenAction',
            evidence: `${interferingScripts.length} script action(s) found (${first.trigger}${
              first.fieldName ? ` on "${first.fieldName}"` : ''
            }) that may alter focus, keystrokes, or native reader keyboard behavior.`,
            whatsWrong:
              'Custom PDF JavaScript actions may interfere with native PDF reader keyboard navigation, keystrokes, or focus order.',
            whyUnsure:
              'Lightweight formatting scripts may be harmless, whereas Focus/Blur/Keystroke/setFocus scripts can create keyboard traps or unexpected focus jumps.',
            reviewQuestion:
              'Test Tab, Shift+Tab, Enter, and Space across all controls—do custom scripts avoid trapping focus or interfering with native PDF reader keyboard navigation?',
            reviewChecklist: [
              'Tab and Shift+Tab through the entire document in Adobe Reader and confirm focus never traps or jumps unexpectedly.',
              'Verify every focused control shows a clearly visible focus outline (2.4.7).',
            ],
            userImpact:
              'Odd custom scripts override standard PDF reader keyboard navigation, trapping keyboard users or causing silent focus loss.',
            howToFix: {
              acrobatPro:
                'Remove intrusive Focus/Blur/setFocus/Keystroke JavaScript actions and let standard PDF reader keyboard navigation and /Tabs /S handle traversal.',
              word: 'Word does not emit custom PDF focus scripts.',
              inDesign: 'Avoid custom scripting that hijacks Tab/Enter or moves focus automatically.',
            },
          }),
        ];
      }

      if (interactiveCount === 0 && context.documentJsActions.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 95,
            elementPath: '/Catalog',
            evidence: '0 custom interactive scripts and 0 non-standard interactive widgets; standard PDF reader keyboard navigation (arrows, PageUp/PageDown, Reflow, AT cursor) applies without interference.',
            whatsWrong: 'No custom scripts or non-standard widgets interfere with native PDF reader keyboard functionality.',
            userImpact: 'Keyboard users can scroll, zoom, and read seamlessly using built-in PDF viewer shortcuts.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      return [
        createFinding(this, {
          status: 'Needs Human Review',
          confidence: 0,
          reviewReasonCode: 'NOT_AUTOMATABLE',
          toolSuggestedVerdict: 'Pass',
          elementPath: '/Pages/*/Annots',
          evidence: `${interactiveCount} interactive link/form widget(s) detected with 0 interfering Focus/Keystroke scripts. Confirm visible focus ring and Tab flow in a live viewer.`,
          whatsWrong:
            'Native PDF reader keyboard navigation is not blocked by scripts, but live viewer testing is needed to confirm visible focus outlines (2.4.7) and zero traps (2.1.2).',
          whyUnsure: 'Focus outline visibility and runtime widget behavior depend on the PDF viewer and appearance streams.',
          reviewQuestion:
            'When pressing Tab / Shift+Tab through links and fields in a PDF viewer, is focus clearly visible and free of keyboard traps?',
          reviewChecklist: [
            'Press Tab and Shift+Tab through every link and field to verify smooth forward/backward traversal.',
            'Confirm each focused control displays a visible focus border/highlight.',
          ],
          userImpact: 'Invisible focus rings or odd widget definitions confuse keyboard-only users.',
          howToFix: {
            acrobatPro: 'Ensure all pages with controls use /Tabs /S and standard widget border/highlight appearances.',
            word: 'Keep hyperlinks as native links.',
            inDesign: 'Use standard interactive form fields/buttons without custom key-trapping scripts.',
          },
        }),
      ];
    },
  },
  {
    id: 'qa-reading-level',
    title: 'Reading Level Appropriate to Subject Matter (Plain Language Check)',
    category: 'Manual Checklist',
    wcagSC: ['3.1.1'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['G86', 'G153'],
    matterhornCheckpoint: '01-005',
    pdfuaClause: '7.1',
    en301549Clause: '10.3.1.1',
    section508Ref: 'E205.4 / 3.1.1',
    severity: 'Minor',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fullText = context.pages.map((p) => p.fullText).join(' ');
      const metrics = computeReadabilityMetrics(fullText);

      if (metrics.wordCount < 25) {
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 55,
            reviewReasonCode: 'SUBJECTIVE',
            toolSuggestedVerdict: 'Pass',
            elementPath: '/Pages',
            evidence: `Extracted ${metrics.wordCount} readable word(s); sample is brief (e.g. a form or cover sheet).`,
            whatsWrong:
              'Too little continuous prose to score reading level automatically—verify instructions and labels match the audience.',
            whyUnsure: 'Short form labels or scanned pages do not provide reliable readability grade-level estimates.',
            reviewQuestion:
              'Are instructions and terminology as plain and simple as appropriate for the intended audience (general public vs specialist)?',
            reviewChecklist: [
              'If meant for the general public (e.g. a Get Started guide), verify jargon is removed or explained.',
              'If meant for professionals/specialists, verify domain terms are clear and consistent.',
            ],
            userImpact: 'Overly complex language in public-facing documents blocks comprehension for broad audiences.',
            howToFix: {
              acrobatPro: 'Simplify verbose instructions and replace unexplained acronyms in the source document.',
              word: 'Use Word Editor / Readability Statistics to simplify sentences for public guides.',
              inDesign: 'Use plain language, short sentences, and bulleted steps for general-audience guides.',
            },
          }),
        ];
      }

      const audienceBand =
        metrics.estimatedGrade <= 8
          ? 'Plain / general public level (approx. Grade 6–8)'
          : metrics.estimatedGrade <= 11
            ? 'Moderate level (approx. Grade 9–11)'
            : 'Advanced / technical or legal level (approx. Grade 12+)';

      return [
        createFinding(this, {
          status: 'Needs Human Review',
          confidence: 70,
          reviewReasonCode: 'SUBJECTIVE',
          toolSuggestedVerdict: metrics.estimatedGrade > 11 ? 'Needs Human Review' : 'Pass',
          elementPath: '/Pages',
          evidence: `Estimated reading level: Grade ${metrics.estimatedGrade} (${audienceBand}) across ${metrics.wordCount} words (${metrics.sentenceCount} sentences, avg ${metrics.avgWordsPerSentence} words/sentence).`,
          whatsWrong: `Measured reading complexity is ~Grade ${metrics.estimatedGrade} (avg ${metrics.avgWordsPerSentence} words/sentence). Confirm this matches the intended audience.`,
          whyUnsure:
            'Technical terminology is completely appropriate for specialist/professional documents, whereas public "Get Started" guides should be simplified as much as possible.',
          reviewQuestion: `Is a ~Grade ${metrics.estimatedGrade} reading level appropriate for this document's subject matter and audience?`,
          reviewChecklist: [
            'If this is a public or "Get Started" guide, simplify long sentences, passive voice, and jargon as much as possible.',
            'If this is a technical, legal, or professional reference, confirm specialized terms are necessary and acronyms are expanded on first use.',
          ],
          userImpact:
            'Unnecessarily dense prose excludes general-public readers and users with cognitive or learning disabilities.',
          howToFix: {
            acrobatPro: 'Edit overly dense prose in the source document: shorten sentences (< 20 words), use active voice, and define acronyms.',
            word: 'Turn on Word Readability Statistics and simplify wording for public-facing guides.',
            inDesign: 'Break dense paragraphs into plain-language steps and short bulleted lists.',
          },
        }),
      ];
    },
  },
];
