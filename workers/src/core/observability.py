"""
Observability Module - OpenTelemetry spans, Prometheus metrics, structured logging
"""

import os
import time
import logging
from contextlib import contextmanager
from typing import Dict, Any, Optional, Callable
from functools import wraps

from opentelemetry import trace, metrics
from opentelemetry.exporter.jaeger.thrift import JaegerExporter
from opentelemetry.exporter.prometheus import PrometheusExporter
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.requests import RequestsInstrumentor
from opentelemetry.instrumentation.psycopg2 import Psycopg2Instrumentor
from opentelemetry.instrumentation.redis import RedisInstrumentor
from prometheus_client import Counter, Histogram, Gauge, Summary, generate_latest, CONTENT_TYPE_LATEST
import structlog

# Initialize OpenTelemetry
def setup_telemetry(service_name: str = "ai-video-workers"):
    """Setup OpenTelemetry tracing and metrics"""
    
    # Create resource
    resource = Resource.create({
        "service.name": service_name,
        "service.version": os.getenv("APP_VERSION", "1.0.0"),
        "deployment.environment": os.getenv("ENVIRONMENT", "development")
    })
    
    # Setup tracing
    trace_provider = TracerProvider(resource=resource)
    
    # Jaeger exporter for tracing
    jaeger_endpoint = os.getenv("JAEGER_ENDPOINT", "http://localhost:14268/api/traces")
    jaeger_exporter = JaegerExporter(
        agent_host_name=os.getenv("JAEGER_HOST", "localhost"),
        agent_port=int(os.getenv("JAEGER_PORT", "6831"))
    )
    
    trace_provider.add_span_processor(BatchSpanProcessor(jaeger_exporter))
    trace.set_tracer_provider(trace_provider)
    
    # Setup metrics
    prometheus_exporter = PrometheusExporter()
    metric_reader = PeriodicExportingMetricReader(prometheus_exporter)
    meter_provider = MeterProvider(resource=resource, metric_readers=[metric_reader])
    metrics.set_meter_provider(meter_provider)
    
    return trace.get_tracer(__name__), metrics.get_meter(__name__)

# Initialize telemetry
tracer, meter = setup_telemetry()

# Prometheus metrics
class Metrics:
    """Prometheus metrics for video processing"""
    
    def __init__(self):
        # Counters
        self.video_uploads = Counter(
            'video_uploads_total',
            'Total number of video uploads',
            ['worker', 'status']
        )
        
        self.processing_jobs = Counter(
            'processing_jobs_total',
            'Total number of processing jobs',
            ['worker', 'status', 'asset_type']
        )
        
        self.export_jobs = Counter(
            'export_jobs_total',
            'Total number of export jobs',
            ['platform', 'format', 'status']
        )
        
        # Histograms
        self.processing_duration = Histogram(
            'processing_duration_seconds',
            'Processing duration in seconds',
            ['worker', 'asset_type'],
            buckets=[0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 30.0, 60.0, 120.0, 300.0]
        )
        
        self.upload_size = Histogram(
            'upload_size_bytes',
            'Upload file size in bytes',
            ['asset_type'],
            buckets=[1024, 10240, 102400, 1048576, 10485760, 104857600, 1073741824]
        )
        
        self.export_duration = Histogram(
            'export_duration_seconds',
            'Export duration in seconds',
            ['platform', 'format'],
            buckets=[1.0, 5.0, 10.0, 30.0, 60.0, 120.0, 300.0, 600.0]
        )
        
        # Gauges
        self.active_jobs = Gauge(
            'active_jobs',
            'Number of currently active jobs',
            ['worker', 'status']
        )
        
        self.queue_size = Gauge(
            'queue_size',
            'Number of jobs in queue',
            ['worker', 'priority']
        )
        
        # Summaries
        self.memory_usage = Summary(
            'memory_usage_bytes',
            'Memory usage in bytes',
            ['worker']
        )
        
        self.cpu_usage = Summary(
            'cpu_usage_percent',
            'CPU usage percentage',
            ['worker']
        )

# Global metrics instance
metrics = Metrics()

# Structured logging with OpenTelemetry context
def setup_structured_logging():
    """Setup structured logging with OpenTelemetry context"""
    
    def add_otel_context(logger, method_name, event_dict):
        """Add OpenTelemetry context to log entries"""
        span = trace.get_current_span()
        if span.is_recording():
            event_dict["trace_id"] = format(span.get_span_context().trace_id, "032x")
            event_dict["span_id"] = format(span.get_span_context().span_id, "016x")
        return event_dict
    
    structlog.configure(
        processors=[
            structlog.stdlib.filter_by_level,
            structlog.stdlib.add_logger_name,
            structlog.stdlib.add_log_level,
            structlog.stdlib.PositionalArgumentsFormatter(),
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            add_otel_context,
            structlog.processors.JSONRenderer()
        ],
        context_class=dict,
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )

# Initialize structured logging
setup_structured_logging()
logger = structlog.get_logger()

# Span decorators and context managers
@contextmanager
def span_context(name: str, attributes: Optional[Dict[str, Any]] = None):
    """Context manager for creating spans"""
    with tracer.start_as_current_span(name, attributes=attributes or {}) as span:
        try:
            yield span
        except Exception as e:
            span.record_exception(e)
            span.set_status(trace.Status(trace.StatusCode.ERROR, str(e)))
            raise

def trace_function(name: Optional[str] = None, attributes: Optional[Dict[str, Any]] = None):
    """Decorator for tracing functions"""
    def decorator(func: Callable):
        @wraps(func)
        def wrapper(*args, **kwargs):
            span_name = name or f"{func.__module__}.{func.__name__}"
            with span_context(span_name, attributes) as span:
                # Add function arguments as span attributes
                if args:
                    span.set_attribute("function.args", str(args))
                if kwargs:
                    span.set_attribute("function.kwargs", str(kwargs))
                
                start_time = time.time()
                try:
                    result = func(*args, **kwargs)
                    span.set_attribute("function.result", str(result))
                    return result
                except Exception as e:
                    span.record_exception(e)
                    span.set_status(trace.Status(trace.StatusCode.ERROR, str(e)))
                    raise
                finally:
                    duration = time.time() - start_time
                    span.set_attribute("function.duration", duration)
        return wrapper
    return decorator

# Worker-specific tracing functions
def trace_video_processing(asset_id: str, worker_type: str):
    """Create span for video processing operations"""
    return span_context(
        f"{worker_type}.process",
        {
            "asset.id": asset_id,
            "worker.type": worker_type,
            "processing.stage": "start"
        }
    )

def trace_export_operation(asset_id: str, platform: str, format: str):
    """Create span for export operations"""
    return span_context(
        "export.process",
        {
            "asset.id": asset_id,
            "export.platform": platform,
            "export.format": format,
            "export.stage": "start"
        }
    )

def trace_quality_check(asset_id: str, check_type: str):
    """Create span for quality control operations"""
    return span_context(
        "qc.check",
        {
            "asset.id": asset_id,
            "qc.type": check_type,
            "qc.stage": "start"
        }
    )

# Metrics recording functions
def record_processing_metrics(worker: str, asset_type: str, duration: float, status: str = "success"):
    """Record processing metrics"""
    metrics.processing_jobs.labels(worker=worker, status=status, asset_type=asset_type).inc()
    metrics.processing_duration.labels(worker=worker, asset_type=asset_type).observe(duration)

def record_export_metrics(platform: str, format: str, duration: float, status: str = "success"):
    """Record export metrics"""
    metrics.export_jobs.labels(platform=platform, format=format, status=status).inc()
    metrics.export_duration.labels(platform=platform, format=format).observe(duration)

def record_upload_metrics(asset_type: str, size_bytes: int, status: str = "success"):
    """Record upload metrics"""
    metrics.video_uploads.labels(worker="upload", status=status).inc()
    metrics.upload_size.labels(asset_type=asset_type).observe(size_bytes)

def update_active_jobs(worker: str, status: str, count: int):
    """Update active jobs gauge"""
    metrics.active_jobs.labels(worker=worker, status=status).set(count)

def update_queue_size(worker: str, priority: str, size: int):
    """Update queue size gauge"""
    metrics.queue_size.labels(worker=worker, priority=priority).set(size)

def record_resource_usage(worker: str, memory_bytes: int, cpu_percent: float):
    """Record resource usage metrics"""
    metrics.memory_usage.labels(worker=worker).observe(memory_bytes)
    metrics.cpu_usage.labels(worker=worker).observe(cpu_percent)

# Health check metrics
def record_health_check(service: str, status: str, duration: float):
    """Record health check metrics"""
    health_check_counter = Counter(
        'health_check_total',
        'Total number of health checks',
        ['service', 'status']
    )
    health_check_duration = Histogram(
        'health_check_duration_seconds',
        'Health check duration in seconds',
        ['service']
    )
    
    health_check_counter.labels(service=service, status=status).inc()
    health_check_duration.labels(service=service).observe(duration)

# Error tracking
def record_error(error_type: str, worker: str, error_message: str, context: Optional[Dict[str, Any]] = None):
    """Record error metrics and logs"""
    error_counter = Counter(
        'errors_total',
        'Total number of errors',
        ['error_type', 'worker']
    )
    
    error_counter.labels(error_type=error_type, worker=worker).inc()
    
    # Log error with context
    logger.error(
        "Processing error occurred",
        error_type=error_type,
        worker=worker,
        error_message=error_message,
        context=context or {}
    )

# Performance monitoring
class PerformanceMonitor:
    """Performance monitoring utilities"""
    
    def __init__(self, worker_name: str):
        self.worker_name = worker_name
        self.start_time = None
    
    def __enter__(self):
        self.start_time = time.time()
        update_active_jobs(self.worker_name, "active", 1)
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        duration = time.time() - self.start_time
        status = "success" if exc_type is None else "error"
        
        record_processing_metrics(self.worker_name, "video", duration, status)
        update_active_jobs(self.worker_name, "active", 0)
        
        if exc_type is not None:
            record_error(
                error_type=exc_type.__name__,
                worker=self.worker_name,
                error_message=str(exc_val)
            )

# Prometheus metrics endpoint
def get_metrics():
    """Get Prometheus metrics"""
    return generate_latest(), CONTENT_TYPE_LATEST

# FastAPI instrumentation
def instrument_fastapi(app):
    """Instrument FastAPI application with OpenTelemetry"""
    FastAPIInstrumentor.instrument_app(app)
    RequestsInstrumentor().instrument()
    Psycopg2Instrumentor().instrument()
    RedisInstrumentor().instrument()
    
    # Add metrics endpoint
    @app.get("/metrics")
    async def metrics_endpoint():
        """Prometheus metrics endpoint"""
        return get_metrics()

# Utility functions for common operations
def log_processing_start(worker: str, asset_id: str, **kwargs):
    """Log processing start"""
    logger.info(
        "Processing started",
        worker=worker,
        asset_id=asset_id,
        **kwargs
    )

def log_processing_complete(worker: str, asset_id: str, duration: float, **kwargs):
    """Log processing completion"""
    logger.info(
        "Processing completed",
        worker=worker,
        asset_id=asset_id,
        duration=duration,
        **kwargs
    )

def log_processing_error(worker: str, asset_id: str, error: Exception, **kwargs):
    """Log processing error"""
    logger.error(
        "Processing failed",
        worker=worker,
        asset_id=asset_id,
        error=str(error),
        error_type=type(error).__name__,
        **kwargs
    )
