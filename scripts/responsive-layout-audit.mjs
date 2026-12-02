import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const browserPath = process.env.AUDIT_BROWSER_PATH || [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find(existsSync);
const targetUrl = process.argv[2] ?? "http://127.0.0.1:3000/";
const viewportWidth = Number(process.argv[3] ?? 390);
const viewportHeight = Number(process.argv[4] ?? 844);
const screenshotPath = process.argv[5];
const auditEmail = process.env.AUDIT_EMAIL?.trim();
const auditPassword = process.env.AUDIT_PASSWORD;
const debugPort = 9300 + Math.floor(Math.random() * 500);
const profilePath = path.join(os.tmpdir(), `aureum-layout-audit-${process.pid}-${Date.now()}`);

const sleep = (duration) => new Promise((resolve) => setTimeout(resolve, duration));

if (!browserPath) {
  throw new Error("No supported Chromium browser was found. Set AUDIT_BROWSER_PATH to an Edge or Chrome executable.");
}

const browser = spawn(browserPath, [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu",
  "--disable-breakpad",
  "--disable-crash-reporter",
  "--disable-software-rasterizer",
  "--disable-background-networking",
  "--no-first-run",
  "--no-default-browser-check",
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profilePath}`,
  `--window-size=${viewportWidth},${viewportHeight}`,
  targetUrl,
], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });

let browserExit = null;
let browserError = null;
let browserStderr = "";
browser.once("exit", (code, signal) => { browserExit = { code, signal }; });
browser.once("error", (error) => { browserError = error; });
browser.stderr?.on("data", (chunk) => {
  if (browserStderr.length < 4_000) browserStderr += String(chunk);
});

async function waitForTarget() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (browserError) throw browserError;
    if (browserExit) {
      const detail = browserStderr.trim() ? ` ${browserStderr.trim()}` : "";
      throw new Error(`Browser exited before DevTools became ready (${JSON.stringify(browserExit)}).${detail}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json`);
      const targets = await response.json();
      const page = targets.find((target) => target.type === "page" && target.url.startsWith("http"));
      if (page) return page;
    } catch {
      // Browser startup is still in progress.
    }
    await sleep(150);
  }
  throw new Error("Edge DevTools target did not become ready.");
}

try {
  const target = await waitForTarget();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });

  const call = (method, params = {}) => new Promise((resolve, reject) => {
    sequence += 1;
    pending.set(sequence, { resolve, reject });
    socket.send(JSON.stringify({ id: sequence, method, params }));
  });

  await call("Runtime.enable");
  await call("Page.enable");
  await call("Emulation.setDeviceMetricsOverride", {
    width: viewportWidth,
    height: viewportHeight,
    deviceScaleFactor: 1,
    mobile: viewportWidth < 768,
  });
  await call("Page.navigate", { url: targetUrl });
  await sleep(1_000);

  const locationResult = await call("Runtime.evaluate", {
    expression: "location.href",
    returnByValue: true,
  });
  const currentUrl = new URL(locationResult.result.value);
  const requestedUrl = new URL(targetUrl);

  if (currentUrl.pathname === "/login" && requestedUrl.pathname !== "/login" && auditEmail && auditPassword) {
    const loginExpression = `(() => {
      const email = document.querySelector('input[name="email"]');
      const password = document.querySelector('input[name="password"]');
      const form = document.querySelector('form');
      if (!(email instanceof HTMLInputElement) || !(password instanceof HTMLInputElement) || !(form instanceof HTMLFormElement)) {
        return false;
      }
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setValue.call(email, ${JSON.stringify(auditEmail)});
      email.dispatchEvent(new Event('input', { bubbles: true }));
      setValue.call(password, ${JSON.stringify(auditPassword)});
      password.dispatchEvent(new Event('input', { bubbles: true }));
      form.requestSubmit();
      return true;
    })()`;
    const loginResult = await call("Runtime.evaluate", { expression: loginExpression, returnByValue: true });
    if (!loginResult.result.value) throw new Error("The login form could not be prepared for the layout audit.");

    for (let attempt = 0; attempt < 60; attempt += 1) {
      await sleep(250);
      const navigationResult = await call("Runtime.evaluate", {
        expression: "({ href: location.href, readyState: document.readyState })",
        returnByValue: true,
      });
      const navigation = navigationResult.result.value;
      if (new URL(navigation.href).pathname !== "/login" && navigation.readyState === "complete") break;
    }
    await call("Page.navigate", { url: targetUrl });
    await sleep(1_000);
  }

  const expression = `(() => {
    const viewport = document.documentElement.clientWidth;
    const dashboardMain = document.querySelector('.dashboardMain');
    const mainContent = document.querySelector('#main-content');
    const mobileNavigation = document.querySelector('.mobileNavigation');
    const failures = [];
    const rectFor = (element) => {
      if (!(element instanceof Element)) return null;
      const rect = element.getBoundingClientRect();
      return {
        width: Math.round(rect.width * 10) / 10,
        height: Math.round(rect.height * 10) / 10,
      };
    };
    const offenders = [...document.querySelectorAll('*')]
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: typeof element.className === 'string' ? element.className : '',
          left: Math.round(rect.left * 10) / 10,
          right: Math.round(rect.right * 10) / 10,
          width: Math.round(rect.width * 10) / 10,
          scrollWidth: element.scrollWidth,
          text: (element.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 80),
        };
      })
      .filter((item) => item.width > 0 && (item.left < -0.5 || item.right > viewport + 0.5))
      .sort((left, right) => right.right - left.right)
      .slice(0, 30);

    const dashboardMainRect = rectFor(dashboardMain);
    const mainContentRect = rectFor(mainContent);
    if (location.pathname === '/login' && ${JSON.stringify(requestedUrl.pathname)} !== '/login') {
      failures.push('Protected route redirected to /login. Supply valid AUDIT_EMAIL and AUDIT_PASSWORD values.');
    }
    if (!dashboardMainRect || dashboardMainRect.width < Math.min(320, viewport * 0.75)) {
      failures.push('.dashboardMain is missing or effectively collapsed.');
    }
    if (!mainContentRect || mainContentRect.width < Math.min(280, viewport * 0.65)) {
      failures.push('#main-content is missing or effectively collapsed.');
    }
    if (document.documentElement.scrollWidth > viewport + 1) {
      failures.push('The document has horizontal overflow.');
    }

    let mobileControls = [];
    if (viewport < 768) {
      if (!(mobileNavigation instanceof HTMLDetailsElement)) {
        failures.push('The mobile navigation drawer is missing.');
      } else {
        const wasOpen = mobileNavigation.open;
        mobileNavigation.open = true;
        mobileControls = [...mobileNavigation.querySelectorAll('summary, a, button')]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
          })
          .map((element) => {
            const rect = element.getBoundingClientRect();
            const name = (element.getAttribute('aria-label') || element.textContent || element.getAttribute('title') || '').trim().replace(/\s+/g, ' ');
            return {
              tag: element.tagName.toLowerCase(),
              name,
              width: Math.round(rect.width * 10) / 10,
              height: Math.round(rect.height * 10) / 10,
            };
          });
        mobileNavigation.open = wasOpen;
        if (!mobileControls.length) failures.push('No visible mobile navigation controls were found.');
        if (mobileControls.some((control) => !control.name)) failures.push('A mobile navigation control has no accessible name.');
        if (mobileControls.some((control) => control.width < 44 || control.height < 44)) failures.push('A mobile navigation target is smaller than 44 by 44 pixels.');
      }
    }

    return {
      pass: failures.length === 0,
      failures,
      url: location.href,
      innerWidth: window.innerWidth,
      clientWidth: viewport,
      documentScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      dashboardMain: dashboardMainRect,
      mainContent: mainContentRect,
      mobileControls,
      offenders,
    };
  })()`;
  const result = await call("Runtime.evaluate", { expression, returnByValue: true });
  const audit = result.result.value;
  process.stdout.write(`${JSON.stringify(audit, null, 2)}\n`);
  if (!audit.pass) process.exitCode = 1;
  if (screenshotPath) {
    const screenshot = await call("Page.captureScreenshot", { format: "png", fromSurface: true });
    await writeFile(screenshotPath, Buffer.from(screenshot.data, "base64"));
  }
  socket.close();
} finally {
  browser.kill();
}
