import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const targetUrl = process.argv[2] ?? "http://127.0.0.1:3000/studio/test-lab";
const width = Number(process.argv[3] ?? 390);
const screenshotPath = process.argv[4];
const port = 9500 + Math.floor(Math.random() * 300);
const browser = spawn(edgePath, [
  "--headless=new", "--disable-gpu", "--disable-background-networking", "--no-first-run",
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${path.join(os.tmpdir(), `aureum-test-lab-${process.pid}-${Date.now()}`)}`,
  `--window-size=${width},900`, targetUrl,
], { windowsHide: true, stdio: "ignore" });

try {
  let target;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = targets.find((item) => item.type === "page" && item.url.startsWith("http"));
      if (target) break;
    } catch {
      // Browser startup is pending.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (!target) throw new Error("Browser target did not become ready.");

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    sequence += 1;
    pending.set(sequence, { resolve, reject });
    socket.send(JSON.stringify({ id: sequence, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };

  await call("Runtime.enable");
  await call("Page.enable");
  await call("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  await call("Page.navigate", { url: targetUrl });
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    ready = await evaluate("Boolean(document.querySelector('.testPromptGrid button') && document.querySelector('#test-chat-input'))");
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error("Test widget did not render.");
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  const before = await evaluate("({scrollY: window.scrollY, width: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth})");
  await evaluate("document.querySelector('.testPromptGrid button').click(); true");

  let outcome;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    outcome = await evaluate(`({
      reply: document.querySelector('.testMessage-assistant .testMessageBody > p')?.textContent ?? null,
      facts: [...document.querySelectorAll('.testEvidenceSources li')].map((item) => item.textContent),
      error: document.querySelector('.testChatError')?.textContent ?? null,
      userCount: document.querySelectorAll('.testMessage-user').length,
      scrollY: window.scrollY,
      width: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    })`);
    if (outcome.reply || outcome.error) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!outcome?.reply) throw new Error(outcome?.error ?? `No assistant reply appeared: ${JSON.stringify(outcome)}`);
  if (!outcome.facts.includes("fact.price.studio.starting")) throw new Error("Studio fact evidence missing.");
  if (outcome.facts.some((id) => id.includes("food-court"))) throw new Error("Unrelated fact appeared.");
  if (before.width > before.viewport || outcome.width > outcome.viewport) throw new Error("Document overflow detected.");
  if (before.scrollY !== 0) throw new Error("Widget scrolled the page before interaction.");
  if (screenshotPath) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const screenshot = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await writeFile(screenshotPath, Buffer.from(screenshot.data, "base64"));
  }
  socket.close();
  process.stdout.write(`${JSON.stringify({ viewport: width, before, outcome, passed: true }, null, 2)}\n`);
} finally {
  browser.kill();
}
