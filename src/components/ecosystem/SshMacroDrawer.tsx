import React, { useMemo, useState } from 'react';
import {
  Play,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Check,
  Search,
  X,
  Loader2,
  BookMarked,
  CopyPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { SshCommandMacro, SshMacroCategory } from '../../types/ecosystem';

interface SshMacroDrawerProps {
  macros: SshCommandMacro[];
  isConnected: boolean;
  isAuthenticated: boolean;
  isLoadingMacros?: boolean;
  isExpanded?: boolean;
  connectedTarget: string | null;
  onRunMacro: (macro: SshCommandMacro) => void;
  onSaveMacro: (macro: Omit<SshCommandMacro, 'builtIn' | 'updatedAt'>) => Promise<void>;
  onDeleteMacro: (macroId: string) => Promise<void>;
  onClose: () => void;
}

const CATEGORY_OPTIONS: { value: SshMacroCategory; label: string }[] = [
  { value: 'docker', label: 'Docker' },
  { value: 'system', label: 'System' },
  { value: 'hermes', label: 'Hermes' },
  { value: 'network', label: 'Network' },
  { value: 'custom', label: 'Custom' },
];

const CATEGORY_LABELS: Record<SshMacroCategory, string> = {
  docker: 'Docker',
  system: 'System',
  hermes: 'Hermes',
  network: 'Network',
  custom: 'Custom',
};

export function SshMacroDrawer({
  macros,
  isConnected,
  isAuthenticated,
  isLoadingMacros = false,
  isExpanded = false,
  connectedTarget,
  onRunMacro,
  onSaveMacro,
  onDeleteMacro,
  onClose,
}: SshMacroDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | SshMacroCategory>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<SshMacroCategory>('custom');
  const [commandsInput, setCommandsInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredMacros = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return macros.filter((m) => {
      if (selectedCategory !== 'all' && m.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.commands.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [macros, searchQuery, selectedCategory]);

  const openCreateForm = () => {
    setEditingId(null);
    setNameInput('');
    setDescriptionInput('');
    setCategoryInput('custom');
    setCommandsInput('');
    setIsFormOpen(true);
  };

  const openEditForm = (macro: SshCommandMacro) => {
    setEditingId(macro.id);
    setNameInput(macro.name);
    setDescriptionInput(macro.description);
    setCategoryInput(macro.category);
    setCommandsInput(macro.commands);
    setIsFormOpen(true);
  };

  const openCloneForm = (macro: SshCommandMacro) => {
    setEditingId(null);
    setNameInput(`${macro.name}-custom`.slice(0, 80));
    setDescriptionInput(macro.description);
    setCategoryInput(macro.category);
    setCommandsInput(macro.commands);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    const trimmedCommands = commandsInput.replace(/\r\n/g, '\n').trim();
    if (!trimmedName) {
      toast.error('Enter a name for this command macro.');
      return;
    }
    if (!trimmedCommands) {
      toast.error('Enter at least one bash command to save.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveMacro({
        id:
          editingId ||
          `macro_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName.slice(0, 80),
        description: descriptionInput.trim().slice(0, 240),
        commands: trimmedCommands.slice(0, 2000),
        category: categoryInput,
      });
      closeForm();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (macro: SshCommandMacro) => {
    setDeletingId(macro.id);
    try {
      await onDeleteMacro(macro.id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyMacro = (macro: SshCommandMacro) => {
    navigator.clipboard?.writeText(macro.commands);
    setCopiedId(macro.id);
    toast.success(`Copied "${macro.name}" commands.`);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const commandLineCount = useMemo(() => {
    if (!commandsInput.trim()) return 0;
    return commandsInput.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0)
      .length;
  }, [commandsInput]);

  return (
    <aside
      aria-label="SSH Macro Library"
      className={`w-full lg:w-[330px] xl:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0d1117] flex flex-col ${
        isExpanded ? 'max-h-[420px] lg:max-h-none lg:h-[66vh] lg:min-h-[460px]' : 'max-h-[380px] lg:max-h-none lg:h-[400px]'
      }`}
    >
      {/* Drawer Header */}
      <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#080b10]/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookMarked className="w-3.5 h-3.5 text-[#d0b27a] shrink-0" />
          <span className="text-xs font-medium text-[#f0eee8] truncate">Macro Library</span>
          <span className="text-[11px] font-mono tabular-nums text-[#939ba9]">
            {macros.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isFormOpen ? (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] transition-colors whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>New Macro</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={closeForm}
              className="px-2 py-1 rounded text-[11px] text-[#939ba9] hover:text-[#f0eee8] border border-white/10 transition-colors"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#939ba9] hover:text-[#f0eee8] hover:bg-white/5 transition-colors"
            title="Close Macro Library"
            aria-label="Close Macro Library"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Create / Edit Macro Form */}
      {isFormOpen ? (
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#efdaab]">
              {editingId ? 'Edit Macro' : 'Save Bash Macro'}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#939ba9]">
              {commandsInput.length}/2000
            </span>
          </div>

          <div>
            <label className="block text-[11px] text-[#939ba9] mb-1">Macro Name</label>
            <input
              type="text"
              maxLength={80}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. docker-compose up -d"
              className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 font-mono text-xs text-[#f0eee8] placeholder:text-[#939ba9]/50 focus:outline-none focus:border-[#d0b27a]"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#939ba9] mb-1">Category</label>
              <select
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value as SshMacroCategory)}
                className="w-full h-8 px-2 rounded bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#939ba9] mb-1">Notes (optional)</label>
              <input
                type="text"
                maxLength={240}
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                placeholder="Short summary"
                className="w-full h-8 px-2.5 rounded bg-[#080b10] border border-white/10 text-xs text-[#f0eee8] placeholder:text-[#939ba9]/50 focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-[#939ba9]">Bash Command Sequence</label>
              <span className="text-[10px] font-mono text-[#939ba9] tabular-nums">
                {commandLineCount} {commandLineCount === 1 ? 'line' : 'lines'}
              </span>
            </div>
            <textarea
              rows={5}
              maxLength={2000}
              value={commandsInput}
              onChange={(e) => setCommandsInput(e.target.value)}
              placeholder={'docker compose pull\ndocker compose up -d'}
              className="w-full p-2.5 rounded bg-[#06080c] border border-white/10 font-mono text-[11px] leading-relaxed text-[#f0eee8] placeholder:text-[#939ba9]/45 focus:outline-none focus:border-[#d0b27a] resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="px-3 py-1.5 rounded border border-white/10 text-[#939ba9] hover:text-[#f0eee8] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold bg-[#d0b27a] text-[#080b10] hover:bg-[#efdaab] disabled:opacity-60 transition-colors"
            >
              {isSaving && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{editingId ? 'Update Macro' : 'Save Macro'}</span>
            </button>
          </div>
        </form>
      ) : (
        <>
          {/* Filter Controls */}
          <div className="px-3 py-2 border-b border-white/10 bg-[#080b10]/40 flex items-center gap-2 shrink-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3 h-3 text-[#939ba9] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search macros..."
                className="w-full h-7 pl-7 pr-2 rounded bg-[#080b10] border border-white/10 text-[11px] text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
              />
            </div>
            <select
              value={selectedCategory}
              onChange={(e) =>
                setSelectedCategory(e.target.value as 'all' | SshMacroCategory)
              }
              aria-label="Filter macros by category"
              className="h-7 px-2 rounded bg-[#080b10] border border-white/10 text-[11px] text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
            >
              <option value="all">All</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Macro Sequence List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {isLoadingMacros ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#939ba9]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d0b27a]" />
                <span>Loading saved macros...</span>
              </div>
            ) : filteredMacros.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <div className="text-xs text-[#939ba9]">No macros match this filter.</div>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="text-xs text-[#efdaab] hover:underline"
                >
                  Create a custom macro
                </button>
              </div>
            ) : (
              filteredMacros.map((macro) => {
                const lineCount = macro.commands
                  .replace(/\r\n/g, '\n')
                  .split('\n')
                  .filter((line) => line.trim().length > 0).length;

                return (
                  <div
                    key={macro.id}
                    className="p-2.5 rounded-md bg-[#080b10] border border-white/10 hover:border-white/20 transition-colors space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-medium text-[#f0eee8] truncate">
                          {macro.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-[#939ba9] mt-0.5">
                          <span>{CATEGORY_LABELS[macro.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {lineCount} {lineCount === 1 ? 'cmd' : 'cmds'}
                          </span>
                          {macro.builtIn && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Built-in</span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRunMacro(macro)}
                        title={
                          isConnected
                            ? `Run "${macro.name}" on ${connectedTarget || 'active node'}`
                            : 'Connect to an SSH node above to trigger this macro'
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 transition-colors ${
                          isConnected
                            ? 'bg-[#d0b27a]/15 border border-[#d0b27a]/45 text-[#efdaab] hover:bg-[#d0b27a] hover:text-[#080b10]'
                            : 'bg-white/5 border border-white/10 text-[#939ba9] hover:text-[#f0eee8] hover:border-white/20'
                        }`}
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Run</span>
                      </button>
                    </div>

                    {macro.description && (
                      <p className="text-[11px] text-[#939ba9] leading-snug line-clamp-2">
                        {macro.description}
                      </p>
                    )}

                    <pre className="px-2 py-1.5 rounded bg-[#06080c] border border-white/8 text-[10.5px] font-mono text-[#efdaab]/85 overflow-x-auto max-h-16 whitespace-pre-wrap break-all leading-relaxed">
                      {macro.commands}
                    </pre>

                    <div className="flex items-center justify-end gap-2 pt-0.5 text-[11px] text-[#939ba9]">
                      <button
                        type="button"
                        onClick={() => handleCopyMacro(macro)}
                        className="inline-flex items-center gap-1 hover:text-[#f0eee8] transition-colors"
                        title="Copy bash sequence"
                      >
                        {copiedId === macro.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Copy</span>
                      </button>

                      {macro.builtIn ? (
                        <button
                          type="button"
                          onClick={() => openCloneForm(macro)}
                          className="inline-flex items-center gap-1 hover:text-[#efdaab] transition-colors"
                          title="Duplicate and customize this starter macro"
                        >
                          <CopyPlus className="w-3 h-3" />
                          <span>Customize</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(macro)}
                            className="inline-flex items-center gap-1 hover:text-[#efdaab] transition-colors"
                            title="Edit macro"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(macro)}
                            disabled={deletingId === macro.id}
                            className="inline-flex items-center gap-1 hover:text-red-400 disabled:opacity-40 transition-colors"
                            title="Delete macro"
                          >
                            {deletingId === macro.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            <span>Delete</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Drawer Footer */}
      <div className="px-3 py-2 border-t border-white/10 bg-[#080b10]/80 flex items-center justify-between gap-2 text-[10.5px] text-[#939ba9] shrink-0">
        <span className="truncate">
          {isConnected
            ? `Target: ${connectedTarget || 'Active PTY'}`
            : 'Connect SSH to execute macros'}
        </span>
        <span className="shrink-0 font-mono">
          {isAuthenticated ? 'Cloud synced' : 'Session only'}
        </span>
      </div>
    </aside>
  );
}
