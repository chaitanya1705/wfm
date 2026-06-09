import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Loader2, Table2, Columns3, Hash } from 'lucide-react';
import { getSchema, getColumns, getValues, SchemaTable, ParsedToken } from '../services/filterService';

interface SmartPromptInputProps {
    value: string;
    onChange: (value: string) => void;
    onTokensChange?: (tokens: ParsedToken[]) => void;
    placeholder?: string;
    disabled?: boolean;
    rows?: number;
}

type TriggerType = '$' | '@' | '#';

interface DropdownItem {
    label: string;
    resolved: string;
    description?: string;
}

/**
 * SmartPromptInput — Token-aware prompt editor.
 *
 * Triggers:
 *   $ → table picker (RIS, Skills, SOAgeing)
 *   @ → column picker for the last $-referenced table
 *   # → value picker for the last @-referenced column
 *
 * Selected tokens are highlighted inline; raw text is passed to parent.
 */
const SmartPromptInput: React.FC<SmartPromptInputProps> = ({
    value,
    onChange,
    onTokensChange,
    placeholder = 'Type your query... use $ for tables, @ for columns, # for values',
    disabled = false,
    rows = 3,
}) => {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const [activeTrigger, setActiveTrigger] = useState<TriggerType | null>(null);
    const [triggerPos, setTriggerPos] = useState<number>(-1);
    const [searchText, setSearchText] = useState('');
    const [items, setItems] = useState<DropdownItem[]>([]);
    const [selectedIdx, setSelectedIdx] = useState(0);
    const [loading, setLoading] = useState(false);
    const [schema, setSchema] = useState<SchemaTable[]>([]);
    const [lastTable, setLastTable] = useState('');
    const [lastColumn, setLastColumn] = useState('');
    const [tokens, setTokens] = useState<ParsedToken[]>([]);

    // Load schema on mount
    useEffect(() => {
        getSchema().then(s => setSchema(s.tables)).catch(() => {});
    }, []);

    // Notify parent of token changes
    useEffect(() => {
        onTokensChange?.(tokens);
    }, [tokens, onTokensChange]);

    const getTriggerIcon = (t: TriggerType) => {
        if (t === '$') return <Table2 className="w-3 h-3" />;
        if (t === '@') return <Columns3 className="w-3 h-3" />;
        return <Hash className="w-3 h-3" />;
    };

    const getTriggerColor = (t: TriggerType) => {
        if (t === '$') return 'bg-blue-100 text-blue-700 border-blue-200';
        if (t === '@') return 'bg-purple-100 text-purple-700 border-purple-200';
        return 'bg-green-100 text-green-700 border-green-200';
    };

    // Fetch dropdown items when trigger+searchText changes
    const fetchItems = useCallback(async (trigger: TriggerType, search: string) => {
        setLoading(true);
        try {
            let raw: DropdownItem[] = [];
            if (trigger === '$') {
                raw = schema.map(t => ({
                    label: t.display_name,
                    resolved: t.name,
                    description: `${t.columns.length} columns`,
                }));
            } else if (trigger === '@') {
                if (lastTable) {
                    const res = await getColumns(lastTable);
                    raw = (res.columns || []).map((c: string) => ({ label: c, resolved: c }));
                } else {
                    // No table selected yet — show all columns from all tables
                    raw = schema.flatMap(t =>
                        (t.columns || []).map(c => ({
                            label: c.name,
                            resolved: c.name,
                            description: t.display_name,
                        }))
                    );
                }
            } else if (trigger === '#') {
                if (lastTable && lastColumn) {
                    const res = await getValues(lastTable, lastColumn);
                    raw = (res.values || []).map((v: string) => ({ label: v, resolved: v }));
                }
            }

            const filtered = search
                ? raw.filter(i => i.label.toLowerCase().includes(search.toLowerCase()))
                : raw;
            setItems(filtered.slice(0, 20));
            setSelectedIdx(0);
        } finally {
            setLoading(false);
        }
    }, [schema, lastTable, lastColumn]);

    useEffect(() => {
        if (activeTrigger !== null) {
            fetchItems(activeTrigger, searchText);
        }
    }, [activeTrigger, searchText, fetchItems]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (activeTrigger !== null) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIdx(i => Math.min(i + 1, items.length - 1)); return; }
            if (e.key === 'ArrowUp')   { e.preventDefault(); setSelectedIdx(i => Math.max(i - 1, 0)); return; }
            if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                if (items[selectedIdx]) selectItem(items[selectedIdx]);
                return;
            }
            if (e.key === 'Escape') { setActiveTrigger(null); return; }
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const text = e.target.value;
        onChange(text);

        const cursor = e.target.selectionStart ?? text.length;
        const textBefore = text.slice(0, cursor);

        // Find the last trigger character before cursor
        const lastDollar = textBefore.lastIndexOf('$');
        const lastAt = textBefore.lastIndexOf('@');
        const lastHash = textBefore.lastIndexOf('#');
        const maxPos = Math.max(lastDollar, lastAt, lastHash);

        if (maxPos === -1) { setActiveTrigger(null); return; }

        const afterTrigger = textBefore.slice(maxPos + 1);

        // Don't activate if there's a space in the search (token completed or not started)
        if (afterTrigger.includes(' ') && afterTrigger.trim() !== '') {
            setActiveTrigger(null);
            return;
        }

        const trigger = textBefore[maxPos] as TriggerType;
        setActiveTrigger(trigger);
        setTriggerPos(maxPos);
        setSearchText(afterTrigger);
    };

    const selectItem = (item: DropdownItem) => {
        if (triggerPos === -1) return;
        const trigger = activeTrigger!;

        // Replace from trigger position to cursor with the selected token
        const before = value.slice(0, triggerPos);
        const after = value.slice(triggerPos + 1 + searchText.length);
        const tokenText = `${trigger}${item.label}`;
        const newValue = before + tokenText + ' ' + after;
        onChange(newValue);

        // Track state for context-aware subsequent triggers
        if (trigger === '$') setLastTable(item.resolved);
        if (trigger === '@') setLastColumn(item.resolved);

        // Track parsed token
        const newToken: ParsedToken = {
            type: trigger === '$' ? 'table' : trigger === '@' ? 'column' : 'value',
            raw: tokenText,
            resolved: item.resolved,
            position: triggerPos,
        };
        setTokens(prev => [...prev.filter(t => t.position !== triggerPos), newToken]);

        setActiveTrigger(null);
        setSearchText('');

        // Restore focus
        setTimeout(() => textareaRef.current?.focus(), 0);
    };

    const closeDropdown = () => setActiveTrigger(null);

    // Render highlighted text overlay (for visual chip display)
    const renderHighlighted = () => {
        if (!value) return null;
        const parts: React.ReactNode[] = [];
        let i = 0;
        const text = value;

        const tokenPattern = /(\$[\w]+|@[\w\s]+|#\S+)/g;
        let match;
        let lastIndex = 0;

        const tempPattern = new RegExp(tokenPattern.source, 'g');
        while ((match = tempPattern.exec(text)) !== null) {
            if (match.index > lastIndex) {
                parts.push(<span key={`t${lastIndex}`}>{text.slice(lastIndex, match.index)}</span>);
            }
            const tok = match[0];
            const trigger = tok[0] as TriggerType;
            parts.push(
                <span key={`tok${match.index}`}
                    className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-xs font-medium border mx-0.5 ${getTriggerColor(trigger)}`}>
                    {getTriggerIcon(trigger)}
                    {tok.slice(1)}
                </span>
            );
            lastIndex = match.index + tok.length;
        }
        if (lastIndex < text.length) parts.push(<span key={`t${lastIndex}`}>{text.slice(lastIndex)}</span>);
        return parts;
    };

    return (
        <div className="relative">
            {/* Preview overlay — shows chips above textarea */}
            {value && tokens.length > 0 && (
                <div className="mb-1 flex flex-wrap gap-1 px-1">
                    {tokens.map((tok, idx) => (
                        <span key={idx}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border
                                ${tok.type === 'table' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                  tok.type === 'column' ? 'bg-purple-50 text-purple-700 border-purple-200' :
                                  'bg-green-50 text-green-700 border-green-200'}`}>
                            {tok.type === 'table' ? <Table2 className="w-3 h-3" /> :
                             tok.type === 'column' ? <Columns3 className="w-3 h-3" /> :
                             <Hash className="w-3 h-3" />}
                            {tok.raw}
                        </span>
                    ))}
                </div>
            )}

            <textarea
                ref={textareaRef}
                value={value}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                onBlur={() => setTimeout(closeDropdown, 150)}
                rows={rows}
                disabled={disabled}
                placeholder={placeholder}
                className="w-full apple-input resize-none font-mono text-sm leading-relaxed"
                style={{ fontFamily: 'ui-monospace, "SF Mono", Consolas, monospace' }}
            />

            {/* Clickable trigger chips — clicking inserts the symbol and opens dropdown */}
            <div className="flex gap-1.5 mt-1.5">
                {(['$', '@', '#'] as TriggerType[]).map(t => (
                    <button
                        key={t}
                        type="button"
                        disabled={disabled}
                        onMouseDown={e => {
                            e.preventDefault();
                            const ta = textareaRef.current;
                            if (!ta) return;
                            const pos = ta.selectionStart ?? value.length;
                            const prefix = value.slice(0, pos);
                            const suffix = value.slice(pos);
                            const newVal = prefix + t + suffix;
                            onChange(newVal);
                            // Move cursor after the inserted character and trigger dropdown
                            setTimeout(() => {
                                ta.focus();
                                ta.setSelectionRange(pos + 1, pos + 1);
                                // Fire a synthetic input event so handleChange sees the new value
                                const event = { target: { value: newVal, selectionStart: pos + 1 } } as any;
                                handleChange(event as React.ChangeEvent<HTMLTextAreaElement>);
                            }, 0);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs border cursor-pointer hover:opacity-80 transition-opacity ${getTriggerColor(t)}`}
                    >
                        {getTriggerIcon(t)}
                        <span className="font-mono font-bold">{t}</span>
                        <span className="opacity-60">{t === '$' ? 'table' : t === '@' ? 'column' : 'value'}</span>
                    </button>
                ))}
            </div>

            {/* Dropdown */}
            {activeTrigger !== null && (
                <div
                    ref={dropdownRef}
                    className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden max-h-64 overflow-y-auto"
                    style={{ backdropFilter: 'blur(12px)' }}>
                    {/* Header */}
                    <div className={`px-3 py-2 text-xs font-semibold border-b flex items-center gap-1.5
                        ${activeTrigger === '$' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                          activeTrigger === '@' ? 'bg-purple-50 text-purple-700 border-purple-100' :
                          'bg-green-50 text-green-700 border-green-100'}`}>
                        {getTriggerIcon(activeTrigger)}
                        {activeTrigger === '$' ? 'Select table' : activeTrigger === '@' ? 'Select column' : 'Select value'}
                        {loading && <Loader2 className="w-3 h-3 animate-spin ml-auto" />}
                    </div>
                    {items.length === 0 && !loading && (
                        <div className="px-3 py-4 text-center text-sm text-gray-400">No matches found</div>
                    )}
                    {items.map((item, idx) => (
                        <button
                            key={idx}
                            onMouseDown={() => selectItem(item)}
                            className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between hover:bg-gray-50 transition-colors
                                ${idx === selectedIdx ? 'bg-gray-100' : ''}`}>
                            <span className="font-medium text-gray-800">{item.label}</span>
                            {item.description && (
                                <span className="text-xs text-gray-400 ml-2">{item.description}</span>
                            )}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default SmartPromptInput;
