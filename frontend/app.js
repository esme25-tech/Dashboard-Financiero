/**
 * Dashboard Financiero - Lógica del frontend
 *
 * Hace fetch al backend (/api/dashboard) cada 60 segundos y actualiza las
 * tarjetas del HTML sin recargar la página.
 */

/* ===== Configuración ===== */
const API_BASE = "https://dashboard-financiero-cuco.onrender.com";
const API_URL = `${API_BASE}/api/dashboard`;
const BITCOIN_HISTORY_URL = `${API_BASE}/api/bitcoin-history`;
const REFRESH_MS = 60 * 1000; // 60 segundos

/* ===== Referencias al DOM (contenedores de cada sección) ===== */
const containers = {
  divisas: document.getElementById("divisas"),
  acciones: document.getElementById("acciones"),
  cripto: document.getElementById("cripto"),
  commodities: document.getElementById("commodities"),
};
const lastUpdatedEl = document.getElementById("last-updated");
const connectionDot = document.getElementById("connection-dot");
const bitcoinCanvas = document.getElementById("chart-bitcoin");
const stocksCanvas = document.getElementById("chart-stocks");

/* ===== Chart.js: paleta oscura y estado de los gráficos ===== */
const CHART_COLORS = {
  line: "#3b82f6",     // azul para la línea de Bitcoin
  up: "#00ff00",       // verde (subió)
  down: "#ff0000",     // rojo (bajó)
  neutral: "#9e9e9e",  // gris (sin dato / sin cambio)
  grid: "#2e2e2e",     // rejilla sutil
  text: "#9e9e9e",     // color de etiquetas
};

// Configuración global de Chart.js para que siga la paleta oscura.
// Se guarda por si el CDN no cargó (así las tarjetas siguen funcionando).
if (typeof Chart !== "undefined") {
  Chart.defaults.color = CHART_COLORS.text;
  Chart.defaults.borderColor = CHART_COLORS.grid;
  Chart.defaults.font.family = "Segoe UI, system-ui, sans-serif";
}

// Instancias de los gráficos (se crean una vez y luego se actualizan).
let bitcoinChart = null;
let stocksChart = null;

// Último precio de Bitcoin conocido (para simular historial si CoinGecko falla).
let lastBtcPrice = null;

/* ===== Metadatos: nombres amigables por activo ===== */
const DIVISAS = [
  { key: "USD_MXN", symbol: "USD", name: "Dólar / Peso", unit: "MXN" },
  { key: "EUR_MXN", symbol: "EUR", name: "Euro / Peso", unit: "MXN" },
  { key: "JPY_MXN", symbol: "JPY", name: "Yen / Peso", unit: "MXN" },
];

const STOCK_NAMES = {
  TSLA: "Tesla",
  AAPL: "Apple",
  MSFT: "Microsoft",
  NVDA: "NVIDIA",
  AMZN: "Amazon",
  META: "Meta",
};

const CRYPTO_NAMES = {
  BTC: "Bitcoin",
  ETH: "Ethereum",
  USDT: "Tether",
  XRP: "Ripple",
  SOL: "Solana",
};

/* ===== Caché de precios anteriores =====
   La API no devuelve el % de cambio para divisas ni cripto, así que lo
   calculamos comparando el precio actual con el de la petición anterior. */
const previousPrices = {};

/* ==========================================================================
   Formateadores
   ========================================================================== */

/* Formatea un precio según su magnitud (decimales adaptativos). */
function formatPrice(value) {
  if (value == null || !Number.isFinite(value)) return "—";

  const abs = Math.abs(value);
  let digits = 2;
  if (abs > 0 && abs < 1) digits = 4;     // números pequeños: JPY/MXN, XRP, USDT
  else if (abs >= 10000) digits = 0;      // números grandes: BTC

  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/* Formatea la fecha/hora de actualización. */
function formatUpdatedAt(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-MX");
}

/* ==========================================================================
   Cambio (subió / bajó)
   ========================================================================== */

/*
 * Devuelve el % de cambio de un activo.
 * - Si la API ya lo da (explicitPercent), se usa tal cual.
 * - Si no, se calcula contra el precio de la petición anterior.
 */
function computeChange(key, price, explicitPercent = null) {
  if (explicitPercent != null) {
    previousPrices[key] = price; // actualizamos igual, por si más adelante falta
    return explicitPercent;
  }

  const prev = previousPrices[key];
  previousPrices[key] = price;

  if (prev == null || price == null || !Number.isFinite(prev) || !Number.isFinite(price)) {
    return null; // primera carga o dato inválido: sin cambio
  }
  return ((price - prev) / prev) * 100;
}

/*
 * Pinta el indicador de cambio en un elemento.
 * Se usa color (verde/rojo) + flecha (▲/▼) + signo (+/−) para no depender
 * solo del color.
 */
function setChange(el, percent) {
  el.classList.remove("up", "down", "neutral");
  el.textContent = "—";

  if (percent == null || !Number.isFinite(percent)) {
    el.classList.add("neutral");
    return;
  }

  const isUp = percent > 0;
  const isDown = percent < 0;
  el.classList.add(isUp ? "up" : isDown ? "down" : "neutral");

  const arrow = isUp ? "▲" : isDown ? "▼" : "";
  const sign = isUp ? "+" : isDown ? "−" : "";
  el.textContent = `${arrow} ${sign}${Math.abs(percent).toFixed(2)}%`;
}

/* ==========================================================================
   Construcción de tarjetas
   ========================================================================== */

/* Crea una tarjeta para un activo con: nombre, símbolo, precio y cambio. */
function createCard({ name, symbol, price, unit, changePercent }) {
  const card = document.createElement("article");
  card.className = "card";

  // Fila superior: nombre + símbolo (badge)
  const top = document.createElement("div");
  top.className = "card-top";

  const nameEl = document.createElement("h3");
  nameEl.className = "asset-name";
  nameEl.textContent = name;

  const symbolEl = document.createElement("span");
  symbolEl.className = "asset-symbol";
  symbolEl.textContent = symbol;

  top.append(nameEl, symbolEl);

  // Precio actual
  const priceEl = document.createElement("p");
  priceEl.className = "price";
  priceEl.textContent = formatPrice(price);

  // Fila inferior: cambio + unidad
  const bottom = document.createElement("div");
  bottom.className = "card-bottom";

  const changeEl = document.createElement("span");
  changeEl.className = "change";
  setChange(changeEl, changePercent);

  const unitEl = document.createElement("span");
  unitEl.className = "unit";
  unitEl.textContent = unit || "";

  bottom.append(changeEl, unitEl);

  card.append(top, priceEl, bottom);
  return card;
}

/* Tarjeta "No disponible" para secciones que fallaron. */
function placeholderCard(error) {
  const card = document.createElement("article");
  card.className = "card placeholder";

  const title = document.createElement("h3");
  title.className = "asset-name";
  title.textContent = "No disponible";

  const msg = document.createElement("p");
  msg.className = "placeholder-msg";
  msg.textContent = error || "Sin datos";

  card.append(title, msg);
  return card;
}

/* ==========================================================================
   Render de cada sección
   ========================================================================== */

/* Divisas: Frankfurter solo da el tipo de cambio (sin %). Lo calculamos. */
function renderDivisas(data, error) {
  const container = containers.divisas;
  container.innerHTML = "";
  if (!data) {
    container.appendChild(placeholderCard(error));
    return;
  }
  DIVISAS.forEach(({ key, symbol, name, unit }) => {
    const price = data[key];
    const change = computeChange(key, price);
    container.appendChild(createCard({ name, symbol, price, unit, changePercent: change }));
  });
}

/* Acciones: Finnhub ya devuelve change_percent. */
function renderAcciones(data, error) {
  const container = containers.acciones;
  container.innerHTML = "";
  if (!data) {
    container.appendChild(placeholderCard(error));
    return;
  }
  data.forEach((item) => {
    container.appendChild(createCard({
      name: STOCK_NAMES[item.symbol] || item.symbol,
      symbol: item.symbol,
      price: item.price,
      unit: "USD",
      changePercent: item.change_percent,
    }));
  });
}

/* Cripto: CoinGecko no devuelve cambio, lo calculamos contra la petición anterior. */
function renderCripto(data, error) {
  const container = containers.cripto;
  container.innerHTML = "";
  if (!data) {
    container.appendChild(placeholderCard(error));
    return;
  }
  data.forEach((item) => {
    if (item.symbol === "BTC") lastBtcPrice = item.price_usd;
    const change = computeChange(item.symbol, item.price_usd);
    container.appendChild(createCard({
      name: CRYPTO_NAMES[item.symbol] || item.symbol,
      symbol: item.symbol,
      price: item.price_usd,
      unit: "USD",
      changePercent: change,
    }));
  });
}

/* Materias Primas: Oro y Petróleo (dos tarjetas en la misma sección). */
function renderCommodities(oro, petroleo, errors) {
  const container = containers.commodities;
  container.innerHTML = "";

  const items = [
    { data: oro, symbol: "XAU", fallbackName: "Oro", error: errors?.oro },
    { data: petroleo, symbol: "WTI", fallbackName: "Petróleo", error: errors?.petroleo },
  ];

  items.forEach(({ data, symbol, fallbackName, error }) => {
    if (!data) {
      container.appendChild(placeholderCard(error));
      return;
    }
    container.appendChild(createCard({
      name: data.name || fallbackName,
      symbol,
      price: data.price_usd,
      unit: data.unit,
      changePercent: data.change_percent,
    }));
  });
}

/* ==========================================================================
   Gráficos (Chart.js)
   ========================================================================== */

/* Convierte un timestamp (ms) a hora legible, ej. "14:30". */
function formatHour(ms) {
  return new Date(ms).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
}

/* Formatea un valor para los ejes de los gráficos (sin ceros forzados). */
function formatAxis(value) {
  if (value == null || !Number.isFinite(value)) return "";
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/* Estilo oscuro para los tooltips de los gráficos. */
function darkTooltip() {
  return {
    backgroundColor: "#1e1e1e",
    titleColor: "#f0f0f0",
    bodyColor: "#f0f0f0",
    borderColor: "#2e2e2e",
    borderWidth: 1,
    padding: 10,
  };
}

/* Color según la dirección del cambio (verde sube, rojo baja). */
function changeColor(percent) {
  if (percent == null || !Number.isFinite(percent)) return CHART_COLORS.neutral;
  if (percent > 0) return CHART_COLORS.up;
  if (percent < 0) return CHART_COLORS.down;
  return CHART_COLORS.neutral;
}

/* Genera un historial simulado (random walk) por si CoinGecko falla. */
function simulateBitcoinHistory() {
  const base = lastBtcPrice || 60000;
  const now = Date.now();
  const HOUR = 3600 * 1000;
  const points = [];
  let price = base * (1 - Math.random() * 0.04); // empezamos un poco por debajo
  for (let i = 23; i >= 0; i--) {
    price *= 1 + (Math.random() - 0.5) * 0.02; // variación ±1% por hora
    points.push({ time: now - i * HOUR, price });
  }
  return {
    labels: points.map((p) => formatHour(p.time)),
    data: points.map((p) => p.price),
  };
}

/* Obtiene el historial de 24h de Bitcoin desde el backend (que a su vez
   cachea CoinGecko). Si falla, devuelve un historial simulado. */
async function fetchBitcoinHistory() {
  try {
    const res = await fetch(BITCOIN_HISTORY_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const prices = data.prices; // [[timestamp_ms, precio], ...]
    const step = Math.max(1, Math.floor(prices.length / 24)); // ~1 punto por hora
    const sampled = prices.filter((_, i) => i % step === 0);

    return {
      labels: sampled.map(([ms]) => formatHour(ms)),
      data: sampled.map(([, price]) => price),
    };
  } catch (err) {
    console.warn("No se pudo obtener el historial de Bitcoin desde el backend; usando datos simulados:", err);
    return simulateBitcoinHistory();
  }
}

/* Crea (o actualiza) el gráfico de línea del historial de Bitcoin. */
async function updateBitcoinChart() {
  if (typeof Chart === "undefined") return;

  const { labels, data } = await fetchBitcoinHistory();

  const dataset = {
    label: "Bitcoin (USD)",
    data,
    borderColor: CHART_COLORS.line,
    backgroundColor: "rgba(59, 130, 246, 0.15)", // relleno sutil bajo la línea
    fill: true,
    tension: 0.3,
    borderWidth: 2,
    pointRadius: 0,      // línea fina y limpia, sin puntos
    pointHitRadius: 20,  // área de hover amplia
  };

  if (bitcoinChart) {
    bitcoinChart.data.labels = labels;
    bitcoinChart.data.datasets[0] = dataset;
    bitcoinChart.update();
    return;
  }

  bitcoinChart = new Chart(bitcoinCanvas, {
    type: "line",
    data: { labels, datasets: [dataset] },
    options: {
      responsive: true,          // se adapta al ancho del contenedor
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false }, // crosshair al pasar
      plugins: { legend: { display: false }, tooltip: darkTooltip() },
      scales: {
        x: { grid: { display: false } },
        y: {
          beginAtZero: false,
          ticks: { callback: (v) => formatAxis(v) },
        },
      },
    },
  });
}

/* Crea (o actualiza) el gráfico de barras con los precios de las acciones. */
function updateStocksChart(acciones) {
  if (typeof Chart === "undefined") return;
  if (!acciones || !acciones.length) return; // sin datos: dejamos el gráfico como está

  const labels = acciones.map((a) => STOCK_NAMES[a.symbol] || a.symbol);
  const prices = acciones.map((a) => a.price);
  const colors = acciones.map((a) => changeColor(a.change_percent));

  const dataset = {
    label: "Precio (USD)",
    data: prices,
    backgroundColor: colors, // verde/rojo según suba o baje hoy
    borderRadius: 4,
  };

  if (stocksChart) {
    stocksChart.data.labels = labels;
    stocksChart.data.datasets[0] = dataset;
    stocksChart.update();
    return;
  }

  stocksChart = new Chart(stocksCanvas, {
    type: "bar",
    data: { labels, datasets: [dataset] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }, // las etiquetas del eje X identifican cada barra
        tooltip: {
          ...darkTooltip(),
          callbacks: {
            label: (ctx) => {
              const a = acciones[ctx.dataIndex];
              const pct = a.change_percent;
              let pctText = "—";
              if (pct != null && Number.isFinite(pct)) {
                const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
                pctText = `${sign}${Math.abs(pct).toFixed(2)}%`;
              }
              return `${a.symbol}: $${formatPrice(a.price)} (${pctText})`;
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { callback: (v) => formatAxis(v) } },
      },
    },
  });
}

/* ==========================================================================
   Estado de conexión
   ========================================================================== */

function setConnection(ok) {
  connectionDot.classList.toggle("ok", ok);
  connectionDot.classList.toggle("err", !ok);
}

function updateLastUpdated(iso) {
  lastUpdatedEl.textContent = `Actualizado: ${formatUpdatedAt(iso)}`;
}

/* ==========================================================================
   Fetch y bucle de refresco
   ========================================================================== */

/* Obtiene los datos del backend y actualiza todas las secciones. */
async function fetchDashboard() {
  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    renderDivisas(data.divisas, data.errors?.divisas);
    renderAcciones(data.acciones, data.errors?.acciones);
    renderCripto(data.cripto, data.errors?.cripto);
    renderCommodities(data.oro, data.petroleo, data.errors);

    updateStocksChart(data.acciones); // gráfico de barras (precios de acciones)

    updateLastUpdated(data.updated_at);
    setConnection(true);
  } catch (err) {
    setConnection(false);
    console.error("No se pudo obtener el dashboard:", err);
  }
}

/* Arranque: primera carga inmediata + refresco cada 60s. */
function init() {
  refreshAll();
  setInterval(refreshAll, REFRESH_MS);
}

/* Actualiza tarjetas + gráfico de barras + gráfico de línea. */
function refreshAll() {
  fetchDashboard();       // tarjetas + barras (usa /api/dashboard)
  updateBitcoinChart();   // línea (historial 24h de Bitcoin)
}

document.addEventListener("DOMContentLoaded", init);
