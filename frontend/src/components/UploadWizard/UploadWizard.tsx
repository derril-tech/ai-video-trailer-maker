'use client';

import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { CloudArrowUpIcon, DocumentIcon, VideoCameraIcon } from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface UploadWizardProps {
    onUploadComplete?: (assetId: string) => void;
    workspaceId: string;
}

interface UploadProgress {
    file: File;
    progress: number;
    status: 'uploading' | 'processing' | 'completed' | 'error';
    assetId?: string;
    error?: string;
}

export default function UploadWizard({ onUploadComplete, workspaceId }: UploadWizardProps) {
    const [uploads, setUploads] = useState<UploadProgress[]>([]);
    const [isUploading, setIsUploading] = useState(false);

    const onDrop = useCallback(async (acceptedFiles: File[]) => {
        setIsUploading(true);

        const newUploads: UploadProgress[] = acceptedFiles.map(file => ({
            file,
            progress: 0,
            status: 'uploading'
        }));

        setUploads(prev => [...prev, ...newUploads]);

        // Process each file
        for (const upload of newUploads) {
            try {
                await uploadFile(upload);
            } catch (error) {
                console.error('Upload failed:', error);
                updateUploadStatus(upload.file, 'error', 0, undefined, error as string);
            }
        }

        setIsUploading(false);
    }, [workspaceId]);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'video/*': ['.mp4', '.mov', '.avi', '.mkv', '.webm'],
            'audio/*': ['.mp3', '.wav', '.aac', '.m4a']
        },
        multiple: true,
        maxSize: 1024 * 1024 * 1024, // 1GB
    });

    const uploadFile = async (upload: UploadProgress) => {
        try {
            // Simulate file upload with progress
            const formData = new FormData();
            formData.append('file', upload.file);
            formData.append('workspaceId', workspaceId);
            formData.append('filename', upload.file.name);
            formData.append('contentType', upload.file.type);

            // Simulate upload progress
            for (let progress = 0; progress <= 100; progress += 10) {
                updateUploadStatus(upload.file, 'uploading', progress);
                await new Promise(resolve => setTimeout(resolve, 200));
            }

            // Simulate processing
            updateUploadStatus(upload.file, 'processing', 100);
            await new Promise(resolve => setTimeout(resolve, 2000));

            // Simulate completion
            const assetId = `asset_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            updateUploadStatus(upload.file, 'completed', 100, assetId);

            toast.success(`${upload.file.name} uploaded successfully!`);

            if (onUploadComplete) {
                onUploadComplete(assetId);
            }

        } catch (error) {
            updateUploadStatus(upload.file, 'error', 0, undefined, error as string);
            toast.error(`Failed to upload ${upload.file.name}`);
        }
    };

    const updateUploadStatus = (
        file: File,
        status: UploadProgress['status'],
        progress: number,
        assetId?: string,
        error?: string
    ) => {
        setUploads(prev => prev.map(upload =>
            upload.file === file
                ? { ...upload, status, progress, assetId, error }
                : upload
        ));
    };

    const getFileIcon = (file: File) => {
        if (file.type.startsWith('video/')) {
            return <VideoCameraIcon className="h-8 w-8 text-blue-500" />;
        }
        return <DocumentIcon className="h-8 w-8 text-gray-500" />;
    };

    const getStatusColor = (status: UploadProgress['status']) => {
        switch (status) {
            case 'uploading':
                return 'text-blue-600';
            case 'processing':
                return 'text-yellow-600';
            case 'completed':
                return 'text-green-600';
            case 'error':
                return 'text-red-600';
            default:
                return 'text-gray-600';
        }
    };

    const getStatusText = (status: UploadProgress['status']) => {
        switch (status) {
            case 'uploading':
                return 'Uploading...';
            case 'processing':
                return 'Processing...';
            case 'completed':
                return 'Completed';
            case 'error':
                return 'Error';
            default:
                return 'Unknown';
        }
    };

    const formatFileSize = (bytes: number) => {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    return (
        <div className="w-full max-w-4xl mx-auto p-6">
            <div className="mb-8">
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Upload Assets</h2>
                <p className="text-gray-600">
                    Upload your video and audio files to start creating trailers.
                    Supported formats: MP4, MOV, AVI, MKV, WebM, MP3, WAV, AAC, M4A
                </p>
            </div>

            {/* Drop Zone */}
            <div
                {...getRootProps()}
                className={`
          border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors
          ${isDragActive
                        ? 'border-blue-400 bg-blue-50'
                        : 'border-gray-300 hover:border-gray-400'
                    }
        `}
            >
                <input {...getInputProps()} />
                <CloudArrowUpIcon className="mx-auto h-12 w-12 text-gray-400 mb-4" />
                <p className="text-lg font-medium text-gray-900 mb-2">
                    {isDragActive ? 'Drop files here' : 'Drag & drop files here'}
                </p>
                <p className="text-gray-500 mb-4">
                    or click to select files
                </p>
                <p className="text-sm text-gray-400">
                    Maximum file size: 1GB
                </p>
            </div>

            {/* Upload Progress */}
            {uploads.length > 0 && (
                <div className="mt-8">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">Upload Progress</h3>
                    <div className="space-y-4">
                        {uploads.map((upload, index) => (
                            <div key={index} className="bg-white border border-gray-200 rounded-lg p-4">
                                <div className="flex items-center justify-between mb-3">
                                    <div className="flex items-center space-x-3">
                                        {getFileIcon(upload.file)}
                                        <div>
                                            <p className="font-medium text-gray-900">{upload.file.name}</p>
                                            <p className="text-sm text-gray-500">
                                                {formatFileSize(upload.file.size)}
                                            </p>
                                        </div>
                                    </div>
                                    <div className={`text-sm font-medium ${getStatusColor(upload.status)}`}>
                                        {getStatusText(upload.status)}
                                    </div>
                                </div>

                                {/* Progress Bar */}
                                <div className="w-full bg-gray-200 rounded-full h-2">
                                    <div
                                        className={`h-2 rounded-full transition-all duration-300 ${upload.status === 'error' ? 'bg-red-500' : 'bg-blue-500'
                                            }`}
                                        style={{ width: `${upload.progress}%` }}
                                    />
                                </div>

                                {/* Error Message */}
                                {upload.status === 'error' && upload.error && (
                                    <p className="text-sm text-red-600 mt-2">{upload.error}</p>
                                )}

                                {/* Asset ID */}
                                {upload.status === 'completed' && upload.assetId && (
                                    <p className="text-sm text-green-600 mt-2">
                                        Asset ID: {upload.assetId}
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Upload Stats */}
            {uploads.length > 0 && (
                <div className="mt-6 bg-gray-50 rounded-lg p-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                        <div>
                            <p className="text-2xl font-bold text-gray-900">
                                {uploads.length}
                            </p>
                            <p className="text-sm text-gray-500">Total Files</p>
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-blue-600">
                                {uploads.filter(u => u.status === 'uploading' || u.status === 'processing').length}
                            </p>
                            <p className="text-sm text-gray-500">In Progress</p>
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-green-600">
                                {uploads.filter(u => u.status === 'completed').length}
                            </p>
                            <p className="text-sm text-gray-500">Completed</p>
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-red-600">
                                {uploads.filter(u => u.status === 'error').length}
                            </p>
                            <p className="text-sm text-gray-500">Failed</p>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
