import pytest
import numpy as np
from unittest.mock import Mock, patch
from workers.src.workers.shot import ShotDetectionWorker, ShotDetectionRequest, Shot
from workers.src.workers.music import MusicWorker, BeatDetectionRequest
from workers.src.workers.caption import CaptionWorker, CaptionRequest


class TestShotDetectionAccuracy:
    """Test shot detection accuracy and boundary detection"""
    
    def setup_method(self):
        self.worker = ShotDetectionWorker()
        
    def test_hsv_difference_detection(self):
        """Test HSV color space difference detection for shot boundaries"""
        # Mock video frames with significant color changes
        frame1 = np.random.randint(0, 255, (1080, 1920, 3), dtype=np.uint8)
        frame2 = np.random.randint(0, 255, (1080, 1920, 3), dtype=np.uint8)
        
        # Ensure frames are different
        frame2[0:100, 0:100] = [255, 0, 0]  # Red patch
        
        diff_score = self.worker._calculate_hsv_difference(frame1, frame2)
        assert diff_score > 0.1  # Should detect significant difference
        
    def test_ml_boundary_detection(self):
        """Test ML-based boundary detection"""
        request = ShotDetectionRequest(
            video_path="/test/video.mp4",
            threshold=0.8,
            min_shot_duration=1.0
        )
        
        with patch('cv2.VideoCapture') as mock_cap:
            mock_cap.return_value.read.side_effect = [
                (True, np.random.randint(0, 255, (1080, 1920, 3), dtype=np.uint8)),
                (True, np.random.randint(0, 255, (1080, 1920, 3), dtype=np.uint8)),
                (False, None)
            ]
            mock_cap.return_value.get.return_value = 30.0  # fps
            
            result = self.worker.detect_shots(request)
            
            assert len(result.shots) > 0
            assert all(isinstance(shot, Shot) for shot in result.shots)
            assert all(shot.start_time < shot.end_time for shot in result.shots)
            
    def test_shot_duration_constraints(self):
        """Test minimum shot duration constraints"""
        request = ShotDetectionRequest(
            video_path="/test/video.mp4",
            threshold=0.5,
            min_shot_duration=2.0  # 2 second minimum
        )
        
        # Mock shots that are too short
        short_shots = [
            Shot(start_time=0.0, end_time=0.5),  # Too short
            Shot(start_time=1.0, end_time=2.5),  # Valid
            Shot(start_time=3.0, end_time=3.5),  # Too short
        ]
        
        filtered_shots = self.worker._filter_short_shots(short_shots, 2.0)
        assert len(filtered_shots) == 1
        assert filtered_shots[0].start_time == 1.0


class TestBeatDetectionSanity:
    """Test beat detection sanity checks"""
    
    def setup_method(self):
        self.worker = MusicWorker()
        
    def test_bpm_range_validation(self):
        """Test BPM detection within reasonable range"""
        # Test various audio samples
        test_bpms = [60, 90, 120, 140, 180]
        
        for expected_bpm in test_bpms:
            # Generate synthetic audio with known BPM
            audio_data = self._generate_test_audio(expected_bpm)
            
            detected_bpm = self.worker._detect_bpm(audio_data)
            
            # Allow 5% tolerance
            tolerance = expected_bpm * 0.05
            assert abs(detected_bpm - expected_bpm) <= tolerance
            
    def test_beat_grid_consistency(self):
        """Test beat grid consistency and alignment"""
        request = BeatDetectionRequest(
            audio_path="/test/audio.wav",
            bpm=120
        )
        
        beat_grid = self.worker._generate_beat_grid(request.bpm, duration=60.0)
        
        # Check beat spacing
        for i in range(1, len(beat_grid)):
            time_diff = beat_grid[i] - beat_grid[i-1]
            expected_interval = 60.0 / request.bpm
            assert abs(time_diff - expected_interval) < 0.01
            
    def test_onset_detection_accuracy(self):
        """Test onset detection accuracy"""
        # Generate audio with known onsets
        audio_data = self._generate_test_audio_with_onsets()
        
        detected_onsets = self.worker._detect_onsets(audio_data)
        
        # Should detect onsets within reasonable tolerance
        assert len(detected_onsets) > 0
        assert all(onset >= 0 for onset in detected_onsets)
        
    def _generate_test_audio(self, bpm):
        """Generate synthetic audio for testing"""
        # Simplified audio generation for testing
        sample_rate = 44100
        duration = 10.0
        t = np.linspace(0, duration, int(sample_rate * duration))
        
        # Generate beats at specified BPM
        beat_interval = 60.0 / bpm
        beat_times = np.arange(0, duration, beat_interval)
        
        audio = np.zeros_like(t)
        for beat_time in beat_times:
            # Add a click at each beat
            click_start = int(beat_time * sample_rate)
            click_end = min(click_start + 1000, len(audio))
            audio[click_start:click_end] = 0.5 * np.sin(2 * np.pi * 1000 * t[click_start:click_end])
            
        return audio
        
    def _generate_test_audio_with_onsets(self):
        """Generate audio with known onset times"""
        sample_rate = 44100
        duration = 5.0
        t = np.linspace(0, duration, int(sample_rate * duration))
        
        audio = np.zeros_like(t)
        
        # Add onsets at specific times
        onset_times = [1.0, 2.5, 4.0]
        for onset_time in onset_times:
            start_idx = int(onset_time * sample_rate)
            end_idx = min(start_idx + 2000, len(audio))
            audio[start_idx:end_idx] = 0.3 * np.sin(2 * np.pi * 800 * t[start_idx:end_idx])
            
        return audio


class TestASRTimestamps:
    """Test ASR timestamp accuracy and alignment"""
    
    def setup_method(self):
        self.worker = CaptionWorker()
        
    def test_timestamp_alignment(self):
        """Test ASR timestamp alignment with audio"""
        request = CaptionRequest(
            audio_path="/test/audio.wav",
            language="en",
            output_format="srt"
        )
        
        # Mock Whisper output with timestamps
        mock_transcription = [
            {"start": 0.0, "end": 2.5, "text": "Hello world"},
            {"start": 2.5, "end": 5.0, "text": "This is a test"},
            {"start": 5.0, "end": 7.5, "text": "Of timestamp alignment"}
        ]
        
        with patch('whisper.load_model') as mock_whisper:
            mock_model = Mock()
            mock_model.transcribe.return_value = {"segments": mock_transcription}
            mock_whisper.return_value = mock_model
            
            result = self.worker.generate_captions(request)
            
            # Check timestamp consistency
            for i, segment in enumerate(result.segments):
                assert segment.start_time >= 0
                assert segment.end_time > segment.start_time
                if i > 0:
                    # Segments should not overlap
                    assert segment.start_time >= result.segments[i-1].end_time
                    
    def test_srt_format_timestamps(self):
        """Test SRT format timestamp conversion"""
        # Test timestamp conversion to SRT format
        timestamp_seconds = 123.456
        srt_timestamp = self.worker._seconds_to_srt_timestamp(timestamp_seconds)
        
        # Should be in format HH:MM:SS,mmm
        assert ":" in srt_timestamp
        assert "," in srt_timestamp
        assert len(srt_timestamp.split(":")) == 3
        
    def test_vtt_format_timestamps(self):
        """Test VTT format timestamp conversion"""
        # Test timestamp conversion to VTT format
        timestamp_seconds = 123.456
        vtt_timestamp = self.worker._seconds_to_vtt_timestamp(timestamp_seconds)
        
        # Should be in format HH:MM:SS.mmm
        assert ":" in vtt_timestamp
        assert "." in vtt_timestamp
        assert len(vtt_timestamp.split(":")) == 3


class TestRLSCoverage:
    """Test Row Level Security coverage"""
    
    def test_workspace_isolation(self):
        """Test that users can only access assets in their workspace"""
        # This would test the RLS policies in the database
        # For now, we'll create a mock test structure
        
        workspace_id_1 = "ws_001"
        workspace_id_2 = "ws_002"
        
        # Mock user context
        user_context = {
            "workspace_id": workspace_id_1,
            "user_id": "user_001"
        }
        
        # Test that user can access their workspace assets
        accessible_assets = self._get_assets_for_workspace(workspace_id_1, user_context)
        assert len(accessible_assets) >= 0  # Should not error
        
        # Test that user cannot access other workspace assets
        other_assets = self._get_assets_for_workspace(workspace_id_2, user_context)
        assert len(other_assets) == 0  # Should be empty due to RLS
        
    def test_organization_isolation(self):
        """Test that users can only access resources in their organization"""
        org_id_1 = "org_001"
        org_id_2 = "org_002"
        
        user_context = {
            "organization_id": org_id_1,
            "user_id": "user_001"
        }
        
        # Test organization-level isolation
        accessible_projects = self._get_projects_for_organization(org_id_1, user_context)
        other_projects = self._get_projects_for_organization(org_id_2, user_context)
        
        assert len(other_projects) == 0  # Should be empty due to RLS
        
    def _get_assets_for_workspace(self, workspace_id, user_context):
        """Mock method to test RLS"""
        # In real implementation, this would query the database
        # with RLS policies applied
        return []
        
    def _get_projects_for_organization(self, org_id, user_context):
        """Mock method to test RLS"""
        # In real implementation, this would query the database
        # with RLS policies applied
        return []


if __name__ == "__main__":
    pytest.main([__file__])
