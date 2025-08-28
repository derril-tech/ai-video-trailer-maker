import asyncio
import logging
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from src.config.settings import get_settings
from src.core.logging import setup_logging
from src.core.health import health_router
from src.workers.probe import probe_router
from src.workers.shot import shot_router
from src.workers.asr import asr_router
from src.workers.vision import vision_router
from src.workers.score import score_router
from src.workers.music import music_router
from src.workers.edit import edit_router
from src.workers.caption import caption_router
from src.workers.render import render_router
from src.workers.qc import qc_router
from src.workers.export import export_router

# Setup structured logging
setup_logging()
logger = structlog.get_logger()

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager."""
    # Startup
    logger.info("Starting AI Video Trailer Maker Workers")
    
    # Initialize connections, load models, etc.
    await initialize_services()
    
    yield
    
    # Shutdown
    logger.info("Shutting down AI Video Trailer Maker Workers")
    await cleanup_services()


async def initialize_services():
    """Initialize all services and connections."""
    try:
        # Initialize database connections
        # Initialize Redis connections
        # Initialize NATS connections
        # Load ML models
        # Initialize S3 client
        logger.info("Services initialized successfully")
    except Exception as e:
        logger.error("Failed to initialize services", error=str(e))
        raise


async def cleanup_services():
    """Cleanup all services and connections."""
    try:
        # Close database connections
        # Close Redis connections
        # Close NATS connections
        # Unload ML models
        logger.info("Services cleaned up successfully")
    except Exception as e:
        logger.error("Failed to cleanup services", error=str(e))


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    app = FastAPI(
        title="AI Video Trailer Maker Workers",
        description="Worker services for AI-powered video trailer generation",
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.debug else None,
        redoc_url="/redoc" if settings.debug else None,
    )

    # Security middleware
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=settings.allowed_hosts,
    )

    # CORS middleware
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Include routers
    app.include_router(health_router, prefix="/health", tags=["health"])
    app.include_router(probe_router, prefix="/probe", tags=["probe"])
    app.include_router(shot_router, prefix="/shot", tags=["shot"])
    app.include_router(asr_router, prefix="/asr", tags=["asr"])
    app.include_router(vision_router, prefix="/vision", tags=["vision"])
    app.include_router(score_router, prefix="/score", tags=["score"])
    app.include_router(music_router, prefix="/music", tags=["music"])
    app.include_router(edit_router, prefix="/edit", tags=["edit"])
    app.include_router(caption_router, prefix="/caption", tags=["caption"])
    app.include_router(render_router, prefix="/render", tags=["render"])
    app.include_router(qc_router, prefix="/qc", tags=["qc"])
    app.include_router(export_router, prefix="/export", tags=["export"])

    @app.get("/")
    async def root():
        return {
            "message": "AI Video Trailer Maker Workers",
            "version": "1.0.0",
            "status": "running",
        }

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.debug,
        log_level=settings.log_level.lower(),
    )
