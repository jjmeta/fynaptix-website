import { next } from "@vercel/functions";

const COOKIE = "bots_auth";
const MAX_AGE_SEC = 60 * 60 * 24 * 14;

export const config = {
  matcher: ["/bots", "/bots/:path*"],
};

function env(name) {
  const value = process.env[name];
  return typeof value === "string" ? value : "";
}

function configured() {
  return env("BOTS_PASSWORD").length > 0 && env("BOTS_AUTH_SECRET").length > 0;
}

function noStore(headers) {
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return headers;
}

function html(body, status) {
  return new Response(body, {
    status,
    headers: noStore(
      new Headers({
        "Content-Type": "text/html; charset=utf-8",
      })
    ),
  });
}

function safeNext(url) {
  const path = url.pathname + url.search;
  if (path === "/bots" || path.startsWith("/bots/") || path.startsWith("/bots?")) {
    if (url.pathname === "/bots/logout") return "/bots/";
    return path;
  }
  return "/bots/";
}

function cookieHeader(value, maxAge, secure) {
  const parts = [
    COOKIE + "=" + value,
    "Path=/bots",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=" + maxAge,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function readCookie(request) {
  const raw = request.headers.get("cookie") || "";
  const parts = raw.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === COOKIE) return part.slice(idx + 1).trim();
  }
  return "";
}

function bytesToB64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmac(secret, payload) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return bytesToB64Url(new Uint8Array(sig));
}

async function digest(text) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToB64Url(new Uint8Array(hash));
}

async function passwordsMatch(given, expected) {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return timingSafeEqual(a, b);
}

async function issueToken() {
  const exp = String(Math.floor(Date.now() / 1000) + MAX_AGE_SEC);
  const sig = await hmac(env("BOTS_AUTH_SECRET"), "v1." + exp);
  return exp + "." + sig;
}

async function tokenValid(token) {
  const dot = token.indexOf(".");
  if (dot < 1) return false;
  const exp = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!/^\d+$/.test(exp) || !sig) return false;
  if (Number(exp) * 1000 < Date.now()) return false;
  const expected = await hmac(env("BOTS_AUTH_SECRET"), "v1." + exp);
  return timingSafeEqual(sig, expected);
}

function page(title, message, form) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <meta name="robots" content="noindex, nofollow"/>
  <title>${title}</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0E0E0E;color:#F2F0EB;font:16px/1.45 Archivo,system-ui,sans-serif}
    main{width:min(420px,calc(100% - 32px));border:1px solid #2A2A2A;background:#161616;padding:28px}
    .kicker{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#FF5A1F;font-weight:800}
    h1{margin:8px 0 10px;font-size:28px;letter-spacing:-.03em}
    p{margin:0 0 18px;color:#B7B3AC}
    label{display:block;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#B7B3AC;margin-bottom:6px}
    input{width:100%;box-sizing:border-box;background:#0E0E0E;border:1px solid #2A2A2A;color:#F2F0EB;padding:12px;font:inherit}
    button{margin-top:14px;width:100%;border:0;background:#FF5A1F;color:#0E0E0E;font-weight:800;padding:12px;cursor:pointer}
    .err{color:#E07A6A;margin:0 0 14px}
  </style>
</head>
<body>
  <main>
    <div class="kicker">Fynaptix</div>
    <h1>Paper books</h1>
    <p>${message}</p>
    ${form}
  </main>
</body>
</html>`;
}

function loginForm(action, error) {
  return page(
    "Fynaptix · Paper books",
    "This paper-trading desk is password protected.",
    `${error ? '<p class="err">That password did not match.</p>' : ""}
    <form method="post" action="${action}">
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus/>
      <button type="submit">Sign in</button>
    </form>`
  );
}

function unavailablePage() {
  return page(
    "Fynaptix · Paper books",
    "Bots access is not configured. Set BOTS_PASSWORD and BOTS_AUTH_SECRET in Vercel, then redeploy.",
    ""
  );
}

async function handleLogin(request, url) {
  const secure = url.protocol === "https:";
  let password = "";
  const type = request.headers.get("content-type") || "";
  try {
    if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
      const form = await request.formData();
      password = String(form.get("password") || "");
    } else {
      const text = await request.text();
      password = new URLSearchParams(text).get("password") || "";
    }
  } catch (err) {
    password = "";
  }
  const ok = await passwordsMatch(password, env("BOTS_PASSWORD"));
  if (!ok) {
    return html(loginForm(safeNext(url), true), 401);
  }
  const headers = noStore(new Headers({ Location: safeNext(url) }));
  headers.append("Set-Cookie", cookieHeader(await issueToken(), MAX_AGE_SEC, secure));
  return new Response(null, { status: 303, headers });
}

function logout(url) {
  const secure = url.protocol === "https:";
  const headers = noStore(new Headers({ Location: "/bots/" }));
  headers.append("Set-Cookie", cookieHeader("", 0, secure));
  return new Response(null, { status: 303, headers });
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/bots")) return next();

  if (!configured()) {
    return html(unavailablePage(), 503);
  }

  if (url.pathname === "/bots/logout") {
    return logout(url);
  }

  if (request.method === "POST") {
    return handleLogin(request, url);
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: noStore(new Headers()),
    });
  }

  if (await tokenValid(readCookie(request))) {
    return next();
  }

  return html(loginForm(safeNext(url), false), 401);
}
