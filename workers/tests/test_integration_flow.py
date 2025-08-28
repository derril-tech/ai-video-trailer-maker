import pytest
import asyncio
from unittest.mock import Mock, patch, AsyncMock
from workers.src.workers.probe import ProbeWorker, ProbeRequest
from workers.src.workers.shot import ShotDetectionWorker, ShotDetectionRequest
from workers.src.workers.score import ScoreWorker, ScoreRequest
from workers.src.workers.music import MusicWorker, BeatDetectionRequest
from workers.src.workers.edit import EditWorker, EditPlanRequest


class TestIngestAnalyzeScoreEditFlow:
    """Integration tests for the complete ingest→analyze→score→edit plan flow"""
    
    def setup_method(self):
        self.probe_worker = ProbeWorker()
        self.shot_worker = ShotDetectionWorker()
        self.score_worker = ScoreWorker()
        self.music_worker = MusicWorker()
        self.edit_worker = EditWorker()
        
    @pytest.mark.asyncio
    async def test_complete_flow_30_min_video(self):
        """Test complete flow with a 30-minute video"""
        video_path = "/test/30min_video.mp4"
        
        # Step 1: Probe video for metadata
        probe_request = ProbeRequest(video_path=video_path)
        probe_result = await self.probe_worker.probe_video(probe_request)
        
        assert probe_result.duration > 0
        assert probe_result.video_metadata.width > 0
        assert probe_result.video_metadata.height > 0
        assert probe_result.video_metadata.fps > 0
        
        # Step 2: Detect shot boundaries
        shot_request = ShotDetectionRequest(
            video_path=video_path,
            threshold=0.8,
            min_shot_duration=1.0
        )
        shot_result = await self.shot_worker.detect_shots(shot_request)
        
        assert len(shot_result.shots) > 0
        assert all(shot.start_time < shot.end_time for shot in shot_result.shots)
        
        # Step 3: Score highlights
        score_request = ScoreRequest(
            video_path=video_path,
            shots=shot_result.shots,
            criteria=["speech", "faces", "motion", "audio_quality"]
        )
        score_result = await self.score_worker.score_highlights(score_request)
        
        assert len(score_result.scores) == len(shot_result.shots)
        assert all(0 <= score.score <= 1.0 for score in score_result.scores)
        
        # Step 4: Generate edit plan
        edit_request = EditPlanRequest(
            scored_shots=score_result.scores,
            target_duration=60.0,  # 1-minute trailer
            pacing_curve="dynamic",
            beat_snap=True
        )
        edit_result = await self.edit_worker.generate_edit_plan(edit_request)
        
        assert edit_result.total_duration <= 60.0
        assert len(edit_result.segments) > 0
        assert all(segment.duration > 0 for segment in edit_result.segments)
        
    @pytest.mark.asyncio
    async def test_beat_snap_alignment(self):
        """Test beat-snap alignment in edit planning"""
        # Mock music analysis with known BPM
        music_request = BeatDetectionRequest(
            audio_path="/test/music.wav",
            bpm=120
        )
        
        with patch.object(self.music_worker, '_detect_bpm', return_value=120):
            beat_grid = await self.music_worker.generate_beat_grid(music_request)
            
            # Create scored shots
            scored_shots = [
                Mock(start_time=0.0, end_time=2.0, score=0.8),
                Mock(start_time=2.0, end_time=4.0, score=0.9),
                Mock(start_time=4.0, end_time=6.0, score=0.7),
            ]
            
            # Generate edit plan with beat snapping
            edit_request = EditPlanRequest(
                scored_shots=scored_shots,
                target_duration=30.0,
                pacing_curve="dynamic",
                beat_snap=True,
                beat_grid=beat_grid
            )
            
            edit_result = await self.edit_worker.generate_edit_plan(edit_request)
            
            # Check that cuts align with beats
            for segment in edit_result.segments:
                # Find nearest beat for segment start and end
                nearest_start_beat = min(beat_grid, key=lambda x: abs(x - segment.start_time))
                nearest_end_beat = min(beat_grid, key=lambda x: abs(x - segment.end_time))
                
                # Cuts should be within 0.1 seconds of a beat
                assert abs(segment.start_time - nearest_start_beat) < 0.1
                assert abs(segment.end_time - nearest_end_beat) < 0.1
                
    @pytest.mark.asyncio
    async def test_duration_fit_validation(self):
        """Test that edit plan fits within target duration"""
        # Create mock scored shots with various durations
        scored_shots = [
            Mock(start_time=0.0, end_time=5.0, score=0.9),   # 5s
            Mock(start_time=5.0, end_time=12.0, score=0.8),  # 7s
            Mock(start_time=12.0, end_time=20.0, score=0.7), # 8s
            Mock(start_time=20.0, end_time=30.0, score=0.6), # 10s
        ]
        
        # Test different target durations
        target_durations = [15.0, 30.0, 45.0]
        
        for target_duration in target_durations:
            edit_request = EditPlanRequest(
                scored_shots=scored_shots,
                target_duration=target_duration,
                pacing_curve="linear",
                beat_snap=False
            )
            
            edit_result = await self.edit_worker.generate_edit_plan(edit_request)
            
            # Check duration constraints
            assert edit_result.total_duration <= target_duration
            assert edit_result.total_duration >= target_duration * 0.9  # Allow 10% tolerance
            
            # Check segment ordering (should be by score)
            segment_scores = [segment.score for segment in edit_result.segments]
            assert segment_scores == sorted(segment_scores, reverse=True)
            
    @pytest.mark.asyncio
    async def test_pacing_curve_application(self):
        """Test different pacing curves in edit planning"""
        scored_shots = [
            Mock(start_time=0.0, end_time=3.0, score=0.8),
            Mock(start_time=3.0, end_time=6.0, score=0.9),
            Mock(start_time=6.0, end_time=9.0, score=0.7),
            Mock(start_time=9.0, end_time=12.0, score=0.6),
        ]
        
        pacing_curves = ["linear", "dynamic", "slow_start", "fast_end"]
        
        for curve in pacing_curves:
            edit_request = EditPlanRequest(
                scored_shots=scored_shots,
                target_duration=30.0,
                pacing_curve=curve,
                beat_snap=False
            )
            
            edit_result = await self.edit_worker.generate_edit_plan(edit_request)
            
            # Verify pacing curve was applied
            if curve == "dynamic":
                # Dynamic should have varying segment durations
                segment_durations = [s.duration for s in edit_result.segments]
                assert len(set(segment_durations)) > 1  # Not all same duration
            elif curve == "slow_start":
                # Slow start should have longer segments at beginning
                segment_durations = [s.duration for s in edit_result.segments]
                assert segment_durations[0] >= segment_durations[-1]
            elif curve == "fast_end":
                # Fast end should have shorter segments at end
                segment_durations = [s.duration for s in edit_result.segments]
                assert segment_durations[-1] <= segment_durations[0]
                
    @pytest.mark.asyncio
    async def test_error_handling_integration(self):
        """Test error handling across the integration flow"""
        # Test with invalid video file
        invalid_video_path = "/test/nonexistent_video.mp4"
        
        probe_request = ProbeRequest(video_path=invalid_video_path)
        
        with pytest.raises(FileNotFoundError):
            await self.probe_worker.probe_video(probe_request)
            
        # Test with corrupted video metadata
        with patch.object(self.probe_worker, '_extract_metadata', side_effect=Exception("Corrupted video")):
            with pytest.raises(Exception):
                await self.probe_worker.probe_video(probe_request)
                
        # Test with insufficient shots for edit plan
        minimal_shots = [Mock(start_time=0.0, end_time=5.0, score=0.5)]
        
        edit_request = EditPlanRequest(
            scored_shots=minimal_shots,
            target_duration=60.0,
            pacing_curve="linear",
            beat_snap=False
        )
        
        # Should handle insufficient content gracefully
        edit_result = await self.edit_worker.generate_edit_plan(edit_request)
        assert edit_result.total_duration <= 5.0  # Limited by available content
        
    @pytest.mark.asyncio
    async def test_performance_integration(self):
        """Test performance of the integration flow"""
        import time
        
        video_path = "/test/performance_test_video.mp4"
        
        # Measure each step
        start_time = time.time()
        
        # Probe
        probe_start = time.time()
        probe_result = await self.probe_worker.probe_video(ProbeRequest(video_path=video_path))
        probe_time = time.time() - probe_start
        
        # Shot detection
        shot_start = time.time()
        shot_result = await self.shot_worker.detect_shots(
            ShotDetectionRequest(video_path=video_path, threshold=0.8)
        )
        shot_time = time.time() - shot_start
        
        # Scoring
        score_start = time.time()
        score_result = await self.score_worker.score_highlights(
            ScoreRequest(video_path=video_path, shots=shot_result.shots)
        )
        score_time = time.time() - score_start
        
        # Edit planning
        edit_start = time.time()
        edit_result = await self.edit_worker.generate_edit_plan(
            EditPlanRequest(scored_shots=score_result.scores, target_duration=60.0)
        )
        edit_time = time.time() - edit_start
        
        total_time = time.time() - start_time
        
        # Performance assertions (adjust based on expected performance)
        assert probe_time < 10.0  # Probe should be fast
        assert shot_time < 60.0   # Shot detection for 30min video
        assert score_time < 30.0  # Scoring should be reasonable
        assert edit_time < 5.0    # Edit planning should be fast
        assert total_time < 120.0 # Total should be under 2 minutes
        
    @pytest.mark.asyncio
    async def test_data_consistency_integration(self):
        """Test data consistency across the integration flow"""
        video_path = "/test/consistency_test_video.mp4"
        
        # Run the full flow
        probe_result = await self.probe_worker.probe_video(ProbeRequest(video_path=video_path))
        shot_result = await self.shot_worker.detect_shots(
            ShotDetectionRequest(video_path=video_path, threshold=0.8)
        )
        score_result = await self.score_worker.score_highlights(
            ScoreRequest(video_path=video_path, shots=shot_result.shots)
        )
        edit_result = await self.edit_worker.generate_edit_plan(
            EditPlanRequest(scored_shots=score_result.scores, target_duration=60.0)
        )
        
        # Check data consistency
        assert len(shot_result.shots) == len(score_result.scores)
        
        # Check that edit plan segments reference valid shots
        for segment in edit_result.segments:
            assert segment.shot_id in [shot.id for shot in shot_result.shots]
            
        # Check that total duration doesn't exceed video duration
        assert edit_result.total_duration <= probe_result.duration
        
        # Check that all timestamps are within video bounds
        for segment in edit_result.segments:
            assert 0 <= segment.start_time <= probe_result.duration
            assert 0 <= segment.end_time <= probe_result.duration
            assert segment.start_time < segment.end_time


if __name__ == "__main__":
    pytest.main([__file__])
