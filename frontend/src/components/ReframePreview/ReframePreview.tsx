import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
    EyeIcon,
    EyeSlashIcon,
    ArrowsPointingOutIcon,
    ArrowsPointingInIcon,
    CropIcon,
    UserIcon,
    FaceSmileIcon,
    ExclamationTriangleIcon,
    CheckCircleIcon
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface Subject {
    id: string;
    type: 'face' | 'person' | 'object';
    confidence: number;
    boundingBox: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    center: {
        x: number;
        y: number;
    };
}

interface SafeZone {
    x: number;
    y: number;
    width: number;
    height: number;
    type: 'title' | 'logo' | 'caption';
}

interface ReframePreviewProps {
    originalVideo: string;
    reframedVideo?: string;
    subjects: Subject[];
    safeZones: SafeZone[];
    aspectRatio: '16:9' | '9:16' | '1:1' | '4:5';
    onReframeUpdate: (settings: ReframeSettings) => void;
}

interface ReframeSettings {
    aspectRatio: '16:9' | '9:16' | '1:1' | '4:5';
    subjectTracking: boolean;
    showSafeZones: boolean;
    autoCrop: boolean;
    padding: number;
}

const ReframePreview: React.FC<ReframePreviewProps> = ({
    originalVideo,
    reframedVideo,
    subjects,
    safeZones,
    aspectRatio,
    onReframeUpdate
}) => {
    const [settings, setSettings] = useState<ReframeSettings>({
        aspectRatio,
        subjectTracking: true,
        showSafeZones: true,
        autoCrop: true,
        padding: 0.1
    });

    const [currentTime, setCurrentTime] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [showOriginal, setShowOriginal] = useState(false);
    const [showOverlays, setShowOverlays] = useState(true);
    const [selectedSubject, setSelectedSubject] = useState<string | null>(null);

    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    // Aspect ratio dimensions
    const getAspectRatioDimensions = useCallback((ratio: string) => {
        switch (ratio) {
            case '16:9': return { width: 16, height: 9 };
            case '9:16': return { width: 9, height: 16 };
            case '1:1': return { width: 1, height: 1 };
            case '4:5': return { width: 4, height: 5 };
            default: return { width: 16, height: 9 };
        }
    }, []);

    // Video controls
    const togglePlay = useCallback(() => {
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
            } else {
                videoRef.current.play();
            }
            setIsPlaying(!isPlaying);
        }
    }, [isPlaying]);

    const seekTo = useCallback((time: number) => {
        if (videoRef.current) {
            videoRef.current.currentTime = time;
            setCurrentTime(time);
        }
    }, []);

    // Update settings
    const updateSettings = useCallback((newSettings: Partial<ReframeSettings>) => {
        const updatedSettings = { ...settings, ...newSettings };
        setSettings(updatedSettings);
        onReframeUpdate(updatedSettings);
    }, [settings, onReframeUpdate]);

    // Draw overlays on canvas
    const drawOverlays = useCallback(() => {
        const canvas = canvasRef.current;
        const video = videoRef.current;
        if (!canvas || !video) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Set canvas size to match video
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        if (!showOverlays) return;

        // Draw subjects
        subjects.forEach(subject => {
            const { x, y, width, height } = subject.boundingBox;
            const isSelected = selectedSubject === subject.id;

            // Subject bounding box
            ctx.strokeStyle = isSelected ? '#3b82f6' : '#10b981';
            ctx.lineWidth = isSelected ? 3 : 2;
            ctx.setLineDash(isSelected ? [] : [5, 5]);
            ctx.strokeRect(x, y, width, height);

            // Subject center point
            ctx.fillStyle = isSelected ? '#3b82f6' : '#10b981';
            ctx.beginPath();
            ctx.arc(subject.center.x, subject.center.y, 4, 0, 2 * Math.PI);
            ctx.fill();

            // Subject label
            ctx.fillStyle = '#ffffff';
            ctx.font = '12px Arial';
            ctx.fillText(
                `${subject.type} (${Math.round(subject.confidence * 100)}%)`,
                x, y - 5
            );
        });

        // Draw safe zones
        if (settings.showSafeZones) {
            safeZones.forEach(zone => {
                const { x, y, width, height } = zone;

                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2;
                ctx.setLineDash([3, 3]);
                ctx.strokeRect(x, y, width, height);

                // Zone label
                ctx.fillStyle = '#f59e0b';
                ctx.font = '10px Arial';
                ctx.fillText(zone.type, x, y - 5);
            });
        }

        // Draw crop area
        if (settings.autoCrop) {
            const cropArea = calculateCropArea();
            if (cropArea) {
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 3;
                ctx.setLineDash([]);
                ctx.strokeRect(cropArea.x, cropArea.y, cropArea.width, cropArea.height);

                // Crop area label
                ctx.fillStyle = '#ef4444';
                ctx.font = '14px Arial';
                ctx.fillText(`${settings.aspectRatio} Crop`, cropArea.x, cropArea.y - 10);
            }
        }
    }, [subjects, safeZones, settings, showOverlays, selectedSubject]);

    // Calculate crop area based on subjects and aspect ratio
    const calculateCropArea = useCallback(() => {
        if (subjects.length === 0) return null;

        const video = videoRef.current;
        if (!video) return null;

        const { width: targetWidth, height: targetHeight } = getAspectRatioDimensions(settings.aspectRatio);
        const targetRatio = targetWidth / targetHeight;

        // Find bounding box of all subjects
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        subjects.forEach(subject => {
            const { x, y, width, height } = subject.boundingBox;
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x + width);
            maxY = Math.max(maxY, y + height);
        });

        // Add padding
        const padding = Math.min(video.videoWidth, video.videoHeight) * settings.padding;
        minX = Math.max(0, minX - padding);
        minY = Math.max(0, minY - padding);
        maxX = Math.min(video.videoWidth, maxX + padding);
        maxY = Math.min(video.videoHeight, maxY + padding);

        const cropWidth = maxX - minX;
        const cropHeight = maxY - minY;

        // Adjust to target aspect ratio
        let finalWidth = cropWidth;
        let finalHeight = cropHeight;

        if (cropWidth / cropHeight > targetRatio) {
            // Too wide, adjust height
            finalHeight = cropWidth / targetRatio;
        } else {
            // Too tall, adjust width
            finalWidth = cropHeight * targetRatio;
        }

        // Center the crop area
        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;

        const x = Math.max(0, centerX - finalWidth / 2);
        const y = Math.max(0, centerY - finalHeight / 2);

        return { x, y, width: finalWidth, height: finalHeight };
    }, [subjects, settings, getAspectRatioDimensions]);

    // Check for safe zone violations
    const checkSafeZoneViolations = useCallback(() => {
        const cropArea = calculateCropArea();
        if (!cropArea) return [];

        return safeZones.filter(zone => {
            // Check if safe zone overlaps with crop area
            return !(
                zone.x + zone.width < cropArea.x ||
                zone.x > cropArea.x + cropArea.width ||
                zone.y + zone.height < cropArea.y ||
                zone.y > cropArea.y + cropArea.height
            );
        });
    }, [safeZones, calculateCropArea]);

    // Video time update
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const handleTimeUpdate = () => {
            setCurrentTime(video.currentTime);
            drawOverlays();
        };

        video.addEventListener('timeupdate', handleTimeUpdate);
        video.addEventListener('loadedmetadata', drawOverlays);

        return () => {
            video.removeEventListener('timeupdate', handleTimeUpdate);
            video.removeEventListener('loadedmetadata', drawOverlays);
        };
    }, [drawOverlays]);

    const violations = checkSafeZoneViolations();

    return (
        <div className="flex flex-col h-full bg-gray-900 text-white">
            {/* Header Controls */}
            <div className="p-4 bg-gray-800 border-b border-gray-700">
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                        <h3 className="text-lg font-medium">Reframe Preview</h3>

                        <div className="flex items-center space-x-2">
                            <button
                                onClick={() => setShowOriginal(!showOriginal)}
                                className="flex items-center space-x-1 px-3 py-1 rounded bg-gray-700 hover:bg-gray-600"
                            >
                                {showOriginal ? <EyeSlashIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                                <span>{showOriginal ? 'Hide' : 'Show'} Original</span>
                            </button>

                            <button
                                onClick={() => setShowOverlays(!showOverlays)}
                                className="flex items-center space-x-1 px-3 py-1 rounded bg-gray-700 hover:bg-gray-600"
                            >
                                {showOverlays ? <EyeSlashIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                                <span>Overlays</span>
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center space-x-2">
                        {violations.length > 0 && (
                            <div className="flex items-center space-x-1 text-yellow-400">
                                <ExclamationTriangleIcon className="w-4 h-4" />
                                <span>{violations.length} safe zone violation{violations.length > 1 ? 's' : ''}</span>
                            </div>
                        )}

                        <div className="flex items-center space-x-1 text-green-400">
                            <CheckCircleIcon className="w-4 h-4" />
                            <span>{subjects.length} subject{subjects.length !== 1 ? 's' : ''} detected</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Video Preview */}
            <div className="flex-1 relative bg-black overflow-hidden">
                <div ref={containerRef} className="relative w-full h-full">
                    {/* Original Video */}
                    {showOriginal && (
                        <div className="absolute inset-0 z-10">
                            <video
                                ref={videoRef}
                                src={originalVideo}
                                className="w-full h-full object-contain"
                                onPlay={() => setIsPlaying(true)}
                                onPause={() => setIsPlaying(false)}
                            />
                            <canvas
                                ref={canvasRef}
                                className="absolute inset-0 pointer-events-none"
                            />
                        </div>
                    )}

                    {/* Reframed Video */}
                    {!showOriginal && reframedVideo && (
                        <video
                            src={reframedVideo}
                            className="w-full h-full object-contain"
                            onPlay={() => setIsPlaying(true)}
                            onPause={() => setIsPlaying(false)}
                        />
                    )}

                    {/* Video Controls Overlay */}
                    <div className="absolute bottom-4 left-4 right-4 bg-gradient-to-t from-black/80 to-transparent p-4 rounded">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                                <button
                                    onClick={togglePlay}
                                    className="p-2 rounded-full bg-white/20 hover:bg-white/30"
                                >
                                    {isPlaying ? '⏸️' : '▶️'}
                                </button>

                                <span className="text-sm font-mono">
                                    {Math.floor(currentTime / 60)}:{(currentTime % 60).toFixed(1).padStart(4, '0')}
                                </span>
                            </div>

                            <div className="flex items-center space-x-2">
                                <span className="text-sm">Aspect: {settings.aspectRatio}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Settings Panel */}
            <div className="p-4 bg-gray-800 border-t border-gray-700">
                <div className="grid grid-cols-2 gap-4">
                    {/* Aspect Ratio */}
                    <div>
                        <label className="block text-sm font-medium mb-2">Aspect Ratio</label>
                        <select
                            value={settings.aspectRatio}
                            onChange={(e) => updateSettings({ aspectRatio: e.target.value as any })}
                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                        >
                            <option value="16:9">16:9 (Landscape)</option>
                            <option value="9:16">9:16 (Portrait)</option>
                            <option value="1:1">1:1 (Square)</option>
                            <option value="4:5">4:5 (Instagram)</option>
                        </select>
                    </div>

                    {/* Padding */}
                    <div>
                        <label className="block text-sm font-medium mb-2">Padding</label>
                        <input
                            type="range"
                            min="0"
                            max="0.3"
                            step="0.05"
                            value={settings.padding}
                            onChange={(e) => updateSettings({ padding: parseFloat(e.target.value) })}
                            className="w-full"
                        />
                        <span className="text-xs text-gray-400">{Math.round(settings.padding * 100)}%</span>
                    </div>

                    {/* Toggles */}
                    <div className="col-span-2">
                        <div className="flex items-center space-x-4">
                            <label className="flex items-center space-x-2">
                                <input
                                    type="checkbox"
                                    checked={settings.subjectTracking}
                                    onChange={(e) => updateSettings({ subjectTracking: e.target.checked })}
                                    className="rounded"
                                />
                                <span className="text-sm">Subject Tracking</span>
                            </label>

                            <label className="flex items-center space-x-2">
                                <input
                                    type="checkbox"
                                    checked={settings.showSafeZones}
                                    onChange={(e) => updateSettings({ showSafeZones: e.target.checked })}
                                    className="rounded"
                                />
                                <span className="text-sm">Show Safe Zones</span>
                            </label>

                            <label className="flex items-center space-x-2">
                                <input
                                    type="checkbox"
                                    checked={settings.autoCrop}
                                    onChange={(e) => updateSettings({ autoCrop: e.target.checked })}
                                    className="rounded"
                                />
                                <span className="text-sm">Auto Crop</span>
                            </label>
                        </div>
                    </div>
                </div>

                {/* Subject List */}
                {subjects.length > 0 && (
                    <div className="mt-4">
                        <h4 className="text-sm font-medium mb-2">Detected Subjects</h4>
                        <div className="flex flex-wrap gap-2">
                            {subjects.map(subject => (
                                <button
                                    key={subject.id}
                                    onClick={() => setSelectedSubject(selectedSubject === subject.id ? null : subject.id)}
                                    className={`px-2 py-1 rounded text-xs ${selectedSubject === subject.id
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                        }`}
                                >
                                    {subject.type === 'face' && <FaceSmileIcon className="w-3 h-3 inline mr-1" />}
                                    {subject.type === 'person' && <UserIcon className="w-3 h-3 inline mr-1" />}
                                    {Math.round(subject.confidence * 100)}%
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Violations */}
                {violations.length > 0 && (
                    <div className="mt-4 p-3 bg-yellow-900/50 border border-yellow-700 rounded">
                        <h4 className="text-sm font-medium text-yellow-400 mb-2">Safe Zone Violations</h4>
                        <div className="space-y-1">
                            {violations.map((zone, index) => (
                                <div key={index} className="text-xs text-yellow-300">
                                    • {zone.type} zone may be cropped out
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default ReframePreview;
