'use client';

import React, { useState, useEffect } from 'react';
import { CheckIcon, XMarkIcon, ArrowDownTrayIcon, ClockIcon } from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface PlatformPreset {
    name: string;
    aspect_ratio: string;
    resolution: string;
    max_duration?: number;
    formats: string[];
    codec: string;
    audio_codec: string;
    bitrate: string;
    audio_bitrate: string;
    fps: number;
}

interface ExportJob {
    job_id: string;
    status: 'queued' | 'processing' | 'completed' | 'failed';
    progress: number;
    created_at: string;
    estimated_completion?: string;
    download_url?: string;
    error_message?: string;
}

interface ExportRequest {
    asset_id: string;
    platform: string;
    format: string;
    quality: string;
    include_captions: boolean;
    include_audio: boolean;
    watermark?: string;
    custom_settings?: Record<string, any>;
}

interface ExportWizardProps {
    assetId: string;
    onClose: () => void;
}

export default function ExportWizard({ assetId, onClose }: ExportWizardProps) {
    const [platforms, setPlatforms] = useState<Record<string, PlatformPreset>>({});
    const [selectedPlatform, setSelectedPlatform] = useState<string>('');
    const [selectedFormat, setSelectedFormat] = useState<string>('mp4');
    const [selectedQuality, setSelectedQuality] = useState<string>('high');
    const [includeCaptions, setIncludeCaptions] = useState<boolean>(true);
    const [includeAudio, setIncludeAudio] = useState<boolean>(true);
    const [watermark, setWatermark] = useState<string>('');
    const [exportJobs, setExportJobs] = useState<ExportJob[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [batchMode, setBatchMode] = useState<boolean>(false);
    const [batchExports, setBatchExports] = useState<ExportRequest[]>([]);

    useEffect(() => {
        fetchPlatformPresets();
        fetchAssetExports();
    }, [assetId]);

    const fetchPlatformPresets = async () => {
        try {
            const response = await fetch('/api/workers/export/platforms');
            if (response.ok) {
                const data = await response.json();
                setPlatforms(data);
                if (Object.keys(data).length > 0) {
                    setSelectedPlatform(Object.keys(data)[0]);
                }
            }
        } catch (error) {
            console.error('Failed to fetch platform presets:', error);
            toast.error('Failed to load platform presets');
        }
    };

    const fetchAssetExports = async () => {
        try {
            const response = await fetch(`/api/workers/export/${assetId}/exports`);
            if (response.ok) {
                const data = await response.json();
                setExportJobs(data);
            }
        } catch (error) {
            console.error('Failed to fetch asset exports:', error);
        }
    };

    const createExport = async (exportRequest: ExportRequest) => {
        try {
            const response = await fetch('/api/workers/export/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(exportRequest),
            });

            if (response.ok) {
                const result = await response.json();
                toast.success(`Export job created: ${result.job_id}`);
                fetchAssetExports();
                return result;
            } else {
                throw new Error('Failed to create export job');
            }
        } catch (error) {
            console.error('Export creation failed:', error);
            toast.error('Failed to create export job');
            throw error;
        }
    };

    const createBatchExport = async () => {
        if (batchExports.length === 0) {
            toast.error('No exports in batch');
            return;
        }

        setIsLoading(true);
        try {
            const response = await fetch('/api/workers/export/batch', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    exports: batchExports,
                    priority: 'normal',
                }),
            });

            if (response.ok) {
                const results = await response.json();
                toast.success(`Created ${results.length} batch export jobs`);
                setBatchExports([]);
                fetchAssetExports();
            } else {
                throw new Error('Failed to create batch export');
            }
        } catch (error) {
            console.error('Batch export failed:', error);
            toast.error('Failed to create batch export');
        } finally {
            setIsLoading(false);
        }
    };

    const addToBatch = () => {
        if (!selectedPlatform) {
            toast.error('Please select a platform');
            return;
        }

        const exportRequest: ExportRequest = {
            asset_id: assetId,
            platform: selectedPlatform,
            format: selectedFormat,
            quality: selectedQuality,
            include_captions: includeCaptions,
            include_audio: includeAudio,
            watermark: watermark || undefined,
        };

        setBatchExports([...batchExports, exportRequest]);
        toast.success('Added to batch queue');
    };

    const removeFromBatch = (index: number) => {
        setBatchExports(batchExports.filter((_, i) => i !== index));
    };

    const handleSingleExport = async () => {
        if (!selectedPlatform) {
            toast.error('Please select a platform');
            return;
        }

        setIsLoading(true);
        try {
            const exportRequest: ExportRequest = {
                asset_id: assetId,
                platform: selectedPlatform,
                format: selectedFormat,
                quality: selectedQuality,
                include_captions: includeCaptions,
                include_audio: includeAudio,
                watermark: watermark || undefined,
            };

            await createExport(exportRequest);
        } finally {
            setIsLoading(false);
        }
    };

    const downloadExport = async (jobId: string, downloadUrl: string) => {
        try {
            const response = await fetch(downloadUrl);
            if (response.ok) {
                const blob = await response.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `export_${jobId}.${selectedFormat}`;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(url);
                document.body.removeChild(a);
                toast.success('Download started');
            } else {
                throw new Error('Download failed');
            }
        } catch (error) {
            console.error('Download failed:', error);
            toast.error('Failed to download export');
        }
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'completed':
                return 'text-green-600 bg-green-100';
            case 'processing':
                return 'text-blue-600 bg-blue-100';
            case 'failed':
                return 'text-red-600 bg-red-100';
            default:
                return 'text-gray-600 bg-gray-100';
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'completed':
                return <CheckIcon className="w-4 h-4" />;
            case 'processing':
                return <ClockIcon className="w-4 h-4" />;
            case 'failed':
                return <XMarkIcon className="w-4 h-4" />;
            default:
                return <ClockIcon className="w-4 h-4" />;
        }
    };

    const selectedPreset = selectedPlatform ? platforms[selectedPlatform] : null;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-y-auto">
                <div className="p-6 border-b border-gray-200">
                    <div className="flex items-center justify-between">
                        <h2 className="text-2xl font-bold text-gray-900">Export Video</h2>
                        <button
                            onClick={onClose}
                            className="text-gray-400 hover:text-gray-600"
                        >
                            <XMarkIcon className="w-6 h-6" />
                        </button>
                    </div>
                </div>

                <div className="p-6">
                    {/* Mode Toggle */}
                    <div className="mb-6">
                        <div className="flex space-x-4">
                            <button
                                onClick={() => setBatchMode(false)}
                                className={`px-4 py-2 rounded-lg font-medium ${!batchMode
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                    }`}
                            >
                                Single Export
                            </button>
                            <button
                                onClick={() => setBatchMode(true)}
                                className={`px-4 py-2 rounded-lg font-medium ${batchMode
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                    }`}
                            >
                                Batch Export
                            </button>
                        </div>
                    </div>

                    {!batchMode ? (
                        /* Single Export Mode */
                        <div className="space-y-6">
                            {/* Platform Selection */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    Platform Preset
                                </label>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                    {Object.entries(platforms).map(([key, preset]) => (
                                        <button
                                            key={key}
                                            onClick={() => setSelectedPlatform(key)}
                                            className={`p-4 rounded-lg border-2 text-left ${selectedPlatform === key
                                                    ? 'border-blue-500 bg-blue-50'
                                                    : 'border-gray-200 hover:border-gray-300'
                                                }`}
                                        >
                                            <div className="font-medium text-gray-900">{preset.name}</div>
                                            <div className="text-sm text-gray-500">{preset.resolution}</div>
                                            <div className="text-sm text-gray-500">{preset.aspect_ratio}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Export Settings */}
                            {selectedPreset && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">
                                            Format
                                        </label>
                                        <select
                                            value={selectedFormat}
                                            onChange={(e) => setSelectedFormat(e.target.value)}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            {selectedPreset.formats.map((format) => (
                                                <option key={format} value={format}>
                                                    {format.toUpperCase()}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">
                                            Quality
                                        </label>
                                        <select
                                            value={selectedQuality}
                                            onChange={(e) => setSelectedQuality(e.target.value)}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="low">Low</option>
                                            <option value="medium">Medium</option>
                                            <option value="high">High</option>
                                        </select>
                                    </div>
                                </div>
                            )}

                            {/* Options */}
                            <div className="space-y-4">
                                <div className="flex items-center">
                                    <input
                                        type="checkbox"
                                        id="includeCaptions"
                                        checked={includeCaptions}
                                        onChange={(e) => setIncludeCaptions(e.target.checked)}
                                        className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                                    />
                                    <label htmlFor="includeCaptions" className="ml-2 text-sm text-gray-700">
                                        Include burned-in captions
                                    </label>
                                </div>

                                <div className="flex items-center">
                                    <input
                                        type="checkbox"
                                        id="includeAudio"
                                        checked={includeAudio}
                                        onChange={(e) => setIncludeAudio(e.target.checked)}
                                        className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                                    />
                                    <label htmlFor="includeAudio" className="ml-2 text-sm text-gray-700">
                                        Include audio track
                                    </label>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        Watermark (optional)
                                    </label>
                                    <input
                                        type="text"
                                        value={watermark}
                                        onChange={(e) => setWatermark(e.target.value)}
                                        placeholder="Watermark asset ID"
                                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                            </div>

                            {/* Export Button */}
                            <div className="flex justify-end">
                                <button
                                    onClick={handleSingleExport}
                                    disabled={isLoading || !selectedPlatform}
                                    className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isLoading ? 'Creating Export...' : 'Export Video'}
                                </button>
                            </div>
                        </div>
                    ) : (
                        /* Batch Export Mode */
                        <div className="space-y-6">
                            {/* Platform Selection for Batch */}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    Select Platform for Batch
                                </label>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                    {Object.entries(platforms).map(([key, preset]) => (
                                        <button
                                            key={key}
                                            onClick={() => setSelectedPlatform(key)}
                                            className={`p-4 rounded-lg border-2 text-left ${selectedPlatform === key
                                                    ? 'border-blue-500 bg-blue-50'
                                                    : 'border-gray-200 hover:border-gray-300'
                                                }`}
                                        >
                                            <div className="font-medium text-gray-900">{preset.name}</div>
                                            <div className="text-sm text-gray-500">{preset.resolution}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Batch Queue */}
                            <div>
                                <div className="flex items-center justify-between mb-4">
                                    <h3 className="text-lg font-medium text-gray-900">Batch Queue</h3>
                                    <button
                                        onClick={addToBatch}
                                        disabled={!selectedPlatform}
                                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
                                    >
                                        Add to Batch
                                    </button>
                                </div>

                                {batchExports.length > 0 ? (
                                    <div className="space-y-2">
                                        {batchExports.map((exportReq, index) => (
                                            <div
                                                key={index}
                                                className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                                            >
                                                <div>
                                                    <div className="font-medium text-gray-900">
                                                        {platforms[exportReq.platform]?.name} - {exportReq.format.toUpperCase()}
                                                    </div>
                                                    <div className="text-sm text-gray-500">
                                                        Quality: {exportReq.quality} | Captions: {exportReq.include_captions ? 'Yes' : 'No'}
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => removeFromBatch(index)}
                                                    className="text-red-600 hover:text-red-800"
                                                >
                                                    <XMarkIcon className="w-5 h-5" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-center py-8 text-gray-500">
                                        No exports in batch queue
                                    </div>
                                )}
                            </div>

                            {/* Batch Export Button */}
                            {batchExports.length > 0 && (
                                <div className="flex justify-end">
                                    <button
                                        onClick={createBatchExport}
                                        disabled={isLoading}
                                        className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                                    >
                                        {isLoading ? 'Creating Batch Export...' : `Export ${batchExports.length} Videos`}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Export History */}
                    {exportJobs.length > 0 && (
                        <div className="mt-8">
                            <h3 className="text-lg font-medium text-gray-900 mb-4">Export History</h3>
                            <div className="space-y-3">
                                {exportJobs.map((job) => (
                                    <div
                                        key={job.job_id}
                                        className="flex items-center justify-between p-4 border border-gray-200 rounded-lg"
                                    >
                                        <div className="flex items-center space-x-3">
                                            <div className={`p-2 rounded-full ${getStatusColor(job.status)}`}>
                                                {getStatusIcon(job.status)}
                                            </div>
                                            <div>
                                                <div className="font-medium text-gray-900">
                                                    Export {job.job_id.slice(0, 8)}...
                                                </div>
                                                <div className="text-sm text-gray-500">
                                                    {new Date(job.created_at).toLocaleString()}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center space-x-2">
                                            {job.status === 'processing' && (
                                                <div className="text-sm text-gray-500">
                                                    {Math.round(job.progress)}%
                                                </div>
                                            )}
                                            {job.status === 'completed' && job.download_url && (
                                                <button
                                                    onClick={() => downloadExport(job.job_id, job.download_url!)}
                                                    className="flex items-center space-x-1 text-blue-600 hover:text-blue-800"
                                                >
                                                    <ArrowDownTrayIcon className="w-4 h-4" />
                                                    <span>Download</span>
                                                </button>
                                            )}
                                            {job.status === 'failed' && (
                                                <div className="text-sm text-red-600">
                                                    {job.error_message}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
