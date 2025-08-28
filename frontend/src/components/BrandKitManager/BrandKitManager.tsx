import React, { useState, useCallback, useRef } from 'react';
import {
    PlusIcon,
    TrashIcon,
    EyeIcon,
    EyeSlashIcon,
    AdjustmentsHorizontalIcon,
    SwatchIcon,
    DocumentTextIcon,
    PhotoIcon,
    ArrowUpIcon,
    ArrowDownIcon,
    ArrowLeftIcon,
    ArrowRightIcon
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';

interface Color {
    id: string;
    name: string;
    hex: string;
    usage: 'primary' | 'secondary' | 'accent' | 'text' | 'background';
}

interface Font {
    id: string;
    name: string;
    family: string;
    weight: 'normal' | 'bold' | '300' | '400' | '500' | '600' | '700';
    usage: 'heading' | 'body' | 'caption' | 'logo';
}

interface Logo {
    id: string;
    name: string;
    url: string;
    position: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    opacity: number;
    visible: boolean;
}

interface BrandKit {
    id: string;
    name: string;
    description: string;
    colors: Color[];
    fonts: Font[];
    logos: Logo[];
    createdAt: Date;
    updatedAt: Date;
}

interface BrandKitManagerProps {
    brandKit?: BrandKit;
    onSave: (brandKit: BrandKit) => void;
    onDelete?: (id: string) => void;
}

const BrandKitManager: React.FC<BrandKitManagerProps> = ({
    brandKit,
    onSave,
    onDelete
}) => {
    const [kit, setKit] = useState<BrandKit>(brandKit || {
        id: '',
        name: 'New Brand Kit',
        description: '',
        colors: [],
        fonts: [],
        logos: [],
        createdAt: new Date(),
        updatedAt: new Date()
    });

    const [activeTab, setActiveTab] = useState<'colors' | 'fonts' | 'logos' | 'preview'>('colors');
    const [selectedColor, setSelectedColor] = useState<string | null>(null);
    const [selectedFont, setSelectedFont] = useState<string | null>(null);
    const [selectedLogo, setSelectedLogo] = useState<string | null>(null);
    const [showColorPicker, setShowColorPicker] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);

    // Color management
    const addColor = useCallback(() => {
        const newColor: Color = {
            id: `color_${Date.now()}`,
            name: `Color ${kit.colors.length + 1}`,
            hex: '#3b82f6',
            usage: 'primary'
        };
        setKit(prev => ({
            ...prev,
            colors: [...prev.colors, newColor]
        }));
        setSelectedColor(newColor.id);
    }, [kit.colors.length]);

    const updateColor = useCallback((id: string, updates: Partial<Color>) => {
        setKit(prev => ({
            ...prev,
            colors: prev.colors.map(color =>
                color.id === id ? { ...color, ...updates } : color
            )
        }));
    }, []);

    const deleteColor = useCallback((id: string) => {
        setKit(prev => ({
            ...prev,
            colors: prev.colors.filter(color => color.id !== id)
        }));
        if (selectedColor === id) setSelectedColor(null);
    }, [selectedColor]);

    // Font management
    const addFont = useCallback(() => {
        const newFont: Font = {
            id: `font_${Date.now()}`,
            name: `Font ${kit.fonts.length + 1}`,
            family: 'Arial',
            weight: 'normal',
            usage: 'body'
        };
        setKit(prev => ({
            ...prev,
            fonts: [...prev.fonts, newFont]
        }));
        setSelectedFont(newFont.id);
    }, [kit.fonts.length]);

    const updateFont = useCallback((id: string, updates: Partial<Font>) => {
        setKit(prev => ({
            ...prev,
            fonts: prev.fonts.map(font =>
                font.id === id ? { ...font, ...updates } : font
            )
        }));
    }, []);

    const deleteFont = useCallback((id: string) => {
        setKit(prev => ({
            ...prev,
            fonts: prev.fonts.filter(font => font.id !== id)
        }));
        if (selectedFont === id) setSelectedFont(null);
    }, [selectedFont]);

    // Logo management
    const addLogo = useCallback(() => {
        fileInputRef.current?.click();
    }, []);

    const handleLogoUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            const newLogo: Logo = {
                id: `logo_${Date.now()}`,
                name: file.name.replace(/\.[^/.]+$/, ''),
                url: e.target?.result as string,
                position: { x: 50, y: 50, width: 100, height: 50 },
                opacity: 1.0,
                visible: true
            };
            setKit(prev => ({
                ...prev,
                logos: [...prev.logos, newLogo]
            }));
            setSelectedLogo(newLogo.id);
        };
        reader.readAsDataURL(file);
    }, []);

    const updateLogo = useCallback((id: string, updates: Partial<Logo>) => {
        setKit(prev => ({
            ...prev,
            logos: prev.logos.map(logo =>
                logo.id === id ? { ...logo, ...updates } : logo
            )
        }));
    }, []);

    const deleteLogo = useCallback((id: string) => {
        setKit(prev => ({
            ...prev,
            logos: prev.logos.filter(logo => logo.id !== id)
        }));
        if (selectedLogo === id) setSelectedLogo(null);
    }, [selectedLogo]);

    const moveLogo = useCallback((id: string, direction: 'up' | 'down' | 'left' | 'right', amount: number = 10) => {
        setKit(prev => ({
            ...prev,
            logos: prev.logos.map(logo => {
                if (logo.id === id) {
                    const { position } = logo;
                    switch (direction) {
                        case 'up': return { ...logo, position: { ...position, y: Math.max(0, position.y - amount) } };
                        case 'down': return { ...logo, position: { ...position, y: position.y + amount } };
                        case 'left': return { ...logo, position: { ...position, x: Math.max(0, position.x - amount) } };
                        case 'right': return { ...logo, position: { ...position, x: position.x + amount } };
                        default: return logo;
                    }
                }
                return logo;
            })
        }));
    }, []);

    // Save brand kit
    const handleSave = useCallback(() => {
        if (!kit.name.trim()) {
            toast.error('Please enter a brand kit name');
            return;
        }

        const updatedKit = {
            ...kit,
            updatedAt: new Date()
        };
        onSave(updatedKit);
        toast.success('Brand kit saved successfully');
    }, [kit, onSave]);

    const selectedColorData = kit.colors.find(c => c.id === selectedColor);
    const selectedFontData = kit.fonts.find(f => f.id === selectedFont);
    const selectedLogoData = kit.logos.find(l => l.id === selectedLogo);

    return (
        <div className="flex flex-col h-full bg-gray-900 text-white">
            {/* Header */}
            <div className="p-4 bg-gray-800 border-b border-gray-700">
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                        <h2 className="text-xl font-bold">Brand Kit Manager</h2>
                        <input
                            type="text"
                            value={kit.name}
                            onChange={(e) => setKit(prev => ({ ...prev, name: e.target.value }))}
                            className="px-3 py-1 bg-gray-700 border border-gray-600 rounded text-white"
                            placeholder="Brand Kit Name"
                        />
                    </div>

                    <div className="flex items-center space-x-2">
                        <button
                            onClick={handleSave}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded font-medium"
                        >
                            Save Brand Kit
                        </button>
                        {onDelete && (
                            <button
                                onClick={() => onDelete(kit.id)}
                                className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded font-medium"
                            >
                                Delete
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex bg-gray-800 border-b border-gray-700">
                {(['colors', 'fonts', 'logos', 'preview'] as const).map(tab => (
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

            {/* Content */}
            <div className="flex-1 overflow-hidden">
                {activeTab === 'colors' && (
                    <div className="flex h-full">
                        {/* Color List */}
                        <div className="w-1/3 p-4 border-r border-gray-700 overflow-y-auto">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-medium">Colors</h3>
                                <button
                                    onClick={addColor}
                                    className="p-2 bg-blue-600 hover:bg-blue-700 rounded"
                                >
                                    <PlusIcon className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="space-y-2">
                                {kit.colors.map(color => (
                                    <div
                                        key={color.id}
                                        onClick={() => setSelectedColor(color.id)}
                                        className={`p-3 rounded cursor-pointer border ${selectedColor === color.id
                                                ? 'border-blue-500 bg-blue-900/20'
                                                : 'border-gray-700 hover:border-gray-600'
                                            }`}
                                    >
                                        <div className="flex items-center space-x-3">
                                            <div
                                                className="w-8 h-8 rounded border border-gray-600"
                                                style={{ backgroundColor: color.hex }}
                                            />
                                            <div className="flex-1">
                                                <div className="font-medium">{color.name}</div>
                                                <div className="text-sm text-gray-400">{color.hex}</div>
                                            </div>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteColor(color.id);
                                                }}
                                                className="p-1 text-red-400 hover:text-red-300"
                                            >
                                                <TrashIcon className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Color Editor */}
                        <div className="flex-1 p-4">
                            {selectedColorData ? (
                                <div className="space-y-4">
                                    <h3 className="text-lg font-medium">Edit Color</h3>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Name</label>
                                        <input
                                            type="text"
                                            value={selectedColorData.name}
                                            onChange={(e) => updateColor(selectedColorData.id, { name: e.target.value })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Color</label>
                                        <div className="flex items-center space-x-2">
                                            <input
                                                type="color"
                                                value={selectedColorData.hex}
                                                onChange={(e) => updateColor(selectedColorData.id, { hex: e.target.value })}
                                                className="w-16 h-10 border border-gray-600 rounded"
                                            />
                                            <input
                                                type="text"
                                                value={selectedColorData.hex}
                                                onChange={(e) => updateColor(selectedColorData.id, { hex: e.target.value })}
                                                className="flex-1 p-2 bg-gray-700 border border-gray-600 rounded font-mono"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Usage</label>
                                        <select
                                            value={selectedColorData.usage}
                                            onChange={(e) => updateColor(selectedColorData.id, { usage: e.target.value as any })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        >
                                            <option value="primary">Primary</option>
                                            <option value="secondary">Secondary</option>
                                            <option value="accent">Accent</option>
                                            <option value="text">Text</option>
                                            <option value="background">Background</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Preview</label>
                                        <div className="p-4 rounded" style={{ backgroundColor: selectedColorData.hex }}>
                                            <div className="text-center">
                                                <span className={`text-lg font-medium ${selectedColorData.hex.toLowerCase() === '#ffffff' ? 'text-black' : 'text-white'
                                                    }`}>
                                                    Sample Text
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex items-center justify-center h-full text-gray-400">
                                    Select a color to edit
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'fonts' && (
                    <div className="flex h-full">
                        {/* Font List */}
                        <div className="w-1/3 p-4 border-r border-gray-700 overflow-y-auto">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-medium">Fonts</h3>
                                <button
                                    onClick={addFont}
                                    className="p-2 bg-blue-600 hover:bg-blue-700 rounded"
                                >
                                    <PlusIcon className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="space-y-2">
                                {kit.fonts.map(font => (
                                    <div
                                        key={font.id}
                                        onClick={() => setSelectedFont(font.id)}
                                        className={`p-3 rounded cursor-pointer border ${selectedFont === font.id
                                                ? 'border-blue-500 bg-blue-900/20'
                                                : 'border-gray-700 hover:border-gray-600'
                                            }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <div className="font-medium">{font.name}</div>
                                                <div className="text-sm text-gray-400">{font.family}</div>
                                            </div>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteFont(font.id);
                                                }}
                                                className="p-1 text-red-400 hover:text-red-300"
                                            >
                                                <TrashIcon className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Font Editor */}
                        <div className="flex-1 p-4">
                            {selectedFontData ? (
                                <div className="space-y-4">
                                    <h3 className="text-lg font-medium">Edit Font</h3>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Name</label>
                                        <input
                                            type="text"
                                            value={selectedFontData.name}
                                            onChange={(e) => updateFont(selectedFontData.id, { name: e.target.value })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Font Family</label>
                                        <select
                                            value={selectedFontData.family}
                                            onChange={(e) => updateFont(selectedFontData.id, { family: e.target.value })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        >
                                            <option value="Arial">Arial</option>
                                            <option value="Helvetica">Helvetica</option>
                                            <option value="Times New Roman">Times New Roman</option>
                                            <option value="Georgia">Georgia</option>
                                            <option value="Verdana">Verdana</option>
                                            <option value="Roboto">Roboto</option>
                                            <option value="Open Sans">Open Sans</option>
                                            <option value="Lato">Lato</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Weight</label>
                                        <select
                                            value={selectedFontData.weight}
                                            onChange={(e) => updateFont(selectedFontData.id, { weight: e.target.value as any })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        >
                                            <option value="300">Light (300)</option>
                                            <option value="400">Normal (400)</option>
                                            <option value="500">Medium (500)</option>
                                            <option value="600">Semi Bold (600)</option>
                                            <option value="700">Bold (700)</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Usage</label>
                                        <select
                                            value={selectedFontData.usage}
                                            onChange={(e) => updateFont(selectedFontData.id, { usage: e.target.value as any })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        >
                                            <option value="heading">Heading</option>
                                            <option value="body">Body</option>
                                            <option value="caption">Caption</option>
                                            <option value="logo">Logo</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Preview</label>
                                        <div className="p-4 bg-gray-800 rounded">
                                            <div
                                                style={{
                                                    fontFamily: selectedFontData.family,
                                                    fontWeight: selectedFontData.weight
                                                }}
                                                className="text-lg"
                                            >
                                                The quick brown fox jumps over the lazy dog
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex items-center justify-center h-full text-gray-400">
                                    Select a font to edit
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'logos' && (
                    <div className="flex h-full">
                        {/* Logo List */}
                        <div className="w-1/3 p-4 border-r border-gray-700 overflow-y-auto">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-medium">Logos</h3>
                                <button
                                    onClick={addLogo}
                                    className="p-2 bg-blue-600 hover:bg-blue-700 rounded"
                                >
                                    <PlusIcon className="w-4 h-4" />
                                </button>
                            </div>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleLogoUpload}
                                className="hidden"
                            />

                            <div className="space-y-2">
                                {kit.logos.map(logo => (
                                    <div
                                        key={logo.id}
                                        onClick={() => setSelectedLogo(logo.id)}
                                        className={`p-3 rounded cursor-pointer border ${selectedLogo === logo.id
                                                ? 'border-blue-500 bg-blue-900/20'
                                                : 'border-gray-700 hover:border-gray-600'
                                            }`}
                                    >
                                        <div className="flex items-center space-x-3">
                                            <img
                                                src={logo.url}
                                                alt={logo.name}
                                                className="w-8 h-8 object-contain bg-gray-800 rounded"
                                            />
                                            <div className="flex-1">
                                                <div className="font-medium">{logo.name}</div>
                                                <div className="text-sm text-gray-400">
                                                    {logo.visible ? 'Visible' : 'Hidden'}
                                                </div>
                                            </div>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteLogo(logo.id);
                                                }}
                                                className="p-1 text-red-400 hover:text-red-300"
                                            >
                                                <TrashIcon className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Logo Editor */}
                        <div className="flex-1 p-4">
                            {selectedLogoData ? (
                                <div className="space-y-4">
                                    <h3 className="text-lg font-medium">Edit Logo</h3>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Name</label>
                                        <input
                                            type="text"
                                            value={selectedLogoData.name}
                                            onChange={(e) => updateLogo(selectedLogoData.id, { name: e.target.value })}
                                            className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Position</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="block text-xs text-gray-400">X</label>
                                                <input
                                                    type="number"
                                                    value={selectedLogoData.position.x}
                                                    onChange={(e) => updateLogo(selectedLogoData.id, {
                                                        position: { ...selectedLogoData.position, x: parseInt(e.target.value) }
                                                    })}
                                                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs text-gray-400">Y</label>
                                                <input
                                                    type="number"
                                                    value={selectedLogoData.position.y}
                                                    onChange={(e) => updateLogo(selectedLogoData.id, {
                                                        position: { ...selectedLogoData.position, y: parseInt(e.target.value) }
                                                    })}
                                                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Size</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="block text-xs text-gray-400">Width</label>
                                                <input
                                                    type="number"
                                                    value={selectedLogoData.position.width}
                                                    onChange={(e) => updateLogo(selectedLogoData.id, {
                                                        position: { ...selectedLogoData.position, width: parseInt(e.target.value) }
                                                    })}
                                                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs text-gray-400">Height</label>
                                                <input
                                                    type="number"
                                                    value={selectedLogoData.position.height}
                                                    onChange={(e) => updateLogo(selectedLogoData.id, {
                                                        position: { ...selectedLogoData.position, height: parseInt(e.target.value) }
                                                    })}
                                                    className="w-full p-2 bg-gray-700 border border-gray-600 rounded"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Opacity</label>
                                        <input
                                            type="range"
                                            min="0"
                                            max="1"
                                            step="0.1"
                                            value={selectedLogoData.opacity}
                                            onChange={(e) => updateLogo(selectedLogoData.id, { opacity: parseFloat(e.target.value) })}
                                            className="w-full"
                                        />
                                        <span className="text-xs text-gray-400">{Math.round(selectedLogoData.opacity * 100)}%</span>
                                    </div>

                                    <div>
                                        <label className="flex items-center space-x-2">
                                            <input
                                                type="checkbox"
                                                checked={selectedLogoData.visible}
                                                onChange={(e) => updateLogo(selectedLogoData.id, { visible: e.target.checked })}
                                                className="rounded"
                                            />
                                            <span className="text-sm">Visible</span>
                                        </label>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Quick Position</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <button
                                                onClick={() => moveLogo(selectedLogoData.id, 'up')}
                                                className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                            >
                                                <ArrowUpIcon className="w-4 h-4 mx-auto" />
                                            </button>
                                            <button
                                                onClick={() => moveLogo(selectedLogoData.id, 'down')}
                                                className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                            >
                                                <ArrowDownIcon className="w-4 h-4 mx-auto" />
                                            </button>
                                            <button
                                                onClick={() => moveLogo(selectedLogoData.id, 'left')}
                                                className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                            >
                                                <ArrowLeftIcon className="w-4 h-4 mx-auto" />
                                            </button>
                                            <button
                                                onClick={() => moveLogo(selectedLogoData.id, 'right')}
                                                className="p-2 bg-gray-700 hover:bg-gray-600 rounded"
                                            >
                                                <ArrowRightIcon className="w-4 h-4 mx-auto" />
                                            </button>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium mb-2">Preview</label>
                                        <div className="relative w-full h-32 bg-gray-800 rounded border border-gray-700">
                                            <img
                                                src={selectedLogoData.url}
                                                alt={selectedLogoData.name}
                                                style={{
                                                    position: 'absolute',
                                                    left: `${selectedLogoData.position.x}%`,
                                                    top: `${selectedLogoData.position.y}%`,
                                                    width: `${selectedLogoData.position.width}px`,
                                                    height: `${selectedLogoData.position.height}px`,
                                                    opacity: selectedLogoData.opacity,
                                                    display: selectedLogoData.visible ? 'block' : 'none'
                                                }}
                                                className="object-contain"
                                            />
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex items-center justify-center h-full text-gray-400">
                                    Select a logo to edit
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'preview' && (
                    <div className="p-4">
                        <h3 className="text-lg font-medium mb-4">Brand Kit Preview</h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {/* Colors Preview */}
                            <div className="bg-gray-800 rounded p-4">
                                <h4 className="font-medium mb-3">Colors</h4>
                                <div className="grid grid-cols-2 gap-2">
                                    {kit.colors.map(color => (
                                        <div key={color.id} className="flex items-center space-x-2">
                                            <div
                                                className="w-6 h-6 rounded border border-gray-600"
                                                style={{ backgroundColor: color.hex }}
                                            />
                                            <span className="text-sm">{color.name}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Fonts Preview */}
                            <div className="bg-gray-800 rounded p-4">
                                <h4 className="font-medium mb-3">Fonts</h4>
                                <div className="space-y-2">
                                    {kit.fonts.map(font => (
                                        <div
                                            key={font.id}
                                            style={{
                                                fontFamily: font.family,
                                                fontWeight: font.weight
                                            }}
                                            className="text-sm"
                                        >
                                            {font.name} - {font.usage}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Logos Preview */}
                            <div className="bg-gray-800 rounded p-4">
                                <h4 className="font-medium mb-3">Logos</h4>
                                <div className="space-y-2">
                                    {kit.logos.map(logo => (
                                        <div key={logo.id} className="flex items-center space-x-2">
                                            <img
                                                src={logo.url}
                                                alt={logo.name}
                                                className="w-8 h-8 object-contain bg-gray-700 rounded"
                                            />
                                            <span className="text-sm">{logo.name}</span>
                                            {!logo.visible && <span className="text-xs text-gray-400">(Hidden)</span>}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Sample Video Frame */}
                            <div className="bg-gray-800 rounded p-4">
                                <h4 className="font-medium mb-3">Sample Frame</h4>
                                <div className="relative w-full h-32 bg-gray-700 rounded">
                                    {kit.logos.filter(logo => logo.visible).map(logo => (
                                        <img
                                            key={logo.id}
                                            src={logo.url}
                                            alt={logo.name}
                                            style={{
                                                position: 'absolute',
                                                left: `${logo.position.x}%`,
                                                top: `${logo.position.y}%`,
                                                width: `${logo.position.width}px`,
                                                height: `${logo.position.height}px`,
                                                opacity: logo.opacity
                                            }}
                                            className="object-contain"
                                        />
                                    ))}
                                    <div className="absolute bottom-2 left-2 right-2">
                                        <div
                                            style={{
                                                fontFamily: kit.fonts.find(f => f.usage === 'heading')?.family || 'Arial',
                                                fontWeight: kit.fonts.find(f => f.usage === 'heading')?.weight || 'normal',
                                                color: kit.colors.find(c => c.usage === 'text')?.hex || '#ffffff'
                                            }}
                                            className="text-sm font-medium"
                                        >
                                            Sample Title
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default BrandKitManager;
