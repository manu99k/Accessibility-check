import type { AuditContext, AuditFinding, AuditRule } from '../../types/audit';
import { createFinding } from './helpers';

export const manualChecklistRules: AuditRule[] = [
  {
    id: 'manual-reflow-resize',
    title: 'Text Resize (1.4.4), Reflow (1.4.10) & Text Spacing (1.4.12)',
    category: 'Manual Checklist',
    wcagSC: ['1.4.4', '1.4.10', '1.4.12'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF1', 'G142'],
    matterhornCheckpoint: '01-005',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.4.4 / 10.1.4.10 / 10.1.4.12',
    section508Ref: 'E205.4 / 1.4.4, 1.4.10, 1.4.12',
    severity: 'Moderate',
    appliesTo: ['static', 'dynamic'],
    mode: 'manual',
    run(context: AuditContext): AuditFinding[] {
      return [
        createFinding(this, {
          status: 'Needs Human Review',
          confidence: 0,
          reviewReasonCode: 'NOT_AUTOMATABLE',
          toolSuggestedVerdict: context.profile.isTagged ? 'Pass' : 'Fail',
          elementPath: '/Catalog/StructTreeRoot',
          evidence: `Tagged PDF=${context.profile.isTagged}, Pages=${context.profile.pageCount}. Viewer zoom/reflow behavior cannot be measured from static PDF byte streams.`,
          whatsWrong: 'Text resize (200%), Reflow mode, and user text spacing behavior require manual testing in a PDF viewer.',
          whyUnsure: 'PDF structure alone does not guarantee text will reflow cleanly without clipping or overlapping at 200%–400% zoom.',
          reviewQuestion: 'Does text remain readable without horizontal scrolling or clipping in Reflow view and at 200% zoom?',
          reviewChecklist: [
            'Open the PDF in Adobe Acrobat Reader (View > Zoom > Reflow, or Ctrl+4) and verify reading order stays intact.',
            'Zoom to 200% and verify no text overlaps, clips, or disappears off-page.',
            'Confirm text is live selectable text rather than rasterized imagery.',
          ],
          userImpact: 'Low-vision users who enlarge text or use Reflow view may lose words or encounter unreadable overlapping lines.',
          howToFix: {
            acrobatPro: 'Tag all content cleanly in logical reading order and convert fixed decorative graphics to Artifacts.',
            word: 'Use standard flow paragraphs and avoid overlapping floating text boxes.',
            inDesign: 'Avoid rasterizing text and build logical reading order in the Articles/Structure panel.',
          },
        }),
      ];
    },
  },
  {
    id: 'manual-predictable-forms-errors',
    title: 'On Focus (3.2.1), On Input (3.2.2), Consistent Nav/ID (3.2.3/3.2.4), Error Handling (3.3.1/3.3.3/3.3.4) & Status (4.1.3)',
    category: 'Manual Checklist',
    wcagSC: ['3.2.1', '3.2.2', '3.2.3', '3.2.4', '3.3.1', '3.3.3', '3.3.4', '4.1.3'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['G83', 'G85', 'G107'],
    matterhornCheckpoint: '28-003',
    pdfuaClause: '7.18',
    en301549Clause: '10.3.2.1 / 10.3.2.2 / 10.3.2.3 / 10.3.2.4 / 10.3.3.1 / 10.3.3.3 / 10.3.3.4 / 10.4.1.3',
    section508Ref: 'E205.4 / 3.2.1-3.3.4, 4.1.3',
    severity: 'Moderate',
    appliesTo: ['static', 'dynamic'],
    mode: 'manual',
    run(context: AuditContext): AuditFinding[] {
      const hasForms = context.profile.hasAcroForm || context.profile.isXFA;
      return [
        createFinding(this, {
          status: 'Needs Human Review',
          confidence: 0,
          reviewReasonCode: 'NOT_AUTOMATABLE',
          toolSuggestedVerdict: 'Needs Human Review',
          elementPath: hasForms ? '/AcroForm' : '/Pages',
          evidence: `hasAcroForm=${context.profile.hasAcroForm}, fieldCount=${context.profile.acroFormFieldCount}, pages=${context.profile.pageCount}. Runtime validation, navigation consistency, and error suggestions cannot be evaluated statically.`,
          whatsWrong: 'Predictable input behavior, consistent navigation/identification, and form error guidance require manual QA review.',
          whyUnsure: 'Automated parsing cannot evaluate whether error messages explain how to fix mistakes or whether repeated icons/links are consistently labeled across pages.',
          reviewQuestion: hasForms
            ? 'Do form controls avoid unexpected context changes on focus/input and provide clear, accessible error messages and suggestions?'
            : 'Are repeated navigation links, headers, and icons labeled consistently across all pages?',
          reviewChecklist: [
            'Verify recurring navigation links, headers, and icons use consistent labels across pages (3.2.3, 3.2.4).',
            ...(hasForms
              ? [
                  'Tab into and change values in form fields to confirm no unexpected page jumps or auto-submissions occur (3.2.1, 3.2.2).',
                  'Submit invalid/empty required fields to confirm errors are identified in text with helpful format suggestions (3.3.1, 3.3.3).',
                  'For legal/financial forms, confirm users can review/confirm data before final submission (3.3.4).',
                ]
              : []),
          ],
          userImpact: 'Users with cognitive disabilities or screen readers may become disoriented or unable to recover from form validation errors.',
          howToFix: {
            acrobatPro: 'Provide format instructions in /TU tooltips and visible labels; remove unexpected auto-submit scripts; write clear validation messages.',
            word: 'Use consistent section headings and link text across pages.',
            inDesign: 'Ensure recurring navigation elements and form instructions use consistent wording and clear format hints.',
          },
        }),
      ];
    },
  },
  {
    id: 'manual-unsupported-features',
    title: 'Unsupported Features Check (Embedded Files & Multimedia Annotations)',
    category: 'Manual Checklist',
    wcagSC: ['1.2.1', '1.2.2', '1.2.3', '1.2.5', '1.4.2'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['G58', 'G87'],
    matterhornCheckpoint: '21-001',
    pdfuaClause: '7.18.6',
    en301549Clause: '10.1.2.1 / 10.1.2.2 / 10.1.2.3 / 10.1.2.5 / 10.1.4.2',
    section508Ref: 'E205.4 / 1.2.1-1.2.5, 1.4.2',
    severity: 'Serious',
    appliesTo: ['static', 'dynamic'],
    mode: 'manual',
    run(context: AuditContext): AuditFinding[] {
      const { profile } = context;
      const findings: AuditFinding[] = [];

      if (profile.hasEmbeddedFiles) {
        findings.push(
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 0,
            reviewReasonCode: 'UNSUPPORTED',
            toolSuggestedVerdict: 'Needs Human Review',
            elementPath: '/Catalog/Names/EmbeddedFiles',
            evidence: `Found ${profile.embeddedFileNames.length} embedded file attachment(s): ${profile.embeddedFileNames
              .slice(0, 6)
              .join(', ')}`,
            whatsWrong: 'Embedded file attachments are not automatically audited by this tool.',
            whyUnsure: 'This auditor does not extract and recursively audit embedded PDF/document attachments.',
            reviewQuestion: 'Have all embedded file attachments been separately audited for accessibility and tagged with descriptive /Desc metadata?',
            reviewChecklist: [
              'Open the Attachments panel in Adobe Acrobat Pro and confirm every attachment has a clear Description.',
              'Extract and separately audit each embedded PDF or Office file.',
            ],
            userImpact: 'Unlabelled or inaccessible embedded attachments create dead ends for assistive technology users.',
            howToFix: {
              acrobatPro: 'Add descriptions in Attachments panel and remediate embedded files individually.',
              word: 'Avoid embedding unlabelled files inside PDFs; link to accessible external documents instead.',
              inDesign: 'Audit embedded media/attachments separately.',
            },
          })
        );
      }

      if (profile.multimediaAnnotationCount > 0) {
        const firstMultimediaPage = context.pages.find((p) => p.multimediaAnnots.length > 0);
        findings.push(
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 0,
            reviewReasonCode: 'UNSUPPORTED',
            toolSuggestedVerdict: 'Needs Human Review',
            pageNumber: firstMultimediaPage?.pageNumber,
            boundingBox: firstMultimediaPage?.multimediaAnnots[0]?.bbox,
            elementPath: '/Pages/*/Annots (Multimedia)',
            evidence: `Detected ${profile.multimediaAnnotationCount} embedded multimedia annotation(s) (Screen/RichMedia/Movie/Sound/3D).`,
            whatsWrong: 'Embedded audio/video/3D multimedia tracks cannot be inspected automatically.',
            whyUnsure: 'This auditor cannot decode embedded video captions, audio descriptions, or player keyboard controls.',
            reviewQuestion: 'Do embedded audio/video tracks provide synchronized captions (1.2.2), transcripts (1.2.1), audio descriptions (1.2.5), and audio control (1.4.2)?',
            reviewChecklist: [
              'Play each embedded media clip and verify synchronized closed captions are present.',
              'Verify an audio description or full text alternative is provided for visual video content.',
              'Confirm audio does not auto-play for >3 seconds without a pause/mute control.',
            ],
            userImpact: 'Deaf, hard-of-hearing, and blind users cannot access uncaptioned or undescribed embedded media.',
            howToFix: {
              acrobatPro: 'Provide accessible captions, transcripts, and Alt descriptions on RichMedia/Screen annotations.',
              word: 'Link to an accessible web media player rather than embedding uncaptioned PDF media.',
              inDesign: 'Include closed caption tracks and full text alternatives when embedding media.',
            },
          })
        );
      }

      if (findings.length === 0) {
        findings.push(
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 0,
            reviewReasonCode: 'NOT_AUTOMATABLE',
            toolSuggestedVerdict: 'Not Applicable',
            elementPath: '/Catalog',
            evidence: '0 embedded file attachments and 0 multimedia annotations detected.',
            whatsWrong: 'No embedded audio/video annotations were detected, but confirm manually that no scripted media or external media links lack captions/transcripts.',
            whyUnsure: 'External links to video/audio resources cannot be verified for captions or transcripts automatically.',
            reviewQuestion: 'Confirm the document contains no embedded or linked audio/video lacking captions or transcripts (1.2.1–1.2.5, 1.4.2).',
            reviewChecklist: [
              'Confirm no audio or video is embedded or linked without captions/transcripts (otherwise mark Not Applicable).',
            ],
            userImpact: 'Linked or embedded media without captions/transcripts excludes deaf or blind users.',
            howToFix: {
              acrobatPro: 'Verify any linked media hosts captions and transcripts; mark Not Applicable if no media exists.',
              word: 'No action required if no media exists.',
              inDesign: 'No action required if no media exists.',
            },
          })
        );
      }

      return findings;
    },
  },
];
