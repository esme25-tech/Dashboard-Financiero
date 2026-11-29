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
from datetime import datetime, timezone
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# --- Configuración ---------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent  # backend/
# Se intenta cargar .env tanto desde backend/ como desde la raíz del proyecto.
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")

FINNHUB_API_KEY = os.getenv("FINNHUB_API_KEY", "")
OILPRICE_API_KEY = os.getenv("OILPRICE_API_KEY", "")
COINGECKO_URL = os.getenv("COINGECKO_URL", "https://api.coingecko.com/api/v3").rstrip("/")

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
    """Precios en USD de criptomonedas desde CoinGecko."""
    ids = ",".join(c["id"] for c in CRYPTO)
    params = {"ids": ids, "vs_currencies": "usd"}
    resp = await client.get(f"{COINGECKO_URL}/simple/price", params=params)
    resp.raise_for_status()
    prices = resp.json()

    return [
        {
            "symbol": c["symbol"],
            "id": c["id"],
            "price_usd": prices.get(c["id"], {}).get("usd"),
        }
        for c in CRYPTO
    ]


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
