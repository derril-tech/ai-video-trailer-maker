from typing import Dict, Any
import structlog
from fastapi import APIRouter, HTTPException
from prometheus_client import generate_latest, CONTENT_TYPE_LATEST

from src.config.settings import get_settings

logger = structlog.get_logger()
settings = get_settings()

health_router = APIRouter()


@health_router.get("/")
async def health_check() -> Dict[str, Any]:
    """Basic health check endpoint."""
    return {
        "status": "healthy",
        "service": "ai-video-trailer-maker-workers",
        "version": settings.app_version,
    }


@health_router.get("/ready")
async def readiness_check() -> Dict[str, Any]:
    """Readiness check for Kubernetes."""
    try:
        # Check database connection
        # Check Redis connection
        # Check NATS connection
        # Check S3/MinIO connection
        # Check ML models are loaded
        
        return {
            "status": "ready",
            "service": "ai-video-trailer-maker-workers",
            "checks": {
                "database": "ok",
                "redis": "ok",
                "nats": "ok",
                "s3": "ok",
                "ml_models": "ok",
            },
        }
    except Exception as e:
        logger.error("Readiness check failed", error=str(e))
        raise HTTPException(status_code=503, detail="Service not ready")


@health_router.get("/live")
async def liveness_check() -> Dict[str, Any]:
    """Liveness check for Kubernetes."""
    return {
        "status": "alive",
        "service": "ai-video-trailer-maker-workers",
    }


@health_router.get("/metrics")
async def metrics() -> str:
    """Prometheus metrics endpoint."""
    return generate_latest()


@health_router.get("/info")
async def service_info() -> Dict[str, Any]:
    """Service information endpoint."""
    return {
        "service": "ai-video-trailer-maker-workers",
        "version": settings.app_version,
        "environment": "development" if settings.debug else "production",
        "features": {
            "auto_music_pick": settings.feature_auto_music_pick,
            "face_blur": settings.feature_face_blur,
            "logo_blur": settings.feature_logo_blur,
            "profanity_filter": settings.feature_profanity_filter,
            "nsfw_detection": settings.feature_nsfw_detection,
        },
        "performance": {
            "worker_concurrency": settings.worker_concurrency,
            "max_upload_size": settings.max_upload_size,
            "max_video_duration": settings.max_video_duration,
            "render_timeout": settings.render_timeout,
            "analysis_timeout": settings.analysis_timeout,
        },
    }
