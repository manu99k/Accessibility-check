import {
  getLanguagePack,
  type LanguagePack,
  type SupportedLanguageCode,
} from '../../standards/languagePacks';
import type { AuditContext, AuditFinding, AuditRule, ExtractedFormField } from '../../types/audit';
import { detectTextLanguage } from '../languageDetector';
import { createFinding } from './helpers';

function packForField(field: ExtractedFormField, context: AuditContext): LanguagePack {
  if (field.detectedLanguage === 'FR') return getLanguagePack('fr');
  if (field.detectedLanguage === 'EN') return getLanguagePack('en');
  return getLanguagePack(context.profile.languagePackUsed === 'fr' ? 'fr' : 'en');
}

function normalizeUnicodeLabel(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getAllFormFields(context: AuditContext): ExtractedFormField[] {
  return context.pages.flatMap((p) => p.formFields);
}

function noFormsApplicable(rule: AuditRule, context: AuditContext): AuditFinding[] {
  if (context.profile.isXFA) {
    return [
      createFinding(rule, {
        status: 'Needs Human Review',
        confidence: 0,
        reviewReasonCode: 'UNSUPPORTED',
        toolSuggestedVerdict: 'Needs Human Review',
        languagePackUsed: context.profile.languagePackUsed,
        detectedLanguage: context.profile.detectedLanguage,
        elementPath: '/AcroForm/XFA',
        evidence: `hasAcroForm=${context.profile.hasAcroForm}, isXFA=${context.profile.isXFA} (${context.profile.xfaEntryType || 'XFA'})`,
        whatsWrong: 'Dynamic form: not supported yet. Only generic document-level checks ran; XFA XML forms in EN or FR are not statically auditable.',
        whyUnsure: 'Dynamic XFA templates build UI controls dynamically at runtime via XML/JavaScript.',
        reviewQuestion: 'Have all dynamic XFA form fields been tested manually with NVDA/JAWS in Adobe Reader or converted to static AcroForm/HTML?',
        reviewChecklist: [
          'Open in Adobe Reader with a screen reader (NVDA/JAWS) and test every field in EN/FR.',
          'Consider converting dynamic XFA to static PDF/UA AcroForm or HTML.',
        ],
        userImpact: 'Dynamic XFA forms fail in many PDF viewers and lack reliable static tag trees.',
        howToFix: {
          acrobatPro: 'Convert dynamic XFA to static AcroForm in AEM Forms Designer.',
          word: 'Recreate as a static AcroForm or accessible web form.',
          inDesign: 'Build interactive forms as static AcroForms in InDesign.',
        },
      }),
    ];
  }

  return [
    createFinding(rule, {
      status: 'Not Applicable',
      confidence: 100,
      languagePackUsed: context.profile.languagePackUsed,
      detectedLanguage: context.profile.detectedLanguage,
      elementPath: '/AcroForm',
      evidence: `hasAcroForm=${context.profile.hasAcroForm}, isXFA=${context.profile.isXFA}, fieldCount=${context.profile.acroFormFieldCount}`,
      whatsWrong: 'No interactive AcroForm fields detected in this document.',
      userImpact: 'No static AcroForm controls require remediation.',
      howToFix: {
        acrobatPro: 'No action required.',
        word: 'No action required.',
        inDesign: 'No action required.',
      },
    }),
  ];
}

export const formRules: AuditRule[] = [
  {
    id: 'form-tu-and-struct',
    title: 'AcroForm Tooltips (/TU) Present, Same Language as Label, and Tagged as <Form>',
    category: 'Forms',
    wcagSC: ['1.3.1', '3.3.2', '4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Robust',
    wcagTechniques: ['PDF10', 'PDF12'],
    matterhornCheckpoint: '28-001',
    pdfuaClause: '7.18',
    en301549Clause: '10.1.3.1 / 10.3.3.2 / 10.4.1.2',
    section508Ref: 'E205.4 / 1.3.1, 3.3.2, 4.1.2',
    severity: 'Critical',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      if (fields.length === 0) return noFormsApplicable(this, context);

      const findings: AuditFinding[] = [];
      for (const f of fields) {
        const pack = packForField(f, context);
        const missingTu = !f.tu.trim();
        const missingFormTag = !f.inStructTreeAsForm;
        const langMismatch = f.hasLanguageMismatch;

        if (missingTu || missingFormTag || langMismatch) {
          const issues: string[] = [];
          if (missingTu) issues.push('Missing /TU tooltip (accessible name).');
          if (missingFormTag) issues.push('Widget annotation is not enclosed in a <Form> structure tag with OBJR.');
          if (langMismatch && f.languageMismatchDetail) issues.push(`Language mismatch: ${f.languageMismatchDetail}`);

          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: langMismatch ? 94 : 100,
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              hasLanguageMismatch: langMismatch,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId} (${f.name || 'unnamed'})`,
              boundingBox: f.bbox,
              evidence: `Field /T=${JSON.stringify(f.name)}, nearbyLabel=${JSON.stringify(f.nearbyLabel)} [${f.labelLanguage}], /TU=${JSON.stringify(f.tu)} [${f.tooltipLanguage}], inStructTreeAsForm=${f.inStructTreeAsForm}, pack=${pack.code}`,
              whatsWrong: issues.join(' '),
              userImpact: langMismatch
                ? 'Screen readers pronounce an English tooltip using a French voice (or vice versa), and voice-control commands in the visible language fail.'
                : 'Screen readers announce only generic control type or miss the control entirely during structural navigation.',
              howToFix: {
                acrobatPro:
                  `Open Prepare Form > Properties > General and set Tooltip (/TU) in ${pack.displayName} matching the visible label; in Tags panel > Find > Unmarked Annotations > Tag as Form.`,
                word: 'Convert fields in Acrobat Prepare Form and verify /TU matches the visible label language.',
                inDesign: 'In Buttons and Forms panel, enter Description (/TU) in the same language as the field label and export with Create Tagged PDF.',
              },
            })
          );
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 98,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `All ${fields.length} AcroForm widget(s) have /TU tooltips matching label language and <Form> structure bindings.`,
            whatsWrong: 'All form fields expose matching-language /TU accessible names and sit inside <Form> structure tags.',
            userImpact: 'Screen reader users hear accurate field labels and roles cleanly.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-label-in-name',
    title: 'Visible Label Matches Accessible Name Including Accents (2.5.3 Label in Name)',
    category: 'Forms',
    wcagSC: ['2.5.3'],
    wcagLevel: 'A',
    wcagPrinciple: 'Operable',
    wcagTechniques: ['G208', 'F96'],
    matterhornCheckpoint: '28-003',
    pdfuaClause: '7.18',
    en301549Clause: '10.2.5.3',
    section508Ref: 'E205.4 / 2.5.3',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      if (fields.length === 0) return noFormsApplicable(this, context);

      const findings: AuditFinding[] = [];
      for (const f of fields) {
        const pack = packForField(f, context);
        const visible = (f.nearbyLabel || f.buttonCaption || '').trim();
        const accessible = (f.tu || f.buttonCaption || '').trim();

        if (!visible) {
          findings.push(
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: 45,
              reviewReasonCode: 'PARSER_UNCERTAIN',
              toolSuggestedVerdict: 'Needs Human Review',
              severity: 'Moderate',
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
              boundingBox: f.bbox,
              evidence: `Field /T=${JSON.stringify(f.name)}, /TU=${JSON.stringify(f.tu)}, nearbyLabel="", langPack=${pack.code}`,
              whatsWrong: 'No adjacent visible text label was matched near this widget.',
              whyUnsure: 'Visible label may sit farther away, inside a table header, or as vector outlines.',
              reviewQuestion: `Confirm this field has a visible label on Page ${f.pageNumber} and that its exact text (accents included) appears inside /TU ("${f.tu || 'empty'}").`,
              reviewChecklist: [
                'Inspect the highlighted widget on the page viewer.',
                'Verify the visible label (e.g. "Prénom", "Numéro de téléphone") is included verbatim in /TU.',
              ],
              userImpact: 'Voice-control users cannot target a field if its visible label is missing from /TU.',
              howToFix: {
                acrobatPro: 'Place a visible label adjacent to the field and copy it verbatim (accents included) into Tooltip (/TU).',
                word: 'Add visible field labels next to every control.',
                inDesign: 'Match Description (/TU) verbatim with the visible label text.',
              },
            })
          );
          continue;
        }

        if (!accessible) continue;

        const normVisible = normalizeUnicodeLabel(visible);
        const normAcc = normalizeUnicodeLabel(accessible);

        if (normVisible.length >= 2 && !normAcc.includes(normVisible) && !normVisible.includes(normAcc)) {
          findings.push(
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: 76,
              reviewReasonCode: f.hasLanguageMismatch ? 'CONFLICTING_SIGNALS' : 'LOW_CONFIDENCE',
              toolSuggestedVerdict: 'Fail',
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              hasLanguageMismatch: f.hasLanguageMismatch,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
              boundingBox: f.bbox,
              evidence: `Visible label=${JSON.stringify(visible)} vs /TU=${JSON.stringify(accessible)} (Unicode normalized: "${normVisible}" vs "${normAcc}", langPack=${pack.code})`,
              whatsWrong: `Accessible name ("${accessible}") does not contain the visible label ("${visible}") including exact accents.`,
              whyUnsure: 'Proximity text extraction may capture adjacent helper text; verify visually on the page.',
              reviewQuestion: `Does accessible /TU ("${accessible}") contain the exact visible label (accents included) for this control?`,
              reviewChecklist: [
                `Inspect the highlighted widget and verify if visible text is "${visible}".`,
                'If the visible label differs or drops accents from /TU, mark Confirmed Fail.',
              ],
              userImpact: 'Speech-recognition users speaking the visible French or English label cannot activate the field.',
              howToFix: {
                acrobatPro: `Update /TU Tooltip to start with the exact visible label ("${visible}"), keeping all accented characters intact.`,
                word: 'Align visible label wording and /TU tooltip.',
                inDesign: 'Copy exact visible label text (with accents) into Description (/TU).',
              },
            })
          );
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 90,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `Checked ${fields.length} form field(s) across ${context.profile.languagePackUsed.toUpperCase()} pack; visible labels (with accents) appear inside accessible /TU names.`,
            whatsWrong: 'Visible labels align with accessible names including accents.',
            userImpact: 'Voice-control and screen reader users encounter consistent EN/FR control names.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-vague-names-and-buttons',
    title: 'No Vague Field Names ("Text1"/"Texte1") & Meaningful Button Labels in Form Language',
    category: 'Forms',
    wcagSC: ['3.3.2', '4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['PDF10', 'PDF12'],
    matterhornCheckpoint: '28-004',
    pdfuaClause: '7.18',
    en301549Clause: '10.3.3.2 / 10.4.1.2',
    section508Ref: 'E205.4 / 3.3.2, 4.1.2',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      if (fields.length === 0) return noFormsApplicable(this, context);

      const enPack = getLanguagePack('en');
      const frPack = getLanguagePack('fr');
      const allVagueRegexes = [...enPack.vagueFieldPatterns, ...frPack.vagueFieldPatterns].map(
        (p) => new RegExp(p, 'i')
      );
      const allBareButtons = new Set([...enPack.bareVagueButtonNames, ...frPack.bareVagueButtonNames]);

      const findings: AuditFinding[] = [];
      for (const f of fields) {
        const pack = packForField(f, context);
        const tName = f.name.trim();
        const tuName = f.tu.trim();
        const caption = f.buttonCaption.trim();

        const tIsVague = !tName || allVagueRegexes.some((rx) => rx.test(tName));
        const tuIsVague = Boolean(tuName) && allVagueRegexes.some((rx) => rx.test(tuName));
        const bareButtonWithoutContext =
          f.isPushButton &&
          (allBareButtons.has(caption.toLowerCase()) || allBareButtons.has(tName.toLowerCase())) &&
          (!tuName || allBareButtons.has(tuName.toLowerCase()));

        if (tIsVague || tuIsVague || bareButtonWithoutContext) {
          const desc = bareButtonWithoutContext
            ? `Pushbutton uses bare/vague name "${tuName || caption || tName}" without action context in ${pack.displayName} (e.g. "Submit Benefits Application" / "Soumettre la demande").`
            : tuIsVague
              ? `Accessible tooltip /TU ("${tuName}") is a vague/generic placeholder name.`
              : !tName
                ? 'Form field is missing internal /T field name.'
                : `Internal field name /T ("${tName}") is a vague generic placeholder (e.g. Text1, Field, Texte1, Champ, Bouton1).`;

          findings.push(
            createFinding(this, {
              status: bareButtonWithoutContext ? 'Needs Human Review' : 'Fail',
              confidence: bareButtonWithoutContext ? 80 : 98,
              reviewReasonCode: bareButtonWithoutContext ? 'SUBJECTIVE' : undefined,
              toolSuggestedVerdict: 'Fail',
              severity: tuIsVague || bareButtonWithoutContext ? 'Serious' : 'Moderate',
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
              boundingBox: f.bbox,
              evidence: `/T=${JSON.stringify(tName)}, /TU=${JSON.stringify(tuName)}, /CA=${JSON.stringify(caption)}, langPack=${pack.code}`,
              whatsWrong: desc,
              whyUnsure: bareButtonWithoutContext
                ? 'A bare "Submit" or "Soumettre" button may be clear if only one form exists on the page, or ambiguous without a descriptive /TU.'
                : undefined,
              reviewQuestion: bareButtonWithoutContext
                ? `Does button "${caption || tName}" need a more descriptive /TU tooltip explaining what form action it submits in ${pack.displayName}?`
                : undefined,
              userImpact: 'Generic names ("Text1", "Texte1", "Bouton1", "Cliquez ici") give screen reader users zero indication of expected input or action.',
              howToFix: {
                acrobatPro:
                  pack.code === 'fr'
                    ? 'Remplacez les noms génériques par des noms sémantiques en français (ex. « Soumettre le formulaire », « Réinitialiser », « Imprimer », « Effacer »).'
                    : 'Replace generic field/button names with clear semantic /T and descriptive /TU names (e.g. "Submit Enrollment Form", "Reset Form", "Print", "Clear").',
                word: 'Name fields and buttons semantically before export.',
                inDesign: 'Set descriptive Name and Description (/TU) in the Buttons and Forms panel.',
              },
            })
          );
        } else if (f.isPushButton) {
          const btnText = (tuName || caption || tName).toLowerCase();
          const btnLangDet = detectTextLanguage(tuName || caption, pack.code);
          const expectedLang = f.detectedLanguage === 'FR' ? 'FR' : 'EN';
          if (
            (btnLangDet.language === 'EN' || btnLangDet.language === 'FR') &&
            f.detectedLanguage !== 'BILINGUAL' &&
            f.detectedLanguage !== 'UNKNOWN' &&
            btnLangDet.language !== expectedLang
          ) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 92,
                languagePackUsed: pack.code,
                detectedLanguage: btnLangDet.language,
                hasLanguageMismatch: true,
                pageNumber: f.pageNumber,
                elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
                boundingBox: f.bbox,
                evidence: `Button caption/TU=${JSON.stringify(btnText)} detected as ${btnLangDet.language} inside ${expectedLang} context.`,
                whatsWrong: `Button name "${tuName || caption}" is in ${btnLangDet.language} instead of the form's language (${expectedLang}).`,
                userImpact: 'Screen reader users hear mismatched button terminology (e.g. "Submit" inside a French form instead of "Soumettre").',
                howToFix: {
                  acrobatPro:
                    expectedLang === 'FR'
                      ? 'Utilisez un libellé français significatif (Soumettre, Réinitialiser, Imprimer, Effacer).'
                      : 'Use meaningful English button labels (Submit, Reset, Print, Clear).',
                  word: 'Translate button caption and tooltip to match the form language.',
                  inDesign: 'Update button text and Description (/TU) to match the form language.',
                },
              })
            );
          }
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 94,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `Checked ${fields.length} form control(s) with EN & FR vague-name rules; no generic names or wrong-language buttons detected.`,
            whatsWrong: 'All form field names and button captions are specific and match the form language.',
            userImpact: 'Screen readers announce clear field and button identifiers.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-required-indicators',
    title: 'Required Fields Indicated in Text ("required"/"obligatoire") & Exposed to AT',
    category: 'Forms',
    wcagSC: ['3.3.2', '1.4.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['PDF5', 'G83'],
    matterhornCheckpoint: '28-003',
    pdfuaClause: '7.18',
    en301549Clause: '10.3.3.2 / 10.1.4.1',
    section508Ref: 'E205.4 / 3.3.2, 1.4.1',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      if (fields.length === 0) return noFormsApplicable(this, context);

      const findings: AuditFinding[] = [];
      for (const f of fields) {
        const pack = packForField(f, context);
        const visible = `${f.nearbyLabel}`.toLowerCase();
        const tuLower = `${f.tu}`.toLowerCase();
        const hasAsteriskOnly = /\*/.test(visible) && !pack.requiredWords.some((w) => visible.includes(w));
        const hasTextWordVisible = pack.requiredWords.some((w) => visible.includes(w));
        const hasRequiredInTu =
          pack.requiredWords.some((w) => tuLower.includes(w)) ||
          /\b(required|obligatoire|requis)\b/i.test(tuLower);

        if (f.isRequired && !hasRequiredInTu && !hasTextWordVisible) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 96,
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
              boundingBox: f.bbox,
              evidence: `Field /T=${JSON.stringify(f.name)} has /Ff Required bit set, nearbyLabel=${JSON.stringify(
                f.nearbyLabel
              )}, /TU=${JSON.stringify(f.tu)}, requiredWords(${pack.code})=${JSON.stringify(pack.requiredWords)}`,
              whatsWrong: hasAsteriskOnly
                ? `Required field is indicated only by "*" without explicit "${pack.requiredWords[0]}" text in /TU or visible label.`
                : `Required field lacks explicit text indicator (${pack.requiredWords.join(' / ')}) in both visible label and /TU.`,
              userImpact: 'Screen reader and low-vision users may miss asterisks or color cues and encounter unexplained submission errors.',
              howToFix: {
                acrobatPro:
                  pack.code === 'fr'
                    ? 'Ajoutez « (obligatoire) » dans le libellé visible et l’infobulle (/TU), en plus du bit Requis (/Ff).'
                    : 'Add "(required)" in both the visible label and Tooltip (/TU) rather than relying on color or "*" alone.',
                word: `Include "${pack.requiredWords[0]}" explicitly in field label text.`,
                inDesign: `Add "${pack.requiredWords[0]}" to visible text and Buttons & Forms Description (/TU).`,
              },
            })
          );
        } else if (!f.isRequired && (hasTextWordVisible || /\*/.test(f.nearbyLabel))) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 95,
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
              boundingBox: f.bbox,
              evidence: `Visible label=${JSON.stringify(f.nearbyLabel)} marks field required, but PDF /Ff Required flag is false.`,
              whatsWrong: 'Field looks visually required ("*" or text word), but the PDF Required flag (/Ff bit 2) is not set for assistive technology.',
              userImpact: 'Screen readers do not announce "required" state when focusing the control.',
              howToFix: {
                acrobatPro: 'Open Prepare Form > Properties > General and check "Required", and include "(required)"/"(obligatoire)" in /TU.',
                word: 'Set the Required property in Acrobat Prepare Form.',
                inDesign: 'Check "Required" in the Buttons and Forms panel before exporting.',
              },
            })
          );
        } else if (f.isRequired && hasAsteriskOnly && !hasRequiredInTu) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 92,
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
              boundingBox: f.bbox,
              evidence: `nearbyLabel=${JSON.stringify(f.nearbyLabel)} uses "*" alone; /TU=${JSON.stringify(f.tu)}`,
              whatsWrong: `Required field uses an asterisk (*) alone without "${pack.requiredWords[0]}" in text or /TU.`,
              userImpact: 'Some screen reader verbosity settings skip punctuation such as "*".',
              howToFix: {
                acrobatPro: `Include "${pack.requiredWords[0]}" in /TU and document instructions ("All fields marked required / obligatoire").`,
                word: `Spell out "${pack.requiredWords[0]}" in text labels.`,
                inDesign: `Include "${pack.requiredWords[0]}" in text and /TU Description.`,
              },
            })
          );
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 92,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `Checked ${fields.length} field(s) for required indicators using ${context.profile.languagePackUsed.toUpperCase()} required words and /Ff Required flag.`,
            whatsWrong: 'Required fields are consistently exposed in text and /Ff properties.',
            userImpact: 'Users perceive required controls reliably regardless of screen reader verbosity or color vision.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-radio-checkbox-groups',
    title: 'Radio Groups & Checkboxes Have Same-Language Group Name and Option Labels',
    category: 'Forms',
    wcagSC: ['1.3.1', '3.3.2', '4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Robust',
    wcagTechniques: ['PDF12'],
    matterhornCheckpoint: '28-001',
    pdfuaClause: '7.18',
    en301549Clause: '10.1.3.1 / 10.4.1.2',
    section508Ref: 'E205.4 / 1.3.1, 4.1.2',
    severity: 'Critical',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      const groupControls = fields.filter((f) => f.isRadio || f.isCheckBox);
      if (groupControls.length === 0) {
        if (fields.length === 0) return noFormsApplicable(this, context);
        return [
          createFinding(this, {
            status: 'Not Applicable',
            confidence: 100,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: '0 radio button groups or checkboxes detected.',
            whatsWrong: 'No radio or checkbox controls present.',
            userImpact: 'Not applicable.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      const findings: AuditFinding[] = [];
      for (const ctrl of groupControls) {
        const pack = packForField(ctrl, context);
        const groupName = ctrl.tu.trim();
        const opts = ctrl.options.filter((o) => Boolean(o.trim()) && o.trim() !== 'Off');
        const groupLangDet = detectTextLanguage(
          `${groupName} ${ctrl.nearbyLabel}`,
          pack.code
        );
        const expectedCode: SupportedLanguageCode =
          groupLangDet.language === 'FR'
            ? 'fr'
            : groupLangDet.language === 'EN'
              ? 'en'
              : pack.code;

        if (!groupName || (ctrl.isRadio && opts.length === 0 && !ctrl.buttonCaption)) {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 100,
              languagePackUsed: expectedCode,
              detectedLanguage: ctrl.detectedLanguage,
              pageNumber: ctrl.pageNumber,
              elementPath: ctrl.structPath || `/Page[${ctrl.pageNumber}]/Annots/${ctrl.annotId}`,
              boundingBox: ctrl.bbox,
              evidence: `Control /T=${JSON.stringify(ctrl.name)}, type=${
                ctrl.isRadio ? 'RadioGroup' : 'CheckBox'
              }, /TU=${JSON.stringify(ctrl.tu)}, options=${JSON.stringify(opts)}`,
              whatsWrong: ctrl.isRadio
                ? `Radio group lacks an accessible group /TU name (e.g. "${expectedCode === 'fr' ? 'Statut civil' : 'Marital Status'}") or option labels (${expectedCode === 'fr' ? 'Oui/Non' : 'Yes/No'}).`
                : 'Checkbox lacks an accessible /TU tooltip.',
              userImpact: 'Screen reader users hear "radio button" without knowing the question or option label.',
              howToFix: {
                acrobatPro: `Set the group question in Tooltip (/TU) and populate descriptive option export values in ${expectedCode.toUpperCase()}.`,
                word: 'Set clear /TU tooltips and choice labels in Acrobat Prepare Form.',
                inDesign: 'Set Description (/TU) and Button Value for every option in Buttons and Forms.',
              },
            })
          );
          continue;
        }

        if (opts.length > 0) {
          const optText = opts.join(' ');
          const optLangDet = detectTextLanguage(optText, expectedCode);
          if (
            (groupLangDet.language === 'EN' || groupLangDet.language === 'FR') &&
            (optLangDet.language === 'EN' || optLangDet.language === 'FR') &&
            groupLangDet.language !== optLangDet.language
          ) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 92,
                languagePackUsed: expectedCode,
                detectedLanguage: ctrl.detectedLanguage,
                hasLanguageMismatch: true,
                pageNumber: ctrl.pageNumber,
                elementPath: ctrl.structPath || `/Page[${ctrl.pageNumber}]/Annots/${ctrl.annotId}`,
                boundingBox: ctrl.bbox,
                evidence: `Group "${groupName}" [${groupLangDet.language}] has option labels ${JSON.stringify(opts)} [${optLangDet.language}].`,
                whatsWrong: `Radio/checkbox option labels (${opts.join(', ')}) are in ${optLangDet.language}, mismatched with group language (${groupLangDet.language}).`,
                userImpact: 'Screen reader reads mixed languages (e.g., French question with "Yes / No" English choices instead of "Oui / Non").',
                howToFix: {
                  acrobatPro:
                    groupLangDet.language === 'FR'
                      ? 'Mettez à jour les valeurs d’exportation / libellés d’option en français (ex. Oui / Non).'
                      : 'Update option choice labels to match English (e.g. Yes / No).',
                  word: 'Update option choice values in Acrobat Prepare Form.',
                  inDesign: 'Update Button Value in Buttons and Forms to match the group language.',
                },
              })
            );
          }
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 94,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `Checked ${groupControls.length} radio group / checkbox control(s); group names and option labels match form language.`,
            whatsWrong: 'Radio groups and checkboxes expose clear group and option labels in the form language.',
            userImpact: 'Screen reader users hear consistent group prompts and choice labels.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-date-phone-postal-hints',
    title: 'Date, Phone & Postal Code Format Hints in Visible Text and Tooltip (/TU)',
    category: 'Forms',
    wcagSC: ['3.3.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['PDF5', 'G89'],
    matterhornCheckpoint: '28-003',
    pdfuaClause: '7.18',
    en301549Clause: '10.3.3.2',
    section508Ref: 'E205.4 / 3.3.2',
    severity: 'Moderate',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      if (fields.length === 0) return noFormsApplicable(this, context);

      const findings: AuditFinding[] = [];
      let formattedFieldsChecked = 0;

      for (const f of fields) {
        const pack = packForField(f, context);
        const oppositePack = getLanguagePack(pack.code === 'en' ? 'fr' : 'en');
        const fullLabel = `${f.name} ${f.tu} ${f.nearbyLabel}`.toLowerCase();
        const visibleText = f.nearbyLabel.toLowerCase();
        const tuText = f.tu.toLowerCase();

        const checkFormatKind = (
          kind: 'Date' | 'Phone' | 'Postal Code',
          keywords: string[],
          hints: string[],
          oppositeHints: string[],
          exampleHint: string
        ) => {
          if (!keywords.some((kw) => fullLabel.includes(kw))) return;
          formattedFieldsChecked += 1;

          const visibleHasHint = hints.some((h) => visibleText.includes(h));
          const tuHasHint = hints.some((h) => tuText.includes(h));
          const wrongLangHintInTu = oppositeHints.some((h) => tuText.includes(h) && !hints.includes(h));

          if (wrongLangHintInTu) {
            findings.push(
              createFinding(this, {
                status: 'Fail',
                confidence: 95,
                languagePackUsed: pack.code,
                detectedLanguage: f.detectedLanguage,
                hasLanguageMismatch: true,
                pageNumber: f.pageNumber,
                elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
                boundingBox: f.bbox,
                evidence: `Kind=${kind}, /TU=${JSON.stringify(f.tu)}, nearbyLabel=${JSON.stringify(f.nearbyLabel)}, pack=${pack.code}`,
                whatsWrong: `${kind} format hint in /TU uses the wrong language pattern (e.g. YYYY-MM-DD inside a French field expecting AAAA-MM-JJ).`,
                userImpact: 'Users hear an English date/postal format instruction on a French field (or vice versa) and enter invalid formats.',
                howToFix: {
                  acrobatPro: `Include the localized format hint (${exampleHint}) in both visible label text and Tooltip (/TU).`,
                  word: `Add ${exampleHint} to the field label.`,
                  inDesign: `Add ${exampleHint} to visible text and /TU Description.`,
                },
              })
            );
          } else if (!visibleHasHint || !tuHasHint) {
            findings.push(
              createFinding(this, {
                status: !visibleHasHint && !tuHasHint ? 'Fail' : 'Needs Human Review',
                confidence: !visibleHasHint && !tuHasHint ? 92 : 74,
                reviewReasonCode: !visibleHasHint && !tuHasHint ? undefined : 'LOW_CONFIDENCE',
                toolSuggestedVerdict: 'Fail',
                languagePackUsed: pack.code,
                detectedLanguage: f.detectedLanguage,
                pageNumber: f.pageNumber,
                elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
                boundingBox: f.bbox,
                evidence: `Kind=${kind}, visibleHasHint=${visibleHasHint}, tuHasHint=${tuHasHint}, visible=${JSON.stringify(
                  f.nearbyLabel
                )}, /TU=${JSON.stringify(f.tu)}, pack=${pack.code}`,
                whatsWrong: `${kind} field is missing format hint (e.g. "${exampleHint}") in ${
                  !visibleHasHint && !tuHasHint
                    ? 'both visible text and /TU tooltip'
                    : !tuHasHint
                      ? '/TU tooltip'
                      : 'visible label text'
                }.`,
                whyUnsure:
                  visibleHasHint || tuHasHint
                    ? 'Format hint appears in one location or a section heading above; verify users see and hear the format expectation.'
                    : undefined,
                reviewQuestion: `Verify whether format hint "${exampleHint}" is presented visibly AND inside /TU for this ${kind} field.`,
                userImpact: 'Screen reader and sighted users cannot tell the expected date, phone, or postal format before validation errors occur.',
                howToFix: {
                  acrobatPro: `Add format hint (${exampleHint}) in both the visible field label and Tooltip (/TU).`,
                  word: `Show format hint (${exampleHint}) next to the field.`,
                  inDesign: `Include (${exampleHint}) in visible label and Buttons & Forms Description (/TU).`,
                },
              })
            );
          }
        };

        checkFormatKind(
          'Date',
          pack.dateFieldKeywords,
          pack.dateFormatHints,
          oppositePack.dateFormatHints,
          pack.code === 'fr' ? 'AAAA-MM-JJ' : 'YYYY-MM-DD'
        );
        checkFormatKind(
          'Phone',
          pack.phoneFieldKeywords,
          pack.phoneFormatHints,
          oppositePack.phoneFormatHints,
          '(XXX) XXX-XXXX'
        );
        checkFormatKind(
          'Postal Code',
          pack.postalFieldKeywords,
          pack.postalFormatHints,
          oppositePack.postalFormatHints,
          pack.code === 'fr' ? 'Code postal A1A 1A1' : 'ZIP / A1A 1A1'
        );
      }

      if (formattedFieldsChecked === 0) {
        return [
          createFinding(this, {
            status: 'Not Applicable',
            confidence: 95,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `Checked ${fields.length} field(s); none matched EN/FR date, phone, or postal-code keywords.`,
            whatsWrong: 'No date, phone, or postal-code fields detected.',
            userImpact: 'Not applicable.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 94,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `Checked ${formattedFieldsChecked} date/phone/postal field(s); all provide localized format hints in visible text and /TU.`,
            whatsWrong: 'Format hints are present and localized.',
            userImpact: 'Users know the required input format before typing.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-input-purpose-135',
    title: 'Personal Data Field Input Purpose (EN & FR, WCAG 1.3.5)',
    category: 'Forms',
    wcagSC: ['1.3.5'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Perceivable',
    wcagTechniques: ['G131'],
    matterhornCheckpoint: '28-003',
    pdfuaClause: '7.18',
    en301549Clause: '10.1.3.5',
    section508Ref: 'E205.4 / 1.3.5',
    severity: 'Minor',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      if (fields.length === 0) return noFormsApplicable(this, context);

      const enPack = getLanguagePack('en');
      const frPack = getLanguagePack('fr');
      const findings: AuditFinding[] = [];

      for (const f of fields) {
        const pack = packForField(f, context);
        const searchDictionary = [
          ...pack.personalDataPurposes,
          ...(pack.code === 'en' ? frPack.personalDataPurposes : enPack.personalDataPurposes),
        ];
        const identifierText = `${f.name} ${f.tu} ${f.nearbyLabel}`;

        let matchedPurpose: string | null = null;
        for (const entry of searchDictionary) {
          if (entry.patterns.some((pat) => new RegExp(pat, 'iu').test(identifierText))) {
            matchedPurpose = entry.purpose;
            break;
          }
        }

        if (matchedPurpose) {
          findings.push(
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: 78,
              reviewReasonCode: 'NOT_AUTOMATABLE',
              toolSuggestedVerdict: 'Needs Human Review',
              languagePackUsed: pack.code,
              detectedLanguage: f.detectedLanguage,
              pageNumber: f.pageNumber,
              elementPath: f.structPath || `/Page[${f.pageNumber}]/Annots/${f.annotId}`,
              boundingBox: f.bbox,
              evidence: `Recognized personal data purpose "${matchedPurpose}" (${pack.code}): /T=${JSON.stringify(
                f.name
              )}, /TU=${JSON.stringify(f.tu)}, nearby=${JSON.stringify(f.nearbyLabel)}`,
              whatsWrong: `Field collects personal data ("${matchedPurpose}"). PDF AcroForms have no native HTML autocomplete attribute, so programmatic purpose requires QA verification.`,
              whyUnsure: 'ISO 32000-1 PDF forms lack standardized WCAG 1.3.5 autocomplete tokens; confirm clear naming or companion HTML form coverage.',
              reviewQuestion: `Does field "${f.tu || f.nearbyLabel || f.name}" unambiguously state its personal data purpose ("${matchedPurpose}") in ${pack.displayName}?`,
              reviewChecklist: [
                `Verify label and /TU clearly specify "${matchedPurpose}" without ambiguity (e.g. Prénom vs Nom de famille).`,
                'If published alongside an HTML web version, verify matching HTML autocomplete attributes.',
              ],
              userImpact: 'Cognitive accessibility tools and autofill helpers depend on unmistakable field naming in PDF forms.',
              howToFix: {
                acrobatPro: `Use unambiguous field names and /TU tooltips in ${pack.displayName} matching "${matchedPurpose}".`,
                word: 'Label personal data fields explicitly.',
                inDesign: 'Use clear semantic Name and Description (/TU) for personal data controls.',
              },
            })
          );
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Not Applicable',
            confidence: 90,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm/Fields',
            evidence: `Checked ${fields.length} field(s) against EN & FR personal data dictionaries; none recognized as personal user input.`,
            whatsWrong: 'No personal user identity fields detected.',
            userImpact: 'Not applicable.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-js-validation-and-review',
    title: 'JavaScript Validation / app.alert Error Messages (3.3.1, 3.3.3) & Review Step (3.3.4)',
    category: 'Forms',
    wcagSC: ['3.3.1', '3.3.3', '3.3.4'],
    wcagLevel: 'AA',
    wcagPrinciple: 'Understandable',
    wcagTechniques: ['G83', 'G85', 'G98'],
    matterhornCheckpoint: '28-003',
    pdfuaClause: '7.18',
    en301549Clause: '10.3.3.1 / 10.3.3.3 / 10.3.3.4',
    section508Ref: 'E205.4 / 3.3.1, 3.3.3, 3.3.4',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      const allJs = [
        ...context.documentJsActions,
        ...fields.flatMap((f) => f.jsActions),
      ];
      if (fields.length === 0 && allJs.length === 0) return noFormsApplicable(this, context);

      const findings: AuditFinding[] = [];

      // Inspect parsed JavaScript /AA, /A, /V, /F actions & app.alert strings
      for (const js of allJs) {
        const linkedField = js.fieldName ? fields.find((f) => f.name === js.fieldName) : undefined;
        const expectedCode: SupportedLanguageCode =
          linkedField?.detectedLanguage === 'FR'
            ? 'fr'
            : linkedField?.detectedLanguage === 'EN'
              ? 'en'
              : context.profile.languagePackUsed === 'fr'
                ? 'fr'
                : 'en';
        const pack = getLanguagePack(expectedCode);

        for (const alertMsg of js.alerts) {
          const alertLangDet = detectTextLanguage(alertMsg, expectedCode);
          const langMismatch =
            (alertLangDet.language === 'EN' || alertLangDet.language === 'FR') &&
            alertLangDet.language !== expectedCode.toUpperCase();
          const mentionsField =
            Boolean(linkedField?.nearbyLabel && alertMsg.toLowerCase().includes(linkedField.nearbyLabel.toLowerCase().split(' ')[0])) ||
            Boolean(linkedField?.tu && alertMsg.toLowerCase().includes(linkedField.tu.toLowerCase().split(' ')[0])) ||
            Boolean(js.fieldName && alertMsg.toLowerCase().includes(js.fieldName.toLowerCase()));
          const hasSuggestion = pack.errorSuggestionKeywords.some((kw) =>
            alertMsg.toLowerCase().includes(kw)
          );

          findings.push(
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: langMismatch ? 82 : 68,
              reviewReasonCode: langMismatch ? 'CONFLICTING_SIGNALS' : 'SUBJECTIVE',
              toolSuggestedVerdict: langMismatch || !mentionsField ? 'Fail' : 'Needs Human Review',
              languagePackUsed: expectedCode,
              detectedLanguage: alertLangDet.language,
              hasLanguageMismatch: langMismatch,
              pageNumber: js.pageNumber,
              elementPath: `${js.trigger}`,
              boundingBox: linkedField?.bbox,
              evidence: `Trigger=${js.trigger}, app.alert=${JSON.stringify(alertMsg)}, expectedLang=${expectedCode.toUpperCase()} (${alertLangDet.language}), mentionsField=${mentionsField}, hasSuggestion=${hasSuggestion}`,
              whatsWrong: langMismatch
                ? `JavaScript validation alert ("${alertMsg}") is in ${alertLangDet.language} instead of the form's language (${expectedCode.toUpperCase()}).`
                : `JavaScript validation alert detected. Verify it identifies the exact field (${mentionsField ? 'cue detected' : 'not obvious'}), provides text-based correction suggestions (3.3.3), and does not rely on color alone (3.3.1).`,
              whyUnsure: 'JavaScript validation strings must be tested dynamically in Adobe Reader to verify assistive technology focus and helpfulness.',
              reviewQuestion: `Does app.alert ("${alertMsg}") appear in ${pack.displayName}, identify which field failed, and suggest how to fix the input?`,
              reviewChecklist: [
                'Confirm the error alert text names the specific field in error (WCAG 3.3.1).',
                'Confirm the alert explains the expected correction/format (WCAG 3.3.3).',
                `Confirm the alert is written in ${pack.displayName} (matching the field/form).`,
              ],
              userImpact: 'Opaque or wrong-language JS error alerts trap users and leave validation failures unrecoverable.',
              howToFix: {
                acrobatPro:
                  expectedCode === 'fr'
                    ? 'Rédigez les messages app.alert() en français en nommant le champ en erreur et le format attendu.'
                    : 'Rewrite app.alert() text in English naming the failing field and giving a concrete correction example.',
                word: 'Edit validation scripts in Acrobat Pro.',
                inDesign: 'Edit validation scripts in Acrobat Pro.',
              },
            })
          );
        }

        if (js.alerts.length === 0 && /color|bordercolor|fillcolor|strokeColor/i.test(js.script)) {
          findings.push(
            createFinding(this, {
              status: 'Needs Human Review',
              confidence: 70,
              reviewReasonCode: 'CONFLICTING_SIGNALS',
              toolSuggestedVerdict: 'Fail',
              languagePackUsed: expectedCode,
              detectedLanguage: linkedField?.detectedLanguage ?? context.profile.detectedLanguage,
              pageNumber: js.pageNumber,
              elementPath: js.trigger,
              boundingBox: linkedField?.bbox,
              evidence: `Script at ${js.trigger} modifies border/fill color without a detected app.alert text message.`,
              whatsWrong: 'Validation script appears to change field color without emitting a text error dialog or accessible text notice.',
              whyUnsure: 'Runtime script could update a hidden text field rather than app.alert; inspect full script behavior.',
              reviewQuestion: 'Does this validation script display a descriptive text error message in addition to changing color (WCAG 3.3.1)?',
              reviewChecklist: ['Test entering invalid data in Adobe Reader and confirm a text error message announces the error.'],
              userImpact: 'Color-only validation styling excludes blind and color-blind users.',
              howToFix: {
                acrobatPro: 'Pair color highlighting with accessible text error messages (app.alert or visible/tagged status message).',
                word: 'Update form script in Acrobat Pro.',
                inDesign: 'Update form script in Acrobat Pro.',
              },
            })
          );
        }
      }

      // WCAG 3.3.4 Financial / Legal / Personal Data Confirmation Check
      const fullFormText = context.pages.map((p) => p.fullText).join(' ').toLowerCase();
      const fieldMetaText = fields.map((f) => `${f.name} ${f.tu} ${f.buttonCaption}`).join(' ').toLowerCase();
      const combinedFormText = `${fullFormText} ${fieldMetaText}`;

      const enPack = getLanguagePack('en');
      const frPack = getLanguagePack('fr');
      const sensitiveHits = [...enPack.financialLegalPersonalKeywords, ...frPack.financialLegalPersonalKeywords].filter(
        (kw) => combinedFormText.includes(kw)
      );
      const reviewHits = [...enPack.reviewConfirmKeywords, ...frPack.reviewConfirmKeywords].filter((kw) =>
        combinedFormText.includes(kw)
      );

      if (sensitiveHits.length > 0 && fields.length > 0) {
        findings.push(
          createFinding(
            {
              ...this,
              id: 'form-review-confirm-334',
              title: 'Legal / Financial / Personal Data Review & Confirmation Step (3.3.4)',
              wcagSC: ['3.3.4'],
              wcagLevel: 'AA',
            },
            {
              status: 'Needs Human Review',
              confidence: 65,
              reviewReasonCode: reviewHits.length === 0 ? 'SUBJECTIVE' : 'NOT_AUTOMATABLE',
              toolSuggestedVerdict: reviewHits.length === 0 ? 'Fail' : 'Pass',
              languagePackUsed: context.profile.languagePackUsed,
              detectedLanguage: context.profile.detectedLanguage,
              elementPath: '/AcroForm',
              evidence: `Sensitive data terms detected=[${sensitiveHits.slice(0, 5).join(', ')}]; review/confirm terms detected=[${
                reviewHits.slice(0, 4).join(', ') || 'none'
              }]`,
              whatsWrong:
                reviewHits.length === 0
                  ? 'Form collects financial, legal, or sensitive personal data, and no review/confirm/undo instruction or confirmation step was detected.'
                  : 'Form handles sensitive data; confirm users can review, check, or reverse submissions cleanly.',
              whyUnsure: 'Reversibility or pre-submit confirmation workflows depend on both PDF controls and downstream submission endpoint behavior.',
              reviewQuestion: 'Before final legal/financial submission, can users review entries, correct mistakes, confirm submission, or reverse changes (WCAG 3.3.4)?',
              reviewChecklist: [
                'Verify there is an explicit confirmation prompt, review summary, or reversible submission window.',
                'Confirm instructions appear in the form language (EN/FR).',
              ],
              userImpact: 'Errors on irreversible financial or legal submissions can cause severe consequences for users.',
              howToFix: {
                acrobatPro: 'Add a pre-submission review checklist/confirmation dialog or editable workflow before final binding submission.',
                word: 'Add explicit review and verification instructions before the signature/submission section.',
                inDesign: 'Include a review/confirmation step or clear post-submission correction procedure.',
              },
            }
          )
        );
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Needs Human Review',
            confidence: 55,
            reviewReasonCode: 'NOT_AUTOMATABLE',
            toolSuggestedVerdict: 'Needs Human Review',
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm',
            evidence: `${fields.length} field(s), ${allJs.length} JS action(s), 0 app.alert strings parsed.`,
            whatsWrong: 'No embedded JS app.alert error dialogs were detected; manually verify how invalid inputs are handled when testing the form.',
            whyUnsure: 'Server-side or built-in viewer validation cannot be evaluated without interactive testing.',
            reviewQuestion: 'Do validation errors appear as clear text in the form language naming the field and suggesting fixes?',
            reviewChecklist: ['Test submitting blank required fields and invalid dates/emails in Adobe Reader.'],
            userImpact: 'Silent or unclear errors block form completion.',
            howToFix: { acrobatPro: 'Provide accessible validation alerts in Acrobat Pro.', word: 'No action required.', inDesign: 'Configure validation in Acrobat Pro.' },
          }),
        ];
      }

      return findings;
    },
  },
  {
    id: 'form-unicode-accents',
    title: 'Accented Characters (é è ê à ç œ « ») Extract Cleanly & Map to Unicode',
    category: 'Forms',
    wcagSC: ['1.3.1', '4.1.2'],
    wcagLevel: 'A',
    wcagPrinciple: 'Robust',
    wcagTechniques: ['PDF1'],
    matterhornCheckpoint: '31-001',
    pdfuaClause: '7.21',
    en301549Clause: '10.1.3.1',
    section508Ref: '504.2 / PDF/UA 7.21',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      const accentRegex = /[éèêëàâçùûüîïôœæ«»]/i;

      const fieldsWithReplacement = fields.filter((f) =>
        `${f.name} ${f.tu} ${f.nearbyLabel} ${f.buttonCaption}`.includes('\uFFFD')
      );
      const runsWithReplacement = context.pages.flatMap((p) =>
        p.textRuns.filter((r) => r.hasReplacementChar)
      );
      const accentsPresentInFields = fields.filter((f) =>
        accentRegex.test(`${f.name} ${f.tu} ${f.nearbyLabel} ${f.buttonCaption}`)
      );
      const accentsPresentInText = context.pages.some((p) => accentRegex.test(p.fullText));

      if (fieldsWithReplacement.length > 0 || runsWithReplacement.length > 0) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 100,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            pageNumber: fieldsWithReplacement[0]?.pageNumber ?? 1,
            boundingBox: fieldsWithReplacement[0]?.bbox ?? runsWithReplacement[0]?.bbox,
            elementPath: fieldsWithReplacement[0]?.structPath || '/AcroForm/DR/Font',
            evidence: `Replacement glyphs (U+FFFD) in ${fieldsWithReplacement.length} field(s) and ${runsWithReplacement.length} text run(s).`,
            whatsWrong: 'Accented characters in field labels, tooltips, or text decoded with broken Unicode mapping (U+FFFD).',
            userImpact: 'Screen readers skip accented letters or read corrupted characters across French field names.',
            howToFix: {
              acrobatPro: 'Use Unicode-encoded OpenType/TrueType fonts (not legacy custom encoding) and re-save field properties with UTF-16 Unicode tooltips.',
              word: 'Use standard Unicode fonts (Calibri, Arial, Segoe UI) before exporting.',
              inDesign: 'Export using OpenType Unicode fonts with ToUnicode CMap generation.',
            },
          }),
        ];
      }

      const pagesWithAccents = context.pages.filter((p) => accentRegex.test(p.fullText));
      const badFontOnAccentPage = pagesWithAccents.filter((p) =>
        p.fonts.some((font) => !font.hasToUnicode && !font.encoding)
      );

      if (badFontOnAccentPage.length > 0) {
        return [
          createFinding(this, {
            status: 'Fail',
            confidence: 95,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            pageNumber: badFontOnAccentPage[0].pageNumber,
            elementPath: `/Page[${badFontOnAccentPage[0].pageNumber}]/Resources/Font`,
            evidence: `Page(s) ${badFontOnAccentPage.map((p) => p.pageNumber).join(', ')} contain accented characters alongside font(s) lacking ToUnicode/Encoding.`,
            whatsWrong: 'Fonts rendering accented characters lack a ToUnicode CMap or standard encoding.',
            userImpact: 'Accented characters may fail copy/paste and screen reader text extraction.',
            howToFix: {
              acrobatPro: 'Embed Unicode ToUnicode CMap or replace font with embedded OpenType Unicode font.',
              word: 'Re-export using system Unicode TrueType/OpenType fonts.',
              inDesign: 'Use OpenType Unicode fonts cleanly mapped to Unicode.',
            },
          }),
        ];
      }

      if (!accentsPresentInText && accentsPresentInFields.length === 0) {
        return [
          createFinding(this, {
            status: 'Not Applicable',
            confidence: 95,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm',
            evidence: '0 accented characters (é è ê à ç œ « ») found in text or form fields; 0 U+FFFD replacement glyphs.',
            whatsWrong: 'No French/accented Unicode characters present to validate.',
            userImpact: 'Not applicable.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return [
        createFinding(this, {
          status: 'Pass',
          confidence: 96,
          languagePackUsed: context.profile.languagePackUsed,
          detectedLanguage: context.profile.detectedLanguage,
          elementPath: '/AcroForm/Fields',
          evidence: `Extracted accented characters cleanly across ${accentsPresentInFields.length} form field(s) and page text with 0 U+FFFD replacement glyphs.`,
          whatsWrong: 'Accented characters (é è ê à ç œ « ») decode reliably to Unicode.',
          userImpact: 'French screen reader voices pronounce accented field labels and tooltips accurately.',
          howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
        }),
      ];
    },
  },
  {
    id: 'form-tab-focus-order',
    title: 'Logical Form Tab Order and Keyboard-Operable Focus Sequence',
    category: 'Forms',
    wcagSC: ['2.4.3', '2.1.1'],
    wcagLevel: 'A',
    wcagPrinciple: 'Operable',
    wcagTechniques: ['PDF3', 'PDF23'],
    matterhornCheckpoint: '17-001',
    pdfuaClause: '7.18',
    en301549Clause: '10.2.4.3 / 10.2.1.1',
    section508Ref: 'E205.4 / 2.4.3, 2.1.1',
    severity: 'Serious',
    appliesTo: ['static'],
    mode: 'automated',
    run(context: AuditContext): AuditFinding[] {
      const fields = getAllFormFields(context);
      if (fields.length === 0) return noFormsApplicable(this, context);

      const findings: AuditFinding[] = [];
      const pagesWithForms = context.pages.filter((p) => p.formFields.length > 0);

      for (const page of pagesWithForms) {
        if (page.tabsEntry !== 'S') {
          findings.push(
            createFinding(this, {
              status: 'Fail',
              confidence: 100,
              languagePackUsed: context.profile.languagePackUsed,
              detectedLanguage: page.detectedLanguage,
              pageNumber: page.pageNumber,
              elementPath: `/Page[${page.pageNumber}]/Tabs`,
              evidence: `Page ${page.pageNumber} has ${page.formFields.length} form widget(s) but /Tabs=${JSON.stringify(
                page.tabsEntry ?? 'missing'
              )}.`,
              whatsWrong: 'Form page does not set /Tabs /S (Use Document Structure).',
              userImpact: 'Tab key order follows raw annotation insertion order rather than the logical tag tree.',
              howToFix: {
                acrobatPro: 'Page Thumbnails > Page Properties > Tab Order > select "Use Document Structure".',
                word: 'Set Tab Order to Document Structure in Acrobat Pro.',
                inDesign: 'Enable "Use Structure for Tab Order" in Page Properties / Interactive PDF export.',
              },
            })
          );
        }

        if (page.formFields.length > 1) {
          const visualSorted = [...page.formFields].sort((a, b) => {
            const rowDelta = a.bbox.yPct - b.bbox.yPct;
            if (Math.abs(rowDelta) > 2.5) return rowDelta;
            return a.bbox.xPct - b.bbox.xPct;
          });
          const outOfOrder = page.formFields.filter(
            (f, idx) => visualSorted[idx]?.annotId !== f.annotId
          );

          if (outOfOrder.length > 0) {
            findings.push(
              createFinding(this, {
                status: 'Needs Human Review',
                confidence: 65,
                reviewReasonCode: 'CONFLICTING_SIGNALS',
                toolSuggestedVerdict: page.tabsEntry === 'S' ? 'Needs Human Review' : 'Fail',
                severity: 'Moderate',
                languagePackUsed: context.profile.languagePackUsed,
                detectedLanguage: page.detectedLanguage,
                pageNumber: page.pageNumber,
                elementPath: `/Page[${page.pageNumber}]/Annots`,
                boundingBox: outOfOrder[0].bbox,
                evidence: `/Tabs=${JSON.stringify(page.tabsEntry ?? 'missing')}, Annotation order [${page.formFields
                  .slice(0, 6)
                  .map((f) => f.name || f.annotId)
                  .join(' -> ')}] conflicts with visual top-to-bottom order [${visualSorted
                  .slice(0, 6)
                  .map((f) => f.name || f.annotId)
                  .join(' -> ')}].`,
                whatsWrong: 'Widget annotation insertion order conflicts with top-to-bottom visual layout.',
                whyUnsure: 'Multi-column or bilingual side-by-side forms can legitimately follow column-first visual reading order.',
                reviewQuestion: `On Page ${page.pageNumber}, does pressing Tab move focus in the logical reading order (including bilingual EN/FR columns)?`,
                reviewChecklist: [
                  `Press Tab sequentially across all fields on Page ${page.pageNumber} in Adobe Reader.`,
                  'Confirm focus never jumps unexpectedly across columns.',
                ],
                userImpact: 'Keyboard users jump unpredictably across controls.',
                howToFix: {
                  acrobatPro: 'In Prepare Form > Fields list, drag fields into visual reading order and set Tab Order = Use Document Structure.',
                  word: 'Reorder form controls in Acrobat Prepare Form.',
                  inDesign: 'Reorder controls in Structure / Tags pane and set Tab Order to Structure.',
                },
              })
            );
          }
        }
      }

      if (findings.length === 0) {
        return [
          createFinding(this, {
            status: 'Pass',
            confidence: 92,
            languagePackUsed: context.profile.languagePackUsed,
            detectedLanguage: context.profile.detectedLanguage,
            elementPath: '/AcroForm',
            evidence: `${fields.length} form field(s) across ${pagesWithForms.length} page(s) have /Tabs /S and matching visual order.`,
            whatsWrong: 'Automated tab order and visual widget order align.',
            userImpact: 'Keyboard focus follows visual layout cleanly.',
            howToFix: { acrobatPro: 'No action required.', word: 'No action required.', inDesign: 'No action required.' },
          }),
        ];
      }

      return findings;
    },
  },
];
