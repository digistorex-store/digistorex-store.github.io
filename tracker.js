/**
 * DigiStoreX Real-Time Visitor, Attribution & Sales Telemetry Tracker
 * Connects index.html, product.html, and success.html to admin.html
 */
(function () {
  const NTFY_TOPIC = "dgx_telemetry_boyg37558_v1";
  const NTFY_URL = "https://ntfy.sh/" + NTFY_TOPIC;
  const LOCAL_EVENTS_KEY = "dgx_admin_events_v1";
  const ADMIN_FLAG_KEY = "dgx_is_admin";
  const SESSION_ID_KEY = "dgx_session_id";
  const SESSION_SOURCE_KEY = "dgx_session_source";
  const SESSION_GEO_KEY = "dgx_session_geo";
  const RECORDED_ORDERS_KEY = "dgx_recorded_orders";

  function safeGet(storage, key) {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeSet(storage, key, val) {
    try {
      storage.setItem(key, val);
    } catch {
      // Ignore storage quota errors
    }
  }

  function safeRemove(storage, key) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore
    }
  }

  // Handle ?admin=1 / ?admin=0 flag immediately
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("admin") === "1") {
    safeSet(localStorage, ADMIN_FLAG_KEY, "1");
  } else if (urlParams.get("admin") === "0") {
    safeRemove(localStorage, ADMIN_FLAG_KEY);
  }

  function isAdminMode() {
    return safeGet(localStorage, ADMIN_FLAG_KEY) === "1";
  }

  function getSessionId() {
    let sid = safeGet(sessionStorage, SESSION_ID_KEY);
    if (!sid) {
      sid = "ses_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      safeSet(sessionStorage, SESSION_ID_KEY, sid);
    }
    return sid;
  }

  function normalizeSource(raw) {
    const s = (raw || "").toLowerCase();
    if (!s) return "Direct";
    if (s.includes("instagram") || s.includes("ig")) return "Instagram";
    if (s.includes("facebook") || s.includes("fb.") || s === "fb" || s.includes("fbclid")) return "Facebook";
    if (s.includes("pinterest") || s.includes("pin.it")) return "Pinterest";
    if (s.includes("telegram") || s.includes("t.me")) return "Telegram";
    if (s.includes("google")) return "Google";
    if (s.includes("youtube") || s.includes("youtu.be")) return "YouTube";
    if (s.includes("tiktok")) return "TikTok";
    if (s.includes("twitter") || s.includes("x.com") || s.includes("t.co")) return "X / Twitter";
    return "Direct";
  }

  function detectTrafficSource() {
    const utm =
      urlParams.get("utm_source") ||
      urlParams.get("source") ||
      urlParams.get("src") ||
      urlParams.get("ref");
    if (utm) {
      const normalized = normalizeSource(utm);
      safeSet(sessionStorage, SESSION_SOURCE_KEY, normalized);
      return normalized;
    }
    if (urlParams.get("fbclid")) {
      safeSet(sessionStorage, SESSION_SOURCE_KEY, "Facebook");
      return "Facebook";
    }
    const cached = safeGet(sessionStorage, SESSION_SOURCE_KEY);
    if (cached) return cached;

    const ref = document.referrer || "";
    const detected = normalizeSource(ref);
    safeSet(sessionStorage, SESSION_SOURCE_KEY, detected);
    return detected;
  }

  const EUROPE_CODES = new Set([
    "GB", "UK", "DE", "FR", "IT", "ES", "NL", "BE", "SE", "NO", "DK", "FI",
    "PL", "PT", "AT", "CH", "IE", "CZ", "GR", "HU", "RO", "UA", "BG", "HR", "SK"
  ]);

  function classifyRegion(countryCode, countryName) {
    const cc = (countryCode || "").toUpperCase();
    const cn = (countryName || "").toLowerCase();
    if (cc === "US" || cn.includes("united states")) return "USA";
    if (cc === "IN" || cn === "india") return "India";
    if (EUROPE_CODES.has(cc)) return "Europe";
    if (cc === "CA" || cc === "AU" || cc === "NZ") return "USA / Tier-1";
    return "Other";
  }

  function inferGeoFromTimezone() {
    let tz = "";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {
      tz = "";
    }
    if (tz.includes("Kolkata") || tz.includes("Calcutta") || tz.startsWith("Asia/India")) {
      return { country: "India", countryCode: "IN", region: "India", city: "", flag: "🇮🇳" };
    }
    if (tz.startsWith("America/")) {
      return { country: "United States", countryCode: "US", region: "USA", city: "", flag: "🇺🇸" };
    }
    if (tz.startsWith("Europe/")) {
      return { country: "Europe", countryCode: "EU", region: "Europe", city: "", flag: "🇪🇺" };
    }
    return { country: "Unknown", countryCode: "UN", region: "Other", city: "", flag: "🌍" };
  }

  function codeToFlag(cc) {
    if (!cc || cc.length !== 2) return "🌍";
    const upper = cc.toUpperCase();
    if (upper === "EU") return "🇪🇺";
    try {
      return String.fromCodePoint(...[...upper].map((c) => 127397 + c.charCodeAt(0)));
    } catch {
      return "🌍";
    }
  }

  async function resolveGeo() {
    const cachedRaw = safeGet(sessionStorage, SESSION_GEO_KEY);
    if (cachedRaw) {
      try {
        return JSON.parse(cachedRaw);
      } catch {
        // Fallback below
      }
    }

    try {
      const res = await fetch("https://ipwho.is/", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data && data.success !== false && data.country) {
          const geo = {
            country: data.country,
            countryCode: data.country_code || "UN",
            region: classifyRegion(data.country_code, data.country),
            city: data.city || "",
            flag: codeToFlag(data.country_code),
          };
          safeSet(sessionStorage, SESSION_GEO_KEY, JSON.stringify(geo));
          return geo;
        }
      }
    } catch {
      // Try backup provider
    }

    try {
      const res2 = await fetch("https://ipapi.co/json/", { cache: "no-store" });
      if (res2.ok) {
        const d2 = await res2.json();
        if (d2 && d2.country_name) {
          const geo = {
            country: d2.country_name,
            countryCode: d2.country_code || "UN",
            region: classifyRegion(d2.country_code, d2.country_name),
            city: d2.city || "",
            flag: codeToFlag(d2.country_code),
          };
          safeSet(sessionStorage, SESSION_GEO_KEY, JSON.stringify(geo));
          return geo;
        }
      }
    } catch {
      // Fallback to timezone
    }

    const fallback = inferGeoFromTimezone();
    safeSet(sessionStorage, SESSION_GEO_KEY, JSON.stringify(fallback));
    return fallback;
  }

  function saveEventLocally(evt) {
    try {
      const existing = JSON.parse(safeGet(localStorage, LOCAL_EVENTS_KEY) || "[]");
      if (!existing.some((item) => item.id === evt.id)) {
        existing.push(evt);
        if (existing.length > 2000) existing.splice(0, existing.length - 2000);
        safeSet(localStorage, LOCAL_EVENTS_KEY, JSON.stringify(existing));
      }
    } catch {
      // Ignore
    }
  }

  function dispatchEvent(evt) {
    saveEventLocally(evt);
    try {
      fetch(NTFY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Title: "DGX_" + evt.type,
        },
        body: JSON.stringify(evt),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Ignore network errors cleanly
    }
  }

  function formatLocalDate(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  async function buildAndSend(type, extra = {}, forceRecord = false) {
    if (isAdminMode() && !forceRecord) {
      return null;
    }

    const now = new Date();
    const geo = await resolveGeo();
    const source = extra.source || detectTrafficSource();
    const evt = {
      id: "evt_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7),
      type,
      ts: now.getTime(),
      date: formatLocalDate(now),
      time: now.toTimeString().slice(0, 8),
      sessionId: getSessionId(),
      page: window.location.pathname.split("/").pop() || "index.html",
      productId: extra.productId || "",
      productName: extra.productName || "",
      amount: Number(extra.amount || 0),
      orderId: extra.orderId || "",
      paymentMethod: extra.paymentMethod || "",
      source,
      country: geo.country,
      countryCode: geo.countryCode,
      region: geo.region,
      city: geo.city,
      flag: geo.flag,
    };

    dispatchEvent(evt);
    return evt;
  }

  function trackSale(details = {}) {
    const orderId =
      details.orderId ||
      "DGX-" + Math.random().toString(36).substring(2, 8).toUpperCase();

    try {
      const recorded = JSON.parse(safeGet(localStorage, RECORDED_ORDERS_KEY) || "[]");
      if (recorded.includes(orderId)) return Promise.resolve(null);
      recorded.push(orderId);
      safeSet(localStorage, RECORDED_ORDERS_KEY, JSON.stringify(recorded.slice(-500)));
    } catch {
      // Continue
    }

    return buildAndSend(
      "sale",
      {
        orderId,
        productId: details.productId || "bundle",
        productName: details.productName || "DigiStoreX Digital Order",
        amount: Number(details.amount || 0),
        paymentMethod: details.paymentMethod || "PayPal",
      },
      Boolean(details.forceRecord)
    );
  }

  function injectAdminBar() {
    if (!isAdminMode()) return;
    if (document.getElementById("dgx-admin-bar")) return;

    const bar = document.createElement("div");
    bar.id = "dgx-admin-bar";
    bar.style.cssText = [
      "position:sticky",
      "top:0",
      "z-index:99999",
      "background:linear-gradient(90deg,#0f172a,#1e1b4b)",
      "border-bottom:2px solid #f59e0b",
      "color:#f8fafc",
      "padding:8px 18px",
      "display:flex",
      "align-items:center",
      "justify-content:space-between",
      "flex-wrap:wrap",
      "gap:10px",
      "font-family:Plus Jakarta Sans,Inter,sans-serif",
      "font-size:13px",
      "box-shadow:0 4px 20px rgba(0,0,0,0.45)",
    ].join(";");

    const prodId = urlParams.get("id");
    const baseHref = window.location.href.split("?")[0];
    const igLink = prodId
      ? `${baseHref}?id=${encodeURIComponent(prodId)}&utm_source=instagram`
      : `${baseHref}?utm_source=instagram`;

    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;">
        <span style="background:#f59e0b;color:#000;font-weight:800;padding:2px 9px;border-radius:99px;font-size:11px;">ADMIN MODE</span>
        <span style="color:#cbd5e1;">You are browsing as Store Admin (your visits are excluded from customer stats).</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <a href="admin.html" style="background:#3b82f6;color:#fff;text-decoration:none;font-weight:700;padding:5px 12px;border-radius:7px;font-size:12px;">📊 Admin Dashboard</a>
        <button id="dgxCopyIgLinkBtn" type="button" style="background:#1e293b;border:1px solid #475569;color:#e2e8f0;font-weight:600;padding:5px 12px;border-radius:7px;font-size:12px;cursor:pointer;">📸 Copy IG Tracked Link</button>
        <button id="dgxExitAdminBtn" type="button" style="background:rgba(239,68,68,0.18);border:1px solid rgba(239,68,68,0.45);color:#fca5a5;font-weight:600;padding:5px 12px;border-radius:7px;font-size:12px;cursor:pointer;">Exit Admin</button>
      </div>
    `;

    document.body.insertBefore(bar, document.body.firstChild);

    const copyBtn = document.getElementById("dgxCopyIgLinkBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(igLink).then(() => {
            copyBtn.textContent = "✓ Copied!";
            setTimeout(() => {
              copyBtn.textContent = "📸 Copy IG Tracked Link";
            }, 2000);
          });
        }
      });
    }

    const exitBtn = document.getElementById("dgxExitAdminBtn");
    if (exitBtn) {
      exitBtn.addEventListener("click", () => {
        safeRemove(localStorage, ADMIN_FLAG_KEY);
        window.location.href = baseHref + (prodId ? `?id=${encodeURIComponent(prodId)}` : "");
      });
    }
  }

  function autoTrackCurrentPage() {
    const pageName = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    injectAdminBar();

    if (pageName.includes("admin")) {
      return;
    }

    if (pageName.includes("product")) {
      const pid = urlParams.get("id") || "luts-pack";
      const titleEl = document.getElementById("productTitle");
      const priceEl = document.getElementById("productPrice");
      const name = titleEl ? titleEl.textContent.trim() : pid;
      const price = priceEl ? Number((priceEl.textContent || "").replace(/[^0-9.]/g, "")) : 0;
      buildAndSend("product_view", { productId: pid, productName: name, amount: price });
      return;
    }

    if (pageName.includes("success")) {
      const orderId = urlParams.get("order_id");
      const amount = Number(urlParams.get("amount") || 0);
      const pid = urlParams.get("id") || "bundle";
      const pname = urlParams.get("name") || "DigiStoreX Digital Order";
      if (orderId) {
        trackSale({
          orderId,
          productId: pid,
          productName: decodeURIComponent(pname),
          amount,
          paymentMethod: "PayPal",
        });
      } else {
        buildAndSend("page_view");
      }
      return;
    }

    // Storefront home visit
    buildAndSend("page_view");
  }

  window.DigiStoreTracker = {
    NTFY_URL,
    LOCAL_EVENTS_KEY,
    ADMIN_FLAG_KEY,
    isAdminMode,
    detectTrafficSource,
    trackCheckoutStart: (productId, productName, amount) =>
      buildAndSend("checkout_click", { productId, productName, amount }),
    trackSale,
    sendCustomEvent: buildAndSend,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoTrackCurrentPage);
  } else {
    autoTrackCurrentPage();
  }
})();
