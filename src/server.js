import express from "express";
import axios from "axios";
import dotenv from "dotenv";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT ?? 8080);
const EXPECTED_API_KEY = process.env.WEBHOOK_SECRET;
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || "";
const FORWARD_TIMEOUT = Number(process.env.FORWARD_TIMEOUT_MS ?? 1500);
const DATA_DIR = path.join(process.cwd(), "data");
const EVENTS_FILE = path.join(DATA_DIR, "events.log");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

app.use(express.json({ limit: "1mb" }));

function summarizePayload(payload) {
  const ruleId = payload?.rule_id || payload?.ruleId || "unknown";
  const tag = payload?.tag || "(no-tag)";
  const tweets = Array.isArray(payload?.payload) ? payload.payload.length : 0;
  return { ruleId, tag, tweets };
}

async function forwardToN8N(body, requestId) {
  if (!N8N_WEBHOOK_URL) {
    console.warn(`[${requestId}] No N8N_WEBHOOK_URL configured, skipping forward.`);
    return;
  }

  try {
    await axios.post(N8N_WEBHOOK_URL, body, {
      timeout: FORWARD_TIMEOUT,
      headers: { "Content-Type": "application/json" }
    });
    console.log(`[${requestId}] Forwarded payload to n8n.`);
  } catch (error) {
    const message = error.response?.data || error.message;
    console.error(`[${requestId}] Failed to forward to n8n:`, message);
  }
}

function storeEvent(payload, requestId) {
  const entry = {
    requestId,
    receivedAt: new Date().toISOString(),
    payload
  };

  fs.appendFile(EVENTS_FILE, JSON.stringify(entry) + "\n", (err) => {
    if (err) {
      console.error(`[${requestId}] Failed to write event log`, err.message);
    }
  });
}

app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "twitter-webhook" });
});

app.get("/events", (req, res) => {
  fs.readFile(EVENTS_FILE, "utf8", (err, data) => {
    if (err) {
      if (err.code === "ENOENT") {
        return res.json({ events: [] });
      }
      console.error("Failed to read events file", err.message);
      return res.status(500).json({ ok: false, error: "cannot_read_events" });
    }

    const lines = data
      .trim()
      .split("\n")
      .filter(Boolean)
      .slice(-100); // last 100 events

    const events = lines.map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return { corrupted: line };
      }
    });

    res.json({ events });
  });
});

app.post("/webhook", (req, res) => {
  const requestId = crypto.randomUUID();
  const incomingKey = req.header("x-api-key");

  if (EXPECTED_API_KEY && incomingKey !== EXPECTED_API_KEY) {
    console.warn(`[${requestId}] Unauthorized webhook attempt.`);
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }

  const payload = req.body || {};
  const summary = summarizePayload(payload);
  console.log(`[${requestId}] Received rule ${summary.ruleId} (${summary.tag}) with ${summary.tweets} tweets.`);
  storeEvent(payload, requestId);

  // Respond immediately to keep the webhook fast
  res.status(200).json({ ok: true, requestId });

  // Forward asynchronously
  forwardToN8N(payload, requestId).catch((err) => {
    console.error(`[${requestId}] Unexpected forward error:`, err.message);
  });
});

app.use((err, req, res, next) => {
  console.error("Unhandled error", err);
  res.status(500).json({ ok: false, error: "internal_error" });
});

app.listen(PORT, () => {
  console.log(`🚀 Webhook server listening on port ${PORT}`);
  console.log(`   POST /webhook`);
  if (EXPECTED_API_KEY) {
    console.log("🔐 X-API-Key verification enabled");
  } else {
    console.log("⚠️  WEBHOOK_SECRET not set; accepting all requests");
  }
  if (N8N_WEBHOOK_URL) {
    console.log(`🔁 Forwarding to n8n: ${N8N_WEBHOOK_URL}`);
  } else {
    console.log("ℹ️  N8N_WEBHOOK_URL not configured; payloads stay on this service");
  }
});
