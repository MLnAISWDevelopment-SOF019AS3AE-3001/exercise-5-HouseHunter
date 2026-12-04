"""Housing-price agent API."""

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

env_path = Path(__file__).parent.parent / ".env.local"
load_dotenv(env_path, override=True)

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

from gaik import __version__ as gaik_version  # noqa: E402

try:
    from routers import agent
except ImportError:
    from api.routers import agent


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Housing-price agent starting...")
    yield
    logger.info("Housing-price agent shutting down...")


app = FastAPI(
    title="Housing price agent",
    description="Agent that answers Helsinki housing-price questions using the deployed prediction model",
    version=gaik_version,
    lifespan=lifespan,
    redirect_slashes=False,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled error: %s", exc, exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
    )


app.include_router(agent.router, prefix="/chat", tags=["agent"])


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "exercise-5-agent"}


@app.get("/")
async def root():
    return {
        "name": "Housing price agent",
        "version": gaik_version,
        "docs": "/docs",
        "chat_model": agent.CHAT_MODEL,
        "modes": list(agent.MODES),
        "endpoints": {
            "health": "/health",
            "chat": "/chat/query - one turn in a selected mode",
        },
    }
