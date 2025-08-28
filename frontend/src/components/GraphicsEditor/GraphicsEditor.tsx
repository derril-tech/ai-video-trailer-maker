import React, { useState, useCallback, useRef } from 'react';
import {
    PlusIcon,
    TrashIcon,
    EyeIcon,
    EyeSlashIcon,
    DocumentTextIcon,
    PhotoIcon,
    VideoCameraIcon,
    SpeakerWaveIcon,
    ClockIcon,
    AdjustmentsHorizontalIcon,
    ArrowUpIcon,
    ArrowDownIcon,
    ArrowLeftIcon,
    ArrowRightIcon,
    PlayIcon,
    PauseIcon
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface GraphicElement {
    id: string;
    type: 'text' | 'image' | 'video' | 'shape' | 'lower-third';
    name: string;
    startTime: number;
    endTime: number;
    position: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    properties: {
        text?: string;
        fontSize?: number;
        fontFamily?: string;
        fontWeight?: string;
        color?: string;
        backgroundColor?: string;
        opacity?: number;
        rotation?: number;
        scale?: number;
        imageUrl?: string;
        videoUrl?: string;
        shapeType?: 'rectangle' | 'circle' | 'triangle';
        animation?: 'fade' | 'slide' | 'zoom' | 'none';
        duration?: number;
    };
    visible: boolean;
    locked: boolean;
}

interface GraphicsEditorProps {
    timeline: GraphicElement[];
    onTimelineUpdate: (timeline: GraphicElement[]) => void;
    onSave: (timeline: GraphicElement[]) => void;
    currentTime: number;
    duration: number;
}

const GraphicsEditor: React.FC<GraphicsEditorProps> = ({
    timeline,
    onTimelineUpdate,
    onSave,
    currentTime,
    duration
}) => {
    const [selectedElement, setSelectedElement] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<'elements' | 'templates' | 'preview'>('elements');
    const [showGrid, setShowGrid] = useState(true);
    const [snapToGrid, setSnapToGrid] = useState(true);
    const [gridSize, setGridSize] = useState(10);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Templates for common graphics
    const templates = {
        'intro-title': {
            name: 'Intro Title',
            type: 'text' as const,
            properties: {
                text: 'Your Title Here',
                fontSize: 48,
                fontFamily: 'Arial',
                fontWeight: 'bold',
                color: '#ffffff',
                backgroundColor: '#000000',
                opacity: 1,
                animation: 'fade' as const,
                duration: 2
            }
        },
        'lower-third': {
            name: 'Lower Third',
            type: 'lower-third' as const,
            properties: {
                text: 'Name',
                fontSize: 24,
                fontFamily: 'Arial',
                fontWeight: 'normal',
                color: '#ffffff',
                backgroundColor: '#3b82f6',
                opacity: 0.9,
                animation: 'slide' as const,
                duration: 1
            }
        },
        'cta-button': {
            name: 'CTA Button',
            type: 'shape' as const,
            properties: {
                text: 'Click Here',
                fontSize: 18,
                fontFamily: 'Arial',
                fontWeight: 'bold',
                color: '#ffffff',
                backgroundColor: '#ef4444',
                opacity: 1,
                shapeType: 'rectangle' as const,
                animation: 'zoom' as const,
                duration: 0.5
            }
        },
        'outro-logo': {
            name: 'Outro Logo',
            type: 'image' as const,
            properties: {
                imageUrl: '',
                opacity: 1,
                scale: 1,
                animation: 'fade' as const,
                duration: 2
            }
        }
    };

    // Add new element
    const addElement = useCallback((type: GraphicElement['type'], template?: any) => {
        const newElement: GraphicElement = {
            id: `element_${Date.now()}`,
            type,
            name: template?.name || `New ${type}`,
            startTime: currentTime,
            endTime: Math.min(currentTime + 5, duration),
            position: {
                x: 50,
                y: 50,
                width: 200,
                height: 100
            },
            properties: template?.properties || {
                text: 'Sample Text',
                fontSize: 24,
                fontFamily: 'Arial',
                fontWeight: 'normal',
                color: '#ffffff',
                backgroundColor: '#000000',
                opacity: 1,
                rotation: 0,
                scale: 1,
                animation: 'none',
                duration: 1
            },
            visible: true,
            locked: false
        };

        onTimelineUpdate([...timeline, newElement]);
        setSelectedElement(newElement.id);
        toast.success(`${newElement.name} added`);
    }, [timeline, currentTime, duration, onTimelineUpdate]);

    // Update element
    const updateElement = useCallback((id: string, updates: Partial<GraphicElement>) => {
        onTimelineUpdate(timeline.map(element =>
            element.id === id ? { ...element, ...updates } : element
        ));
    }, [timeline, onTimelineUpdate]);

    // Delete element
    const deleteElement = useCallback((id: string) => {
        onTimelineUpdate(timeline.filter(element => element.id !== id));
        if (selectedElement === id) setSelectedElement(null);
        toast.success('Element deleted');
    }, [timeline, selectedElement, onTimelineUpdate]);

    // Move element
    const moveElement = useCallback((id: string, direction: 'up' | 'down' | 'left' | 'right', amount: number = 10) => {
        onTimelineUpdate(timeline.map(element => {
            if (element.id === id) {
                const { position } = element;
                switch (direction) {
                    case 'up': return { ...element, position: { ...position, y: Math.max(0, position.y - amount) } };
                    case 'down': return { ...element, position: { ...position, y: position.y + amount } };
                    case 'left': return { ...element, position: { ...position, x: Math.max(0, position.x - amount) } };
                    case 'right': return { ...element, position: { ...position, x: position.x + amount } };
                    default: return element;
                }
            }
            return element;
        }));
    }, [timeline, onTimelineUpdate]);

    // Handle file upload
    const handleFileUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            const url = e.target?.result as string;
            const type = file.type.startsWith('image/') ? 'image' : 'video';

            addElement(type, {
                name: file.name.replace(/\.[^/.]+$/, ''),
                properties: {
                    [type === 'image' ? 'imageUrl' : 'videoUrl']: url,
                    opacity: 1,
                    scale: 1,
                    animation: 'fade',
                    duration: 2
                }
            });
        };
        reader.readAsDataURL(file);
    }, [addElement]);

    // Draw canvas
    const drawCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Draw grid
        if (showGrid) {
            ctx.strokeStyle = '#333333';
            ctx.lineWidth = 1;
            for (let x = 0; x < canvas.width; x += gridSize) {
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, canvas.height);
                ctx.stroke();
            }
            for (let y = 0; y < canvas.height; y += gridSize) {
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(canvas.width, y);
                ctx.stroke();
            }
        }

        // Draw elements
        timeline.forEach(element => {
            if (!element.visible) return;

            const { position, properties } = element;
            const isSelected = selectedElement === element.id;

            ctx.save();
            ctx.globalAlpha = properties.opacity || 1;
            ctx.translate(position.x + position.width / 2, position.y + position.height / 2);
            ctx.rotate((properties.rotation || 0) * Math.PI / 180);
            ctx.scale(properties.scale || 1, properties.scale || 1);

            // Draw background
            if (properties.backgroundColor) {
                ctx.fillStyle = properties.backgroundColor;
                ctx.fillRect(-position.width / 2, -position.height / 2, position.width, position.height);
            }

            // Draw element based on type
            switch (element.type) {
                case 'text':
                case 'lower-third':
                    if (properties.text) {
                        ctx.fillStyle = properties.color || '#ffffff';
                        ctx.font = `${properties.fontWeight || 'normal'} ${properties.fontSize || 24}px ${properties.fontFamily || 'Arial'}`;
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(properties.text, 0, 0);
                    }
                    break;
                case 'shape':
                    ctx.fillStyle = properties.backgroundColor || '#000000';
                    if (properties.shapeType === 'circle') {
                        ctx.beginPath();
                        ctx.arc(0, 0, Math.min(position.width, position.height) / 2, 0, 2 * Math.PI);
                        ctx.fill();
                    } else {
                        ctx.fillRect(-position.width / 2, -position.height / 2, position.width, position.height);
                    }
                    break;
                case 'image':
                    if (properties.imageUrl) {
                        const img = new Image();
                        img.onload = () => {
                            ctx.drawImage(img, -position.width / 2, -position.height / 2, position.width, position.height);
                        };
                        img.src = properties.imageUrl;
                    }
                    break;
            }

            ctx.restore();

            // Draw selection border
            if (isSelected) {
                ctx.strokeStyle = '#3b82f6';
                ctx.lineWidth = 2;
                ctx.setLineDash([5, 5]);
                ctx.strokeRect(position.x, position.y, position.width, position.height);
                ctx.setLineDash([]);
            }
        });
    }, [timeline, selectedElement, showGrid, gridSize]);

    // Handle canvas click
    const handleCanvasClick = useCallback((event: React.MouseEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const rect = canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        // Find clicked element
        const clickedElement = timeline.find(element => {
            if (!element.visible) return false;
            const { position } = element;
            return x >= position.x && x <= position.x + position.width &&
                y >= position.y && y <= position.y + position.height;
        });

        setSelectedElement(clickedElement?.id || null);
    }, [timeline]);

    // Update canvas on changes
    React.useEffect(() => {
        drawCanvas();
    }, [drawCanvas]);

    const selectedElementData = timeline.find(e => e.id === selectedElement);

    return (
        <div className="flex flex-col h-full bg-gray-900 text-white">
            {/* Header */}
            <div className="p-4 bg-gray-800 border-b border-gray-700">
                <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold">Graphics Editor</h2>

                    <div className="flex items-center space-x-2">
                        <button
                            onClick={() => setShowGrid(!showGrid)}
                            className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                        >
                            {showGrid ? 'Hide' : 'Show'} Grid
                        </button>

                        <label className="flex items-center space-x-2">
                            <input
                                type="checkbox"
                                checked={snapToGrid}
                                onChange={(e) => setSnapToGrid(e.target.checked)}
                                className="rounded"
                            />
                            <span className="text-sm">Snap to Grid</span>
                        </label>

                        <button
                            onClick={() => onSave(timeline)}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded font-medium"
                        >
                            Save Graphics
                        </button>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex bg-gray-800 border-b border-gray-700">
                {(['elements', 'templates', 'preview'] as const).map(tab => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={`px-4 py-2 font-medium capitalize ${activeTab === tab
                                ? 'bg-blue-600 text-white'
                                : 'text-gray-300 hover:text-white hover:bg-gray-700'
                            }`}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            <div className="flex-1 flex">
                {/* Sidebar */}
                <div className="w-80 bg-gray-800 border-r border-gray-700 overflow-y-auto">
                    {activeTab === 'elements' && (
                        <div className="p-4">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-medium">Elements</h3>
                                <div className="flex space-x-1">
                                    <button
                                        onClick={() => addElement('text')}
                                        className="p-2 bg-blue-600 hover:bg-blue-700 rounded"
                                        title="Add Text"
                                    >
                                        <DocumentTextIcon className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => fileInputRef.current?.click()}
                                        className="p-2 bg-blue-600 hover:bg-blue-700 rounded"
                                        title="Add Media"
                                    >
                                        <PhotoIcon className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => addElement('shape')}
                                        className="p-2 bg-blue-600 hover:bg-blue-700 rounded"
                                        title="Add Shape"
                                    >
                                        <AdjustmentsHorizontalIcon className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*,video/*"
                                onChange={handleFileUpload}
                                className="hidden"
                            />

                            <div className="space-y-2">
                                {timeline.map(element => (
                                    <div
                                        key={element.id}
                                        onClick={() => setSelectedElement(element.id)}
                                        className={`p-3 rounded cursor-pointer border ${selectedElement === element.id
                                                ? 'border-blue-500 bg-blue-900/20'
                                                : 'border-gray-700 hover:border-gray-600'
                                            }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center space-x-2">
                                                {element.type === 'text' && <DocumentTextIcon className="w-4 h-4" />}
                                                {element.type === 'image' && <PhotoIcon className="w-4 h-4" />}
                                                {element.type === 'video' && <VideoCameraIcon className="w-4 h-4" />}
                                                {element.type === 'shape' && <AdjustmentsHorizontalIcon className="w-4 h-4" />}
                                                {element.type === 'lower-third' && <SpeakerWaveIcon className="w-4 h-4" />}

                                                <div>
                                                    <div className="font-medium">{element.name}</div>
                                                    <div className="text-xs text-gray-400">
                                                        {Math.floor(element.startTime)}s - {Math.floor(element.endTime)}s
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center space-x-1">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        updateElement(element.id, { visible: !element.visible });
                                                    }}
                                                    className="p-1 text-gray-400 hover:text-white"
                                                >
                                                    {element.visible ? <EyeIcon className="w-3 h-3" /> : <EyeSlashIcon className="w-3 h-3" />}
                                                </button>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        deleteElement(element.id);
                                                    }}
                                                    className="p-1 text-red-400 hover:text-red-300"
                                                >
                                                    <TrashIcon className="w-3 h-3" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {activeTab === 'templates' && (
                        <div className="p-4">
                            <h3 className="text-lg font-medium mb-4">Templates</h3>

                            <div className="space-y-3">
                                {Object.entries(templates).map(([key, template]) => (
                                    <div
                                        key={key}
                                        onClick={() => addElement(template.type, template)}
                                        className="p-3 border border-gray-700 rounded cursor-pointer hover:border-gray-600"
                                    >
                                        <div className="font-medium">{template.name}</div>
                                        <div className="text-sm text-gray-400 capitalize">{template.type}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {activeTab === 'preview' && (
                        <div className="p-4">
                            <h3 className="text-lg font-medium mb-4">Preview</h3>

                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium mb-2">Current Time</label>
                                    <div className="text-sm font-mono">
                                        {Math.floor(currentTime)}s / {Math.floor(duration)}s
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium mb-2">Active Elements</label>
                                    <div className="space-y-1">
                                        {timeline.filter(element =>
                                            element.visible &&
                                            currentTime >= element.startTime &&
                                            currentTime <= element.endTime
                                        ).map(element => (
                                            <div key={element.id} className="text-sm text-gray-300">
                                                • {element.name}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Main Canvas */}
                <div className="flex-1 flex flex-col">
                    <div className="flex-1 relative bg-black overflow-hidden">
                        <canvas
                            ref={canvasRef}
                            width={1920}
                            height={1080}
                            className="w-full h-full object-contain cursor-crosshair"
                            onClick={handleCanvasClick}
                        />
                    </div>

                    {/* Properties Panel */}
                    {selectedElementData && (
                        <div className="h-64 bg-gray-800 border-t border-gray-700 overflow-y-auto">
                            <div className="p-4">
                                <h3 className="text-lg font-medium mb-4">Properties</h3>

                                <div className="grid grid-cols-2 gap-4">
                                    {/* Basic Properties */}
                                    <div>
                                        <label className="block text-sm font-medium mb-2">Name</label>
                                        <input
                                            type="text"
                                            value={selectedElementData.name}
                                            onChange={(e) => updateElement(selectedElementData.id, { name: e.target.value })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Type</label>
                                        <div className="p-2 bg-gray-700 border border-gray-600 rounded text-sm capitalize">
                                            {selectedElementData.type}
                                        </div>
                                    </div>

                                    {/* Timing */}
                                    <div>
                                        <label className="block text-sm font-medium mb-2">Start Time (s)</label>
                                        <input
                                            type="number"
                                            value={selectedElementData.startTime}
                                            onChange={(e) => updateElement(selectedElementData.id, { startTime: parseFloat(e.target.value) })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">End Time (s)</label>
                                        <input
                                            type="number"
                                            value={selectedElementData.endTime}
                                            onChange={(e) => updateElement(selectedElementData.id, { endTime: parseFloat(e.target.value) })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    {/* Position */}
                                    <div>
                                        <label className="block text-sm font-medium mb-2">X Position</label>
                                        <input
                                            type="number"
                                            value={selectedElementData.position.x}
                                            onChange={(e) => updateElement(selectedElementData.id, {
                                                position: { ...selectedElementData.position, x: parseInt(e.target.value) }
                                            })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Y Position</label>
                                        <input
                                            type="number"
                                            value={selectedElementData.position.y}
                                            onChange={(e) => updateElement(selectedElementData.id, {
                                                position: { ...selectedElementData.position, y: parseInt(e.target.value) }
                                            })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    {/* Size */}
                                    <div>
                                        <label className="block text-sm font-medium mb-2">Width</label>
                                        <input
                                            type="number"
                                            value={selectedElementData.position.width}
                                            onChange={(e) => updateElement(selectedElementData.id, {
                                                position: { ...selectedElementData.position, width: parseInt(e.target.value) }
                                            })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Height</label>
                                        <input
                                            type="number"
                                            value={selectedElementData.position.height}
                                            onChange={(e) => updateElement(selectedElementData.id, {
                                                position: { ...selectedElementData.position, height: parseInt(e.target.value) }
                                            })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>
                                </div>

                                {/* Quick Position Controls */}
                                <div className="mt-4">
                                    <label className="block text-sm font-medium mb-2">Quick Position</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            onClick={() => moveElement(selectedElementData.id, 'up')}
                                            className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                        >
                                            <ArrowUpIcon className="w-4 h-4 mx-auto" />
                                        </button>
                                        <button
                                            onClick={() => moveElement(selectedElementData.id, 'down')}
                                            className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                        >
                                            <ArrowDownIcon className="w-4 h-4 mx-auto" />
                                        </button>
                                        <button
                                            onClick={() => moveElement(selectedElementData.id, 'left')}
                                            className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                        >
                                            <ArrowLeftIcon className="w-4 h-4 mx-auto" />
                                        </button>
                                        <button
                                            onClick={() => moveElement(selectedElementData.id, 'right')}
                                            className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                        >
                                            <ArrowRightIcon className="w-4 h-4 mx-auto" />
                                        </button>
                                    </div>
                                </div>

                                {/* Element-specific properties */}
                                {selectedElementData.type === 'text' && (
                                    <div className="mt-4 grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium mb-2">Text</label>
                                            <input
                                                type="text"
                                                value={selectedElementData.properties.text || ''}
                                                onChange={(e) => updateElement(selectedElementData.id, {
                                                    properties: { ...selectedElementData.properties, text: e.target.value }
                                                })}
                                                className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium mb-2">Font Size</label>
                                            <input
                                                type="number"
                                                value={selectedElementData.properties.fontSize || 24}
                                                onChange={(e) => updateElement(selectedElementData.id, {
                                                    properties: { ...selectedElementData.properties, fontSize: parseInt(e.target.value) }
                                                })}
                                                className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default GraphicsEditor;
