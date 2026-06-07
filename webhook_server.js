// ─────────────────────────────────────────────────────────────────
//  TradingView → Telegram + Google Sheets  Webhook Server
//  Stack : Node.js + Express
//  Deploy: Render.com (free tier) — see SETUP_GUIDE.md
// ─────────────────────────────────────────────────────────────────

const express    = require("express");
const axios      = require("axios");
const { google } = require("googleapis");

const app  = express();
app.use(express.json());

// ── ENV VARS (set these in Render dashboard) ──────────────────────
const TELEGRAM_BOT_TOKEN  = process.env.TELEGRAM_BOT_TOKEN;   // from @BotFather
const TELEGRAM_CHAT_ID    = process.env.TELEGRAM_CHAT_ID;     // your chat/group id
const WEBHOOK_SECRET      = process.env.WEBHOOK_SECRET;       // any random string
const GOOGLE_SHEET_ID     = process.env.GOOGLE_SHEET_ID;      // from sheet URL
const GOOGLE_CREDENTIALS  = process.env.GOOGLE_CREDENTIALS;   // JSON string of service account key

// ── Google Sheets auth ────────────────────────────────────────────
function getSheetsClient() {
  const creds = JSON.parse(GOOGLE_CREDENTIALS);
  const auth  = new google.auth.GoogleAuth({
    credentials: creds,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return google.sheets({ version: "v4", auth });
}

// ── Log signal row to Google Sheet ───────────────────────────────
async function logToSheet(signal) {
  try {
    const sheets = getSheetsClient();
    const row    = [
      signal.time,
      signal.ticker,
      signal.signal,
      signal.price,
      new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
    ];
    await sheets.spreadsheets.values.append({
      spreadsheetId: GOOGLE_SHEET_ID,
      range:         "Sheet1!A:E",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [row] },
    });
    console.log("✅ Logged to Google Sheet:", row);
  } catch (err) {
    console.error("❌ Google Sheets error:", err.message);
  }
}

// ── Send Telegram message ─────────────────────────────────────────
async function sendTelegram(signal) {
  try {
    const emoji = signal.signal === "BUY" ? "🟢" : "🔴";
    const text  =
      `${emoji} *${signal.signal} SIGNAL*\n` +
      `📌 *Stock:* ${signal.ticker}\n` +
      `💰 *Price:* ₹${parseFloat(signal.price).toFixed(2)}\n` +
      `🕐 *Time:* ${signal.time}\n` +
      `📊 *Strategy:* CPR + EMA Ribbon (Daily)`;

    await axios.post(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        chat_id:    TELEGRAM_CHAT_ID,
        text,
        parse_mode: "Markdown",
      }
    );
    console.log("✅ Telegram message sent");
  } catch (err) {
    console.error("❌ Telegram error:", err.message);
  }
}

// ── Webhook endpoint ──────────────────────────────────────────────
// TradingView alert message format (JSON):
// {"ticker":"RELIANCE","signal":"BUY","price":"2450.50","time":"2024-01-15 15:20"}
app.post("/webhook", async (req, res) => {
  // Simple secret check
  const secret = req.headers["x-webhook-secret"] || req.query.secret;
  if (secret !== WEBHOOK_SECRET) {
    console.warn("⚠️  Unauthorized webhook attempt");
    return res.status(401).json({ error: "Unauthorized" });
  }

  const signal = req.body;
  console.log("📩 Received signal:", signal);

  // Validate required fields
  if (!signal.ticker || !signal.signal || !signal.price) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  // Fire both in parallel
  await Promise.all([
    sendTelegram(signal),
    logToSheet(signal),
  ]);

  res.json({ status: "ok", received: signal });
});

// ── Health check ──────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({ status: "running", service: "TradingView Alert Webhook" });
});

// ── Start server ──────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Webhook server running on port ${PORT}`);
});
