import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface AccessibilityContextType {
    // Screen reader support
    announceToScreenReader: (message: string) => void;
    setLiveRegion: (region: string, message: string) => void;

    // Keyboard navigation
    isKeyboardMode: boolean;
    setKeyboardMode: (enabled: boolean) => void;
    focusableElements: Set<string>;
    registerFocusableElement: (id: string) => void;
    unregisterFocusableElement: (id: string) => void;

    // High contrast mode
    isHighContrastMode: boolean;
    setHighContrastMode: (enabled: boolean) => void;

    // Reduced motion
    isReducedMotion: boolean;
    setReducedMotion: (enabled: boolean) => void;

    // Font scaling
    fontSize: number;
    setFontSize: (size: number) => void;

    // Color blind support
    colorBlindMode: 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';
    setColorBlindMode: (mode: 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia') => void;

    // Focus management
    focusElement: (id: string) => void;
    trapFocus: (containerId: string, enabled: boolean) => void;

    // ARIA helpers
    generateAriaLabel: (element: string, context?: string) => string;
    announceStatus: (status: string) => void;
}

const AccessibilityContext = createContext<AccessibilityContextType | undefined>(undefined);

interface AccessibilityProviderProps {
    children: ReactNode;
}

export const AccessibilityProvider: React.FC<AccessibilityProviderProps> = ({ children }) => {
    const [isKeyboardMode, setIsKeyboardMode] = useState(false);
    const [isHighContrastMode, setIsHighContrastMode] = useState(false);
    const [isReducedMotion, setIsReducedMotion] = useState(false);
    const [fontSize, setFontSize] = useState(16);
    const [colorBlindMode, setColorBlindMode] = useState<'none' | 'protanopia' | 'deuteranopia' | 'tritanopia'>('none');
    const [focusableElements] = useState<Set<string>>(new Set());
    const [liveRegions, setLiveRegions] = useState<Map<string, string>>(new Map());

    // Screen reader announcement
    const announceToScreenReader = (message: string) => {
        const announcement = document.createElement('div');
        announcement.setAttribute('aria-live', 'polite');
        announcement.setAttribute('aria-atomic', 'true');
        announcement.className = 'sr-only';
        announcement.textContent = message;

        document.body.appendChild(announcement);

        // Remove after announcement
        setTimeout(() => {
            document.body.removeChild(announcement);
        }, 1000);
    };

    const setLiveRegion = (region: string, message: string) => {
        setLiveRegions(prev => new Map(prev.set(region, message)));
    };

    // Focus management
    const registerFocusableElement = (id: string) => {
        focusableElements.add(id);
    };

    const unregisterFocusableElement = (id: string) => {
        focusableElements.delete(id);
    };

    const focusElement = (id: string) => {
        const element = document.getElementById(id);
        if (element) {
            element.focus();
            announceToScreenReader(`Focused on ${element.getAttribute('aria-label') || element.textContent || 'element'}`);
        }
    };

    const trapFocus = (containerId: string, enabled: boolean) => {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (enabled) {
            const focusableElements = container.querySelectorAll(
                'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
            );

            const firstElement = focusableElements[0] as HTMLElement;
            const lastElement = focusableElements[focusableElements.length - 1] as HTMLElement;

            const handleKeyDown = (e: KeyboardEvent) => {
                if (e.key === 'Tab') {
                    if (e.shiftKey) {
                        if (document.activeElement === firstElement) {
                            e.preventDefault();
                            lastElement.focus();
                        }
                    } else {
                        if (document.activeElement === lastElement) {
                            e.preventDefault();
                            firstElement.focus();
                        }
                    }
                }
            };

            container.addEventListener('keydown', handleKeyDown);

            // Store the handler for cleanup
            (container as any)._focusTrapHandler = handleKeyDown;
        } else {
            const handler = (container as any)._focusTrapHandler;
            if (handler) {
                container.removeEventListener('keydown', handler);
                delete (container as any)._focusTrapHandler;
            }
        }
    };

    // ARIA helpers
    const generateAriaLabel = (element: string, context?: string): string => {
        const baseLabel = element.replace(/([A-Z])/g, ' $1').toLowerCase();
        return context ? `${baseLabel} in ${context}` : baseLabel;
    };

    const announceStatus = (status: string) => {
        announceToScreenReader(status);
    };

    // Keyboard navigation detection
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Tab') {
                setIsKeyboardMode(true);
            }
        };

        const handleMouseDown = () => {
            setIsKeyboardMode(false);
        };

        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('mousedown', handleMouseDown);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('mousedown', handleMouseDown);
        };
    }, []);

    // Apply accessibility settings to document
    useEffect(() => {
        const root = document.documentElement;

        // High contrast mode
        if (isHighContrastMode) {
            root.classList.add('high-contrast');
        } else {
            root.classList.remove('high-contrast');
        }

        // Reduced motion
        if (isReducedMotion) {
            root.classList.add('reduced-motion');
        } else {
            root.classList.remove('reduced-motion');
        }

        // Font size
        root.style.fontSize = `${fontSize}px`;

        // Color blind mode
        root.classList.remove('protanopia', 'deuteranopia', 'tritanopia');
        if (colorBlindMode !== 'none') {
            root.classList.add(colorBlindMode);
        }
    }, [isHighContrastMode, isReducedMotion, fontSize, colorBlindMode]);

    const value: AccessibilityContextType = {
        announceToScreenReader,
        setLiveRegion,
        isKeyboardMode,
        setKeyboardMode: setIsKeyboardMode,
        focusableElements,
        registerFocusableElement,
        unregisterFocusableElement,
        isHighContrastMode,
        setHighContrastMode: setIsHighContrastMode,
        isReducedMotion,
        setReducedMotion: setIsReducedMotion,
        fontSize,
        setFontSize,
        colorBlindMode,
        setColorBlindMode,
        focusElement,
        trapFocus,
        generateAriaLabel,
        announceStatus
    };

    return (
        <AccessibilityContext.Provider value={value}>
            {children}
            {/* Live regions for screen readers */}
            {Array.from(liveRegions.entries()).map(([region, message]) => (
                <div
                    key={region}
                    id={region}
                    aria-live="polite"
                    aria-atomic="true"
                    className="sr-only"
                >
                    {message}
                </div>
            ))}
        </AccessibilityContext.Provider>
    );
};

export const useAccessibility = (): AccessibilityContextType => {
    const context = useContext(AccessibilityContext);
    if (context === undefined) {
        throw new Error('useAccessibility must be used within an AccessibilityProvider');
    }
    return context;
};

// Accessibility hooks for common patterns
export const useKeyboardNavigation = (elementId: string) => {
    const { focusElement, registerFocusableElement, unregisterFocusableElement } = useAccessibility();

    useEffect(() => {
        registerFocusableElement(elementId);
        return () => unregisterFocusableElement(elementId);
    }, [elementId, registerFocusableElement, unregisterFocusableElement]);

    return { focusElement: () => focusElement(elementId) };
};

export const useScreenReaderAnnouncement = () => {
    const { announceToScreenReader, announceStatus } = useAccessibility();
    return { announceToScreenReader, announceStatus };
};

export const useFocusTrap = (containerId: string) => {
    const { trapFocus } = useAccessibility();

    const enableFocusTrap = () => trapFocus(containerId, true);
    const disableFocusTrap = () => trapFocus(containerId, false);

    return { enableFocusTrap, disableFocusTrap };
};

// Accessibility components
export const ScreenReaderOnly: React.FC<{ children: ReactNode }> = ({ children }) => (
    <span className="sr-only">{children}</span>
);

export const SkipLink: React.FC<{ href: string; children: ReactNode }> = ({ href, children }) => (
    <a
        href={href}
        className="skip-link"
        onClick={(e) => {
            e.preventDefault();
            const target = document.querySelector(href);
            if (target) {
                (target as HTMLElement).focus();
            }
        }}
    >
        {children}
    </a>
);

export const FocusableButton: React.FC<{
    onClick: () => void;
    'aria-label'?: string;
    children: ReactNode;
    className?: string;
}> = ({ onClick, 'aria-label': ariaLabel, children, className }) => {
    const { announceToScreenReader } = useAccessibility();

    const handleClick = () => {
        onClick();
        if (ariaLabel) {
            announceToScreenReader(ariaLabel);
        }
    };

    return (
        <button
            onClick={handleClick}
            aria-label={ariaLabel}
            className={className}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleClick();
                }
            }}
        >
            {children}
        </button>
    );
};

// Accessibility settings panel
export const AccessibilitySettings: React.FC = () => {
    const {
        isHighContrastMode,
        setHighContrastMode,
        isReducedMotion,
        setReducedMotion,
        fontSize,
        setFontSize,
        colorBlindMode,
        setColorBlindMode,
        announceToScreenReader
    } = useAccessibility();

    const handleSettingChange = (setting: string, value: any) => {
        announceToScreenReader(`${setting} changed to ${value}`);
    };

    return (
        <div className="accessibility-settings" role="region" aria-label="Accessibility Settings">
            <h2>Accessibility Settings</h2>

            <div className="setting-group">
                <label>
                    <input
                        type="checkbox"
                        checked={isHighContrastMode}
                        onChange={(e) => {
                            setHighContrastMode(e.target.checked);
                            handleSettingChange('High contrast mode', e.target.checked ? 'enabled' : 'disabled');
                        }}
                    />
                    High Contrast Mode
                </label>
            </div>

            <div className="setting-group">
                <label>
                    <input
                        type="checkbox"
                        checked={isReducedMotion}
                        onChange={(e) => {
                            setReducedMotion(e.target.checked);
                            handleSettingChange('Reduced motion', e.target.checked ? 'enabled' : 'disabled');
                        }}
                    />
                    Reduced Motion
                </label>
            </div>

            <div className="setting-group">
                <label>
                    Font Size: {fontSize}px
                    <input
                        type="range"
                        min="12"
                        max="24"
                        value={fontSize}
                        onChange={(e) => {
                            const newSize = parseInt(e.target.value);
                            setFontSize(newSize);
                            handleSettingChange('Font size', `${newSize} pixels`);
                        }}
                    />
                </label>
            </div>

            <div className="setting-group">
                <label>
                    Color Blind Support:
                    <select
                        value={colorBlindMode}
                        onChange={(e) => {
                            const mode = e.target.value as any;
                            setColorBlindMode(mode);
                            handleSettingChange('Color blind mode', mode);
                        }}
                    >
                        <option value="none">None</option>
                        <option value="protanopia">Protanopia (Red-Blind)</option>
                        <option value="deuteranopia">Deuteranopia (Green-Blind)</option>
                        <option value="tritanopia">Tritanopia (Blue-Blind)</option>
                    </select>
                </label>
            </div>
        </div>
    );
};

// Keyboard shortcuts component
export const KeyboardShortcuts: React.FC = () => {
    const { announceToScreenReader } = useAccessibility();

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Prevent default browser shortcuts when in our app
            if (e.ctrlKey || e.metaKey) {
                switch (e.key) {
                    case 's':
                        e.preventDefault();
                        announceToScreenReader('Save shortcut pressed');
                        break;
                    case 'z':
                        e.preventDefault();
                        announceToScreenReader('Undo shortcut pressed');
                        break;
                    case 'y':
                        e.preventDefault();
                        announceToScreenReader('Redo shortcut pressed');
                        break;
                }
            }

            // Custom shortcuts
            switch (e.key) {
                case 'h':
                    if (e.ctrlKey || e.metaKey) {
                        e.preventDefault();
                        announceToScreenReader('Help shortcut pressed');
                    }
                    break;
                case 'Escape':
                    announceToScreenReader('Escape key pressed');
                    break;
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [announceToScreenReader]);

    return null; // This component doesn't render anything
};

// CSS for accessibility features
export const accessibilityStyles = `
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .skip-link {
    position: absolute;
    top: -40px;
    left: 6px;
    background: #000;
    color: #fff;
    padding: 8px;
    text-decoration: none;
    z-index: 1000;
  }

  .skip-link:focus {
    top: 6px;
  }

  .high-contrast {
    filter: contrast(200%);
  }

  .reduced-motion * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }

  .protanopia {
    filter: url('#protanopia-filter');
  }

  .deuteranopia {
    filter: url('#deuteranopia-filter');
  }

  .tritanopia {
    filter: url('#tritanopia-filter');
  }

  .accessibility-settings {
    padding: 20px;
    border: 1px solid #ccc;
    border-radius: 4px;
    margin: 20px 0;
  }

  .setting-group {
    margin: 15px 0;
  }

  .setting-group label {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .setting-group input[type="range"] {
    margin-left: 10px;
  }

  .setting-group select {
    margin-left: 10px;
    padding: 5px;
  }

  /* Focus indicators */
  *:focus {
    outline: 2px solid #007bff;
    outline-offset: 2px;
  }

  /* High contrast focus */
  .high-contrast *:focus {
    outline: 3px solid #fff;
    outline-offset: 3px;
  }
`;
