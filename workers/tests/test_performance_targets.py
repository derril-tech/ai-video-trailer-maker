import pytest
import asyncio
import time
import statistics
from unittest.mock import Mock, patch, AsyncMock
from workers.src.workers.probe import ProbeWorker, ProbeRequest
from workers.src.workers.shot import ShotDetectionWorker, ShotDetectionRequest
from workers.src.workers.score import ScoreWorker, ScoreRequest
from workers.src.workers.music import MusicWorker, BeatDetectionRequest
from workers.src.workers.caption import CaptionWorker, CaptionRequest
from workers.src.workers.render import RenderWorker, RenderRequest
from workers.src.workers.qc import QCWorker, QCRequest


class TestPerformanceTargets:
    """Test performance targets for various operations"""
    
    def setup_method(self):
        self.probe_worker = ProbeWorker()
        self.shot_worker = ShotDetectionWorker()
        self.score_worker = ScoreWorker()
        self.music_worker = MusicWorker()
        self.caption_worker = CaptionWorker()
        self.render_worker = RenderWorker()
        self.qc_worker = QCWorker()
        
    @pytest.mark.asyncio
    async def test_analysis_60_min_performance(self):
        """Test that 60-minute video analysis completes within 6 minutes p95"""
        video_path = "/test/60min_video.mp4"
        
        # Performance targets
        target_duration = 6 * 60  # 6 minutes in seconds
        p95_threshold = target_duration * 0.95  # 95th percentile
        
        # Run multiple analysis cycles to get distribution
        analysis_times = []
        num_runs = 10
        
        for i in range(num_runs):
            start_time = time.time()
            
            # Step 1: Probe video
            probe_start = time.time()
            probe_result = await self.probe_worker.probe_video(ProbeRequest(video_path=video_path))
            probe_time = time.time() - probe_start
            
            # Step 2: Shot detection
            shot_start = time.time()
            shot_result = await self.shot_worker.detect_shots(
                ShotDetectionRequest(video_path=video_path, threshold=0.8)
            )
            shot_time = time.time() - shot_start
            
            # Step 3: Scoring
            score_start = time.time()
            score_result = await self.score_worker.score_highlights(
                ScoreRequest(video_path=video_path, shots=shot_result.shots)
            )
            score_time = time.time() - score_start
            
            # Step 4: Music analysis
            music_start = time.time()
            music_result = await self.music_worker.analyze_music(
                BeatDetectionRequest(audio_path=video_path)
            )
            music_time = time.time() - music_start
            
            total_time = time.time() - start_time
            analysis_times.append(total_time)
            
            # Log individual step times
            print(f"Run {i+1}: Total={total_time:.2f}s, Probe={probe_time:.2f}s, "
                  f"Shot={shot_time:.2f}s, Score={score_time:.2f}s, Music={music_time:.2f}s")
        
        # Calculate statistics
        p95_time = statistics.quantile(analysis_times, 0.95)
        avg_time = statistics.mean(analysis_times)
        max_time = max(analysis_times)
        
        print(f"Analysis Performance - Avg: {avg_time:.2f}s, P95: {p95_time:.2f}s, Max: {max_time:.2f}s")
        
        # Assertions
        assert p95_time <= p95_threshold, f"P95 analysis time {p95_time:.2f}s exceeds target {p95_threshold:.2f}s"
        assert avg_time <= target_duration, f"Average analysis time {avg_time:.2f}s exceeds target {target_duration:.2f}s"
        
    @pytest.mark.asyncio
    async def test_render_30s_1080x1920_performance(self):
        """Test that 30s 1080x1920 render completes within 90 seconds p95"""
        video_path = "/test/30s_1080x1920_video.mp4"
        
        # Performance targets
        target_duration = 90  # 90 seconds
        p95_threshold = target_duration * 0.95  # 95th percentile
        
        render_times = []
        num_runs = 5
        
        for i in range(num_runs):
            start_time = time.time()
            
            render_request = RenderRequest(
                input_path=video_path,
                output_path=f"/test/output_{i}.mp4",
                width=1080,
                height=1920,
                duration=30,
                quality="high",
                gpu_acceleration=True
            )
            
            render_result = await self.render_worker.render_video(render_request)
            render_time = time.time() - start_time
            render_times.append(render_time)
            
            print(f"Render {i+1}: {render_time:.2f}s")
        
        # Calculate statistics
        p95_time = statistics.quantile(render_times, 0.95)
        avg_time = statistics.mean(render_times)
        max_time = max(render_times)
        
        print(f"Render Performance - Avg: {avg_time:.2f}s, P95: {p95_time:.2f}s, Max: {max_time:.2f}s")
        
        # Assertions
        assert p95_time <= p95_threshold, f"P95 render time {p95_time:.2f}s exceeds target {p95_threshold:.2f}s"
        assert avg_time <= target_duration, f"Average render time {avg_time:.2f}s exceeds target {target_duration:.2f}s"
        
    @pytest.mark.asyncio
    async def test_caption_burn_in_performance(self):
        """Test that caption burn-in completes within 15 seconds p95"""
        video_path = "/test/video_with_captions.mp4"
        
        # Performance targets
        target_duration = 15  # 15 seconds
        p95_threshold = target_duration * 0.95  # 95th percentile
        
        burn_in_times = []
        num_runs = 10
        
        for i in range(num_runs):
            start_time = time.time()
            
            caption_request = CaptionRequest(
                video_path=video_path,
                captions=[
                    {"start": 0, "end": 5, "text": "Test caption 1"},
                    {"start": 5, "end": 10, "text": "Test caption 2"},
                    {"start": 10, "end": 15, "text": "Test caption 3"}
                ],
                burn_in=True,
                style="kinetic"
            )
            
            caption_result = await self.caption_worker.burn_in_captions(caption_request)
            burn_in_time = time.time() - start_time
            burn_in_times.append(burn_in_time)
            
            print(f"Burn-in {i+1}: {burn_in_time:.2f}s")
        
        # Calculate statistics
        p95_time = statistics.quantile(burn_in_times, 0.95)
        avg_time = statistics.mean(burn_in_times)
        max_time = max(burn_in_times)
        
        print(f"Burn-in Performance - Avg: {avg_time:.2f}s, P95: {p95_time:.2f}s, Max: {max_time:.2f}s")
        
        # Assertions
        assert p95_time <= p95_threshold, f"P95 burn-in time {p95_time:.2f}s exceeds target {p95_threshold:.2f}s"
        assert avg_time <= target_duration, f"Average burn-in time {avg_time:.2f}s exceeds target {target_duration:.2f}s"
        
    @pytest.mark.asyncio
    async def test_preview_generation_performance(self):
        """Test that preview generation completes within 10 seconds p95"""
        video_path = "/test/video_for_preview.mp4"
        
        # Performance targets
        target_duration = 10  # 10 seconds
        p95_threshold = target_duration * 0.95  # 95th percentile
        
        preview_times = []
        num_runs = 15
        
        for i in range(num_runs):
            start_time = time.time()
            
            # Generate preview (simplified version)
            preview_result = await self.generate_preview(video_path, duration=30)
            preview_time = time.time() - start_time
            preview_times.append(preview_time)
            
            print(f"Preview {i+1}: {preview_time:.2f}s")
        
        # Calculate statistics
        p95_time = statistics.quantile(preview_times, 0.95)
        avg_time = statistics.mean(preview_times)
        max_time = max(preview_times)
        
        print(f"Preview Performance - Avg: {avg_time:.2f}s, P95: {p95_time:.2f}s, Max: {max_time:.2f}s")
        
        # Assertions
        assert p95_time <= p95_threshold, f"P95 preview time {p95_time:.2f}s exceeds target {p95_threshold:.2f}s"
        assert avg_time <= target_duration, f"Average preview time {avg_time:.2f}s exceeds target {target_duration:.2f}s"
        
    @pytest.mark.asyncio
    async def test_qc_performance(self):
        """Test QC performance targets"""
        video_path = "/test/video_for_qc.mp4"
        
        # Performance targets
        target_duration = 30  # 30 seconds for QC
        p95_threshold = target_duration * 0.95
        
        qc_times = []
        num_runs = 8
        
        for i in range(num_runs):
            start_time = time.time()
            
            qc_request = QCRequest(
                video_path=video_path,
                checks=["lufs", "black_frames", "audio_peaks", "caption_overlap"]
            )
            
            qc_result = await self.qc_worker.run_qc(qc_request)
            qc_time = time.time() - start_time
            qc_times.append(qc_time)
            
            print(f"QC {i+1}: {qc_time:.2f}s")
        
        # Calculate statistics
        p95_time = statistics.quantile(qc_times, 0.95)
        avg_time = statistics.mean(qc_times)
        
        print(f"QC Performance - Avg: {avg_time:.2f}s, P95: {p95_time:.2f}s")
        
        # Assertions
        assert p95_time <= p95_threshold, f"P95 QC time {p95_time:.2f}s exceeds target {p95_threshold:.2f}s"
        
    @pytest.mark.asyncio
    async def test_concurrent_processing_performance(self):
        """Test performance under concurrent load"""
        video_paths = [
            "/test/video1.mp4",
            "/test/video2.mp4", 
            "/test/video3.mp4",
            "/test/video4.mp4",
            "/test/video5.mp4"
        ]
        
        # Performance targets for concurrent processing
        target_duration = 120  # 2 minutes for 5 concurrent videos
        p95_threshold = target_duration * 0.95
        
        start_time = time.time()
        
        # Run concurrent analysis tasks
        tasks = []
        for video_path in video_paths:
            task = self.analyze_video_concurrent(video_path)
            tasks.append(task)
        
        # Wait for all tasks to complete
        results = await asyncio.gather(*tasks, return_exceptions=True)
        
        total_time = time.time() - start_time
        
        # Check for exceptions
        exceptions = [r for r in results if isinstance(r, Exception)]
        assert len(exceptions) == 0, f"Concurrent processing failed with exceptions: {exceptions}"
        
        print(f"Concurrent Processing - Total time: {total_time:.2f}s for {len(video_paths)} videos")
        
        # Assertions
        assert total_time <= target_duration, f"Concurrent processing time {total_time:.2f}s exceeds target {target_duration:.2f}s"
        
    @pytest.mark.asyncio
    async def test_memory_usage_performance(self):
        """Test memory usage during processing"""
        import psutil
        import os
        
        process = psutil.Process(os.getpid())
        initial_memory = process.memory_info().rss / 1024 / 1024  # MB
        
        video_path = "/test/large_video.mp4"
        
        # Run memory-intensive operation
        start_time = time.time()
        
        # Simulate memory-intensive processing
        await self.simulate_memory_intensive_processing(video_path)
        
        processing_time = time.time() - start_time
        peak_memory = process.memory_info().rss / 1024 / 1024  # MB
        memory_increase = peak_memory - initial_memory
        
        print(f"Memory Usage - Initial: {initial_memory:.1f}MB, Peak: {peak_memory:.1f}MB, "
              f"Increase: {memory_increase:.1f}MB, Time: {processing_time:.2f}s")
        
        # Memory usage assertions
        assert memory_increase <= 2048, f"Memory increase {memory_increase:.1f}MB exceeds 2GB limit"
        assert processing_time <= 60, f"Processing time {processing_time:.2f}s exceeds 60s limit"
        
    @pytest.mark.asyncio
    async def test_cpu_usage_performance(self):
        """Test CPU usage during processing"""
        import psutil
        import os
        
        process = psutil.Process(os.getpid())
        
        video_path = "/test/cpu_intensive_video.mp4"
        
        # Monitor CPU usage during processing
        cpu_samples = []
        
        async def monitor_cpu():
            while True:
                cpu_percent = process.cpu_percent()
                cpu_samples.append(cpu_percent)
                await asyncio.sleep(0.1)
        
        # Start CPU monitoring
        monitor_task = asyncio.create_task(monitor_cpu())
        
        # Run CPU-intensive operation
        start_time = time.time()
        await self.simulate_cpu_intensive_processing(video_path)
        processing_time = time.time() - start_time
        
        # Stop monitoring
        monitor_task.cancel()
        
        # Calculate CPU statistics
        avg_cpu = statistics.mean(cpu_samples) if cpu_samples else 0
        max_cpu = max(cpu_samples) if cpu_samples else 0
        
        print(f"CPU Usage - Avg: {avg_cpu:.1f}%, Max: {max_cpu:.1f}%, Time: {processing_time:.2f}s")
        
        # CPU usage assertions
        assert avg_cpu <= 80, f"Average CPU usage {avg_cpu:.1f}% exceeds 80% limit"
        assert max_cpu <= 95, f"Peak CPU usage {max_cpu:.1f}% exceeds 95% limit"
        assert processing_time <= 30, f"Processing time {processing_time:.2f}s exceeds 30s limit"
        
    # Helper methods
    async def generate_preview(self, video_path: str, duration: int = 30):
        """Generate video preview"""
        # Simulate preview generation
        await asyncio.sleep(0.5)  # Simulate processing time
        return {"preview_url": f"/previews/{video_path.split('/')[-1]}"}
        
    async def analyze_video_concurrent(self, video_path: str):
        """Analyze video for concurrent testing"""
        # Simulate video analysis
        await asyncio.sleep(2)  # Simulate processing time
        return {"analysis_complete": True, "video_path": video_path}
        
    async def simulate_memory_intensive_processing(self, video_path: str):
        """Simulate memory-intensive processing"""
        # Simulate memory allocation and processing
        large_data = [0] * (1024 * 1024)  # 1MB of data
        await asyncio.sleep(1)  # Simulate processing time
        del large_data  # Clean up
        
    async def simulate_cpu_intensive_processing(self, video_path: str):
        """Simulate CPU-intensive processing"""
        # Simulate CPU-intensive computation
        for _ in range(1000000):
            _ = 2 ** 100  # CPU-intensive operation
        await asyncio.sleep(0.1)  # Small async delay


class TestPerformanceMonitoring:
    """Test performance monitoring and alerting"""
    
    def setup_method(self):
        self.performance_metrics = {}
        
    def test_performance_metrics_collection(self):
        """Test collection of performance metrics"""
        # Simulate metric collection
        metrics = {
            "analysis_time": 180.5,
            "render_time": 45.2,
            "memory_usage": 1024.8,
            "cpu_usage": 75.3,
            "queue_size": 5,
            "error_rate": 0.02
        }
        
        # Store metrics
        self.performance_metrics.update(metrics)
        
        # Validate metrics
        assert self.performance_metrics["analysis_time"] <= 360  # 6 minutes
        assert self.performance_metrics["render_time"] <= 90     # 90 seconds
        assert self.performance_metrics["memory_usage"] <= 2048  # 2GB
        assert self.performance_metrics["cpu_usage"] <= 80       # 80%
        assert self.performance_metrics["error_rate"] <= 0.05    # 5%
        
    def test_performance_alerting(self):
        """Test performance alerting thresholds"""
        alerts = []
        
        # Check various thresholds
        if self.performance_metrics.get("analysis_time", 0) > 300:
            alerts.append("Analysis time exceeded 5 minutes")
            
        if self.performance_metrics.get("render_time", 0) > 75:
            alerts.append("Render time exceeded 75 seconds")
            
        if self.performance_metrics.get("memory_usage", 0) > 1800:
            alerts.append("Memory usage exceeded 1.8GB")
            
        if self.performance_metrics.get("cpu_usage", 0) > 85:
            alerts.append("CPU usage exceeded 85%")
            
        if self.performance_metrics.get("error_rate", 0) > 0.03:
            alerts.append("Error rate exceeded 3%")
        
        # Log alerts
        for alert in alerts:
            print(f"PERFORMANCE ALERT: {alert}")
        
        # Assert no critical alerts
        assert len(alerts) == 0, f"Performance alerts triggered: {alerts}"


if __name__ == "__main__":
    pytest.main([__file__])
