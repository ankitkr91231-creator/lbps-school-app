// Vercel serverless function: POST /api/transcribe
// Body: { image: "<base64 JPEG, no prefix>", kind: "question_paper" | "notes" }
// Needs the environment variable GEMINI_API_KEY (set in Vercel, never in index.html).
const MAX_B64 = 6000000;

const BASE = `You convert photos of handwritten school material into clean typed text.
Rules:
1) Copy the words exactly as written. Fix only obvious spelling slips.
2) Keep Hindi text in Hindi (Devanagari).
3) Never invent, add or complete questions or facts. If a word cannot be read, write [unclear].
4) Output plain text only. A line starting with "# " is a heading. A line starting with "- " is a bullet. Keep numbered questions with their numbers. No tables, no code, no comments before or after the text.`;

const KIND = {
  question_paper: 'This is a question paper. Start with the title lines (school, class, subject, exam name, date, time, maximum marks) if they are visible. Then "General instructions" if any. Then the questions, numbered exactly as written, with marks in brackets such as (2) if they are written. Use "# " for section headings.',
  notes: 'These are handwritten notes. Organise them with "# " headings for each topic and "- " bullets for the points, keeping the original order and meaning.'
};

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'The photo feature is not set up yet (missing key on the server).' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: 'Bad request.' }); } }
  body = body || {};

  const image = typeof body.image === 'string' ? body.image : '';
  if (!image) return res.status(400).json({ error: 'Send a photo.' });
  if (image.length > MAX_B64) return res.status(413).json({ error: 'The photo is too large. Try again, or take it a little further away.' });
  if (!KIND[body.kind]) return res.status(400).json({ error: 'Choose question paper or notes.' });

  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: key });
    const r = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts: [
        { inlineData: { mimeType: 'image/jpeg', data: image } },
        { text: BASE + '\n\n' + KIND[body.kind] }
      ] }],
      config: { temperature: 0.1, maxOutputTokens: 4000 }
    });
    const text = (r && r.text) || '';
    if (!text.trim()) return res.status(502).json({ error: 'No text could be read. Try a clearer, brighter photo.' });
    return res.status(200).json({ text });
  } catch (err) {
    console.error('transcribe error:', err && err.message ? err.message : err);
    return res.status(502).json({ error: 'Could not convert the photo just now. Please try again.' });
  }
};
