from typing import List, Optional
from pydantic import Field
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application settings."""
    
    # Application
    app_name: str = "AI Video Trailer Maker Workers"
    app_version: str = "1.0.0"
    debug: bool = Field(default=False, env="DEBUG")
    host: str = Field(default="0.0.0.0", env="HOST")
    port: int = Field(default=8000, env="PORT")
    log_level: str = Field(default="INFO", env="LOG_LEVEL")
    
    # Security
    allowed_hosts: List[str] = Field(default=["*"], env="ALLOWED_HOSTS")
    cors_origins: List[str] = Field(default=["*"], env="CORS_ORIGINS")
    
    # Database
    database_url: str = Field(env="DATABASE_URL")
    database_pool_size: int = Field(default=10, env="DATABASE_POOL_SIZE")
    database_pool_timeout: int = Field(default=30, env="DATABASE_POOL_TIMEOUT")
    
    # Redis
    redis_url: str = Field(env="REDIS_URL")
    redis_password: Optional[str] = Field(default=None, env="REDIS_PASSWORD")
    redis_db: int = Field(default=0, env="REDIS_DB")
    
    # NATS
    nats_url: str = Field(env="NATS_URL")
    nats_cluster_id: str = Field(default="ai-video-trailer-maker", env="NATS_CLUSTER_ID")
    nats_client_id: str = Field(default="workers", env="NATS_CLIENT_ID")
    
    # S3/MinIO
    s3_endpoint: str = Field(env="S3_ENDPOINT")
    s3_access_key: str = Field(env="S3_ACCESS_KEY")
    s3_secret_key: str = Field(env="S3_SECRET_KEY")
    s3_bucket: str = Field(env="S3_BUCKET")
    s3_region: str = Field(default="us-east-1", env="S3_REGION")
    s3_force_path_style: bool = Field(default=True, env="S3_FORCE_PATH_STYLE")
    
    # Authentication
    jwt_secret: str = Field(env="JWT_SECRET")
    jwt_expires_in: str = Field(default="15m", env="JWT_EXPIRES_IN")
    
    # External Services
    openai_api_key: Optional[str] = Field(default=None, env="OPENAI_API_KEY")
    openai_model: str = Field(default="gpt-4-turbo-preview", env="OPENAI_MODEL")
    openai_max_tokens: int = Field(default=4000, env="OPENAI_MAX_TOKENS")
    
    # Video Processing
    ffmpeg_path: str = Field(default="/usr/bin/ffmpeg", env="FFMPEG_PATH")
    ffprobe_path: str = Field(default="/usr/bin/ffprobe", env="FFPROBE_PATH")
    gpu_enabled: bool = Field(default=False, env="GPU_ENABLED")
    gpu_device: int = Field(default=0, env="GPU_DEVICE")
    
    # Audio Processing
    whisper_model: str = Field(default="base", env="WHISPER_MODEL")
    whisper_device: str = Field(default="cpu", env="WHISPER_DEVICE")
    whisper_language: str = Field(default="en", env="WHISPER_LANGUAGE")
    
    # Computer Vision
    face_detection_model: str = Field(default="yolov8n-face.pt", env="FACE_DETECTION_MODEL")
    logo_detection_model: str = Field(default="yolov8n.pt", env="LOGO_DETECTION_MODEL")
    saliency_model: str = Field(default="saliency_model.pth", env="SALIENCY_MODEL")
    
    # Monitoring & Observability
    otel_exporter_otlp_endpoint: Optional[str] = Field(default=None, env="OTEL_EXPORTER_OTLP_ENDPOINT")
    otel_service_name: str = Field(default="ai-video-trailer-maker-workers", env="OTEL_SERVICE_NAME")
    sentry_dsn: Optional[str] = Field(default=None, env="SENTRY_DSN")
    
    # Performance
    worker_concurrency: int = Field(default=4, env="WORKER_CONCURRENCY")
    max_upload_size: str = Field(default="2GB", env="MAX_UPLOAD_SIZE")
    max_video_duration: int = Field(default=7200, env="MAX_VIDEO_DURATION")
    render_timeout: int = Field(default=300, env="RENDER_TIMEOUT")
    analysis_timeout: int = Field(default=600, env="ANALYSIS_TIMEOUT")
    
    # Feature Flags
    feature_auto_music_pick: bool = Field(default=True, env="FEATURE_AUTO_MUSIC_PICK")
    feature_face_blur: bool = Field(default=False, env="FEATURE_FACE_BLUR")
    feature_logo_blur: bool = Field(default=False, env="FEATURE_LOGO_BLUR")
    feature_profanity_filter: bool = Field(default=True, env="FEATURE_PROFANITY_FILTER")
    feature_nsfw_detection: bool = Field(default=True, env="FEATURE_NSFW_DETECTION")
    
    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        case_sensitive = False


# Global settings instance
_settings: Optional[Settings] = None


def get_settings() -> Settings:
    """Get the global settings instance."""
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings
