import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface AiAuditRequestBody {
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
  imageBase64: string;
  mimeType?: string;
  extractedText: string;
  structureSummary: string;
  figures: Array<{ index: number; alt: string; actualText: string }>;
  links: Array<{ text: string; contents: string; url: string }>;
  formFields: Array<{ name: string; tu: string; type: string; required: boolean }>;
  isTagged: boolean;
}

const AI_AUDIT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    checks: {
      type: Type.ARRAY,
      description: 'Results for the 7 AI-assisted WCAG 2.1 accessibility checks for this PDF page.',
      items: {
        type: Type.OBJECT,
        properties: {
          checkId: {
            type: Type.STRING,
            description:
              'One of: ai-alt-text-quality, ai-reading-order, ai-heading-semantics, ai-color-contrast, ai-color-alone, ai-text-reflow-sensory, ai-links-forms-clarity',
          },
          applicable: {
            type: Type.BOOLEAN,
            description: 'False if this page has no elements relevant to the check (e.g., no images for alt text check).',
          },
          verdict: {
            type: Type.STRING,
            description: 'Must be "Needs Human Review" or "Flagged suggestion". Never return Pass.',
          },
          suggestedVerdict: {
            type: Type.STRING,
            description: 'Tool suggested outcome for reviewer consideration: "Pass", "Fail", or "Needs Human Review".',
          },
          reviewQuestion: {
            type: Type.STRING,
            description: 'Specific, actionable verification question for the human QA reviewer.',
          },
          confidence: {
            type: Type.STRING,
            description: 'High, Medium, or Low',
          },
          confidenceScore: {
            type: Type.INTEGER,
            description: 'Integer confidence score from 0 to 100.',
          },
          reasoning: {
            type: Type.STRING,
            description: 'Concise visual and structural reasoning citing specific observed elements on the page.',
          },
          evidence: {
            type: Type.STRING,
            description: 'Exact text, color pairing, tag role, or visual artifact observed on the page.',
          },
          whatsWrong: {
            type: Type.STRING,
            description: 'Clear summary of the potential barrier or verification question for QA.',
          },
          userImpact: {
            type: Type.STRING,
            description: 'How a screen reader, low-vision, color-blind, or keyboard user experiences this issue.',
          },
          remediationAcrobat: {
            type: Type.STRING,
            description: 'Actionable remediation steps in Adobe Acrobat Pro.',
          },
          remediationWord: {
            type: Type.STRING,
            description: 'Actionable remediation steps in Microsoft Word source document.',
          },
          remediationInDesign: {
            type: Type.STRING,
            description: 'Actionable remediation steps in Adobe InDesign source document.',
          },
          boundingBox: {
            type: Type.OBJECT,
            description: 'Optional normalized 0-100 percentage coordinates of the flagged region on the page.',
            properties: {
              xPct: { type: Type.NUMBER },
              yPct: { type: Type.NUMBER },
              wPct: { type: Type.NUMBER },
              hPct: { type: Type.NUMBER },
            },
          },
        },
        required: [
          'checkId',
          'applicable',
          'verdict',
          'suggestedVerdict',
          'reviewQuestion',
          'confidence',
          'confidenceScore',
          'reasoning',
          'evidence',
          'whatsWrong',
          'userImpact',
          'remediationAcrobat',
          'remediationWord',
          'remediationInDesign',
        ],
      },
    },
  },
  required: ['checks'],
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiAvailable: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') });
  });

  app.post('/api/ai-audit', async (req: Request, res: Response) => {
    try {
      const body = req.body as AiAuditRequestBody;
      if (!body || typeof body.pageNumber !== 'number' || !body.imageBase64) {
        res.status(400).json({ error: 'Missing required pageNumber or imageBase64 payload.' });
        return;
      }

      const ai = getGeminiClient();

      const promptText = `You are a strict PDF accessibility auditor specializing in WCAG 2.1 Level AA, PDF/UA-1 (ISO 14289-1), and Matterhorn Protocol 1.1.
Analyze Page ${body.pageNumber} (${Math.round(body.pageWidth)}x${Math.round(body.pageHeight)} pt) using both the rendered page image AND the extracted PDF metadata below.

CRITICAL RULES:
1. WCAG 2.1 Level AA ONLY. Never cite WCAG 2.2-only criteria (2.4.11, 2.5.7, 2.5.8, 3.3.7, 3.3.8).
2. Never invent text or tags not present in the image or context.
3. Verdict MUST be either "Needs Human Review" or "Flagged suggestion". Never claim full compliance or Pass.
4. Provide a concrete "reviewQuestion" for the human QA reviewer and a "suggestedVerdict" ("Pass", "Fail", or "Needs Human Review").
5. Evaluate ALL 7 checkIds below. Set applicable=false ONLY if that element type truly does not appear on this page (e.g., no images/charts/icons for ai-alt-text-quality, no links or forms for ai-links-forms-clarity).

The 7 required checkIds:
- "ai-alt-text-quality": WCAG 1.1.1 — Compare visible images, charts, logos, and diagrams on the page against the extracted Figure Alt/ActualText values. Flag missing, vague, inaccurate, or overly verbose alt text, or charts needing long descriptions.
- "ai-reading-order": WCAG 1.3.2 — Compare visual layout (multi-column text, sidebars, callout boxes, headers/footers) with the extracted tag structure sequence. Flag potential reading-order mismatches.
- "ai-heading-semantics": WCAG 1.3.1, 2.4.6 — Identify visually prominent headings (larger/bold/colored titles) and check if they appear to be tagged as headings (H1-H6) vs plain paragraphs (P) or untagged.
- "ai-color-contrast": WCAG 1.4.3, 1.4.11 — Inspect foreground/background contrast for body text, large text, colored callouts, buttons, form borders, and chart/icon graphics. Flag low-contrast pairings (<4.5:1 normal text, <3:1 large text/UI/graphics).
- "ai-color-alone": WCAG 1.4.1 — Check if status indicators, required form fields, links, chart series, or callouts rely solely on color without text labels, patterns, or icons.
- "ai-text-reflow-sensory": WCAG 1.4.4, 1.4.10, 1.3.3, 1.3.4 — Assess small/dense text, fixed multi-column/table layouts affecting zoom/reflow, instructions relying on shape/size/location ("click the red box on the right"), or forced landscape/orientation lock.
- "ai-links-forms-clarity": WCAG 2.4.4, 3.3.2, 3.3.3, 3.3.4 — Evaluate link purpose in surrounding context and clarity of form labels, instructions, required markers, and validation guidance.

Extracted PDF Context for Page ${body.pageNumber}:
- Document Tagged: ${body.isTagged ? 'Yes' : 'No'}
- Extracted Text Preview (first 3000 chars):
${(body.extractedText || '').slice(0, 3000) || '[No selectable text extracted on this page]'}

- Structure Tag Sequence Summary:
${(body.structureSummary || '').slice(0, 2000) || '[No structure tree on this page]'}

- Figures on Page (${body.figures?.length || 0}):
${JSON.stringify(body.figures || []).slice(0, 1200)}

- Links on Page (${body.links?.length || 0}):
${JSON.stringify(body.links || []).slice(0, 1200)}

- AcroForm Fields on Page (${body.formFields?.length || 0}):
${JSON.stringify(body.formFields || []).slice(0, 1200)}`;

      const cleanBase64 = body.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: body.mimeType || 'image/jpeg',
                data: cleanBase64,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction:
            'You are an objective, standards-compliant PDF accessibility auditor. Return only valid JSON matching the schema. Keep reasoning concise, factual, and strictly grounded in the page image and provided PDF structure context.',
          responseMimeType: 'application/json',
          responseSchema: AI_AUDIT_RESPONSE_SCHEMA,
        },
      });

      const rawText = (response.text ?? '{"checks":[]}').trim();
      const parsed = JSON.parse(rawText) as { checks?: unknown[] };
      res.json({ pageNumber: body.pageNumber, checks: parsed.checks ?? [] });
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const statusCode = errObj?.status && errObj.status >= 400 && errObj.status < 600 ? errObj.status : 500;
      res.status(statusCode).json({
        error: errObj?.message || 'Failed to complete AI-assisted page audit.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PDF Accessibility Auditor server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
