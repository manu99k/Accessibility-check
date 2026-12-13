import type { AuditContext, AuditFinding, AuditRule } from '../../types/audit';
import { createFinding, isValidBcp47Lang } from './helpers';

export const documentRules: AuditRule[] = [
  {
    id: 'doc-tagged-pdf',
    title: 'Tagged PDF (MarkInfo /Marked true and StructTreeRoot)',
    category: 'Document',
    wcagSC: ['1.3.1', '4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF1', 'PDF6', 'PDF9'],
    matterhornCheckpoint: '01-005',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.3.1 / 10.4.1.2',
    section508Ref: 'E205.4 / 1.3.1, 4.1.2',
    severity: 'Critical',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const { profile } = context;
      const evidence = `MarkInfo present=${profile.hasMarkInfo}, /Marked=${String(
        profile.markInfoMarked
      )}, /Suspects=${String(profile.markInfoSuspects)}, StructTreeRoot=${profile.hasStructTreeRoot}`;

      if (profile.hasStructTreeRoot && profile.markInfoMarked === true && profile.markInfoSuspects === true) {
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 55,
            reviewReasonCode: 'CONFLICTING_SIGNALS',
            toolSuggestedVerdict: 'Fail',
            elementPath: '/Catalog/MarkInfo',
            evidence,
            whatsWrong: 'Catalog sets /MarkInfo /Marked true and includes /StructTreeRoot, but /Suspects is also true.',
            whyUnsure: 'Conflicting catalog flags: /Marked true claims full tagging while /Suspects true flags unreliable tag boundaries.',
            reviewQuestion: 'Inspect the tag tree in Acrobat Pro to determine whether tag boundaries are reliable or require re-tagging.',
            reviewChecklist: [
              'Open Tags pane and walk top-to-bottom to verify headings, paragraphs, and tables match visual layout.',
              'If accurate, clear /Suspects flag in MarkInfo; otherwise re-tag.',
            ],
            userImpact: 'Screen readers may encounter broken reading order or misclassified tags.',
            howToFix: {
              acrobatPro: 'Inspect and fix suspect tags in Accessibility > Reading Order / Tags pane, then clear /Suspects.',
              word: 'Re-export from Word with accessibility tags enabled.',
              inDesign: 'Re-export with Create Tagged PDF enabled.',
            },
          }),
        ];
      }

      if (profile.hasStructTreeRoot && profile.markInfoMarked === true && profile.markInfoSuspects !== true) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            evidence,
            whatsWrong: 'Document catalog declares /MarkInfo /Marked true and contains a /StructTreeRoot.',
            userImpact: 'Screen readers can parse semantic document structure, headings, tables, and reading order.',
            howToFix: {
              acrobatPro: 'No action required. Maintain tagging when making edits.',
              word: 'Continue exporting with "Document structure tags for accessibility" enabled.',
              inDesign: 'Continue exporting with "Create Tagged PDF" enabled.',
            },
          }),
        ];
      }

      return [
        createFinding(this, {
          status: 'Fail',
          confidence: 100,
          elementPath: '/Catalog',
          evidence,
          whatsWrong: !profile.hasStructTreeRoot
            ? 'PDF has no /StructTreeRoot structure tree and is untagged.'
            : 'PDF /MarkInfo dictionary is missing /Marked true even though /StructTreeRoot exists.',
          userImpact:
            'Screen readers receive raw visual text streams without headings, lists, tables, reading order, or alternative text.',
          howToFix: {
            acrobatPro:
              'Open Accessibility > Autotag Document (or Tags pane > Create Tags Root), verify reading order, and confirm File > Properties > Description shows "Tagged PDF: Yes".',
            word: 'In Word, use File > Save As > PDF > Options and check "Document structure tags for accessibility". Avoid "Print to PDF".',
            inDesign: 'In Export Adobe PDF (Interactive or Print), enable "Create Tagged PDF" in the General tab.',
          },
        }),
      ];
    },
  },
  {
    id: 'doc-title-display',
    title: 'Document Title in Metadata and DisplayDocTitle = true',
    category: 'Document',
    wcagSC: ['2.4.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Operable',
    wcagTechniques: ['PDF18'],
    matterhornCheckpoint: '07-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.2.4.2',
    section508Ref: 'E205.4 / 2.4.2',
    severity: 'Serious',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const { profile } = context;
      const effectiveTitle = (profile.xmpTitle || profile.title || '').trim();
      const looksLikeFileName =
        effectiveTitle.length > 0 &&
        (effectiveTitle.toLowerCase().endsWith('.pdf') ||
          effectiveTitle.toLowerCase() === profile.fileName.toLowerCase());
      const hasValidTitle = effectiveTitle.length > 0 && !looksLikeFileName;
      const displayDocTitle = profile.displayDocTitle === true;

      const evidence = `Info Title=${JSON.stringify(profile.title)}, XMP dc:title=${JSON.stringify(
        profile.xmpTitle
      )}, ViewerPreferences /DisplayDocTitle=${String(profile.displayDocTitle)}`;

      if (hasValidTitle && displayDocTitle) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            elementPath: '/Catalog/ViewerPreferences',
            evidence,
            whatsWrong: 'Metadata contains a descriptive title and DisplayDocTitle is enabled.',
            userImpact: 'Screen readers and browser/PDF viewer tabs announce the human-readable document title.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      const reasons: string[] = [];
      if (!effectiveTitle) reasons.push('Document Title metadata is missing or empty.');
      else if (looksLikeFileName) reasons.push(`Document Title ("${effectiveTitle}") appears to be a raw filename.`);
      if (!displayDocTitle) reasons.push('Catalog /ViewerPreferences /DisplayDocTitle is not set to true.');

      return [
        createFinding(this, {
          status: 'Fail',
          confidence: 100,
          elementPath: '/Catalog/ViewerPreferences',
          evidence,
          whatsWrong: reasons.join(' '),
          userImpact:
            'Assistive technology and window title bars announce an unhelpful filename (e.g. "final_v2.pdf") instead of the document topic.',
          howToFix: {
            acrobatPro:
              'Go to File > Properties > Description to enter a clear Title, then open Initial View > Window Options > Show: "Document Title".',
            word: 'Set Title under File > Info > Properties > Title before exporting to PDF.',
            inDesign:
              'Set Document Title under File > File Info > Basic, and in PDF Export > Advanced set Display Title to "Document Title".',
          },
        }),
      ];
    },
  },
  {
    id: 'doc-language',
    title: 'Document Language (/Lang) and Inline Language Changes',
    category: 'Document',
    wcagSC: ['3.1.1', '3.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['PDF16', 'PDF19'],
    matterhornCheckpoint: '11-001',
    pdfuaClause: '7.2',
    en301549Clause: '10.3.1.1 / 10.3.1.2',
    section508Ref: 'E205.4 / 3.1.1, 3.1.2',
    severity: 'Serious',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const { profile, catalogInspect } = context;
      const findings: AuditFinding[] = [];
      const langValid = isValidBcp47Lang(profile.lang);
      const declaredBase = profile.lang ? profile.lang.trim().toLowerCase().split(/[-_]/)[0] : null;
      const actualMismatch =
        langValid &&
        ((declaredBase === 'en' && profile.detectedLanguage === 'FR') ||
          (declaredBase === 'fr' && profile.detectedLanguage === 'EN'));

      if (langValid && !actualMismatch) {
        findings.push(
          createFinding(this, {
            status: 'Pass',
            confidence: 96,
            languagePackUsed: profile.languagePackUsed,
            detectedLanguage: profile.detectedLanguage,
            elementPath: '/Catalog/Lang',
            evidence: `/Catalog /Lang = ${JSON.stringify(profile.lang)} · Detected text language = ${profile.detectedLanguage}`,
            whatsWrong: 'Catalog specifies a valid BCP 47 document language tag matching extracted text.',
            userImpact: 'Screen readers load the correct pronunciation rules and speech synthesizer voice.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          })
        );
      } else {
        findings.push(
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            languagePackUsed: profile.languagePackUsed,
            detectedLanguage: profile.detectedLanguage,
            hasLanguageMismatch: actualMismatch,
            elementPath: '/Catalog/Lang',
            evidence: `/Catalog /Lang = ${JSON.stringify(profile.lang)} · Detected text language = ${profile.detectedLanguage}`,
            whatsWrong: actualMismatch
              ? `Declared /Catalog /Lang (${JSON.stringify(profile.lang)}) contradicts the document's detected text language (${profile.detectedLanguage}).`
              : profile.lang
                ? `Catalog /Lang value "${profile.lang}" is not a valid BCP 47 language tag.`
                : `Catalog /Lang entry is missing (detected text language: ${profile.detectedLanguage}).`,
            userImpact:
              'Screen readers load the wrong voice or OS default language, causing severe mispronunciation (especially for French accents or bilingual forms).',
            howToFix: {
              acrobatPro: 'Open File > Properties > Advanced > Reading Options and select the primary Language matching the document text (e.g. en-CA, fr-CA).',
              word: 'Ensure document proofing language is set (Review > Language) and export with accessibility tags enabled.',
              inDesign: 'Set language in Character/Paragraph styles and Export > Advanced > Language.',
            },
          })
        );
      }

      const inlineLangCount = catalogInspect.rawLangNodesCount;
      findings.push(
        createFinding(
          {
            ...this,
            id: 'doc-language-parts',
            title: 'Language Changes Tagged on Inline Parts (3.1.2)',
            wcagSC: ['3.1.2'],
            wcagLevel: 'AA',
            matterhornCheckpoint: '11-003',
            en301549Clause: '10.3.1.2',
            section508Ref: 'E205.4 / 3.1.2',
            severity: 'Moderate',
          },
          {
            status: 'Needs Human Review',
            confidence: 55,
            reviewReasonCode: profile.detectedLanguage === 'BILINGUAL' && inlineLangCount === 0 ? 'CONFLICTING_SIGNALS' : 'SUBJECTIVE',
            toolSuggestedVerdict:
              profile.detectedLanguage === 'BILINGUAL' && inlineLangCount === 0
                ? 'Fail'
                : inlineLangCount > 0
                  ? 'Pass'
                  : 'Needs Human Review',
            languagePackUsed: profile.languagePackUsed,
            detectedLanguage: profile.detectedLanguage,
            hasLanguageMismatch: profile.detectedLanguage === 'BILINGUAL' && inlineLangCount === 0,
            elementPath: '/StructTreeRoot',
            evidence: `Primary /Lang=${JSON.stringify(profile.lang)}, Detected=${profile.detectedLanguage}. Structure nodes with inline /Lang override: ${inlineLangCount}`,
            whatsWrong:
              profile.detectedLanguage === 'BILINGUAL' && inlineLangCount === 0
                ? 'Document appears bilingual (EN + FR), but 0 structure nodes declare an inline /Lang attribute for secondary-language sections.'
                : inlineLangCount > 0
                  ? `${inlineLangCount} structure node(s) declare an inline /Lang attribute. Verify all secondary-language passages are covered.`
                  : 'No inline /Lang overrides detected in structure tree.',
            whyUnsure: 'Automated parsing cannot confirm whether every secondary-language phrase or bilingual block is wrapped in a tagged /Lang container.',
            reviewQuestion: 'Are all English/French language switches inside the document tagged with inline /Lang attributes?',
            reviewChecklist: [
              'Scan headings, body paragraphs, and bilingual sections for switches between English and French.',
              'If bilingual passages lack inline /Lang attributes on their Span/P tags, mark Confirmed Fail.',
            ],
            userImpact:
              'Unmarked French or English passages are read aloud with the wrong phonetic synthesizer voice.',
            howToFix: {
              acrobatPro: 'In the Tags panel, right-click the Span/Paragraph tag > Properties > Tag > Language and set "fr" or "en".',
              word: 'Select the secondary-language phrase, go to Review > Language > Set Proofing Language, and re-export.',
              inDesign: 'Select the secondary-language span and assign its Language in the Character panel before exporting.',
            },
          }
        )
      );

      return findings;
    },
  },
  {
    id: 'doc-pdfua-xmp',
    title: 'PDF/UA Identifier in XMP Metadata (pdfuaid:part)',
    category: 'Document',
    wcagSC: ['4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Robust',
    wcagTechniques: ['PDF1'],
    matterhornCheckpoint: '06-001',
    pdfuaClause: '5 / 7.1',
    en301549Clause: '10.4.1.2',
    section508Ref: '504.2 / PDF/UA-1',
    severity: 'Moderate',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const { profile } = context;
      if (profile.hasPdfUaIdentifier && profile.pdfUaPart === '1') {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            elementPath: '/Catalog/Metadata (XMP)',
            evidence: `pdfuaid:part="${profile.pdfUaPart}" found in Catalog XMP stream.`,
            whatsWrong: 'XMP metadata declares PDF/UA-1 conformance identifier.',
            userImpact: 'Assistive technology and validators recognize the file as targeting ISO 14289-1.',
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
          status: 'Fail',
          confidence: 100,
          elementPath: '/Catalog/Metadata (XMP)',
          evidence: profile.hasPdfUaIdentifier
            ? `pdfuaid:part=${JSON.stringify(profile.pdfUaPart)}`
            : 'No pdfuaid:part entry found in XMP metadata stream.',
          whatsWrong:
            'XMP metadata lacks the PDF/UA-1 identifier (<pdfuaid:part>1</pdfuaid:part>) required by ISO 14289-1.',
          userImpact:
            'PDF/UA-aware viewers and enterprise compliance pipelines cannot confirm ISO 14289-1 declaration.',
          howToFix: {
            acrobatPro:
              'Run Preflight > PDF Standards > "Convert to PDF/UA-1" or "Add PDF/UA Identifier" after resolving all structural errors.',
            word: 'Standard Word PDF export does not write pdfuaid:part; add it via Acrobat Pro Preflight or an accessible PDF post-processor.',
            inDesign: 'Export with Tagged PDF enabled and add pdfuaid:part=1 in Acrobat Preflight (or use an InDesign PDF/UA plugin).',
          },
        }),
      ];
    },
  },
  {
    id: 'doc-bookmarks',
    title: 'Bookmarks / Document Outline for Long Documents',
    category: 'Document',
    wcagSC: ['2.4.5', '2.4.1'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Operable',
    wcagTechniques: ['PDF2'],
    matterhornCheckpoint: '02-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.2.4.5 / 10.2.4.1',
    section508Ref: 'E205.4 / 2.4.5, 2.4.1',
    severity: 'Moderate',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const { profile, outlineTitles } = context;
      const isLongDoc = profile.pageCount > 4;
      const evidence = `Page count=${profile.pageCount}, Outline/Bookmarks count=${profile.outlineCount}${
        outlineTitles.length ? `, sample=[${outlineTitles.slice(0, 4).join('; ')}]` : ''
      }`;

      if (!isLongDoc) {
        return [
          createFinding(this, {
            status: profile.hasOutlines ? 'Pass' : 'Not Applicable',
            confidence: 100,
            elementPath: '/Catalog/Outlines',
            evidence,
            whatsWrong: profile.hasOutlines
              ? 'Bookmarks are present even though document is short (<= 4 pages).'
              : 'Document has <= 4 pages; bookmarks are not required for short PDFs.',
            userImpact: 'Short documents can be navigated directly via headings or page sequence.',
            howToFix: {
              acrobatPro: 'Optional: Bookmarks panel > New Bookmarks from Structure.',
              word: 'Optional: Enable "Create bookmarks using: Headings" in PDF export options.',
              inDesign: 'Optional: Enable "Include Bookmarks" in PDF export options.',
            },
          }),
        ];
      }

      if (profile.hasOutlines && profile.outlineCount > 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 95,
            elementPath: '/Catalog/Outlines',
            evidence,
            whatsWrong: 'Document provides bookmarks (/Outlines) for multi-page navigation.',
            userImpact: 'Keyboard and screen reader users can jump directly to major sections without reading linearly.',
            howToFix: {
              acrobatPro: 'Verify bookmark targets jump to the exact section headings.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      return [
        createFinding(this, {
          status: 'Fail',
          confidence: 100,
          elementPath: '/Catalog/Outlines',
          evidence,
          whatsWrong: `Long document (${profile.pageCount} pages) has no /Outlines bookmarks.`,
          userImpact:
            'Users relying on keyboard or screen readers have no structural table of contents to bypass blocks and jump to sections.',
          howToFix: {
            acrobatPro: 'Open the Bookmarks panel menu > "New Bookmarks from Structure..." and select H1, H2, H3.',
            word: 'In Save As > PDF > Options, enable "Create bookmarks using: Headings".',
            inDesign: 'Generate a Table of Contents (Layout > Table of Contents) with "Create PDF Bookmarks" checked, and enable Bookmarks in Export.',
          },
        }),
      ];
    },
  },
  {
    id: 'doc-security-permissions',
    title: 'Security Permissions Allow Assistive Technology Access',
    category: 'Document',
    wcagSC: ['4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Robust',
    wcagTechniques: ['PDF1'],
    matterhornCheckpoint: '26-001',
    pdfuaClause: '7.16',
    en301549Clause: '10.4.1.2',
    section508Ref: 'E205.4 / 4.1.2',
    severity: 'Critical',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const { profile } = context;
      if (!profile.isEncrypted) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            elementPath: '/Encrypt',
            evidence: 'Document is unencrypted; no permission flags restrict assistive technology.',
            whatsWrong: 'Content extraction for accessibility is unrestricted.',
            userImpact: 'Screen readers can read text and structure without DRM blocks.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      if (profile.permissionsAllowAccessibility === null) {
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 35,
            reviewReasonCode: 'PARSER_UNCERTAIN',
            toolSuggestedVerdict: 'Needs Human Review',
            elementPath: '/Encrypt',
            evidence: 'Document is encrypted, but parser could not verify bit 10 (COPY_ACCESSIBILITY) permission flag.',
            whatsWrong: 'Could not verify whether screen reader text extraction is allowed in encryption permissions.',
            whyUnsure: 'The /Encrypt permission integer could not be resolved reliably by the browser parser.',
            reviewQuestion: 'Does File > Properties > Security in Adobe Acrobat show "Content Copying for Accessibility: Allowed"?',
            reviewChecklist: [
              'Open File > Properties > Security in Acrobat Pro.',
              'Verify "Content Copying for Accessibility" is Allowed.',
            ],
            userImpact: 'If accessibility extraction is disabled, screen readers will read an empty document.',
            howToFix: {
              acrobatPro:
                'Open File > Properties > Security > Change Settings and enable "Enable text access for screen reader devices for the visually impaired".',
              word: 'Do not restrict accessibility extraction in PDF security settings.',
              inDesign: 'In Export > Security, check "Enable Text Access of Screen Reader Devices for the Visually Impaired".',
            },
          }),
        ];
      }

      if (profile.permissionsAllowAccessibility) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            elementPath: '/Encrypt',
            evidence: 'Document is encrypted, and accessibility extraction permission flag is enabled.',
            whatsWrong: 'Security settings permit screen reader access.',
            userImpact: 'Assistive technologies can extract document content despite encryption.',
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
          status: 'Fail',
          confidence: 100,
          elementPath: '/Encrypt',
          evidence: 'Encrypted PDF denies COPY_ACCESSIBILITY (bit 10) permission.',
          whatsWrong: 'PDF security permissions explicitly block text access for screen reader devices.',
          userImpact: 'Screen readers cannot extract text or structure tags, rendering the document completely unreadable.',
          howToFix: {
            acrobatPro:
              'Open File > Properties > Security > Change Settings and check "Enable text access for screen reader devices for the visually impaired".',
            word: 'Remove restrictive DRM or enable accessibility text extraction in your PDF security tool.',
            inDesign:
              'In Export Adobe PDF > Security, enable "Enable Text Access of Screen Reader Devices for the Visually Impaired".',
          },
        }),
      ];
    },
  },
  {
    id: 'doc-not-image-only',
    title: 'Document Is Not Scanned / Image-Only (Images of Text)',
    category: 'Document',
    wcagSC: ['1.4.5', '1.1.1'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF7'],
    matterhornCheckpoint: '01-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.4.5 / 10.1.1.1',
    section508Ref: 'E205.4 / 1.4.5, 1.1.1',
    severity: 'Critical',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const { pages, profile } = context;
      if (profile.scannedPageNumbers.length === 0) {
        const imagePages = pages.filter((p) => p.imageCount > 0);
        if (imagePages.length > 0) {
          return [
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: 65,
              reviewReasonCode: 'SUBJECTIVE',
              toolSuggestedVerdict: 'Pass',
              pageNumber: imagePages[0].pageNumber,
              elementPath: `/Page[${imagePages[0].pageNumber}]`,
              evidence: `0 full-page scans detected, but ${imagePages.length} page(s) contain raster images alongside live text.`,
              whatsWrong: 'Raster images appear alongside text; deterministic parser cannot detect whether an embedded graphic contains un-OCRed text.',
              whyUnsure: 'Raster XObjects may be photographs/charts OR screenshots of text/tables.',
              reviewQuestion: 'Confirm that none of the raster images on pages with graphics are images of text (tables, screenshots, or scanned paragraphs) lacking live text.',
              reviewChecklist: [
                'Inspect raster graphics across pages with images.',
                'Verify any text inside graphics (diagrams/charts) is either decorative/logotype or fully captured in Alt text.',
              ],
              userImpact: 'Images of text blur when zoomed and cannot be selected or styled by assistive technology.',
              howToFix: {
                acrobatPro: 'If any graphic contains text, replace it with live text or provide complete Alt text.',
                word: 'Use real Word text rather than pasted screenshots of text.',
                inDesign: 'Use live text frames instead of rasterized text graphics.',
              },
            }),
          ];
        }

        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            evidence: `Scanned/image-only pages: 0 of ${pages.length}. No raster images detected.`,
            whatsWrong: 'All pages contain selectable live text with no image-only scanned pages.',
            userImpact: 'Text can be read, searched, zoomed, and reflowed by assistive technologies.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      return profile.scannedPageNumbers.map((pg) => {
        const page = pages.find((p) => p.pageNumber === pg);
        return createFinding(this, {
          status: 'Fail',
          confidence: 100,
          pageNumber: pg,
          elementPath: `/Page[${pg}]`,
          boundingBox: { xPct: 2, yPct: 2, wPct: 96, hPct: 96 },
          evidence: `Page ${pg}: totalTextChars=${page?.totalTextChars ?? 0}, imageCount=${page?.imageCount ?? 0}`,
          whatsWrong: `Page ${pg} appears to be a scanned or image-only page with no selectable text layer.`,
          userImpact:
            'Screen readers announce a blank page or a single unlabelled image; users cannot read, search, or zoom text cleanly.',
          howToFix: {
            acrobatPro: 'Run Scan & OCR > Recognize Text > In This File, then tag the recognized text and verify reading order.',
            word: 'Recreate the content from source text instead of embedding scanned page images.',
            inDesign: 'Re-typeset scanned content as live text frames or run OCR in Acrobat before tagging.',
          },
        });
      });
    },
  },
  {
    id: 'doc-fonts-unicode',
    title: 'Fonts Embedded and Mappable to Unicode',
    category: 'Document',
    wcagSC: ['1.3.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF1'],
    matterhornCheckpoint: '31-001',
    pdfuaClause: '7.21',
    en301549Clause: '10.1.3.1',
    section508Ref: '504.2 / PDF/UA 7.21',
    severity: 'Serious',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const findings: AuditFinding[] = [];
      let totalFonts = 0;

      for (const page of context.pages) {
        totalFonts += page.fonts.length;
        const unembedded = page.fonts.filter((f) => !f.isEmbedded);
        const badUnicode = page.fonts.filter((f) => !f.hasToUnicode && !f.encoding);
        const replacementRuns = page.textRuns.filter((r) => r.hasReplacementChar);

        if (unembedded.length > 0) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 100,
              pageNumber: page.pageNumber,
              elementPath: `/Page[${page.pageNumber}]/Resources/Font`,
              evidence: `Unembedded font(s): ${unembedded.map((f) => `${f.baseFont} (${f.subtype})`).join(', ')}`,
              whatsWrong: `${unembedded.length} font(s) on Page ${page.pageNumber} are not embedded in the PDF.`,
              userImpact:
                'Missing fonts cause fallback glyph substitution across viewers and unreliable character decoding for screen readers.',
              howToFix: {
                acrobatPro: 'Run Preflight > PDF Fixups > "Embed missing fonts" (requires fonts installed locally).',
                word: 'In Save As > PDF > Options, ensure "ISO 19005-1 compliant (PDF/A)" or font embedding is active.',
                inDesign: 'Ensure fonts permit embedding and export with "Subset fonts when percent of characters used is less than 100%".',
              },
            })
          );
        }

        if (badUnicode.length > 0 || replacementRuns.length > 0) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 100,
              pageNumber: page.pageNumber,
              elementPath: `/Page[${page.pageNumber}]/Resources/Font`,
              boundingBox: replacementRuns[0]?.bbox,
              evidence: [
                badUnicode.length > 0
                  ? `Missing ToUnicode/Encoding: ${badUnicode.map((f) => f.baseFont).join(', ')}`
                  : null,
                replacementRuns.length > 0
                  ? `${replacementRuns.length} text run(s) decoded with U+FFFD replacement glyph`
                  : null,
              ]
                .filter(Boolean)
                .join(' | '),
              whatsWrong: `Font character-to-Unicode mapping is incomplete on Page ${page.pageNumber}.`,
              userImpact:
                'Screen readers read gibberish, "square" glyphs, or skip words entirely when Unicode mapping fails.',
              howToFix: {
                acrobatPro:
                  'Re-export from source with Unicode OpenType/TrueType fonts, or apply ActualText on affected Span tags for custom icon glyphs.',
                word: 'Replace legacy Type 1 / symbol fonts (e.g. Wingdings without Unicode) with standard Unicode fonts.',
                inDesign: 'Use OpenType Unicode fonts and avoid custom-encoded legacy Type 1 or CID fonts without ToUnicode.',
              },
            })
          );
        }
      }

      if (findings.length === 0) {
        if (totalFonts === 0) {
          return [
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: 30,
              reviewReasonCode: 'PARSER_UNCERTAIN',
              toolSuggestedVerdict: 'Needs Human Review',
              elementPath: '/Resources/Font',
              evidence: 'No font resource dictionaries were extracted across pages.',
              whatsWrong: 'Parser found zero font dictionaries (document may be image-only, encrypted, or uses XObject/form fonts only).',
              whyUnsure: 'Without extracted font dictionaries, font embedding and ToUnicode CMaps could not be inspected.',
              reviewQuestion: 'Open File > Properties > Fonts in Adobe Acrobat and verify all fonts show "Embedded Subset" and valid Unicode text copy/paste.',
              reviewChecklist: [
                'Check File > Properties > Fonts in Acrobat Pro.',
                'Copy/paste sample text into a plain text editor to confirm no garbled characters.',
              ],
              userImpact: 'Unmapped or unembedded fonts break screen reader pronunciation.',
              howToFix: {
                acrobatPro: 'Inspect File > Properties > Fonts in Acrobat Pro to confirm all fonts are Embedded Subset.',
                word: 'Re-export from Word with live text and embedded fonts.',
                inDesign: 'Check Type > Find/Replace Font and File > Package before PDF export.',
              },
            }),
          ];
        }
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 95,
            elementPath: '/Resources/Font',
            evidence: `Checked ${totalFonts} font resource entries across ${context.pages.length} page(s); all embedded with Unicode/Encoding maps.`,
            whatsWrong: 'All detected fonts are embedded and mapped to Unicode.',
            userImpact: 'Text characters decode reliably to screen readers and braille displays.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'doc-tab-order',
    title: 'Page Tab Order Set to Structure (/Tabs /S)',
    category: 'Document',
    wcagSC: ['2.4.3'],
    wcagLevel: 'A',
    wcagPrinciple: 'Operable',
    wcagTechniques: ['PDF3'],
    matterhornCheckpoint: '17-001',
    pdfuaClause: '7.18',
    en301549Clause: '10.2.4.3',
    section508Ref: 'E205.4 / 2.4.3',
    severity: 'Serious',
    appliesTo: ['static', 'dynamic'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const annotatedPages = context.pages.filter((p) => p.annotationCount > 0);
      if (annotatedPages.length === 0) {
        return [
          createFinding(this, {
            status: 'Not Applicable',
            confidence: 100,
            elementPath: '/Pages',
            evidence: 'No link, widget, or interactive annotations detected on any page.',
            whatsWrong: 'Page /Tabs /S check applies only to pages containing annotations.',
            userImpact: 'No interactive tab stops exist on these pages.',
            howToFix: {
              acrobatPro: 'If links or form fields are added later, set Page Properties > Tab Order to "Use Document Structure".',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      const failingPages = annotatedPages.filter((p) => p.tabsEntry !== 'S');
      if (failingPages.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            elementPath: '/Pages/*/Tabs',
            evidence: `All ${annotatedPages.length} annotated page(s) have /Tabs /S.`,
            whatsWrong: 'All pages with links or form controls use Document Structure tab order.',
            userImpact: 'Keyboard Tab navigation follows the semantic structure tree rather than raw annotation order.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      return failingPages.map((p) =>
        createFinding(this, {
          status: 'Fail',
          confidence: 100,
          pageNumber: p.pageNumber,
          elementPath: `/Page[${p.pageNumber}]/Tabs`,
          evidence: `Page ${p.pageNumber} has ${p.annotationCount} annotation(s) and /Tabs = ${JSON.stringify(
            p.tabsEntry ?? 'missing'
          )} (expected "S").`,
          whatsWrong: `Page ${p.pageNumber} contains interactive annotations but /Tabs is not set to /S (Use Document Structure).`,
          userImpact:
            'Keyboard users tabbing through links or form fields may jump out of logical reading order.',
          howToFix: {
            acrobatPro:
              'Open Page Thumbnails > select affected pages > Page Properties > Tab Order > select "Use Document Structure".',
            word: 'Set Tab Order in Acrobat Pro after export (Word does not always emit /Tabs /S on all pages).',
            inDesign: 'In Interactive PDF export or Acrobat Page Properties, set Tab Order to "Use Document Structure".',
          },
        })
      );
    },
  },
];
