"""
Load Testing & Chaos Engineering Module - GPU unavailability, FFmpeg crash, ASR timeout, DLQ with retries
"""

import asyncio
import random
import time
import psutil
import threading
from typing import Dict, List, Optional, Callable, Any
from dataclasses import dataclass
from enum import Enum
import structlog
from concurrent.futures import ThreadPoolExecutor, as_completed

from .observability import (
    record_error, record_processing_metrics, update_active_jobs,
    span_context, PerformanceMonitor
)

logger = structlog.get_logger()

class FailureType(Enum):
    """Types of failures to simulate"""
    GPU_UNAVAILABLE = "gpu_unavailable"
    FFMPEG_CRASH = "ffmpeg_crash"
    ASR_TIMEOUT = "asr_timeout"
    MEMORY_LEAK = "memory_leak"
    NETWORK_LATENCY = "network_latency"
    DISK_FULL = "disk_full"
    CPU_SPIKE = "cpu_spike"
    RANDOM_FAILURE = "random_failure"

@dataclass
class LoadTestConfig:
    """Configuration for load testing"""
    concurrent_users: int = 10
    duration_seconds: int = 300
    ramp_up_seconds: int = 60
    ramp_down_seconds: int = 60
    failure_rate: float = 0.1  # 10% failure rate
    timeout_seconds: int = 30
    max_retries: int = 3
    backoff_factor: float = 2.0

@dataclass
class ChaosConfig:
    """Configuration for chaos engineering"""
    failure_types: List[FailureType]
    failure_probability: float = 0.05  # 5% chance of failure
    recovery_time_seconds: int = 30
    max_concurrent_failures: int = 2

class DeadLetterQueue:
    """Dead Letter Queue for failed jobs with retry logic"""
    
    def __init__(self, max_retries: int = 3, backoff_factor: float = 2.0):
        self.max_retries = max_retries
        self.backoff_factor = backoff_factor
        self.failed_jobs: Dict[str, Dict[str, Any]] = {}
        self.retry_queue: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
    
    def add_failed_job(self, job_id: str, job_data: Dict[str, Any], error: Exception):
        """Add a failed job to DLQ"""
        with self._lock:
            retry_count = job_data.get('retry_count', 0)
            
            if retry_count < self.max_retries:
                # Calculate backoff delay
                delay = self.backoff_factor ** retry_count
                retry_at = time.time() + delay
                
                job_data['retry_count'] = retry_count + 1
                job_data['last_error'] = str(error)
                job_data['retry_at'] = retry_at
                
                self.retry_queue.append({
                    'job_id': job_id,
                    'job_data': job_data,
                    'retry_at': retry_at
                })
                
                logger.info(
                    "Job added to retry queue",
                    job_id=job_id,
                    retry_count=retry_count + 1,
                    retry_at=retry_at,
                    error=str(error)
                )
            else:
                # Max retries exceeded, move to permanent failure
                self.failed_jobs[job_id] = {
                    'job_data': job_data,
                    'error': str(error),
                    'failed_at': time.time(),
                    'retry_count': retry_count
                }
                
                logger.error(
                    "Job permanently failed",
                    job_id=job_id,
                    retry_count=retry_count,
                    error=str(error)
                )
    
    def get_retryable_jobs(self) -> List[Dict[str, Any]]:
        """Get jobs ready for retry"""
        current_time = time.time()
        retryable = []
        
        with self._lock:
            remaining = []
            for job in self.retry_queue:
                if job['retry_at'] <= current_time:
                    retryable.append(job)
                else:
                    remaining.append(job)
            
            self.retry_queue = remaining
        
        return retryable
    
    def get_failed_jobs(self) -> Dict[str, Dict[str, Any]]:
        """Get permanently failed jobs"""
        with self._lock:
            return self.failed_jobs.copy()

class ChaosEngine:
    """Chaos engineering engine for simulating failures"""
    
    def __init__(self, config: ChaosConfig):
        self.config = config
        self.active_failures: Dict[FailureType, float] = {}
        self._lock = threading.Lock()
    
    def should_fail(self) -> bool:
        """Determine if a failure should occur"""
        return random.random() < self.config.failure_probability
    
    def get_active_failures(self) -> List[FailureType]:
        """Get currently active failures"""
        current_time = time.time()
        active = []
        
        with self._lock:
            remaining = {}
            for failure_type, end_time in self.active_failures.items():
                if end_time > current_time:
                    active.append(failure_type)
                    remaining[failure_type] = end_time
                else:
                    logger.info(f"Failure recovered: {failure_type.value}")
            
            self.active_failures = remaining
        
        return active
    
    def trigger_failure(self, failure_type: FailureType):
        """Trigger a specific failure"""
        with self._lock:
            if len(self.active_failures) < self.config.max_concurrent_failures:
                end_time = time.time() + self.config.recovery_time_seconds
                self.active_failures[failure_type] = end_time
                
                logger.warning(
                    "Chaos failure triggered",
                    failure_type=failure_type.value,
                    recovery_time=end_time
                )
    
    def simulate_gpu_unavailable(self):
        """Simulate GPU unavailability"""
        self.trigger_failure(FailureType.GPU_UNAVAILABLE)
    
    def simulate_ffmpeg_crash(self):
        """Simulate FFmpeg crash"""
        self.trigger_failure(FailureType.FFMPEG_CRASH)
    
    def simulate_asr_timeout(self):
        """Simulate ASR timeout"""
        self.trigger_failure(FailureType.ASR_TIMEOUT)
    
    def simulate_memory_leak(self):
        """Simulate memory leak"""
        self.trigger_failure(FailureType.MEMORY_LEAK)
    
    def simulate_network_latency(self):
        """Simulate network latency"""
        self.trigger_failure(FailureType.NETWORK_LATENCY)
    
    def simulate_disk_full(self):
        """Simulate disk full condition"""
        self.trigger_failure(FailureType.DISK_FULL)
    
    def simulate_cpu_spike(self):
        """Simulate CPU spike"""
        self.trigger_failure(FailureType.CPU_SPIKE)

class LoadTester:
    """Load testing framework"""
    
    def __init__(self, config: LoadTestConfig):
        self.config = config
        self.dlq = DeadLetterQueue(config.max_retries, config.backoff_factor)
        self.chaos_engine = ChaosEngine(ChaosConfig(
            failure_types=list(FailureType),
            failure_probability=config.failure_rate
        ))
        self.results: List[Dict[str, Any]] = []
        self._lock = threading.Lock()
    
    async def run_load_test(self, test_function: Callable, test_data: List[Dict[str, Any]]):
        """Run load test with specified function and data"""
        logger.info(
            "Starting load test",
            concurrent_users=self.config.concurrent_users,
            duration=self.config.duration_seconds,
            failure_rate=self.config.failure_rate
        )
        
        start_time = time.time()
        end_time = start_time + self.config.duration_seconds
        
        # Create semaphore to limit concurrent users
        semaphore = asyncio.Semaphore(self.config.concurrent_users)
        
        async def worker(worker_id: int):
            """Individual worker for load testing"""
            while time.time() < end_time:
                async with semaphore:
                    # Select random test data
                    data = random.choice(test_data)
                    
                    try:
                        # Check for chaos failures
                        active_failures = self.chaos_engine.get_active_failures()
                        if active_failures:
                            raise Exception(f"Chaos failure active: {[f.value for f in active_failures]}")
                        
                        # Check if should fail randomly
                        if self.chaos_engine.should_fail():
                            failure_type = random.choice(list(FailureType))
                            self.chaos_engine.trigger_failure(failure_type)
                            raise Exception(f"Random failure: {failure_type.value}")
                        
                        # Execute test function
                        start = time.time()
                        result = await test_function(data)
                        duration = time.time() - start
                        
                        # Record success
                        with self._lock:
                            self.results.append({
                                'worker_id': worker_id,
                                'status': 'success',
                                'duration': duration,
                                'timestamp': start,
                                'data': data
                            })
                        
                        record_processing_metrics('load_test', 'video', duration, 'success')
                        
                    except Exception as e:
                        duration = time.time() - start
                        
                        # Record failure
                        with self._lock:
                            self.results.append({
                                'worker_id': worker_id,
                                'status': 'failed',
                                'duration': duration,
                                'timestamp': start,
                                'error': str(e),
                                'data': data
                            })
                        
                        # Add to DLQ
                        self.dlq.add_failed_job(
                            f"load_test_{worker_id}_{int(start)}",
                            {'worker_id': worker_id, 'data': data},
                            e
                        )
                        
                        record_processing_metrics('load_test', 'video', duration, 'failed')
                        record_error('load_test_failure', 'load_test', str(e))
        
        # Start workers
        workers = [worker(i) for i in range(self.config.concurrent_users)]
        await asyncio.gather(*workers)
        
        # Process retry queue
        await self._process_retries()
        
        logger.info("Load test completed", total_requests=len(self.results))
        return self._generate_report()
    
    async def _process_retries(self):
        """Process retry queue"""
        retryable_jobs = self.dlq.get_retryable_jobs()
        
        if retryable_jobs:
            logger.info(f"Processing {len(retryable_jobs)} retry jobs")
            
            async def retry_job(job):
                try:
                    # Simulate retry processing
                    await asyncio.sleep(0.1)
                    logger.info(f"Retry successful for job {job['job_id']}")
                except Exception as e:
                    logger.error(f"Retry failed for job {job['job_id']}: {e}")
            
            await asyncio.gather(*[retry_job(job) for job in retryable_jobs])
    
    def _generate_report(self) -> Dict[str, Any]:
        """Generate load test report"""
        total_requests = len(self.results)
        successful_requests = len([r for r in self.results if r['status'] == 'success'])
        failed_requests = total_requests - successful_requests
        
        durations = [r['duration'] for r in self.results if r['status'] == 'success']
        avg_duration = sum(durations) / len(durations) if durations else 0
        p95_duration = sorted(durations)[int(len(durations) * 0.95)] if durations else 0
        
        return {
            'total_requests': total_requests,
            'successful_requests': successful_requests,
            'failed_requests': failed_requests,
            'success_rate': successful_requests / total_requests if total_requests > 0 else 0,
            'average_duration': avg_duration,
            'p95_duration': p95_duration,
            'failed_jobs': len(self.dlq.get_failed_jobs()),
            'retry_queue_size': len(self.dlq.retry_queue)
        }

class ResourceMonitor:
    """Monitor system resources during load testing"""
    
    def __init__(self):
        self.metrics: List[Dict[str, Any]] = []
        self.monitoring = False
        self._monitor_thread = None
    
    def start_monitoring(self, interval_seconds: float = 1.0):
        """Start resource monitoring"""
        self.monitoring = True
        self._monitor_thread = threading.Thread(
            target=self._monitor_loop,
            args=(interval_seconds,),
            daemon=True
        )
        self._monitor_thread.start()
    
    def stop_monitoring(self):
        """Stop resource monitoring"""
        self.monitoring = False
        if self._monitor_thread:
            self._monitor_thread.join()
    
    def _monitor_loop(self, interval_seconds: float):
        """Resource monitoring loop"""
        while self.monitoring:
            try:
                # CPU usage
                cpu_percent = psutil.cpu_percent(interval=1)
                
                # Memory usage
                memory = psutil.virtual_memory()
                
                # Disk usage
                disk = psutil.disk_usage('/')
                
                # Network I/O
                network = psutil.net_io_counters()
                
                metric = {
                    'timestamp': time.time(),
                    'cpu_percent': cpu_percent,
                    'memory_percent': memory.percent,
                    'memory_used': memory.used,
                    'memory_available': memory.available,
                    'disk_percent': disk.percent,
                    'disk_used': disk.used,
                    'disk_free': disk.free,
                    'network_bytes_sent': network.bytes_sent,
                    'network_bytes_recv': network.bytes_recv
                }
                
                self.metrics.append(metric)
                
                # Keep only last 1000 metrics
                if len(self.metrics) > 1000:
                    self.metrics = self.metrics[-1000:]
                
                time.sleep(interval_seconds)
                
            except Exception as e:
                logger.error(f"Resource monitoring error: {e}")
                time.sleep(interval_seconds)
    
    def get_current_metrics(self) -> Dict[str, Any]:
        """Get current resource metrics"""
        if not self.metrics:
            return {}
        
        latest = self.metrics[-1]
        return {
            'cpu_percent': latest['cpu_percent'],
            'memory_percent': latest['memory_percent'],
            'disk_percent': latest['disk_percent'],
            'network_io': {
                'bytes_sent': latest['network_bytes_sent'],
                'bytes_recv': latest['network_bytes_recv']
            }
        }
    
    def get_metrics_summary(self) -> Dict[str, Any]:
        """Get metrics summary"""
        if not self.metrics:
            return {}
        
        cpu_values = [m['cpu_percent'] for m in self.metrics]
        memory_values = [m['memory_percent'] for m in self.metrics]
        disk_values = [m['disk_percent'] for m in self.metrics]
        
        return {
            'cpu': {
                'avg': sum(cpu_values) / len(cpu_values),
                'max': max(cpu_values),
                'min': min(cpu_values)
            },
            'memory': {
                'avg': sum(memory_values) / len(memory_values),
                'max': max(memory_values),
                'min': min(memory_values)
            },
            'disk': {
                'avg': sum(disk_values) / len(disk_values),
                'max': max(disk_values),
                'min': min(disk_values)
            }
        }

# Example test functions
async def simulate_video_processing(data: Dict[str, Any]) -> Dict[str, Any]:
    """Simulate video processing"""
    # Simulate processing time
    processing_time = random.uniform(1.0, 10.0)
    await asyncio.sleep(processing_time)
    
    # Simulate occasional failures
    if random.random() < 0.05:  # 5% failure rate
        raise Exception("Simulated processing failure")
    
    return {
        'status': 'completed',
        'processing_time': processing_time,
        'output_size': random.randint(1000000, 10000000)
    }

async def simulate_export_processing(data: Dict[str, Any]) -> Dict[str, Any]:
    """Simulate export processing"""
    # Simulate export time
    export_time = random.uniform(5.0, 30.0)
    await asyncio.sleep(export_time)
    
    # Simulate occasional failures
    if random.random() < 0.03:  # 3% failure rate
        raise Exception("Simulated export failure")
    
    return {
        'status': 'completed',
        'export_time': export_time,
        'file_size': random.randint(5000000, 50000000)
    }

# Utility functions
def run_chaos_test(chaos_engine: ChaosEngine, duration_seconds: int = 60):
    """Run chaos engineering test"""
    logger.info(f"Starting chaos test for {duration_seconds} seconds")
    
    start_time = time.time()
    end_time = start_time + duration_seconds
    
    while time.time() < end_time:
        # Randomly trigger failures
        if random.random() < 0.1:  # 10% chance every iteration
            failure_type = random.choice(list(FailureType))
            chaos_engine.trigger_failure(failure_type)
        
        time.sleep(1)
    
    logger.info("Chaos test completed")

def capacity_planning_analysis(load_test_results: Dict[str, Any], resource_metrics: Dict[str, Any]) -> Dict[str, Any]:
    """Analyze capacity planning based on load test results"""
    return {
        'current_capacity': {
            'requests_per_second': load_test_results['total_requests'] / load_test_results.get('duration', 300),
            'success_rate': load_test_results['success_rate'],
            'average_response_time': load_test_results['average_duration']
        },
        'resource_utilization': {
            'cpu_avg': resource_metrics.get('cpu', {}).get('avg', 0),
            'memory_avg': resource_metrics.get('memory', {}).get('avg', 0),
            'disk_avg': resource_metrics.get('disk', {}).get('avg', 0)
        },
        'recommendations': {
            'scale_up_threshold': 0.8,  # 80% resource utilization
            'current_status': 'healthy' if resource_metrics.get('cpu', {}).get('avg', 0) < 80 else 'needs_scaling'
        }
    }
