import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import {
    PlayIcon,
    PauseIcon,
    ForwardIcon,
    BackwardIcon,
    PencilIcon,
    CheckIcon,
    XMarkIcon,
    GlobeAltIcon,
    ClockIcon,
    SpeakerWaveIcon
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface CaptionSegment {
    id: string;
    startTime: number;
    endTime: number;
    text: string;
    translatedText?: string;
    language: string;
    confidence: number;
}

interface CaptionEditorProps {
    videoUrl: string;
    captions: CaptionSegment[];
    onCaptionsUpdate: (captions: CaptionSegment[]) => void;
    onSave: (captions: CaptionSegment[]) => void;
}

const CaptionEditor: React.FC<CaptionEditorProps> = ({
    videoUrl,
    captions,
    onCaptionsUpdate,
    onSave
}) => {
    const [currentTime, setCurrentTime] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editText, setEditText] = useState('');
    const [selectedLanguage, setSelectedLanguage] = useState('en');
    const [showTranslation, setShowTranslation] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const timelineRef = useRef<HTMLDivElement>(null);

    const languages = [
        { code: 'en', name: 'English' },
        { code: 'es', name: 'Spanish' },
        { code: 'fr', name: 'French' },
        { code: 'de', name: 'German' },
        { code: 'it', name: 'Italian' },
        { code: 'pt', name: 'Portuguese' },
        { code: 'ja', name: 'Japanese' },
        { code: 'ko', name: 'Korean' },
        { code: 'zh', name: 'Chinese' },
        { code: 'ar', name: 'Arabic' }
    ];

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

    const nudgeTime = useCallback((segmentId: string, direction: 'forward' | 'backward', amount: number) => {
        const updatedCaptions = captions.map(caption => {
            if (caption.id === segmentId) {
                return {
                    ...caption,
                    startTime: Math.max(0, caption.startTime + (direction === 'forward' ? amount : -amount)),
                    endTime: caption.endTime + (direction === 'forward' ? amount : -amount)
                };
            }
            return caption;
        });
        onCaptionsUpdate(updatedCaptions);
        toast.success(`Timing adjusted by ${amount}s`);
    }, [captions, onCaptionsUpdate]);

    // Caption editing
    const startEditing = useCallback((caption: CaptionSegment) => {
        setEditingId(caption.id);
        setEditText(caption.text);
    }, []);

    const saveEdit = useCallback(() => {
        if (editingId && editText.trim()) {
            const updatedCaptions = captions.map(caption =>
                caption.id === editingId
                    ? { ...caption, text: editText.trim() }
                    : caption
            );
            onCaptionsUpdate(updatedCaptions);
            setEditingId(null);
            setEditText('');
            toast.success('Caption updated');
        }
    }, [editingId, editText, captions, onCaptionsUpdate]);

    const cancelEdit = useCallback(() => {
        setEditingId(null);
        setEditText('');
    }, []);

    // Translation
    const translateCaption = useCallback(async (caption: CaptionSegment, targetLanguage: string) => {
        try {
            // Mock translation API call
            const response = await fetch('/api/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: caption.text,
                    sourceLanguage: caption.language,
                    targetLanguage
                })
            });

            if (response.ok) {
                const { translatedText } = await response.json();
                const updatedCaptions = captions.map(c =>
                    c.id === caption.id
                        ? { ...c, translatedText, language: targetLanguage }
                        : c
                );
                onCaptionsUpdate(updatedCaptions);
                toast.success('Translation completed');
            }
        } catch (error) {
            toast.error('Translation failed');
        }
    }, [captions, onCaptionsUpdate]);

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyPress = (e: KeyboardEvent) => {
            if (editingId) return; // Don't handle shortcuts while editing

            switch (e.key) {
                case ' ':
                    e.preventDefault();
                    togglePlay();
                    break;
                case 'ArrowLeft':
                    e.preventDefault();
                    seekTo(Math.max(0, currentTime - 5));
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    seekTo(currentTime + 5);
                    break;
                case 'j':
                    e.preventDefault();
                    seekTo(Math.max(0, currentTime - 10));
                    break;
                case 'l':
                    e.preventDefault();
                    seekTo(currentTime + 10);
                    break;
                case 'i':
                    e.preventDefault();
                    // Mark in point
                    break;
                case 'o':
                    e.preventDefault();
                    // Mark out point
                    break;
            }
        };

        document.addEventListener('keydown', handleKeyPress);
        return () => document.removeEventListener('keydown', handleKeyPress);
    }, [currentTime, isPlaying, editingId, togglePlay]);

    // Video time update
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const handleTimeUpdate = () => setCurrentTime(video.currentTime);
        video.addEventListener('timeupdate', handleTimeUpdate);
        return () => video.removeEventListener('timeupdate', handleTimeUpdate);
    }, []);

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        const ms = Math.floor((seconds % 1) * 1000);
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
    };

    const getCurrentCaption = () => {
        return captions.find(caption =>
            currentTime >= caption.startTime && currentTime <= caption.endTime
        );
    };

    const currentCaption = getCurrentCaption();

    return (
        <div className="flex flex-col h-full bg-gray-900 text-white">
            {/* Video Player */}
            <div className="relative bg-black">
                <video
                    ref={videoRef}
                    src={videoUrl}
                    className="w-full h-64 object-contain"
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                />

                {/* Video Controls */}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                            <button
                                onClick={togglePlay}
                                className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors"
                            >
                                {isPlaying ? (
                                    <PauseIcon className="w-5 h-5" />
                                ) : (
                                    <PlayIcon className="w-5 h-5" />
                                )}
                            </button>

                            <button
                                onClick={() => seekTo(Math.max(0, currentTime - 5))}
                                className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors"
                            >
                                <BackwardIcon className="w-4 h-4" />
                            </button>

                            <button
                                onClick={() => seekTo(currentTime + 5)}
                                className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors"
                            >
                                <ForwardIcon className="w-4 h-4" />
                            </button>

                            <span className="text-sm font-mono">
                                {formatTime(currentTime)} / {formatTime(videoRef.current?.duration || 0)}
                            </span>
                        </div>

                        <div className="flex items-center space-x-2">
                            <button
                                onClick={() => setShowTranslation(!showTranslation)}
                                className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition-colors"
                                title="Toggle translation"
                            >
                                <GlobeAltIcon className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Current Caption Display */}
            {currentCaption && (
                <div className="p-4 bg-blue-900/50 border-b border-blue-700">
                    <div className="flex items-center justify-between">
                        <div className="flex-1">
                            <div className="text-lg font-medium">{currentCaption.text}</div>
                            {showTranslation && currentCaption.translatedText && (
                                <div className="text-sm text-gray-300 mt-1">{currentCaption.translatedText}</div>
                            )}
                            <div className="text-xs text-gray-400 mt-1">
                                {formatTime(currentCaption.startTime)} - {formatTime(currentCaption.endTime)}
                                <span className="ml-2">Confidence: {Math.round(currentCaption.confidence * 100)}%</span>
                            </div>
                        </div>

                        <div className="flex items-center space-x-1">
                            <button
                                onClick={() => nudgeTime(currentCaption.id, 'backward', 0.5)}
                                className="p-1 rounded bg-white/20 hover:bg-white/30 transition-colors"
                                title="Nudge start time backward"
                            >
                                <ClockIcon className="w-3 h-3" />
                            </button>
                            <button
                                onClick={() => nudgeTime(currentCaption.id, 'forward', 0.5)}
                                className="p-1 rounded bg-white/20 hover:bg-white/30 transition-colors"
                                title="Nudge start time forward"
                            >
                                <ClockIcon className="w-3 h-3 rotate-180" />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Caption Timeline */}
            <div className="flex-1 overflow-hidden">
                <div className="h-full flex">
                    {/* Timeline */}
                    <div className="flex-1 overflow-y-auto">
                        <div className="p-4 space-y-2">
                            {captions.map((caption) => (
                                <div
                                    key={caption.id}
                                    className={`p-3 rounded-lg border transition-colors ${currentCaption?.id === caption.id
                                            ? 'bg-blue-600/20 border-blue-500'
                                            : 'bg-gray-800/50 border-gray-700 hover:bg-gray-700/50'
                                        }`}
                                >
                                    <div className="flex items-start justify-between">
                                        <div className="flex-1">
                                            {editingId === caption.id ? (
                                                <div className="space-y-2">
                                                    <textarea
                                                        value={editText}
                                                        onChange={(e) => setEditText(e.target.value)}
                                                        className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white resize-none"
                                                        rows={2}
                                                        autoFocus
                                                    />
                                                    <div className="flex space-x-2">
                                                        <button
                                                            onClick={saveEdit}
                                                            className="px-3 py-1 bg-green-600 hover:bg-green-700 rounded text-sm"
                                                        >
                                                            <CheckIcon className="w-4 h-4 inline mr-1" />
                                                            Save
                                                        </button>
                                                        <button
                                                            onClick={cancelEdit}
                                                            className="px-3 py-1 bg-gray-600 hover:bg-gray-700 rounded text-sm"
                                                        >
                                                            <XMarkIcon className="w-4 h-4 inline mr-1" />
                                                            Cancel
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div>
                                                    <div className="text-sm font-medium">{caption.text}</div>
                                                    {showTranslation && caption.translatedText && (
                                                        <div className="text-xs text-gray-400 mt-1">{caption.translatedText}</div>
                                                    )}
                                                    <div className="text-xs text-gray-500 mt-1">
                                                        {formatTime(caption.startTime)} - {formatTime(caption.endTime)}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {editingId !== caption.id && (
                                            <div className="flex items-center space-x-1 ml-2">
                                                <button
                                                    onClick={() => startEditing(caption)}
                                                    className="p-1 rounded bg-white/20 hover:bg-white/30 transition-colors"
                                                    title="Edit caption"
                                                >
                                                    <PencilIcon className="w-3 h-3" />
                                                </button>

                                                <select
                                                    value={selectedLanguage}
                                                    onChange={(e) => translateCaption(caption, e.target.value)}
                                                    className="text-xs bg-gray-700 border border-gray-600 rounded px-2 py-1"
                                                >
                                                    {languages.map(lang => (
                                                        <option key={lang.code} value={lang.code}>
                                                            {lang.name}
                                                        </option>
                                                    ))}
                                                </select>

                                                <button
                                                    onClick={() => seekTo(caption.startTime)}
                                                    className="p-1 rounded bg-white/20 hover:bg-white/30 transition-colors"
                                                    title="Go to caption"
                                                >
                                                    <PlayIcon className="w-3 h-3" />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Controls */}
            <div className="p-4 bg-gray-800 border-t border-gray-700">
                <div className="flex items-center justify-between">
                    <div className="text-sm text-gray-400">
                        {captions.length} captions • {formatTime(captions.reduce((acc, c) => acc + (c.endTime - c.startTime), 0))} total duration
                    </div>

                    <div className="flex space-x-2">
                        <button
                            onClick={() => onSave(captions)}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded font-medium"
                        >
                            Save Captions
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CaptionEditor;
