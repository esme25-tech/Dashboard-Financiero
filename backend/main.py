"""
Dashboard Financiero - Backend (FastAPI)

Expone el endpoint /api/dashboard que agrega datos de:
  - Divisas  -> Frankfurter (API pública)
  - Acciones -> Finnhub (requiere FINNHUB_API_KEY)
  - Cripto   -> CoinGecko (API pública)
  - Oro y Petróleo -> Mockup preparado (OilPriceAPI pendiente de conectar)

Cada fuente va en su propia función y falla de forma aislada: si una API
falla, esa sección se registra en "errors" sin tumbar el resto del servidor.
"""

import asyncio
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

# --- Configuración ---------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent  # backend/
# Se intenta cargar .env tanto desde backend/ como desde la raíz del proyecto.
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")

FINNHUB_API_KEY = os.getenv("FINNHUB_API_KEY", "")
OILPRICE_API_KEY = os.getenv("OILPRICE_API_KEY", "")
COINGECKO_URL = os.getenv("COINGECKO_URL", "https://api.coingecko.com/api/v3").rstrip("/")
CRYPTO_CACHE_TTL = float(os.getenv("CRYPTO_CACHE_TTL", "300"))   # segundos
CRYPTO_TIMEOUT = float(os.getenv("CRYPTO_TIMEOUT", "10"))        # segundos

FRANKFURTER_URL = "https://api.frankfurter.app/latest"
FINNHUB_QUOTE_URL = "https://finnhub.io/api/v1/quote"

STOCKS = ["TSLA", "AAPL", "MSFT", "NVDA", "AMZN", "META"]
CRYPTO = [
    {"id": "bitcoin", "symbol": "BTC"},
    {"id": "ethereum", "symbol": "ETH"},
    {"id": "tether", "symbol": "USDT"},
    {"id": "ripple", "symbol": "XRP"},
    {"id": "solana", "symbol": "SOL"},
]

# Cachés en memoria para CoinGecko: {"expires_at": monotonic, "data": ...}.
_crypto_cache: dict = {"expires_at": 0.0, "data": None}
_bitcoin_history_cache: dict = {"expires_at": 0.0, "data": None}

app = FastAPI(title="Financial Dashboard API")

# CORS abierto para desarrollo (el frontend correrá en otro puerto).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Fuentes de datos ------------------------------------------------------
async def fetch_divisas(client: httpx.AsyncClient) -> list:
    """Divisas USD, EUR, JPY expresadas en MXN usando Frankfurter."""
    params = {"from": "USD", "to": "EUR,JPY,MXN"}
    resp = await client.get(FRANKFURTER_URL, params=params)
    resp.raise_for_status()
    rates = resp.json()["rates"]

    usd_mxn = rates["MXN"]
    return {
        "base": "MXN",
        "USD_MXN": usd_mxn,
        "EUR_MXN": usd_mxn / rates["EUR"],
        "JPY_MXN": usd_mxn / rates["JPY"],
        "source": "frankfurter",
    }


async def _fetch_quote(client: httpx.AsyncClient, symbol: str) -> dict:
    params = {"symbol": symbol, "token": FINNHUB_API_KEY}
    resp = await client.get(FINNHUB_QUOTE_URL, params=params)
    resp.raise_for_status()
    q = resp.json()
    return {
        "symbol": symbol,
        "price": q.get("c"),
        "change": q.get("d"),
        "change_percent": q.get("dp"),
        "previous_close": q.get("pc"),
    }


async def fetch_acciones(client: httpx.AsyncClient) -> list:
    """Cotizaciones de acciones desde Finnhub (una petición por símbolo)."""
    if not FINNHUB_API_KEY:
        raise ValueError("FINNHUB_API_KEY no configurada en .env")
    return await asyncio.gather(*(_fetch_quote(client, s) for s in STOCKS))


async def fetch_cripto(client: httpx.AsyncClient) -> list:
    """Precios en USD de criptomonedas desde CoinGecko, con caché en memoria."""
    now = time.monotonic()

    # Cache hit: devolver datos frescos sin llamar a CoinGecko.
    if _crypto_cache["data"] is not None and now < _crypto_cache["expires_at"]:
        return _crypto_cache["data"]

    ids = ",".join(c["id"] for c in CRYPTO)
    params = {"ids": ids, "vs_currencies": "usd"}

    try:
        resp = await client.get(
            f"{COINGECKO_URL}/simple/price",
            params=params,
            timeout=CRYPTO_TIMEOUT,  # timeout por-request, pisa el global de 15s
        )
        resp.raise_for_status()
        prices = resp.json()
    except Exception as exc:  # noqa: BLE001 - mismo criterio que _safe
        # Si CoinGecko falla y ya tenemos precios (aunque estén vencidos),
        # devolverlos para no dejar la sección de cripto vacía.
        if _crypto_cache["data"] is not None:
            return _crypto_cache["data"]
        raise  # sin caché previa: deja que _safe lo registre en "errors"

    data = [
        {
            "symbol": c["symbol"],
            "id": c["id"],
            "price_usd": prices.get(c["id"], {}).get("usd"),
        }
        for c in CRYPTO
    ]
    _crypto_cache["data"] = data
    _crypto_cache["expires_at"] = now + CRYPTO_CACHE_TTL
    return data


async def fetch_bitcoin_history(client: httpx.AsyncClient) -> list:
    """Historial de 24h de Bitcoin desde CoinGecko, con caché en memoria."""
    now = time.monotonic()

    # Cache hit: devolver datos frescos sin llamar a CoinGecko.
    if _bitcoin_history_cache["data"] is not None and now < _bitcoin_history_cache["expires_at"]:
        return _bitcoin_history_cache["data"]

    params = {"vs_currency": "usd", "days": "1"}
    try:
        resp = await client.get(
            f"{COINGECKO_URL}/coins/bitcoin/market_chart",
            params=params,
            timeout=CRYPTO_TIMEOUT,
        )
        resp.raise_for_status()
        prices = resp.json()["prices"]
    except Exception as exc:  # noqa: BLE001 - mismo criterio que _safe
        # Si CoinGecko falla y ya tenemos historial (aunque esté vencido),
        # devolverlo para no dejar el gráfico vacío.
        if _bitcoin_history_cache["data"] is not None:
            return _bitcoin_history_cache["data"]
        raise  # sin caché previa: deja que el endpoint lo reporte como error

    _bitcoin_history_cache["data"] = prices
    _bitcoin_history_cache["expires_at"] = now + CRYPTO_CACHE_TTL
    return prices


async def fetch_oro(client: httpx.AsyncClient) -> dict:
    # TODO: conectar OilPriceAPI real usando OILPRICE_API_KEY cuando se tenga.
    # OilPriceAPI devuelve XML y requiere suscripción; mientras tanto se usan
    # datos de ejemplo con la misma estructura que devolvería la API real.
    return {
        "name": "Oro (XAU/USD)",
        "price_usd": 2630.50,
        "change_percent": 0.12,
        "unit": "USD/oz",
        "source": "mockup",
    }


async def fetch_petroleo(client: httpx.AsyncClient) -> dict:
    # TODO: conectar OilPriceAPI real usando OILPRICE_API_KEY cuando se tenga.
    return {
        "name": "Crudo WTI",
        "price_usd": 68.90,
        "change_percent": -1.05,
        "unit": "USD/barrel",
        "source": "mockup",
    }


# --- Utilidades ------------------------------------------------------------
async def _safe(name: str, coro):
    """Ejecuta una fuente capturando errores: (nombre, datos | {"error": msg})."""
    try:
        data = await coro
        return name, data
    except Exception as exc:  # noqa: BLE001 - queremos aislar cualquier fallo
        return name, {"error": str(exc)}


# --- Endpoint --------------------------------------------------------------
@app.get("/api/dashboard")
async def dashboard():
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        results = await asyncio.gather(
            _safe("divisas", fetch_divisas(client)),
            _safe("acciones", fetch_acciones(client)),
            _safe("cripto", fetch_cripto(client)),
            _safe("oro", fetch_oro(client)),
            _safe("petroleo", fetch_petroleo(client)),
        )

    data = {}
    errors = {}
    for name, payload in results:
        if isinstance(payload, dict) and "error" in payload:
            errors[name] = payload["error"]
        else:
            data[name] = payload

    return {
        "status": "ok" if data else "error",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "divisas": data.get("divisas"),
        "acciones": data.get("acciones"),
        "cripto": data.get("cripto"),
        "oro": data.get("oro"),
        "petroleo": data.get("petroleo"),
        "errors": errors,
    }


@app.get("/api/bitcoin-history")
async def bitcoin_history():
    """Historial de 24h de Bitcoin (prices: [[timestamp_ms, precio], ...])."""
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            prices = await fetch_bitcoin_history(client)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"CoinGecko no disponible: {exc}")
    return {
        "prices": prices,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
