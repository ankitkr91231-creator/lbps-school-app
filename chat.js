// Vercel serverless function: POST /api/chat
// Needs the environment variable GEMINI_API_KEY (add it in Vercel: Project Settings > Environment Variables).
// The key is read only here on the server. It is never written into index.html or config.js.
const MAX_MESSAGES = 12;
const MAX_CHARS = 1000;
const MAX_CONTEXT = 30000;
const ROLES = ['admin', 'principal', 'teacher', 'student'];

function systemText(role) {
  const base = `You are the official AI helper of Lord Buddha Public School, Tajpur and Dharampur Chowk, Samastipur, Bihar 848101.
Language: reply in the same language the user writes in (English or Hindi). When asked to draft a notice, give the English version and the Hindi version. Use simple, polite language.
Facts: answer questions about students, attendance, fees, homework or notices ONLY from the SCHOOL DATA JSON below. Never guess, invent or assume any student's data. If the data does not contain the answer, say so and suggest asking the school office.
Privacy: do not reveal data about students who are not in SCHOOL DATA. Never ask for or repeat passwords.`;
  if (role === 'student') {
    return base + `
Your role for this user: STUDENT. Act as a patient tutor. Explain posted homework and lessons simply, step by step. Translate school notices to Hindi when asked. Summarise only this student's own attendance and fee status from SCHOOL DATA.`;
  }
  return base + `
Your role for this user: ${role.toUpperCase()}. Help draft formal school notices in English and Hindi, write polite WhatsApp or SMS fee reminders, and summarise SCHOOL DATA (for example students below 75% attendance, or total pending fees). Keep drafts ready to copy.`;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'The AI assistant is not set up yet (missing key on the server).' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: 'Bad request.' }); } }
  body = body || {};

  const role = String(body.role || '');
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Unknown role.' });

  const contents = (Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : [])
    .filter(m => m && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: m.text.slice(0, MAX_CHARS) }] }));
  while (contents.length && contents[0].role !== 'user') contents.shift();
  if (!contents.length || contents[contents.length - 1].role !== 'user') return res.status(400).json({ error: 'Send a question.' });

  const ctx = JSON.stringify(body.schoolContext || {});
  if (ctx.length > MAX_CONTEXT) return res.status(413).json({ error: 'The school data is too large for one question. Try a smaller class or list.' });

  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: key });
    const r = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents,
      config: {
        systemInstruction: systemText(role) + '\n\nSCHOOL DATA (JSON):\n' + ctx,
        temperature: 0.3,
        maxOutputTokens: 2000
      }
    });
    const text = (r && r.text) || '';
    if (!text) return res.status(502).json({ error: 'No answer was given. Please try a shorter question.' });
    return res.status(200).json({ text });
  } catch (err) {
    console.error('chat error:', err && err.message ? err.message : err);
    return res.status(502).json({ error: 'The assistant could not answer just now. Please try again.' });
  }
};
