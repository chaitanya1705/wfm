import React, { useState, useCallback, useEffect } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Loader2, Database, Trash2, Eye, ArrowUpCircle, X, FileText, Table, RefreshCw, HardDrive, Info, Clock, AlertCircle } from 'lucide-react';
import { getDataFreshness, DataFreshnessResponse, TableFreshness, getToken } from '../services/apiService';
import { motion, AnimatePresence } from 'framer-motion';

// File slot configuration — matches the backend /api/data/preview & /api/data/ingest
const FILE_SLOTS = [
  {
    key: 'ris',
    label: 'RIS (Employee Data)',
    description: 'Resource Information System — employee master data with allocations, grades, experience, and project assignments.',
    expectedFile: 'RIS.csv',
    icon: <Database className="w-5 h-5" />,
    color: 'blue',
  },
  {
    key: 'soageing',
    label: 'SO Ageing (Demand Data)',
    description: 'Sales Order Ageing — open demands, required roles, skills, and project requisitions.',
    expectedFile: 'SOAgeing.csv',
    icon: <FileSpreadsheet className="w-5 h-5" />,
    color: 'purple',
  },
  {
    key: 'skills',
    label: 'Skill Data',
    description: 'Employee skill matrix — leaf skills, ratings, endorsements, and certifications from TalentX.',
    expectedFile: 'Synthetic_Skill_Data_for_RIS.csv',
    icon: <Table className="w-5 h-5" />,
    color: 'emerald',
  },
];

type FileState = {
  file: File | null;
  columns: string[] | null;
  previewing: boolean;
  error: string | null;
};

type IngestStatus = 'idle' | 'uploading' | 'success' | 'error';

// Drag state per slot
type DragState = Record<string, boolean>;

const Integrations: React.FC = () => {
  const [files, setFiles] = useState<Record<string, FileState>>(() => {
    const init: Record<string, FileState> = {};
    for (const slot of FILE_SLOTS) {
      init[slot.key] = { file: null, columns: null, previewing: false, error: null };
    }
    return init;
  });

  const [ingestStatus, setIngestStatus] = useState<IngestStatus>('idle');
  const [ingestMessage, setIngestMessage] = useState('');
  const [expandedPreview, setExpandedPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<DragState>({});
  const [freshness, setFreshness] = useState<DataFreshnessResponse['freshness'] | null>(null);

  // Load data freshness on mount
  useEffect(() => {
    getDataFreshness()
      .then(res => setFreshness(res.freshness))
      .catch(() => {});
  }, [ingestStatus]); // refresh after each ingest

  // Handle file selection
  const handleFileSelect = useCallback((slotKey: string, selectedFile: File | null) => {
    setFiles(prev => ({
      ...prev,
      [slotKey]: { file: selectedFile, columns: null, previewing: false, error: null },
    }));
    setIngestStatus('idle');
    setIngestMessage('');
  }, []);

  // Handle drag & drop
  const handleDrop = useCallback((slotKey: string, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(prev => ({ ...prev, [slotKey]: false }));
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && /\.(csv|xlsx|xls)$/i.test(droppedFile.name)) {
      handleFileSelect(slotKey, droppedFile);
    }
  }, [handleFileSelect]);

  const handleDragOver = (slotKey: string, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(prev => ({ ...prev, [slotKey]: true }));
  };

  const handleDragLeave = (slotKey: string, e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(prev => ({ ...prev, [slotKey]: false }));
  };

  // Preview — calls POST /api/data/preview
  const handlePreview = async (slotKey: string) => {
    const fileState = files[slotKey];
    if (!fileState.file) return;

    setFiles(prev => ({
      ...prev,
      [slotKey]: { ...prev[slotKey], previewing: true, error: null, columns: null },
    }));

    const formData = new FormData();
    formData.append(slotKey, fileState.file);

    try {
      const res = await fetch('/api/data/preview', { method: 'POST', body: formData });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(detail);
      }
      const data = await res.json();
      const cols = data.columns?.[slotKey] || [];
      setFiles(prev => ({
        ...prev,
        [slotKey]: { ...prev[slotKey], columns: cols, previewing: false },
      }));
      setExpandedPreview(slotKey);
    } catch (err: any) {
      setFiles(prev => ({
        ...prev,
        [slotKey]: { ...prev[slotKey], previewing: false, error: err.message || 'Preview failed' },
      }));
    }
  };

  // Ingest — calls POST /api/data/ingest
  const handleIngest = async () => {
    const hasAnyFile = FILE_SLOTS.some(s => files[s.key].file);
    if (!hasAnyFile) return;

    setIngestStatus('uploading');
    setIngestMessage('');

    const formData = new FormData();
    for (const slot of FILE_SLOTS) {
      const f = files[slot.key].file;
      if (f) formData.append(slot.key, f);
    }

    try {
      const token = getToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/data/ingest', { method: 'POST', body: formData, headers });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(detail);
      }
      const data = await res.json();
      setIngestStatus('success');
      const ingestedKeys = Object.keys(data.ingested || {});
      const savedNames = ingestedKeys.map((k: string) => {
        const slot = FILE_SLOTS.find(s => s.key === k);
        return slot ? slot.label : k;
      });
      const totalRows = data.total_rows || 0;
      const uploadedAt = data.uploaded_at ? Object.values(data.uploaded_at as Record<string,string>)[0] : '';
      const timeStr = uploadedAt ? new Date(uploadedAt).toLocaleString() : '';
      setIngestMessage(`Successfully ingested: ${savedNames.join(', ')} (${totalRows.toLocaleString()} rows). Uploaded at ${timeStr}. DataStore reloaded.`);
    } catch (err: any) {
      setIngestStatus('error');
      setIngestMessage(err.message || 'Ingest failed.');
    }
  };

  const hasAnyFile = FILE_SLOTS.some(s => files[s.key].file);
  const allPreviewed = FILE_SLOTS.filter(s => files[s.key].file).every(s => files[s.key].columns !== null);
  const fileCount = FILE_SLOTS.filter(s => files[s.key].file).length;

  // Map slot key → DB table name
  const slotToTable: Record<string, keyof DataFreshnessResponse['freshness']> = {
    ris: 'ris_employees',
    soageing: 'so_demands',
    skills: 'employee_skills',
  };

  const formatUploadTime = (f: TableFreshness | undefined) => {
    if (!f?.uploaded_at) return null;
    const d = new Date(f.uploaded_at);
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };

  const colorMap: Record<string, { iconBg: string; iconText: string; border: string; tagBg: string; tagText: string; tagBorder: string }> = {
    blue:   { iconBg: 'bg-blue-100',   iconText: 'text-blue-600',   border: 'border-blue-200',   tagBg: 'bg-blue-50',   tagText: 'text-blue-700',   tagBorder: 'border-blue-200' },
    purple: { iconBg: 'bg-purple-100', iconText: 'text-purple-600', border: 'border-purple-200', tagBg: 'bg-purple-50', tagText: 'text-purple-700', tagBorder: 'border-purple-200' },
    emerald:{ iconBg: 'bg-emerald-100',iconText: 'text-emerald-600',border: 'border-emerald-200',tagBg: 'bg-emerald-50',tagText: 'text-emerald-700',tagBorder: 'border-emerald-200' },
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-800">Data Management</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">Upload CSV files to refresh the platform's workforce data.</p>
        </div>
        {hasAnyFile && (
          <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200">
            {fileCount} file{fileCount !== 1 ? 's' : ''} selected
          </span>
        )}
      </div>

      {/* Info Banner */}
      <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 flex items-start space-x-3">
        <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
        <p className="text-[11.5px] text-blue-700 font-medium leading-relaxed">
          <strong>Step 1:</strong> Drop your CSV files into the cards below.&nbsp;
          <strong>Step 2:</strong> Preview to validate column schemas.&nbsp;
          <strong>Step 3:</strong> Click "Ingest All" to save the data and reload the platform's DataStore.
        </p>
      </div>

      {/* Upload Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {FILE_SLOTS.map((slot) => {
          const state = files[slot.key];
          const colors = colorMap[slot.color];
          const hasFile = !!state.file;
          const hasCols = !!state.columns;
          const isDragging = !!dragOver[slot.key];
          const tableName = slotToTable[slot.key];
          const freshnessInfo = freshness?.[tableName];
          const uploadTimeStr = formatUploadTime(freshnessInfo);
          const isStale = freshnessInfo?.is_stale ?? false;

          // Compute drop zone class
          const dropZoneClass = (() => {
            if (state.error) return 'border-red-300 bg-red-50/40';
            if (hasCols) return 'border-emerald-300 bg-emerald-50/40';
            if (isDragging) return 'border-blue-400 bg-blue-50';
            return 'border-slate-200 bg-slate-50 hover:border-blue-300 hover:bg-blue-50/30';
          })();

          return (
            <div key={slot.key} className="flex flex-col gap-3">
              {/* Card */}
              <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
                {/* Card Section Header */}
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center space-x-2.5">
                    <div className={`w-7 h-7 rounded-lg ${colors.iconBg} ${colors.iconText} flex items-center justify-center`}>
                      <span className="scale-75">{slot.icon}</span>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">{slot.label}</p>
                      <p className="text-[9.5px] text-slate-400 font-medium">{slot.expectedFile}</p>
                    </div>
                  </div>

                  {/* Last Upload Timestamp */}
                  {uploadTimeStr && (
                    <div className={`flex items-center gap-1 text-[9.5px] px-2 py-0.5 rounded-full border ${isStale ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                      {isStale ? <AlertCircle className="w-2.5 h-2.5" /> : <Clock className="w-2.5 h-2.5" />}
                      <span>{uploadTimeStr}</span>
                      {isStale && <span className="font-bold">· Stale</span>}
                    </div>
                  )}
                  {!uploadTimeStr && (
                    <div className="flex items-center gap-1 text-[9.5px] px-2 py-0.5 rounded-full bg-gray-50 text-gray-400 border border-gray-200">
                      <Clock className="w-2.5 h-2.5" />
                      <span>Never uploaded</span>
                    </div>
                  )}

                  {/* Status Badge */}
                  <div>
                    {state.previewing && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-600 border-amber-200 animate-pulse flex items-center space-x-1">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        <span>Scanning</span>
                      </span>
                    )}
                    {!state.previewing && hasCols && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                        {state.columns!.length} cols
                      </span>
                    )}
                    {!state.previewing && state.error && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-red-50 text-red-600 border-red-200">
                        Error
                      </span>
                    )}
                    {!state.previewing && !hasCols && !state.error && hasFile && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200">
                        Loaded
                      </span>
                    )}
                    {!hasFile && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-slate-50 text-slate-400 border-slate-200">
                        Idle
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex flex-col gap-3">
                  {/* Description */}
                  <p className="text-[11px] text-slate-500 leading-relaxed">{slot.description}</p>

                  {/* Drop Zone */}
                  <label
                    className={`border-2 border-dashed rounded-xl p-6 transition-colors cursor-pointer flex flex-col items-center justify-center text-center ${dropZoneClass}`}
                    onDragOver={(e) => handleDragOver(slot.key, e)}
                    onDragLeave={(e) => handleDragLeave(slot.key, e)}
                    onDrop={(e) => handleDrop(slot.key, e)}
                  >
                    {!hasFile ? (
                      <>
                        <Upload className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                        <p className="text-[11.5px] font-medium text-slate-500">
                          Drop CSV here or{' '}
                          <span className="text-blue-500 underline underline-offset-2">browse</span>
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1">.csv, .xlsx, .xls accepted</p>
                      </>
                    ) : (
                      <>
                        <FileText className={`w-8 h-8 mb-2 ${hasCols ? 'text-emerald-500' : state.error ? 'text-red-400' : 'text-slate-400'}`} />
                        <p className="text-[11.5px] font-bold text-slate-700 truncate max-w-full px-2">{state.file!.name}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {(state.file!.size / 1024).toFixed(1)} KB
                        </p>
                      </>
                    )}
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      className="hidden"
                      onChange={(e) => handleFileSelect(slot.key, e.target.files?.[0] || null)}
                    />
                  </label>

                  {/* Error message */}
                  {state.error && (
                    <p className="text-[10.5px] text-red-500 font-medium flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>{state.error}</span>
                    </p>
                  )}

                  {/* Action Buttons */}
                  {hasFile && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handlePreview(slot.key)}
                        disabled={state.previewing}
                        className={`flex-1 flex items-center justify-center space-x-1.5 text-[12px] font-bold px-3 py-2 rounded-lg transition-colors disabled:opacity-50 ${
                          hasCols
                            ? 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        {state.previewing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>{hasCols ? 'Re-scan' : 'Preview Columns'}</span>
                      </button>
                      <button
                        onClick={() => handleFileSelect(slot.key, null)}
                        className="border border-slate-200 bg-white hover:bg-red-50 hover:text-red-500 text-slate-400 text-[12px] font-medium px-3 py-2 rounded-lg transition-colors"
                        title="Remove file"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Column Schema Preview (expandable) */}
              <AnimatePresence>
                {hasCols && expandedPreview === slot.key && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="bg-white rounded-xl border border-slate-200 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                        Column Schema — {state.columns!.length} fields
                      </span>
                      <button
                        onClick={() => setExpandedPreview(null)}
                        className="w-5 h-5 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="p-3 max-h-[180px] overflow-y-auto">
                      <div className="bg-slate-900 rounded-lg p-3 font-mono text-[10.5px] text-slate-300 leading-relaxed">
                        <div className="flex flex-wrap gap-1.5">
                          {state.columns!.map((col, i) => (
                            <span
                              key={i}
                              className={`px-2 py-0.5 rounded text-[9.5px] font-bold border ${colors.tagBg} ${colors.tagText} ${colors.tagBorder}`}
                            >
                              {col}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Toggle preview visibility */}
              {hasCols && expandedPreview !== slot.key && (
                <button
                  onClick={() => setExpandedPreview(slot.key)}
                  className="text-[10.5px] font-bold text-slate-400 hover:text-slate-600 text-center transition-colors py-0.5"
                >
                  Show {state.columns!.length} columns ▼
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Ingest Footer Card */}
      <div className="bg-white rounded-xl border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-100">
          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Ingest & Reload</span>
        </div>
        <div className="px-4 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center shrink-0">
              <HardDrive className="w-4.5 h-4.5 text-white" />
            </div>
            <p className="text-[11.5px] text-slate-500 leading-relaxed">
              {hasAnyFile
                ? <><span className="font-bold text-slate-700">{fileCount} file{fileCount !== 1 ? 's' : ''} ready.</span>{' '}{allPreviewed ? 'All previewed — ready to ingest.' : 'Preview recommended before ingesting.'}</>
                : 'Upload at least one CSV file to begin.'}
            </p>
          </div>

          <div className="flex items-center space-x-3 shrink-0">
            {/* Ingest Status */}
            <AnimatePresence mode="wait">
              {ingestStatus === 'success' && (
                <motion.div
                  key="success"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-emerald-800 text-[12px] font-semibold flex items-center space-x-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{ingestMessage}</span>
                </motion.div>
              )}
              {ingestStatus === 'error' && (
                <motion.div
                  key="error"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-700 text-[12px] font-semibold flex items-center space-x-2 max-w-sm"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="truncate">{ingestMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Ingest Button */}
            <button
              onClick={handleIngest}
              disabled={!hasAnyFile || ingestStatus === 'uploading'}
              className="bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors flex items-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {ingestStatus === 'uploading' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUpCircle className="w-4 h-4" />
              )}
              <span>{ingestStatus === 'uploading' ? 'Ingesting...' : 'Ingest All'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Integrations;
