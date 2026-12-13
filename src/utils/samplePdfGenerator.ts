import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  PDFString,
  StandardFonts,
  endMarkedContent,
  rgb,
} from 'pdf-lib';

function setFieldTooltip(field: unknown, tooltip: string): void {
  const f = field as { acroField?: { dict: PDFDict } };
  if (f?.acroField?.dict) {
    f.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText(tooltip));
  }
}

function setFieldValidateAlert(
  pdfDoc: PDFDocument,
  field: unknown,
  alertMessage: string
): void {
  const f = field as { acroField?: { dict: PDFDict } };
  if (!f?.acroField?.dict) return;

  const jsAction = pdfDoc.context.obj({
    S: PDFName.of('JavaScript'),
    JS: PDFHexString.fromText(`if (!event.value) { app.alert("${alertMessage}"); }`),
  });
  const aaDict = pdfDoc.context.obj({
    V: jsAction,
  });
  f.acroField.dict.set(PDFName.of('AA'), aaDict);
}

function setCatalogLangAndDisplayTitle(pdfDoc: PDFDocument, lang: string): void {
  pdfDoc.catalog.set(PDFName.of('Lang'), PDFString.of(lang));
  pdfDoc.catalog.set(
    PDFName.of('ViewerPreferences'),
    pdfDoc.context.obj({ DisplayDocTitle: PDFBool.True })
  );
}

/**
 * 1. Sample English Static AcroForm PDF with intentional issues:
 * - Missing /TU on Work Email ("Text1")
 * - Asterisk-only required field indicator
 * - Bare "Submit" button without action context
 * - Date field missing YYYY-MM-DD hint
 * - JS app.alert error validation
 */
export async function generateSampleEnFormPdf(): Promise<{ bytes: Uint8Array; fileName: string }> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Quarterly Benefits Enrollment Form (EN)');
  pdfDoc.setAuthor('QA Sample Generator');
  setCatalogLangAndDisplayTitle(pdfDoc, 'en-US');

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const page1 = pdfDoc.addPage([612, 792]);
  page1.drawText('2026 Employee Benefits Enrollment (English Form)', {
    x: 56,
    y: 720,
    size: 20,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page1.drawText(
    'Please review plan options carefully. Note: Payment and consent confirmation is required.',
    {
      x: 56,
      y: 684,
      size: 11,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.33),
    }
  );

  // Add a Link annotation with generic text "click here"
  page1.drawText('For plan rates, click here to open the benefits portal.', {
    x: 56,
    y: 656,
    size: 11,
    font: fontRegular,
    color: rgb(0.12, 0.25, 0.68),
  });
  const linkAnnot = pdfDoc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Link'),
    Rect: [132, 652, 186, 668],
    Border: [0, 0, 0],
    A: { Type: PDFName.of('Action'), S: PDFName.of('URI'), URI: PDFString.of('https://example.org/rates') },
  });
  const existingAnnots = page1.node.lookupMaybe(PDFName.of('Annots'), PDFArray) ?? pdfDoc.context.obj([]);
  existingAnnots.push(pdfDoc.context.register(linkAnnot));
  page1.node.set(PDFName.of('Annots'), existingAnnots);

  const page2 = pdfDoc.addPage([612, 792]);
  page2.drawText('Applicant Details (Static AcroForm - EN)', {
    x: 56,
    y: 724,
    size: 16,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });

  const form = pdfDoc.getForm();

  // Field 1: Required asterisk-only
  page2.drawText('Full Name *', { x: 56, y: 670, size: 11, font: fontBold });
  const nameField = form.createTextField('applicant_full_name');
  nameField.addToPage(page2, { x: 200, y: 662, width: 240, height: 22 });
  nameField.enableRequired();
  setFieldTooltip(nameField, 'Applicant full legal name');
  setFieldValidateAlert(pdfDoc, nameField, 'Error: Please enter your Full Name.');

  // Field 2: Missing /TU + Vague name "Text1"
  page2.drawText('Work Email', { x: 56, y: 626, size: 11, font: fontBold });
  const emailField = form.createTextField('Text1');
  emailField.addToPage(page2, { x: 200, y: 618, width: 240, height: 22 });

  // Field 3: Date field missing format hint
  page2.drawText('Date of Birth', { x: 56, y: 582, size: 11, font: fontBold });
  const dobField = form.createTextField('birth_date');
  dobField.addToPage(page2, { x: 200, y: 574, width: 160, height: 22 });
  setFieldTooltip(dobField, 'Date of Birth');

  // Field 4: Radio group
  page2.drawText('Plan Selection', { x: 56, y: 536, size: 11, font: fontBold });
  const radioGroup = form.createRadioGroup('plan_tier');
  radioGroup.addOptionToPage('Yes', page2, { x: 200, y: 532, width: 14, height: 14 });
  page2.drawText('Yes', { x: 220, y: 534, size: 10, font: fontRegular });
  radioGroup.addOptionToPage('No', page2, { x: 270, y: 532, width: 14, height: 14 });
  page2.drawText('No', { x: 290, y: 534, size: 10, font: fontRegular });
  setFieldTooltip(radioGroup, 'Confirm enrollment in standard plan');

  // Field 5: Bare "Submit" button with vague name Button1
  const submitBtn = form.createButton('Button1');
  submitBtn.addToPage('Submit', page2, { x: 200, y: 472, width: 120, height: 26 });

  const bytes = await pdfDoc.save();
  return { bytes: new Uint8Array(bytes), fileName: 'Sample-EN-Benefits-Form.pdf' };
}

/**
 * 2. Sample French Static AcroForm PDF with accented characters and intentional issues:
 * - Accented labels: "Prénom", "Numéro de téléphone", "Date de naissance", "Courriel", "Statut civil"
 * - Wrong-language EN tooltip ("First name") on French field "Prénom"
 * - Vague French name "Texte1" + missing /TU on "Courriel"
 * - Radio group "Statut civil" with mismatched English option labels Yes/No
 * - Missing AAAA-MM-JJ format hint
 * - Button named "Cliquez ici" / vague "Bouton1"
 * - JS app.alert error message in French
 */
export async function generateSampleFrFormPdf(): Promise<{ bytes: Uint8Array; fileName: string }> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Formulaire de demande de prestations (FR)');
  pdfDoc.setAuthor('Générateur QA');
  setCatalogLangAndDisplayTitle(pdfDoc, 'fr-CA');

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const page1 = pdfDoc.addPage([612, 792]);
  page1.drawText('Demande de prestations 2026 (Formulaire en français)', {
    x: 56,
    y: 724,
    size: 18,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page1.drawText(
    'Veuillez remplir tous les renseignements personnels ci-dessous. Signature et déclaration requises.',
    {
      x: 56,
      y: 696,
      size: 11,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.33),
    }
  );

  const form = pdfDoc.getForm();

  // Field 1: French label "Prénom *" with wrong English /TU "First name"
  page1.drawText('Prénom *', { x: 56, y: 650, size: 11, font: fontBold });
  const prenom = form.createTextField('prenom_demandeur');
  prenom.addToPage(page1, { x: 230, y: 642, width: 220, height: 22 });
  prenom.enableRequired();
  setFieldTooltip(prenom, 'First name of applicant');
  setFieldValidateAlert(pdfDoc, prenom, 'Erreur : Veuillez saisir votre Prénom.');

  // Field 2: Accented label with matching accented /TU
  page1.drawText('Numéro de téléphone', { x: 56, y: 606, size: 11, font: fontBold });
  const tel = form.createTextField('numero_telephone');
  tel.addToPage(page1, { x: 230, y: 598, width: 220, height: 22 });
  setFieldTooltip(tel, 'Numéro de téléphone (XXX) XXX-XXXX');

  // Field 3: Missing AAAA-MM-JJ hint
  page1.drawText('Date de naissance', { x: 56, y: 562, size: 11, font: fontBold });
  const dob = form.createTextField('date_naissance');
  dob.addToPage(page1, { x: 230, y: 554, width: 160, height: 22 });
  setFieldTooltip(dob, 'Date de naissance (YYYY-MM-DD)');

  // Field 4: Vague "Texte1" + missing /TU
  page1.drawText('Courriel (obligatoire)', { x: 56, y: 518, size: 11, font: fontBold });
  const email = form.createTextField('Texte1');
  email.addToPage(page1, { x: 230, y: 510, width: 220, height: 22 });

  // Field 5: Radio group "Statut civil" with mismatched EN choices
  page1.drawText('Statut civil : Conjoint?', { x: 56, y: 472, size: 11, font: fontBold });
  const radio = form.createRadioGroup('statut_civil');
  radio.addOptionToPage('Yes', page1, { x: 230, y: 468, width: 14, height: 14 });
  page1.drawText('Yes', { x: 250, y: 470, size: 10, font: fontRegular });
  radio.addOptionToPage('No', page1, { x: 300, y: 468, width: 14, height: 14 });
  page1.drawText('No', { x: 320, y: 470, size: 10, font: fontRegular });
  setFieldTooltip(radio, 'Statut civil du demandeur');

  // Field 6: Vague French button "Bouton1" / "Cliquez ici"
  const btn = form.createButton('Bouton1');
  btn.addToPage('Cliquez ici', page1, { x: 230, y: 410, width: 130, height: 26 });

  const bytes = await pdfDoc.save();
  return { bytes: new Uint8Array(bytes), fileName: 'Sample-FR-Demande-Formulaire.pdf' };
}

/**
 * 3. Sample Bilingual (EN & FR side-by-side) PDF Form:
 * Contains both English and French fields in one document with mixed errors.
 */
export async function generateSampleBilingualFormPdf(): Promise<{ bytes: Uint8Array; fileName: string }> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Bilingual Registration Form / Formulaire bilingue');
  pdfDoc.setAuthor('QA Sample Generator');
  setCatalogLangAndDisplayTitle(pdfDoc, 'en-CA');

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const page = pdfDoc.addPage([612, 792]);
  page.drawText('Registration Form / Formulaire d\'inscription', {
    x: 48,
    y: 726,
    size: 18,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText('English Section (Please enter required details) | Section française (Veuillez remplir)', {
    x: 48,
    y: 696,
    size: 10,
    font: fontRegular,
    color: rgb(0.25, 0.3, 0.4),
  });

  const form = pdfDoc.getForm();

  // Left Column: EN
  page.drawText('First Name (required)', { x: 48, y: 650, size: 10, font: fontBold });
  const enFirst = form.createTextField('en_first_name');
  enFirst.addToPage(page, { x: 48, y: 622, width: 220, height: 22 });
  enFirst.enableRequired();
  setFieldTooltip(enFirst, 'First Name (required)');

  page.drawText('Postal Code (A1A 1A1)', { x: 48, y: 584, size: 10, font: fontBold });
  const enPostal = form.createTextField('en_postal_code');
  enPostal.addToPage(page, { x: 48, y: 556, width: 160, height: 22 });
  setFieldTooltip(enPostal, 'Postal Code (A1A 1A1)');

  // Right Column: FR
  page.drawText('Prénom (obligatoire)', { x: 320, y: 650, size: 10, font: fontBold });
  const frFirst = form.createTextField('fr_prenom');
  frFirst.addToPage(page, { x: 320, y: 622, width: 220, height: 22 });
  frFirst.enableRequired();
  setFieldTooltip(frFirst, 'Prénom (obligatoire)');

  // Intentional mismatch: FR visible label "Courriel" with EN /TU "Email address"
  page.drawText('Courriel', { x: 320, y: 584, size: 10, font: fontBold });
  const frEmail = form.createTextField('Texte1');
  frEmail.addToPage(page, { x: 320, y: 556, width: 220, height: 22 });
  setFieldTooltip(frEmail, 'Email address for confirmation');

  const submitEn = form.createButton('submit_en');
  submitEn.addToPage('Submit Registration', page, { x: 48, y: 492, width: 150, height: 26 });
  setFieldTooltip(submitEn, 'Submit Registration Form');

  const submitFr = form.createButton('soumettre_fr');
  submitFr.addToPage('Soumettre le formulaire', page, { x: 320, y: 492, width: 170, height: 26 });
  setFieldTooltip(submitFr, 'Soumettre le formulaire d\'inscription');

  const bytes = await pdfDoc.save();
  return { bytes: new Uint8Array(bytes), fileName: 'Sample-Bilingual-EN-FR-Form.pdf' };
}

/**
 * 4. Sample Paired EN & FR Forms with intentional structural parity mismatches:
 * - EN has 5 fields; FR has 4 fields
 * - FR field "Courriel" is missing a tooltip (/TU)
 * - FR missing required flag & /Tabs /S mismatch
 */
export async function generateSampleEnFrPairPdfs(): Promise<{
  en: { bytes: Uint8Array; fileName: string };
  fr: { bytes: Uint8Array; fileName: string };
}> {
  const buildSide = async (isFr: boolean) => {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.setTitle(isFr ? 'Demande de compte client' : 'Customer Account Application');
    setCatalogLangAndDisplayTitle(pdfDoc, isFr ? 'fr-CA' : 'en-CA');

    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const page = pdfDoc.addPage([612, 792]);
    if (!isFr) {
      page.node.set(PDFName.of('Tabs'), PDFName.of('S'));
    }

    page.drawText(
      isFr ? 'Demande de compte client (Version FR)' : 'Customer Account Application (EN Version)',
      { x: 56, y: 724, size: 18, font: fontBold, color: rgb(0.06, 0.09, 0.16) }
    );

    const form = pdfDoc.getForm();

    page.drawText(isFr ? 'Prénom (obligatoire)' : 'First Name (required)', {
      x: 56,
      y: 668,
      size: 11,
      font: fontBold,
    });
    const f1 = form.createTextField(isFr ? 'prenom' : 'first_name');
    f1.addToPage(page, { x: 220, y: 660, width: 220, height: 22 });
    f1.enableRequired();
    setFieldTooltip(f1, isFr ? 'Prénom (obligatoire)' : 'First Name (required)');

    page.drawText(isFr ? 'Courriel (obligatoire)' : 'Email (required)', {
      x: 56,
      y: 622,
      size: 11,
      font: fontBold,
    });
    const f2 = form.createTextField(isFr ? 'courriel' : 'email');
    f2.addToPage(page, { x: 220, y: 614, width: 220, height: 22 });
    if (!isFr) {
      f2.enableRequired();
      setFieldTooltip(f2, 'Email (required)');
    }
    // Intentional parity defect on FR: missing /TU on Courriel + missing Required flag!

    page.drawText(
      isFr ? 'Téléphone (XXX) XXX-XXXX' : 'Phone (XXX) XXX-XXXX',
      { x: 56, y: 576, size: 11, font: fontBold }
    );
    const f3 = form.createTextField(isFr ? 'telephone' : 'phone');
    f3.addToPage(page, { x: 220, y: 568, width: 220, height: 22 });
    setFieldTooltip(
      f3,
      isFr ? 'Numéro de téléphone (XXX) XXX-XXXX' : 'Phone number (XXX) XXX-XXXX'
    );

    if (!isFr) {
      page.drawText('Postal Code (A1A 1A1)', { x: 56, y: 530, size: 11, font: fontBold });
      const f4 = form.createTextField('postal_code');
      f4.addToPage(page, { x: 220, y: 522, width: 160, height: 22 });
      setFieldTooltip(f4, 'Postal Code (A1A 1A1)');
    }

    const btn = form.createButton(isFr ? 'soumettre' : 'submit');
    btn.addToPage(isFr ? 'Soumettre la demande' : 'Submit Application', page, {
      x: 220,
      y: 468,
      width: 170,
      height: 26,
    });
    setFieldTooltip(btn, isFr ? 'Soumettre la demande' : 'Submit Application');

    const bytes = await pdfDoc.save();
    return {
      bytes: new Uint8Array(bytes),
      fileName: isFr ? 'Sample-Pair-FR.pdf' : 'Sample-Pair-EN.pdf',
    };
  };

  const [en, fr] = await Promise.all([buildSide(false), buildSide(true)]);
  return { en, fr };
}

/**
 * 5. Sample Basic / Layout Accessibility Issues Tagged PDF:
 * Intentionally tests everyday Adobe-style layout & tag issues:
 * - Logo <Figure> placed inside a layout <Table><TR><TD> with missing /Alt
 * - Two <H1> headings placed on the exact same horizontal line ("2026 Client Summary" & "Section Overview")
 * - Skipped heading level (<H1> -> <H3> missing <H2>)
 * - Missing DisplayDocTitle = true
 * - Valid <L> / <LI> list + <P> body text + /Lang = en-US
 */
export async function generateSampleBasicLayoutPdf(): Promise<{
  bytes: Uint8Array;
  fileName: string;
}> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('2026 Client Summary & Accessibility Layout Sample');
  pdfDoc.setAuthor('QA Sample Generator');
  pdfDoc.catalog.set(PDFName.of('Lang'), PDFString.of('en-US'));
  pdfDoc.catalog.set(PDFName.of('MarkInfo'), pdfDoc.context.obj({ Marked: PDFBool.True }));

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Minimal valid 1x1 navy PNG (68 bytes) for a real raster XObject logo
  const logoPngBytes = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0x60, 0x60, 0x98, 0x00,
    0x00, 0x00, 0x05, 0x00, 0x01, 0x75, 0x44, 0x57, 0x87, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
    0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  const logoImg = await pdfDoc.embedPng(logoPngBytes);

  const page = pdfDoc.addPage([612, 792]);
  page.node.set(PDFName.of('StructParents'), PDFNumber.of(0));
  page.node.set(PDFName.of('Tabs'), PDFName.of('S'));

  const bdc = (tag: string, mcid: number) =>
    PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
      PDFName.of(tag),
      `<< /MCID ${mcid} >>`,
    ]);

  // MCID 0: Logo inside layout table cell (no /Alt)
  page.pushOperators(bdc('Figure', 0));
  page.drawImage(logoImg, { x: 56, y: 716, width: 96, height: 28 });
  page.pushOperators(endMarkedContent());

  // MCID 1 & 2: Two <H1> headings on the exact same horizontal line (y = 660)
  page.pushOperators(bdc('H1', 1));
  page.drawText('2026 Client Summary', {
    x: 56,
    y: 660,
    size: 18,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.pushOperators(endMarkedContent());

  page.pushOperators(bdc('H1', 2));
  page.drawText('Section Overview', {
    x: 310,
    y: 660,
    size: 18,
    font: fontBold,
    color: rgb(0.12, 0.25, 0.58),
  });
  page.pushOperators(endMarkedContent());

  // MCID 3: Skipped heading level (<H3> directly after <H1>)
  page.pushOperators(bdc('H3', 3));
  page.drawText('Account Highlights', {
    x: 56,
    y: 616,
    size: 14,
    font: fontBold,
    color: rgb(0.15, 0.2, 0.3),
  });
  page.pushOperators(endMarkedContent());

  // MCID 4: Standard body paragraph
  page.pushOperators(bdc('P', 4));
  page.drawText(
    'This tagged sample PDF demonstrates common layout-table logo and same-line heading issues.',
    {
      x: 56,
      y: 584,
      size: 11,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.33),
    }
  );
  page.pushOperators(endMarkedContent());

  // MCID 5-8: Clean tagged <L> list (<LI> > <Lbl> + <LBody>)
  page.pushOperators(bdc('Lbl', 5));
  page.drawText('1.', { x: 64, y: 552, size: 11, font: fontBold });
  page.pushOperators(endMarkedContent());
  page.pushOperators(bdc('LBody', 6));
  page.drawText('Logos should sit on their own Figure line with Alt text.', {
    x: 84,
    y: 552,
    size: 11,
    font: fontRegular,
  });
  page.pushOperators(endMarkedContent());

  page.pushOperators(bdc('Lbl', 7));
  page.drawText('2.', { x: 64, y: 532, size: 11, font: fontBold });
  page.pushOperators(endMarkedContent());
  page.pushOperators(bdc('LBody', 8));
  page.drawText('Secondary headings on the same line should step down from H1 to H2.', {
    x: 84,
    y: 532,
    size: 11,
    font: fontRegular,
  });
  page.pushOperators(endMarkedContent());

  // MCID 9: Low-contrast + sensory-only instruction paragraph
  page.pushOperators(bdc('P', 9));
  page.drawText('Note: Click the red button on the right to submit your response.', {
    x: 56,
    y: 492,
    size: 11,
    font: fontRegular,
    color: rgb(0.68, 0.68, 0.68),
  });
  page.pushOperators(endMarkedContent());

  // Build StructTreeRoot + ParentTree
  const structTreeRootDict = pdfDoc.context.obj({
    Type: PDFName.of('StructTreeRoot'),
  });
  const structTreeRootRef = pdfDoc.context.register(structTreeRootDict);

  const docElemDict = pdfDoc.context.obj({
    Type: PDFName.of('StructElem'),
    S: PDFName.of('Document'),
    P: structTreeRootRef,
    Pg: page.ref,
  });
  const docElemRef = pdfDoc.context.register(docElemDict);

  const makeElem = (
    role: string,
    parentRef: typeof docElemRef,
    kids: Array<PDFNumber | typeof docElemRef> = []
  ) => {
    const dict = pdfDoc.context.obj({
      Type: PDFName.of('StructElem'),
      S: PDFName.of(role),
      P: parentRef,
      Pg: page.ref,
      ...(kids.length === 1 ? { K: kids[0] } : kids.length > 1 ? { K: kids } : {}),
    });
    return { dict, ref: pdfDoc.context.register(dict) };
  };

  // Layout table wrapping logo Figure (intentional issue)
  const layoutTable = makeElem('Table', docElemRef);
  const layoutRow = makeElem('TR', layoutTable.ref);
  const layoutCell = makeElem('TD', layoutRow.ref);
  const logoFigure = makeElem('Figure', layoutCell.ref, [PDFNumber.of(0)]);
  layoutCell.dict.set(PDFName.of('K'), logoFigure.ref);
  layoutRow.dict.set(PDFName.of('K'), layoutCell.ref);
  layoutTable.dict.set(PDFName.of('K'), layoutRow.ref);

  // Same-line H1s & skipped H3 & P
  const h1Left = makeElem('H1', docElemRef, [PDFNumber.of(1)]);
  const h1Right = makeElem('H1', docElemRef, [PDFNumber.of(2)]);
  const h3Node = makeElem('H3', docElemRef, [PDFNumber.of(3)]);
  const pNode = makeElem('P', docElemRef, [PDFNumber.of(4)]);

  // Clean List L > LI > Lbl + LBody
  const listNode = makeElem('L', docElemRef);
  const li1 = makeElem('LI', listNode.ref);
  const lbl1 = makeElem('Lbl', li1.ref, [PDFNumber.of(5)]);
  const lbody1 = makeElem('LBody', li1.ref, [PDFNumber.of(6)]);
  li1.dict.set(PDFName.of('K'), pdfDoc.context.obj([lbl1.ref, lbody1.ref]));

  const li2 = makeElem('LI', listNode.ref);
  const lbl2 = makeElem('Lbl', li2.ref, [PDFNumber.of(7)]);
  const lbody2 = makeElem('LBody', li2.ref, [PDFNumber.of(8)]);
  li2.dict.set(PDFName.of('K'), pdfDoc.context.obj([lbl2.ref, lbody2.ref]));

  listNode.dict.set(PDFName.of('K'), pdfDoc.context.obj([li1.ref, li2.ref]));

  const pSensory = makeElem('P', docElemRef, [PDFNumber.of(9)]);

  docElemDict.set(
    PDFName.of('K'),
    pdfDoc.context.obj([
      layoutTable.ref,
      h1Left.ref,
      h1Right.ref,
      h3Node.ref,
      pNode.ref,
      listNode.ref,
      pSensory.ref,
    ])
  );

  // ParentTree maps MCID 0..9 -> owning StructElem
  const pageParentArray = pdfDoc.context.obj([
    logoFigure.ref,
    h1Left.ref,
    h1Right.ref,
    h3Node.ref,
    pNode.ref,
    lbl1.ref,
    lbody1.ref,
    lbl2.ref,
    lbody2.ref,
    pSensory.ref,
  ]);
  const parentTree = pdfDoc.context.obj({
    Nums: [PDFNumber.of(0), pdfDoc.context.register(pageParentArray)],
  });

  structTreeRootDict.set(PDFName.of('K'), docElemRef);
  structTreeRootDict.set(PDFName.of('ParentTree'), pdfDoc.context.register(parentTree));
  structTreeRootDict.set(PDFName.of('ParentTreeNextKey'), PDFNumber.of(1));

  pdfDoc.catalog.set(PDFName.of('StructTreeRoot'), structTreeRootRef);

  const bytes = await pdfDoc.save();
  return { bytes: new Uint8Array(bytes), fileName: 'Sample-Basic-Layout-Issues.pdf' };
}

/** Backwards-compatible default single sample trigger */
export async function generateSampleAuditPdf(): Promise<{ bytes: Uint8Array; fileName: string }> {
  return generateSampleBasicLayoutPdf();
}
