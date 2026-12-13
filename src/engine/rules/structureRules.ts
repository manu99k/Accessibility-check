import { getLanguagePack } from '../../standards/languagePacks';
import type {
  AuditContext,
  AuditFinding,
  AuditRule,
  BoundingBox,
  ExtractedStructNode,
} from '../../types/audit';
import { detectTextLanguage } from '../languageDetector';
import {
  createFinding,
  flattenStructNodes,
  mergeBoundingBoxes,
  STANDARD_PDF_STRUCTURE_ROLES,
} from './helpers';

const EN_PACK = getLanguagePack('en');
const FR_PACK = getLanguagePack('fr');
const ALL_GENERIC_LINK_PHRASES = new Set([
  ...EN_PACK.genericLinkPhrases,
  ...FR_PACK.genericLinkPhrases,
]);
const ALL_GENERIC_ALT_PHRASES = new Set([
  ...EN_PACK.genericAltPhrases,
  ...FR_PACK.genericAltPhrases,
]);

function collectNodeMcids(node: ExtractedStructNode): Set<string> {
  const set = new Set<string>(node.mcids);
  for (const child of node.children) {
    for (const id of collectNodeMcids(child)) {
      set.add(id);
    }
  }
  return set;
}

export const structureRules: AuditRule[] = [
  {
    id: 'struct-content-tagged',
    title: 'All Real Content Tagged or Marked as Artifact',
    category: 'Structure',
    wcagSC: ['1.3.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF1', 'PDF4'],
    matterhornCheckpoint: '01-001',
    pdfuaClause: '7.1',
    en301549Clause: '10.1.3.1',
    section508Ref: 'E205.4 / 1.3.1',
    severity: 'Critical',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      if (!context.profile.isTagged) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: 'Document is untagged; text/graphics lack structure tree MCIDs.',
            whatsWrong: 'Cannot map page content into structure tags because the document has no active structure tree.',
            userImpact: 'All content is untagged; screen readers must guess reading order and element boundaries.',
            howToFix: {
              acrobatPro: 'Tag the document via Accessibility > Autotag Document, then mark running headers/footers as Artifacts.',
              word: 'Re-export with "Document structure tags for accessibility" enabled.',
              inDesign: 'Enable "Create Tagged PDF" on export and mark decorative frames as Artifact in Object Export Options.',
            },
          }),
        ];
      }

      const findings: AuditFinding[] = [];
      for (const page of context.pages) {
        if (page.untaggedTextChars > 0) {
          const untaggedRuns = page.textRuns.filter((r) => !r.mcid && !r.inArtifact && r.str.trim().length > 0);
          const sample = untaggedRuns
            .slice(0, 4)
            .map((r) => r.str.trim())
            .join(' | ');
          const bbox = mergeBoundingBoxes(untaggedRuns.slice(0, 12).map((r) => r.bbox));
          const pct =
            page.totalTextChars > 0
              ? Math.round((page.untaggedTextChars / page.totalTextChars) * 100)
              : 100;

          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 98,
              pageNumber: page.pageNumber,
              elementPath: `/Page[${page.pageNumber}]/Content`,
              boundingBox: bbox,
              evidence: `Untagged text chars: ${page.untaggedTextChars}/${page.totalTextChars} (${pct}%). Sample: "${sample.slice(
                0,
                160
              )}"`,
              whatsWrong: `Page ${page.pageNumber} contains ${page.untaggedTextChars} character(s) neither mapped to a structure tag (MCID) nor marked as Artifact.`,
              userImpact: 'Screen readers skip untagged content entirely or announce it out of context.',
              howToFix: {
                acrobatPro:
                  'Open Reading Order / Content panel, select untagged items, and either tag them (e.g. Text/P, Heading) or right-click > Create Artifact.',
                word: 'Avoid floating text boxes or headers/footers converted to raw shapes; use native Word headers/footers and inline content.',
                inDesign: 'Assign export tags or anchor frames in the story; mark decorative items as Artifact.',
              },
            })
          );
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 96,
            elementPath: '/StructTreeRoot',
            evidence: `Checked ${context.pages.length} page(s); 0 untagged text runs outside structure MCIDs or Artifact containers.`,
            whatsWrong: 'All extracted text content is either tagged with an MCID or marked as an Artifact.',
            userImpact: 'Screen readers encounter every piece of real content in the tag tree.',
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
    id: 'struct-headings',
    title: 'Heading Hierarchy (H1 Present, No Skipped Levels, No Mixing H & H1-H6)',
    category: 'Structure',
    wcagSC: ['1.3.1', '2.4.6'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF9'],
    matterhornCheckpoint: '14-001',
    pdfuaClause: '7.4',
    en301549Clause: '10.1.3.1 / 10.2.4.6',
    section508Ref: 'E205.4 / 1.3.1, 2.4.6',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      if (!context.profile.isTagged) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: 'Document is untagged; heading hierarchy does not exist.',
            whatsWrong: 'No heading tags (H1-H6) exist because the PDF is untagged.',
            userImpact: 'Screen reader users cannot navigate by headings (H key) or grasp document outline.',
            howToFix: {
              acrobatPro: 'Tag the PDF and assign H1, H2, H3 tags in strict sequential order.',
              word: 'Use Heading 1, Heading 2, Heading 3 built-in styles instead of bold/large Normal text.',
              inDesign: 'Map Paragraph Styles to H1, H2, H3 in Edit All Export Tags.',
            },
          }),
        ];
      }

      const headings: Array<{
        role: string;
        level: number | null;
        pageNumber: number;
        path: string;
        bbox?: BoundingBox;
        text: string;
      }> = [];
      for (const page of context.pages) {
        const nodes = flattenStructNodes(page.structTreeRoot);
        for (const n of nodes) {
          const isGenericH = n.role === 'H';
          const match = /^H([1-6])$/.exec(n.role);
          if (!isGenericH && !match) continue;

          const mcids = collectNodeMcids(n);
          const matchingRuns = page.textRuns.filter((r) => r.mcid && mcids.has(r.mcid));
          const bbox = mergeBoundingBoxes(matchingRuns.map((r) => r.bbox));
          const text = matchingRuns
            .map((r) => r.str.trim())
            .filter(Boolean)
            .join(' ')
            .slice(0, 80);

          headings.push({
            role: n.role,
            level: match ? Number(match[1]) : null,
            pageNumber: n.pageNumber ?? page.pageNumber,
            path: n.path,
            bbox,
            text,
          });
        }
      }

      if (headings.length === 0) {
        if (context.profile.pageCount > 1) {
          return [
            createFinding(this, {
              status: 'Fail',
              confidence: 95,
              elementPath: '/StructTreeRoot',
              evidence: `0 heading tags (H or H1-H6) found across ${context.pages.length} page(s).`,
              whatsWrong: 'Multi-page tagged document contains no heading tags.',
              userImpact: 'Screen reader users cannot jump between sections via heading shortcuts.',
              howToFix: {
                acrobatPro: 'Use Reading Order or Tags panel to convert section titles from P to H1/H2/H3.',
                word: 'Apply Heading 1/2/3 styles in Word before exporting.',
                inDesign: 'Map heading paragraph styles to H1-H6 PDF tags.',
              },
            }),
          ];
        }
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 55,
            reviewReasonCode: 'SUBJECTIVE',
            toolSuggestedVerdict: 'Needs Human Review',
            pageNumber: 1,
            elementPath: '/StructTreeRoot',
            evidence: '0 heading tags (H or H1-H6) found on this single-page document.',
            whatsWrong: 'No heading tags exist on Page 1; verify whether visual titles/section headers were tagged as <P>.',
            whyUnsure: 'A single-page memo or form may have visual section headers styled as bold text inside <P> tags.',
            reviewQuestion: 'Does Page 1 have visual headings or section titles that should be tagged as <H1>/<H2>?',
            reviewChecklist: [
              'Compare large/bold visual titles on Page 1 against the tag tree.',
              'If any visual title acts as a section heading, mark Confirmed Fail.',
            ],
            userImpact: 'Screen reader users cannot use heading navigation to locate page titles.',
            howToFix: {
              acrobatPro: 'Convert visual headings from <P> to <H1>/<H2> in the Tags panel.',
              word: 'Use Heading 1/2 styles rather than bold Normal text.',
              inDesign: 'Map title paragraph styles to H1/H2.',
            },
          }),
        ];
      }

      const findings: AuditFinding[] = [];
      const hasGenericH = headings.some((h) => h.role === 'H');
      const hasNumberedH = headings.some((h) => h.level !== null);

      if (hasGenericH && hasNumberedH) {
        findings.push(
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            pageNumber: headings.find((h) => h.role === 'H')?.pageNumber,
            elementPath: headings.find((h) => h.role === 'H')?.path,
            evidence: `Mixed heading tags: found both <H> and numbered <H1..H6>. Sequence: ${headings
              .slice(0, 12)
              .map((h) => h.role)
              .join(' -> ')}`,
            whatsWrong: 'Structure tree mixes unnumbered <H> tags with numbered <H1>-<H6> tags (PDF/UA-1 prohibition).',
            userImpact: 'Assistive technology receives inconsistent heading levels and outline nesting breaks.',
            howToFix: {
              acrobatPro: 'Convert all <H> tags (or RoleMap entries) to explicit <H1>-<H6> tags.',
              word: 'Avoid custom unnumbered heading tag mappings; use Heading 1-6.',
              inDesign: 'Map all heading paragraph styles explicitly to H1-H6 rather than generic H.',
            },
          })
        );
      }

      const numbered = headings.filter((h) => h.level !== null) as Array<{
        role: string;
        level: number;
        pageNumber: number;
        path: string;
        bbox?: BoundingBox;
        text: string;
      }>;

      if (numbered.length > 0) {
        if (!numbered.some((h) => h.level === 1)) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 100,
              pageNumber: numbered[0].pageNumber,
              elementPath: numbered[0].path,
              evidence: `First heading is <${numbered[0].role}>; no <H1> exists in document.`,
              whatsWrong: 'Document uses numbered headings but lacks a top-level <H1> heading.',
              userImpact: 'Screen reader users lack a primary document heading anchor.',
              howToFix: {
                acrobatPro: 'Change the main document title tag from <H2>/<P> to <H1>.',
                word: 'Ensure the document begins with a Heading 1 (or Title mapped to H1).',
                inDesign: 'Map the primary document title style to H1.',
              },
            })
          );
        }

        let prevLevel = 0;
        for (const h of numbered) {
          if (prevLevel > 0 && h.level > prevLevel + 1) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 100,
                pageNumber: h.pageNumber,
                elementPath: h.path,
                boundingBox: h.bbox,
                evidence: `Skipped heading level: <H${prevLevel}> followed by <${h.role}> at ${h.path}`,
                whatsWrong: `Heading level jumps from <H${prevLevel}> to <${h.role}>, skipping <H${prevLevel + 1}>.`,
                userImpact: 'Screen reader users navigating by heading outline perceive missing intermediate sections.',
                howToFix: {
                  acrobatPro: `Rename tag <${h.role}> to <H${prevLevel + 1}> in the Tags panel, or insert missing intermediate headings.`,
                  word: `Adjust heading style to Heading ${prevLevel + 1} so levels do not skip.`,
                  inDesign: `Remap paragraph style export tag to H${prevLevel + 1}.`,
                },
              })
            );
          }
          prevLevel = h.level;
        }

        // Check for same-line heading conflicts (e.g. an H1 sharing the same visual line with another heading/H1 instead of separate H1 + H2 lines)
        const pagesWithHeadings = Array.from(new Set(numbered.map((h) => h.pageNumber)));
        for (const pg of pagesWithHeadings) {
          const pgHeadings = numbered.filter((h) => h.pageNumber === pg);
          let flaggedSameLineOnPage = false;

          for (let i = 0; i < pgHeadings.length; i++) {
            for (let j = i + 1; j < pgHeadings.length; j++) {
              const a = pgHeadings[i];
              const b = pgHeadings[j];
              if (!a.bbox || !b.bbox) continue;
              const aCenterY = a.bbox.yPct + a.bbox.hPct / 2;
              const bCenterY = b.bbox.yPct + b.bbox.hPct / 2;
              const onSameLine = Math.abs(aCenterY - bCenterY) <= 1.8;

              if (onSameLine && (a.level === 1 || b.level === 1)) {
                flaggedSameLineOnPage = true;
                findings.push(
                  createFinding(
                    {
                      ...this,
                      id: 'struct-headings-same-line',
                      title: 'Same-Line H1 / Sub-Heading Hierarchy',
                    },
                    {
                      status: 'Fail',
                      confidence: 96,
                      pageNumber: pg,
                      elementPath: `${a.path} + ${b.path}`,
                      boundingBox: mergeBoundingBoxes([a.bbox, b.bbox]),
                      evidence: `Page ${pg} same visual line: <${a.role}> ("${a.text || 'Heading'}") and <${b.role}> ("${b.text || 'Heading'}") share y=${aCenterY.toFixed(1)}%.`,
                      whatsWrong: `Page ${pg} places <${a.role}> ("${a.text || 'Heading'}") and <${b.role}> ("${b.text || 'Heading'}") on the same horizontal line. An H1 paragraph/header should use H2 for a secondary heading and keep each heading on its own separate line.`,
                      userImpact:
                        'Screen readers rely on distinct heading levels on separate lines so users hear one clear main heading (H1) followed by sub-headings (H2) rather than conflicting same-line headers.',
                      howToFix: {
                        acrobatPro:
                          'In the Tags panel, separate the two headings onto distinct block lines, keep the primary document heading as <H1>, and change the secondary heading to <H2>.',
                        word: 'Place the document title (Heading 1) and section sub-heading (Heading 2) on separate paragraphs instead of a single line or table row.',
                        inDesign: 'Separate Heading 1 and Heading 2 into distinct frames/paragraphs mapped to H1 and H2.',
                      },
                    }
                  )
                );
              }
            }
          }

          const h1sOnPage = pgHeadings.filter((h) => h.level === 1);
          if (!flaggedSameLineOnPage && h1sOnPage.length > 1) {
            findings.push(
              createFinding(
                {
                  ...this,
                  id: 'struct-headings-multiple-h1',
                  title: 'Multiple H1 Headings on Same Page (Prefer H2 for Sub-Headings)',
                },
                {
                  status: 'Needs Human Review',
                  confidence: 72,
                  reviewReasonCode: 'SUBJECTIVE',
                  toolSuggestedVerdict: 'Fail',
                  severity: 'Moderate',
                  pageNumber: pg,
                  elementPath: h1sOnPage[1].path,
                  boundingBox: h1sOnPage[1].bbox,
                  evidence: `${h1sOnPage.length} <H1> tags found on Page ${pg}: ${h1sOnPage
                    .map((h) => `"${h.text || h.path}"`)
                    .join(', ')}`,
                  whatsWrong: `Page ${pg} contains ${h1sOnPage.length} <H1> headings; secondary headings under the main title should typically be <H2>.`,
                  whyUnsure: 'Multi-section documents occasionally restart at H1 per section, though best practice uses a single H1 title and H2 sub-headings.',
                  reviewQuestion: `On Page ${pg}, should secondary <H1> heading(s) be downgraded to <H2>?`,
                  reviewChecklist: [
                    'Confirm there is one primary <H1> page/document title and secondary headers use <H2>.',
                  ],
                  userImpact: 'Having multiple H1s on one page flattens document hierarchy for screen reader heading navigation.',
                  howToFix: {
                    acrobatPro: 'In the Tags panel, change secondary <H1> tags to <H2>.',
                    word: 'Use Heading 1 once for the title and Heading 2 for major sections.',
                    inDesign: 'Map secondary section styles to H2.',
                  },
                }
              )
            );
          }
        }
      }

      if (findings.length === 0) {
        // Automated hierarchy passed, plus check for bold/large <P> tags functioning as visual headings
        findings.push(
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: `${headings.length} heading(s) inspected (${headings
              .slice(0, 10)
              .map((h) => h.role)
              .join(', ')}${headings.length > 10 ? ', ...' : ''}). H1 present with no skipped levels.`,
            whatsWrong: 'Heading tag hierarchy has H1 present, no skipped levels, and no H/H1-H6 mixing.',
            userImpact: 'Screen reader users can reliably scan and jump through the document outline.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          })
        );

        // Scan <P> nodes for short bold or oversized lines that visually act as section headings
        const allBodyHeights: number[] = [];
        for (const page of context.pages) {
          for (const run of page.textRuns) {
            if (!run.inArtifact && run.str.trim().length > 15) {
              allBodyHeights.push(run.bbox.hPct);
            }
          }
        }
        allBodyHeights.sort((a, b) => a - b);
        const medianBodyH = allBodyHeights.length > 0 ? allBodyHeights[Math.floor(allBodyHeights.length / 2)] : 1.5;

        const visualHeadingSuspects: Array<{
          pageNumber: number;
          path: string;
          text: string;
          bbox?: BoundingBox;
          reason: string;
        }> = [];

        for (const page of context.pages) {
          for (const pNode of flattenStructNodes(page.structTreeRoot).filter((n) => n.role === 'P')) {
            const pMcids = collectNodeMcids(pNode);
            const runs = page.textRuns.filter((r) => r.mcid && pMcids.has(r.mcid) && r.str.trim().length > 0);
            if (runs.length === 0) continue;
            const pText = runs.map((r) => r.str.trim()).join(' ').trim();
            if (pText.length < 4 || pText.length > 75 || /[.!?]$/.test(pText)) continue;
            const allBold = runs.every((r) => Boolean(r.isBold));
            const maxH = Math.max(...runs.map((r) => r.bbox.hPct));
            if (maxH >= medianBodyH * 1.28 || (allBold && pText.length <= 55)) {
              visualHeadingSuspects.push({
                pageNumber: page.pageNumber,
                path: pNode.path,
                text: pText,
                bbox: mergeBoundingBoxes(runs.map((r) => r.bbox)),
                reason: maxH >= medianBodyH * 1.28 ? 'larger font than body text' : 'all-bold short line',
              });
            }
          }
        }

        if (visualHeadingSuspects.length > 0) {
          const first = visualHeadingSuspects[0];
          findings.push(
            createFinding(
              {
                ...this,
                id: 'struct-headings-subjective',
                title: 'Potential Visual Headings Tagged as Paragraphs (<P>)',
                wcagSC: ['2.4.6', '1.3.1'],
              },
              {
                status: 'Needs Human Review',
                confidence: 74,
                reviewReasonCode: 'CONFLICTING_SIGNALS',
                toolSuggestedVerdict: 'Fail',
                pageNumber: first.pageNumber,
                elementPath: first.path,
                boundingBox: first.bbox,
                evidence: `Found ${visualHeadingSuspects.length} short bold/large <P> paragraph(s) that may be visual section headings: ${visualHeadingSuspects
                  .slice(0, 3)
                  .map((s) => `P${s.pageNumber} "${s.text}" (${s.reason})`)
                  .join('; ')}`,
                whatsWrong: `Text "${first.text}" is styled like a heading (${first.reason}) but tagged as a plain paragraph <P> instead of <H1>–<H6>.`,
                whyUnsure: 'Bold or enlarged <P> elements are sometimes emphasis callouts or form section captions rather than structural headings.',
                reviewQuestion: `Should "${first.text}" (and ${Math.max(0, visualHeadingSuspects.length - 1)} similar bold/large <P> line(s)) be retagged as an <H2>–<H6> heading?`,
                reviewChecklist: [
                  'If the bold/large line introduces a new section, retag it from <P> to the proper <H2>–<H6> level.',
                  'Confirm every heading accurately describes the content below it.',
                ],
                userImpact: 'Screen reader users navigating by headings skip over visual headings that are tagged as paragraphs.',
                howToFix: {
                  acrobatPro: 'In the Tags panel or Reading Order tool, change the <P> tag to <H2>/<H3> in sequential order.',
                  word: 'Apply Word Heading 2/3 styles instead of bold formatting on Normal text.',
                  inDesign: 'Map section title styles to H2–H6 in Edit All Export Tags.',
                },
              }
            )
          );
        } else {
          findings.push(
            createFinding(
              {
                ...this,
                id: 'struct-headings-subjective',
                title: 'Heading Text Descriptiveness & Visual Headings Check (2.4.6)',
                wcagSC: ['2.4.6', '1.3.1'],
              },
              {
                status: 'Needs Human Review',
                confidence: 65,
                reviewReasonCode: 'SUBJECTIVE',
                toolSuggestedVerdict: 'Pass',
                elementPath: '/StructTreeRoot',
                evidence: `Verified ${headings.length} structural heading tag(s) for navigation; verify heading wording clarity.`,
                whatsWrong: 'Confirm all visual headings use H1–H6 tags and clearly describe the section below them.',
                whyUnsure: 'Automated tag inspection cannot judge whether heading wording clearly summarizes its section.',
                reviewQuestion: 'Do all visually prominent section headings use H1–H6 tags and clearly describe their following content?',
                reviewChecklist: [
                  'Confirm every visually styled heading in the PDF has an H1–H6 tag (not <P>).',
                  'Confirm heading labels concisely describe the topic of each section.',
                ],
                userImpact: 'Unmarked visual headings or vague headings hinder screen reader skimming for navigation.',
                howToFix: {
                  acrobatPro: 'Retag any bold <P> visual headings to the appropriate <H1>–<H6> level.',
                  word: 'Apply native Heading styles consistently.',
                  inDesign: 'Map all visual heading styles to H1–H6 export tags.',
                },
              }
            )
          );
        }
      }

      return findings;
    },
  },
  {
    id: 'struct-rolemap-nesting',
    title: 'Valid RoleMap, Tag Nesting, and No Empty Structure Tags',
    category: 'Structure',
    wcagSC: ['4.1.1', '4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Robust',
    wcagTechniques: ['PDF1'],
    matterhornCheckpoint: '09-001',
    pdfuaClause: '7.1 / 7.2',
    en301549Clause: '10.4.1.1 / 10.4.1.2',
    section508Ref: 'E205.4 / 4.1.1, 4.1.2',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      if (!context.profile.isTagged) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: 'No StructTreeRoot present; RoleMap and tag nesting cannot pass.',
            whatsWrong: 'Document is untagged.',
            userImpact: 'Assistive technology receives no structural semantics.',
            howToFix: {
              acrobatPro: 'Create a valid structure tree and verify all custom tags are RoleMapped to standard PDF 1.7 tags.',
              word: 'Export with accessibility tags enabled.',
              inDesign: 'Export with Create Tagged PDF enabled and map custom paragraph styles.',
            },
          }),
        ];
      }

      const findings: AuditFinding[] = [];
      const { roleMap, hasCircularRoleMap, invalidRoleMapTargets } = context.catalogInspect;

      if (hasCircularRoleMap) {
        findings.push(
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot/RoleMap',
            evidence: `Circular mapping detected in /RoleMap: ${JSON.stringify(roleMap).slice(0, 220)}`,
            whatsWrong: '/StructTreeRoot /RoleMap contains a circular reference loop.',
            userImpact: 'Screen readers or PDF parsers can loop or drop semantic role resolution.',
            howToFix: {
              acrobatPro: 'Open Tags panel options > Edit Role Map and remove circular custom role mappings.',
              word: 'Inspect custom styles and re-export.',
              inDesign: 'In Edit All Export Tags, map custom styles directly to standard PDF tags (P, H1-H6, Span).',
            },
          })
        );
      }

      if (invalidRoleMapTargets.length > 0) {
        findings.push(
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot/RoleMap',
            evidence: `Non-standard RoleMap targets: ${invalidRoleMapTargets
              .slice(0, 6)
              .map((t) => `${t.customRole} -> ${t.mappedRole}`)
              .join(', ')}`,
            whatsWrong: 'Custom tags in /RoleMap do not resolve to standard PDF 1.7 structure types.',
            userImpact: 'Assistive technology ignores unrecognized structure roles and treats them as generic text.',
            howToFix: {
              acrobatPro: 'Open Tags > Edit Role Map and remap custom tag names to standard PDF types (P, H1-H6, L, Table, Span).',
              word: 'Use built-in styles or verify export tag mappings.',
              inDesign: 'Map every custom style in Edit All Export Tags to standard PDF tags.',
            },
          })
        );
      }

      const emptyNodes: ExtractedStructNode[] = [];
      const nestingErrors: Array<{ page: number; path: string; detail: string }> = [];

      for (const page of context.pages) {
        const nodes = flattenStructNodes(page.structTreeRoot);
        for (const node of nodes) {
          if (node.role === 'Root' || node.role === 'Document') continue;

          if (!STANDARD_PDF_STRUCTURE_ROLES.has(node.role)) {
            nestingErrors.push({
              page: page.pageNumber,
              path: node.path,
              detail: `Unmapped non-standard tag role <${node.role}>`,
            });
          }

          if (
            node.childrenCount === 0 &&
            node.mcids.length === 0 &&
            node.objrIds.length === 0 &&
            !node.alt &&
            !node.actualText
          ) {
            emptyNodes.push(node);
          }

          if (node.role === 'L') {
            for (const c of node.children) {
              if (!['LI', 'Caption', 'L'].includes(c.role)) {
                nestingErrors.push({
                  page: page.pageNumber,
                  path: c.path,
                  detail: `<${c.role}> nested directly inside <L> (expected <LI> or <Caption>)`,
                });
              }
            }
          }
          if (node.role === 'Table') {
            for (const c of node.children) {
              if (!['TR', 'THead', 'TBody', 'TFoot', 'Caption'].includes(c.role)) {
                nestingErrors.push({
                  page: page.pageNumber,
                  path: c.path,
                  detail: `<${c.role}> nested directly inside <Table> (expected <TR>, <THead>, <TBody>, <TFoot>, or <Caption>)`,
                });
              }
            }
          }
          if (node.role === 'TR') {
            for (const c of node.children) {
              if (!['TH', 'TD'].includes(c.role)) {
                nestingErrors.push({
                  page: page.pageNumber,
                  path: c.path,
                  detail: `<${c.role}> nested directly inside <TR> (expected <TH> or <TD>)`,
                });
              }
            }
          }
        }
      }

      if (nestingErrors.length > 0) {
        const first = nestingErrors[0];
        findings.push(
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            pageNumber: first.page,
            elementPath: first.path,
            evidence: `${nestingErrors.length} nesting/role violation(s). Sample: ${nestingErrors
              .slice(0, 4)
              .map((e) => `P${e.page}: ${e.detail}`)
              .join('; ')}`,
            whatsWrong: 'Structure tree contains invalid parent-child tag nesting or unmapped custom roles.',
            userImpact: 'Screen readers fail to announce lists or tables properly when hierarchy rules are broken.',
            howToFix: {
              acrobatPro: 'In the Tags panel, drag child tags into valid parents (e.g. L > LI > Lbl/LBody, Table > TR > TH/TD).',
              word: 'Use native Word Lists and Tables rather than manual tabs/indents.',
              inDesign: 'Use native InDesign Table and List features rather than nested text frames.',
            },
          })
        );
      }

      if (emptyNodes.length > 0) {
        findings.push(
          createFinding(
            { ...this, matterhornCheckpoint: '09-004', severity: 'Minor' },
            {
              status: 'Fail',
              confidence: 100,
              pageNumber: emptyNodes[0].pageNumber,
              elementPath: emptyNodes[0].path,
              evidence: `${emptyNodes.length} empty structure node(s) detected: ${emptyNodes
                .slice(0, 5)
                .map((n) => `<${n.role}> at ${n.path}`)
                .join(', ')}`,
              whatsWrong: 'Structure tree contains empty tags with no content, object references, or text equivalents.',
              userImpact: 'Screen readers may pause or announce empty elements during linear navigation.',
              howToFix: {
                acrobatPro: 'In the Tags panel options menu, run "Delete Empty Tags" or remove empty tags manually.',
                word: 'Remove trailing empty paragraphs/carriage returns before exporting.',
                inDesign: 'Clean up blank frames and empty paragraph returns before export.',
              },
            }
          )
        );
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: `RoleMap entries=${Object.keys(roleMap).length}, 0 circular/invalid mappings, 0 nesting errors, 0 empty tags.`,
            whatsWrong: 'RoleMap, tag nesting, and structure tree cleanliness passed validation.',
            userImpact: 'Screen readers receive clean, spec-compliant structural relationships.',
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
    id: 'struct-lists-tables',
    title: 'Lists (L/LI/Lbl/LBody) and Tables (TR/TH/TD, Scope/IDs, Regular Grid)',
    category: 'Structure',
    wcagSC: ['1.3.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF6', 'PDF20', 'PDF21'],
    matterhornCheckpoint: '15-001',
    pdfuaClause: '7.5 / 7.6',
    en301549Clause: '10.1.3.1',
    section508Ref: 'E205.4 / 1.3.1',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      if (!context.profile.isTagged) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: 'Document is untagged; lists and data tables have no structural markup.',
            whatsWrong: 'Untagged PDF cannot represent list items or table row/column header associations.',
            userImpact: 'Screen reader users hear linear text fragments without row/column headers or list item counts.',
            howToFix: {
              acrobatPro: 'Tag tables with Table/TR/TH/TD and lists with L/LI/Lbl/LBody.',
              word: 'Use native Word Bullet/Numbered Lists and Insert > Table with Header Row checked.',
              inDesign: 'Use InDesign Bullets & Numbering and Table > Convert Rows to Header.',
            },
          }),
        ];
      }

      const findings: AuditFinding[] = [];
      let listCount = 0;
      let tableCount = 0;
      let listFailCount = 0;
      let tableFailCount = 0;

      for (const page of context.pages) {
        const nodes = flattenStructNodes(page.structTreeRoot);

        for (const lNode of nodes.filter((n) => n.role === 'L')) {
          listCount += 1;
          const lis = lNode.children.filter((c) => c.role === 'LI');
          if (lis.length === 0) {
            listFailCount += 1;
            findings.push(
              createFinding(
                { ...this, matterhornCheckpoint: '16-001', pdfuaClause: '7.6' },
                {
                  status: 'Fail',
                  confidence: 100,
                  pageNumber: page.pageNumber,
                  elementPath: lNode.path,
                  evidence: `<L> at ${lNode.path} has 0 <LI> children (children: ${lNode.children
                    .map((c) => c.role)
                    .join(', ')})`,
                  whatsWrong: 'List element <L> does not contain <LI> list items.',
                  userImpact: 'Screen readers cannot count or navigate list items.',
                  howToFix: {
                    acrobatPro: 'Wrap each list item in an <LI> tag with <Lbl> (bullet/number) and <LBody> (content).',
                    word: 'Format list using Word native Bullets or Numbering.',
                    inDesign: 'Convert manual bullets into InDesign Bulleted/Numbered Lists.',
                  },
                }
              )
            );
          } else {
            const badLis = lis.filter(
              (li) => !li.children.some((c) => c.role === 'LBody') && li.mcids.length === 0
            );
            if (badLis.length > 0) {
              listFailCount += 1;
              findings.push(
                createFinding(
                  { ...this, matterhornCheckpoint: '16-001', pdfuaClause: '7.6', severity: 'Moderate' },
                  {
                    status: 'Fail',
                    confidence: 100,
                    pageNumber: page.pageNumber,
                    elementPath: badLis[0].path,
                    evidence: `${badLis.length} <LI> element(s) missing <LBody> child in ${lNode.path}`,
                    whatsWrong: 'List item <LI> is missing <LBody> structural separation from list label <Lbl>.',
                    userImpact: 'Screen readers may merge bullet symbols with item text awkwardly.',
                    howToFix: {
                      acrobatPro: 'Nest bullet/number inside <Lbl> and item text inside <LBody> under each <LI>.',
                      word: 'Use native Word list formatting.',
                      inDesign: 'Use native InDesign list formatting.',
                    },
                  }
                )
              );
            }
          }
        }

        for (const tNode of nodes.filter((n) => n.role === 'Table')) {
          tableCount += 1;
          const rows: ExtractedStructNode[] = [];
          for (const child of tNode.children) {
            if (child.role === 'TR') rows.push(child);
            else if (['THead', 'TBody', 'TFoot'].includes(child.role)) {
              rows.push(...child.children.filter((gc) => gc.role === 'TR'));
            }
          }

          if (rows.length === 0) {
            tableFailCount += 1;
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 100,
                pageNumber: page.pageNumber,
                elementPath: tNode.path,
                evidence: `<Table> at ${tNode.path} has 0 <TR> rows.`,
                whatsWrong: 'Table structure lacks <TR> row elements.',
                userImpact: 'Screen reader table navigation commands fail.',
                howToFix: {
                  acrobatPro: 'Open Table Editor and organize cells into <TR> rows containing <TH> and <TD>.',
                  word: 'Use native Word tables.',
                  inDesign: 'Use native InDesign tables.',
                },
              })
            );
            continue;
          }

          const allCells = rows.flatMap((r) => r.children.filter((c) => c.role === 'TH' || c.role === 'TD'));
          const thCells = allCells.filter((c) => c.role === 'TH');
          const tdCells = allCells.filter((c) => c.role === 'TD');
          const tableSubtreeNodes = flattenStructNodes(tNode);
          const containsFigure = tableSubtreeNodes.some((n) => n.role === 'Figure');

          if (thCells.length === 0) {
            tableFailCount += 1;
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 100,
                pageNumber: page.pageNumber,
                elementPath: tNode.path,
                evidence: `<Table> (${rows.length} rows, ${tdCells.length} <TD> cells${
                  containsFigure ? ', contains <Figure>' : ''
                }) has 0 <TH> header cells.`,
                whatsWrong: containsFigure
                  ? 'Table appears to be a layout table wrapping a <Figure>/logo rather than tabular data (0 <TH> header cells).'
                  : 'Data table has no <TH> header cells defined.',
                userImpact: containsFigure
                  ? 'Screen readers announce decorative layout tables as rows and columns around the logo instead of reading the logo and text on separate lines.'
                  : 'Screen reader users cannot tell which column or row header applies to any data cell.',
                howToFix: {
                  acrobatPro: containsFigure
                    ? 'Move the <Figure> and text out of <Table>/<TR>/<TD> onto separate standalone lines in the Tags panel, and remove the layout <Table>.'
                    : 'Open Reading Order > Table Editor, select header cells, right-click > Table Cell Properties > Type: Header Cell, and set Scope.',
                  word: containsFigure
                    ? 'Remove the header layout table and place the logo and heading text on separate paragraph lines.'
                    : 'In Word Table Design / Table Properties > Row, check "Repeat as header row at the top of each page".',
                  inDesign: containsFigure
                    ? 'Place the logo frame outside table cells so it exports as a standalone <Figure>.'
                    : 'Select top row(s) > Table > Convert Rows > To Header.',
                },
              })
            );
          } else {
            const thMissingScope = thCells.filter((th) => !th.scope && !th.structId);
            if (thMissingScope.length > 0) {
              tableFailCount += 1;
              findings.push(
                createFinding(this, {
                  status: 'Fail',
                  confidence: 100,
                  pageNumber: page.pageNumber,
                  elementPath: thMissingScope[0].path,
                  evidence: `${thMissingScope.length}/${thCells.length} <TH> cell(s) lack both Scope (Row/Column/Both) and ID/Headers linkage.`,
                  whatsWrong: 'Table header cells (<TH>) do not specify Scope or ID/Headers attributes.',
                  userImpact: 'Screen readers may fail to associate multi-axis or column headers with data cells.',
                  howToFix: {
                    acrobatPro: 'In Table Editor > Table Cell Properties on each <TH>, set Scope to Column, Row, or Both (or assign IDs and Headers).',
                    word: 'Word sets basic column scope when Header Row is enabled; set Row header scope in Acrobat Table Editor.',
                    inDesign: 'Set header rows in InDesign and assign Scope in Acrobat Table Editor.',
                  },
                })
              );
            }
          }

          const rowWidths = rows.map((r) =>
            r.children
              .filter((c) => c.role === 'TH' || c.role === 'TD')
              .reduce((sum, c) => sum + (c.colSpan ?? 1), 0)
          );
          const hasRowSpans = allCells.some((c) => (c.rowSpan ?? 1) > 1);
          const uniqueWidths = new Set(rowWidths);
          if (uniqueWidths.size > 1 && !hasRowSpans) {
            tableFailCount += 1;
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 96,
                pageNumber: page.pageNumber,
                elementPath: tNode.path,
                evidence: `Irregular table row cell counts (sum of ColSpans per row): [${rowWidths.join(', ')}]`,
                whatsWrong: 'Table rows have inconsistent column counts without matching RowSpan/ColSpan attributes.',
                userImpact: 'Screen reader cell coordinate announcements shift to the wrong column.',
                howToFix: {
                  acrobatPro: 'Open Table Editor and set accurate ColSpan/RowSpan attributes or add missing cells.',
                  word: 'Avoid complex merged cells or verify Span attributes in Acrobat Table Editor.',
                  inDesign: 'Ensure merged cells preserve valid RowSpan/ColSpan in PDF export.',
                },
              })
            );
          }
        }
      }

      if (listCount === 0 && tableCount === 0) {
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 60,
            reviewReasonCode: 'SUBJECTIVE',
            toolSuggestedVerdict: 'Not Applicable',
            elementPath: '/StructTreeRoot',
            evidence: '0 <L> lists and 0 <Table> elements found in structure tree.',
            whatsWrong: 'No tagged lists or tables exist in the structure tree.',
            whyUnsure: 'Parser cannot detect visually formatted bullet lists or grid tables that were authored as plain paragraphs (<P>).',
            reviewQuestion: 'Confirm no visual bullet lists or tabular data grids in the document are tagged as plain <P> paragraphs.',
            reviewChecklist: [
              'Scan pages for visual bullet/numbered lists; confirm none are tagged as plain <P>.',
              'Scan pages for tabular columns; confirm none are simulated with spaces/tabs inside <P>.',
              'If no visual lists or tables exist, mark Not Applicable (or Confirmed Pass).',
            ],
            userImpact: 'Visual lists/tables tagged as plain paragraphs lose structural navigation.',
            howToFix: {
              acrobatPro: 'Convert any visual lists to <L>/<LI> and visual tables to <Table>/<TR>/<TH>/<TD>.',
              word: 'Use native Lists and Tables in Word.',
              inDesign: 'Use native Lists and Tables in InDesign.',
            },
          }),
        ];
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 98,
            elementPath: '/StructTreeRoot',
            evidence: `Validated ${listCount} <L> list(s) and ${tableCount} <Table> element(s); headers, scope, and grid regularity passed.`,
            whatsWrong: 'Tagged lists and tables conform to structural requirements.',
            userImpact: 'Screen reader users can navigate lists and hear accurate table header associations.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      if (listCount > 0 && listFailCount === 0) {
        findings.push(
          createFinding(
            { ...this, matterhornCheckpoint: '16-001', pdfuaClause: '7.6' },
            {
              status: 'Pass',
              confidence: 98,
              elementPath: '/StructTreeRoot//L',
              evidence: `Validated ${listCount} <L> list(s); all list items use valid <LI>/<LBody> structure.`,
              whatsWrong: 'Tagged lists conform to <L>/<LI>/<LBody> structural requirements.',
              userImpact: 'Screen readers can announce list boundaries and navigate item by item.',
              howToFix: {
                acrobatPro: 'No action required.',
                word: 'No action required.',
                inDesign: 'No action required.',
              },
            }
          )
        );
      }

      if (tableCount > 0 && tableFailCount === 0) {
        findings.push(
          createFinding(this, {
            status: 'Pass',
            confidence: 98,
            elementPath: '/StructTreeRoot//Table',
            evidence: `Validated ${tableCount} <Table> element(s); headers, scope, and grid regularity passed.`,
            whatsWrong: 'Tagged tables conform to structural header and grid requirements.',
            userImpact: 'Screen reader users hear accurate column and row headers.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          })
        );
      }

      return findings;
    },
  },
  {
    id: 'struct-figures-alt',
    title: 'Figures Have Meaningful Alt / ActualText; Decorative Items Are Artifacts',
    category: 'Structure',
    wcagSC: ['1.1.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF1', 'PDF4', 'F65'],
    matterhornCheckpoint: '13-001',
    pdfuaClause: '7.3',
    en301549Clause: '10.1.1.1',
    section508Ref: 'E205.4 / 1.1.1',
    severity: 'Critical',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const findings: AuditFinding[] = [];
      const totalFigures = context.pages.reduce((sum, p) => sum + p.figures.length, 0);
      const totalImages = context.pages.reduce((sum, p) => sum + p.imageCount, 0);

      for (const page of context.pages) {
        if (page.untaggedImageCount > 0 && !context.profile.scannedPageNumbers.includes(page.pageNumber)) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 95,
              pageNumber: page.pageNumber,
              elementPath: `/Page[${page.pageNumber}]/XObject`,
              evidence: `${page.untaggedImageCount} raster image(s) on Page ${page.pageNumber} are neither inside a marked content tag nor marked as Artifact.`,
              whatsWrong: 'Untagged image(s) found on page without Artifact marking.',
              userImpact: 'Meaningful images are skipped by screen readers, or decorative images fail PDF/UA Artifact rules.',
              howToFix: {
                acrobatPro: 'In Reading Order, tag meaningful images as Figure with Alt text, or mark decorative graphics as Background/Artifact.',
                word: 'Provide Alt Text or mark "Mark as decorative" in Format Picture > Alt Text.',
                inDesign: 'Set Object > Object Export Options > Alt Text or Tagged PDF: Artifact.',
              },
            })
          );
        }

        for (const fig of page.figures) {
          const textEquiv = (fig.alt || fig.actualText || '').trim();
          if (!textEquiv) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 100,
                pageNumber: page.pageNumber,
                elementPath: fig.structPath,
                boundingBox: fig.bbox,
                evidence: `Figure tag at ${fig.structPath} has Alt="" and ActualText="".`,
                whatsWrong: 'Figure element is missing both /Alt and /ActualText attributes.',
                userImpact: 'Screen readers announce "Graphic" or "Figure" with no description of the image.',
                howToFix: {
                  acrobatPro: 'Open Tags panel > right-click Figure > Properties > Alternate Text, or mark decorative images as Artifact.',
                  word: 'Right-click image > View Alt Text > enter concise description (or check "Mark as decorative").',
                  inDesign: 'Select object > Object > Object Export Options > Alt Text > Custom.',
                },
              })
            );
            continue;
          }

          const lower = textEquiv.toLowerCase();
          const looksLikeFilename =
            /\.(png|jpe?g|gif|svg|webp|bmp|tiff?|eps|ai|pdf)$/i.test(textEquiv) ||
            /^(img_|dsc_|pxl_|screenshot|image\d+)/i.test(textEquiv) ||
            /^[a-z]:\\|^\/users\//i.test(textEquiv);
          const isGeneric = ALL_GENERIC_ALT_PHRASES.has(lower);
          const altLangDet = detectTextLanguage(textEquiv, page.detectedLanguage === 'FR' ? 'fr' : 'en');
          const packUsed = altLangDet.language === 'FR' ? 'fr' : altLangDet.language === 'EN' ? 'en' : context.profile.languagePackUsed;

          if (looksLikeFilename || isGeneric) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 100,
                languagePackUsed: packUsed,
                detectedLanguage: altLangDet.language,
                pageNumber: page.pageNumber,
                elementPath: fig.structPath,
                boundingBox: fig.bbox,
                evidence: `Figure Alt/ActualText = ${JSON.stringify(textEquiv)} (pack=${packUsed})`,
                whatsWrong: looksLikeFilename
                  ? `Figure Alt text ("${textEquiv}") appears to be a raw file path or camera filename.`
                  : `Figure Alt text ("${textEquiv}") is a non-descriptive generic placeholder.`,
                userImpact: 'Screen reader users hear useless filenames or generic words instead of meaningful visual information.',
                howToFix: {
                  acrobatPro: 'Replace placeholder Alt text in Figure Properties with a concise, meaningful description.',
                  word: 'Edit Alt Text in Word to replace auto-generated or filename descriptions.',
                  inDesign: 'Set custom meaningful Alt Text in Object Export Options.',
                },
              })
            );
          } else {
            // Non-empty, non-generic alt text still requires subjective meaning / surrounding-text reference check
            const pointsToSurroundingText =
              /\b(preceding|previous|following|next|above|below|adjacent|surrounding|paragraph|table|section|précédent|suivant|ci-dessus|ci-dessous|paragraphe)\b/i.test(
                textEquiv
              );
            const isComplexOrLarge =
              Boolean(fig.bbox && fig.bbox.wPct * fig.bbox.hPct > 350) ||
              /\b(chart|graph|diagram|flowchart|figure|map|timeline|graphique|diagramme|tableau)\b/i.test(textEquiv);

            findings.push(
              createFinding(
                {
                  ...this,
                  id: 'struct-figures-alt-meaning',
                  title: 'Figure Alt Text Meaning & Surrounding-Text Reference (1.1.1)',
                  matterhornCheckpoint: '13-004',
                },
                {
                  status: 'Needs Human Review',
                  confidence: 70,
                  reviewReasonCode: 'SUBJECTIVE',
                  toolSuggestedVerdict: 'Pass',
                  pageNumber: page.pageNumber,
                  elementPath: fig.structPath,
                  boundingBox: fig.bbox,
                  evidence: `Figure Alt/ActualText = ${JSON.stringify(textEquiv)}${
                    pointsToSurroundingText ? ' (references surrounding text)' : ''
                  }`,
                  whatsWrong: pointsToSurroundingText
                    ? `Alt text ("${textEquiv}") points to surrounding text—verify the referenced paragraph/section actually describes the image in full detail.`
                    : isComplexOrLarge
                      ? `Complex or large figure has Alt text ("${textEquiv}")—verify it either conveys full detail or points to where the detailed description is located (e.g. "...described in preceding paragraph").`
                      : 'Alt text attribute is populated, but semantic accuracy against the rendered graphic cannot be verified deterministically.',
                  whyUnsure:
                    'Automated parsing cannot read image pixels to confirm whether the Alt text (or the referenced surrounding paragraph) captures all meaningful information.',
                  reviewQuestion: pointsToSurroundingText
                    ? `Does the surrounding text referenced by "${textEquiv}" describe the image completely and accurately?`
                    : `Does "${textEquiv}" fully describe this graphic—or if described in the body text, does the Alt text say where (e.g. "described in preceding paragraph")?`,
                  reviewChecklist: [
                    'Verify Alt text matches the image or logo accurately.',
                    'If the image is described in detail in the document body, confirm the Alt text tells screen reader users where that text is (e.g. "described in the preceding paragraph" or "see table below").',
                    'If purely decorative, confirm whether it should be marked as an Artifact instead.',
                  ],
                  userImpact:
                    'Incomplete Alt text or missing pointers to surrounding descriptions leave blind users missing chart/diagram details.',
                  howToFix: {
                    acrobatPro:
                      'Edit Alternate Text in Figure Properties to fully describe the image, or state where the full description appears (e.g. "Bar chart of 2026 enrollment; full data described in preceding paragraph").',
                    word: 'Update Format Picture > Alt Text with complete text or a clear location reference to surrounding prose.',
                    inDesign: 'Update Object Export Options > Alt Text.',
                  },
                }
              )
            );
          }
        }
      }

      if (findings.length === 0) {
        if (totalFigures === 0 && totalImages === 0) {
          return [
            createFinding(this, {
              status: 'Not Applicable',
              confidence: 100,
              elementPath: '/StructTreeRoot',
              evidence: '0 Figure tags and 0 raster image operators detected.',
              whatsWrong: 'No images or figures detected in the document.',
              userImpact: 'No non-text visual figures require alternative text.',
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
            confidence: 55,
            reviewReasonCode: 'SUBJECTIVE',
            toolSuggestedVerdict: 'Needs Human Review',
            elementPath: '/StructTreeRoot',
            evidence: `${totalFigures} Figure tag(s), ${totalImages} image op(s) detected.`,
            whatsWrong: 'Images are present; confirm all meaningful graphics have accurate Alt text and decorative shapes are marked Artifact.',
            whyUnsure: 'Vector illustrations drawn with path operators may represent meaningful charts or icons without raster XObjects.',
            reviewQuestion: 'Do all meaningful images, icons, and vector charts have accurate Alt text?',
            reviewChecklist: [
              'Check vector diagrams/icons on each page to verify they are tagged as Figure with Alt text.',
            ],
            userImpact: 'Missing or inaccurate Alt text prevents blind users from perceiving visual diagrams.',
            howToFix: {
              acrobatPro: 'Tag meaningful graphics as Figure with Alt text; mark decorative graphics as Artifact.',
              word: 'Add Alt Text or mark decorative in Word.',
              inDesign: 'Configure Object Export Options for every visual frame.',
            },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'struct-logo-figure-not-in-table',
    title: 'Logos & Figures Not Inside Tables (Separate Line with Alt Text)',
    category: 'Structure',
    wcagSC: ['1.3.1', '1.1.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF1', 'PDF6'],
    matterhornCheckpoint: '15-001',
    pdfuaClause: '7.3 / 7.5',
    en301549Clause: '10.1.3.1 / 10.1.1.1',
    section508Ref: 'E205.4 / 1.3.1, 1.1.1',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      if (!context.profile.isTagged) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: 'Document is untagged; figures/logos cannot be placed on separate <Figure> tags with Alt text.',
            whatsWrong: 'Untagged PDF cannot separate logos from layout tables or attach <Figure> Alt text.',
            userImpact: 'Logos and graphics cannot be announced properly on their own line with alternative text.',
            howToFix: {
              acrobatPro: 'Tag the PDF, place logos in standalone <Figure> tags outside any <Table>, and add Alternate Text.',
              word: 'Place the logo in its own paragraph (not inside a header layout table) and add Alt Text.',
              inDesign: 'Place the logo frame outside layout tables and set Object Export Options > Alt Text.',
            },
          }),
        ];
      }

      const findings: AuditFinding[] = [];
      let totalFigures = 0;

      for (const page of context.pages) {
        totalFigures += page.figures.length;
        const nodes = flattenStructNodes(page.structTreeRoot);

        for (const fig of page.figures) {
          const inTable = /\/(Table|TR|TD|TH|THead|TBody|TFoot)\//.test(fig.structPath);
          const inHeading = /\/H[1-6]?\//.test(fig.structPath);
          const hasAlt = Boolean((fig.alt || fig.actualText || '').trim());

          if (inTable) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 98,
                pageNumber: page.pageNumber,
                elementPath: fig.structPath,
                boundingBox: fig.bbox,
                evidence: `Figure tag path ${fig.structPath} is inside a table cell (Alt=${JSON.stringify(
                  fig.alt || fig.actualText || ''
                )}).`,
                whatsWrong: `Logo or figure is nested inside a <Table> instead of its own separate <Figure> line${
                  hasAlt ? '' : ', and is missing alternative text (/Alt)'
                }.`,
                userImpact:
                  'Screen readers announce layout tables as rows and columns ("Table with 1 row, 2 columns...") and treat a logo inside a cell as table data rather than a standalone header image with alt text.',
                howToFix: {
                  acrobatPro:
                    'In the Tags panel, drag the <Figure> tag out of <Table>/<TR>/<TD> onto its own separate line at the <Document>/<Sect> level, delete empty layout table tags, and set Alternate Text on the <Figure>.',
                  word: 'Move the logo out of any Word layout table into its own line/paragraph and add Alt Text.',
                  inDesign: 'Place the logo image outside table cells and configure Object Export Options > Alt Text.',
                },
              })
            );
          } else if (inHeading) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 96,
                pageNumber: page.pageNumber,
                elementPath: fig.structPath,
                boundingBox: fig.bbox,
                evidence: `Figure tag path ${fig.structPath} is nested inside a Heading tag.`,
                whatsWrong: `Logo or figure is placed inside a Heading tag (${fig.structPath}) instead of its own separate <Figure> line.`,
                userImpact:
                  'Screen readers merge the graphic inside heading navigation instead of announcing it cleanly on its own separate line.',
                howToFix: {
                  acrobatPro:
                    'Move the <Figure> tag out of the <H1..H6> tag onto its own separate line and ensure it has descriptive Alternate Text.',
                  word: 'Separate the logo onto its own Normal paragraph line rather than inside a Heading 1 paragraph.',
                  inDesign: 'Separate the logo frame from the heading text frame.',
                },
              })
            );
          }
        }

        // Also detect <Figure> nested directly inside <P> alongside visible text (inline logo sharing a line with text)
        for (const pNode of nodes.filter((n) => n.role === 'P')) {
          const figChildren = pNode.children.filter((c) => c.role === 'Figure');
          if (figChildren.length === 0) continue;
          const ownTextMcids = new Set(pNode.mcids);
          for (const ch of pNode.children) {
            if (ch.role !== 'Figure') {
              for (const id of collectNodeMcids(ch)) ownTextMcids.add(id);
            }
          }
          const siblingText = page.textRuns
            .filter((r) => r.mcid && ownTextMcids.has(r.mcid) && r.str.trim().length > 0)
            .map((r) => r.str.trim())
            .join(' ');
          if (siblingText.length > 0) {
            const fig = figChildren[0];
            const matchingPageFig = page.figures.find((pf) => pf.structPath === fig.path);
            findings.push(
              createFinding(this, {
                status: 'Needs Human Review',
                confidence: 74,
                reviewReasonCode: 'SUBJECTIVE',
                toolSuggestedVerdict: 'Fail',
                severity: 'Moderate',
                pageNumber: page.pageNumber,
                elementPath: fig.path,
                boundingBox: matchingPageFig?.bbox,
                evidence: `<Figure> (${fig.path}) shares <P> block with text: "${siblingText.slice(0, 90)}"`,
                whatsWrong:
                  'A <Figure> shares the same <P> paragraph/line with text instead of sitting on its own separate <Figure> line.',
                whyUnsure:
                  'Inline icons inside body sentences can sit within <P>, whereas a brand logo should be placed on its own separate <Figure> tag/line with Alt text.',
                reviewQuestion:
                  'Is this <Figure> a logo or standalone graphic that should be moved onto its own separate <Figure> line outside the text paragraph?',
                reviewChecklist: [
                  'If this graphic is a logo or banner, move <Figure> to its own line with descriptive Alt text.',
                  'If purely decorative inline spacer/icon, mark it as an Artifact.',
                ],
                userImpact:
                  'Logos embedded inline inside text lines disrupt reading flow and can obscure heading or paragraph announcements.',
                howToFix: {
                  acrobatPro:
                    'Move the <Figure> out of <P> to its own tag line in the Tags panel and verify Alternate Text is populated.',
                  word: 'Place logos on their own paragraph line with inline wrapping (no text on the same line).',
                  inDesign: 'Place the logo in its own unanchored or standalone story frame.',
                },
              })
            );
          }
        }
      }

      if (totalFigures === 0) {
        return [
          createFinding(this, {
            status: 'Not Applicable',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: '0 <Figure> elements present in the structure tree.',
            whatsWrong: 'No <Figure> tags detected to inspect for table placement.',
            userImpact: 'No logos or figures require separation from layout tables.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 98,
            elementPath: '/StructTreeRoot',
            evidence: `Checked ${totalFigures} <Figure> tag(s); none are nested inside <Table>, <H1..H6>, or mixed with paragraph text.`,
            whatsWrong: 'All figures/logos sit on standalone <Figure> tags outside tables and headings.',
            userImpact: 'Screen readers announce logos cleanly without layout-table noise.',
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
    id: 'struct-links',
    title: 'Links Tagged with OBJR, Annotation /Contents, and Descriptive Text',
    category: 'Structure',
    wcagSC: ['2.4.4', '2.1.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Operable',
    wcagTechniques: ['PDF11', 'PDF13', 'F89'],
    matterhornCheckpoint: '28-001',
    pdfuaClause: '7.18.5',
    en301549Clause: '10.2.4.4 / 10.2.1.1',
    section508Ref: 'E205.4 / 2.4.4, 2.1.1',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const allLinks = context.pages.flatMap((p) => p.links);
      if (allLinks.length === 0) {
        return [
          createFinding(this, {
            status: 'Not Applicable',
            confidence: 100,
            elementPath: '/Pages/*/Annots',
            evidence: '0 Link annotations detected in the document.',
            whatsWrong: 'Document contains no interactive hyperlinks.',
            userImpact: 'No hyperlinks require keyboard or accessible name remediation.',
            howToFix: {
              acrobatPro: 'No action required.',
              word: 'No action required.',
              inDesign: 'No action required.',
            },
          }),
        ];
      }

      const findings: AuditFinding[] = [];
      for (const link of allLinks) {
        if (!link.inStructTree) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 100,
              pageNumber: link.pageNumber,
              elementPath: `/Page[${link.pageNumber}]/Annots/${link.id}`,
              boundingBox: link.bbox,
              evidence: `Link annotation (${link.url || link.text || link.id}) is missing a <Link> tag with Link-OBJR in StructTreeRoot.`,
              whatsWrong: 'Hyperlink annotation is not properly tagged inside a <Link> structure element with an OBJR reference.',
              userImpact: 'Screen reader users cannot activate or discover the link within the logical reading order.',
              howToFix: {
                acrobatPro: 'In Tags panel options > Find > Unmarked Links > Tag Element as Link (adds Link-OBJR automatically).',
                word: 'Use native Insert > Link in Word and export with accessibility tags enabled.',
                inDesign: 'Use Hyperlinks panel and enable Hyperlinks + Create Tagged PDF on export.',
              },
            })
          );
        }

        const effectiveLabel = (link.contents || link.text || '').trim();
        const normalized = effectiveLabel.toLowerCase().replace(/[.!:]+$/g, '');
        const linkLangDet = detectTextLanguage(
          effectiveLabel,
          context.profile.languagePackUsed === 'fr' ? 'fr' : 'en'
        );
        const packUsed =
          linkLangDet.language === 'FR'
            ? 'fr'
            : linkLangDet.language === 'EN'
              ? 'en'
              : context.profile.languagePackUsed;
        const isGeneric = ALL_GENERIC_LINK_PHRASES.has(normalized);
        const isRawUrl = /^https?:\/\/\S+$/i.test(effectiveLabel) && effectiveLabel.length > 35;

        if (!effectiveLabel || isGeneric) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 100,
              severity: 'Serious',
              languagePackUsed: packUsed,
              detectedLanguage: linkLangDet.language,
              pageNumber: link.pageNumber,
              elementPath: link.structPath || `/Page[${link.pageNumber}]/Annots/${link.id}`,
              boundingBox: link.bbox,
              evidence: `text=${JSON.stringify(link.text)}, /Contents=${JSON.stringify(link.contents)}, target=${JSON.stringify(
                link.url
              )}, langPack=${packUsed}`,
              whatsWrong: !effectiveLabel
                ? 'Link has no visible text or annotation /Contents.'
                : `Link text ("${effectiveLabel}") is generic in ${packUsed.toUpperCase()} and unclear out of context.`,
              userImpact:
                'Screen reader users navigating the Links list hear generic phrases ("click here" / "cliquez ici") without destination context.',
              howToFix: {
                acrobatPro:
                  'Update visible link text and add descriptive /Contents (or Alt text on the <Link> tag) describing the link destination.',
                word: 'Right-click hyperlink > Edit Hyperlink > set descriptive "Text to display" and ScreenTip.',
                inDesign: 'Use descriptive link text and add Alt Text in Hyperlinks / Object Export Options.',
              },
            })
          );
        } else if (isRawUrl || !link.contents) {
          findings.push(
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: 70,
              reviewReasonCode: 'SUBJECTIVE',
              toolSuggestedVerdict: isRawUrl ? 'Fail' : 'Needs Human Review',
              severity: 'Moderate',
              pageNumber: link.pageNumber,
              elementPath: link.structPath || `/Page[${link.pageNumber}]/Annots/${link.id}`,
              boundingBox: link.bbox,
              evidence: `text=${JSON.stringify(link.text)}, /Contents=${JSON.stringify(link.contents)}, target=${JSON.stringify(
                link.url
              )}`,
              whatsWrong: isRawUrl
                ? `Link text is a raw URL ("${effectiveLabel.slice(0, 60)}...") and may lack clear purpose.`
                : 'Link annotation lacks /Contents alternate description (PDF13 / PDF/UA 7.18.5).',
              whyUnsure: 'Whether visible link text plus surrounding sentence context sufficiently explains the destination requires human judgment.',
              reviewQuestion: `Is the purpose of link "${effectiveLabel}" clear from its text or immediate sentence context, and should /Contents be added?`,
              reviewChecklist: [
                'Verify the destination is obvious from the link text or surrounding paragraph/cell.',
                'Verify /Contents is populated if PDF/UA-1 strict conformance is required.',
              ],
              userImpact: 'Screen reader users reading links out of context or hearing raw URLs may not know where the link leads.',
              howToFix: {
                acrobatPro: 'Add descriptive /Contents (or Link Alt text) and replace raw URL display text with meaningful words.',
                word: 'Edit Hyperlink > set descriptive Text to display and ScreenTip.',
                inDesign: 'Add Alt Text to the hyperlink in Object Export Options.',
              },
            })
          );
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 95,
            elementPath: '/StructTreeRoot//Link',
            evidence: `Validated ${allLinks.length} link(s); all tagged with Link-OBJR, /Contents, and non-generic text.`,
            whatsWrong: 'All links have structure OBJR bindings, /Contents, and descriptive labels.',
            userImpact: 'Keyboard and screen reader users can discover, understand, and activate all links.',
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
    id: 'struct-reading-order',
    title: 'Logical Reading Order (Top-to-Bottom, Columns, Sidebars & Images in Flow)',
    category: 'Structure',
    wcagSC: ['1.3.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['PDF3'],
    matterhornCheckpoint: '09-002',
    pdfuaClause: '7.2',
    en301549Clause: '10.1.3.2',
    section508Ref: 'E205.4 / 1.3.2',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      if (!context.profile.isTagged) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            elementPath: '/StructTreeRoot',
            evidence: 'Document is untagged; screen readers follow raw PDF content-stream draw order rather than logical reading order.',
            whatsWrong: 'PDF has no tag tree to define logical reading order (top-to-bottom, left-to-right down columns, and images in flow).',
            userImpact: 'Screen readers may read columns horizontally across gaps, announce sidebars or footers mid-sentence, or skip images.',
            howToFix: {
              acrobatPro: 'Tag the document and arrange tags in the Tags / Reading Order panel top-to-bottom, left-to-right column by column, with figures placed at the appropriate point in flow.',
              word: 'Use a single logical document flow (or Word Columns rather than floating text boxes) and export with tags enabled.',
              inDesign: 'Order frames using the Articles panel and export a Tagged PDF.',
            },
          }),
        ];
      }

      const jumpWarnings = context.pages.flatMap((p) =>
        p.readingOrderItems
          .filter((item) => item.hasOrderWarning)
          .map((item) => ({ pageNumber: p.pageNumber, item }))
      );
      const totalItems = context.pages.reduce((s, p) => s + p.readingOrderItems.length, 0);

      if (jumpWarnings.length > 0) {
        const first = jumpWarnings[0];
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 76,
            reviewReasonCode: 'CONFLICTING_SIGNALS',
            toolSuggestedVerdict: 'Fail',
            severity: 'Serious',
            pageNumber: first.pageNumber,
            elementPath: first.item.path,
            boundingBox: first.item.bbox,
            evidence: `${jumpWarnings.length} potential reading-order jump(s) detected across ${totalItems} tagged block(s). First: Page ${first.pageNumber} #${first.item.index} <${first.item.role}> ("${first.item.snippet.slice(0, 60)}") — ${first.item.warningReason}`,
            whatsWrong: `Tag reading order jumps upward on Page ${first.pageNumber} (${first.item.warningReason}).`,
            whyUnsure: 'Multi-column layouts, sidebars, and callout boxes can sometimes jump vertically when reading down a column or moving into a sidebar.',
            reviewQuestion: `On Page ${first.pageNumber}, does the numbered Reading Order sequence follow a logical top-to-bottom, left-to-right column flow with sidebars and images in the right place?`,
            reviewChecklist: [
              'Inspect the numbered Reading Order list (#1, #2, #3...) in the right-hand viewer for each page.',
              'Confirm each column reads completely top-to-bottom before moving to the next column, and sidebars appear at a logical break.',
              'Confirm images/figures sit where they belong in context and decorative page furniture is marked as Artifact (or page numbers sit consistently at page start/end).',
            ],
            userImpact: 'Out-of-order tags cause screen readers to jump unpredictably between paragraphs, sidebars, and images.',
            howToFix: {
              acrobatPro: 'Open the Tags panel (or Reading Order panel) and drag out-of-order tags into the exact logical reading sequence.',
              word: 'Replace floating text boxes with inline paragraphs/columns and re-export.',
              inDesign: 'Reorder content in the Articles panel and verify exported tag order in Acrobat Pro.',
            },
          }),
        ];
      }

      return [
        createFinding(this, {
          status: 'Needs Human Review',
          confidence: 78,
          reviewReasonCode: 'SUBJECTIVE',
          toolSuggestedVerdict: 'Pass',
          pageNumber: 1,
          elementPath: '/StructTreeRoot',
          evidence: `Extracted ${totalItems} ordered tag block(s) across ${context.pages.length} page(s) with no unexpected upward vertical jumps.`,
          whatsWrong: 'Tag order flows top-to-bottom without major coordinate jumps, but multi-column flow, sidebars, page numbers, and image placement require human confirmation.',
          whyUnsure: 'Automated coordinate checks cannot determine whether a sidebar or image belongs before or after an adjacent paragraph.',
          reviewQuestion: 'Inspect the numbered Reading Order list in the viewer—do columns, sidebars, page numbers, and images read in the intended logical sequence?',
          reviewChecklist: [
            'Check the numbered Reading Order sequence (#1, #2, #3...) on each page.',
            'Verify columns read down completely left-to-right, sidebars appear at logical breaks, and figures sit in context.',
          ],
          userImpact: 'Incorrect reading order confuses screen reader and keyboard Reflow users.',
          howToFix: {
            acrobatPro: 'Reorder any misplaced tags in the Tags panel or Reading Order tool.',
            word: 'Ensure linear content flow and avoid floating callouts.',
            inDesign: 'Arrange stories in the Articles panel before exporting.',
          },
        }),
      ];
    },
  },
];
