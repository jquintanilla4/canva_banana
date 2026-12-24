import { useEffect, useId, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { describeWorkflowProblem, type NodeTemplates, type WorkflowProblem } from '../../hooks/useNodeTemplates';
import { useLocale } from '../../localization/LocaleProvider';
import { TEMPLATE_LIMITS, type WorkflowTemplate } from '../../services/nodeGraph/templates';
import { DeleteIcon, DownloadIcon, RenameIcon, UploadIcon } from '../Icons';
import { NodePopover, type PopoverAnchor } from './NodePopover';

const BUTTON_CLASS_NAME = 'flex h-[28px] items-center justify-center gap-[7px] whitespace-nowrap rounded-[7px] px-[11px] text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:opacity-50';
const QUIET_BUTTON = `${BUTTON_CLASS_NAME} bg-[#252a33] text-gray-100 hover:bg-[#313845]`;
const MAIN_BUTTON = `${BUTTON_CLASS_NAME} bg-blue-600 font-semibold text-white hover:bg-blue-500`;
const DANGER_BUTTON = `${BUTTON_CLASS_NAME} bg-red-600 font-semibold text-white hover:bg-red-500`;

type NameFormProps = { initial: string; hint?: string; confirmLabel: string; isBusy: boolean; onSubmit: (name: string) => void; onCancel: () => void };

const NameForm = ({ initial, hint, confirmLabel, isBusy, onSubmit, onCancel }: NameFormProps) => {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!isBusy) onSubmit(inputRef.current?.value ?? '');
  };
  return (
    <form onSubmit={handleSubmit} className="space-y-[8px] rounded-[8px] bg-black/25 p-[8px]">
      <input
        ref={inputRef}
        defaultValue={initial}
        maxLength={TEMPLATE_LIMITS.nameChars}
        aria-label={t('nodes.workflows.name')}
        aria-describedby={hint ? hintId : undefined}
        className="h-[30px] w-full min-w-0 rounded-[6px] border border-white/20 bg-[#0c0e12] px-[8px] text-[13px] text-gray-100 outline-none focus:border-sky-300/70"
      />
      {hint && <p id={hintId} className="text-[11.5px] leading-[15px] text-gray-400">{hint}</p>}
      <div className="flex justify-end gap-[6px]">
        <button type="button" onClick={onCancel} className={QUIET_BUTTON}>{t('common.cancel')}</button>
        <button type="submit" disabled={isBusy} className={MAIN_BUTTON}>{confirmLabel}</button>
      </div>
    </form>
  );
};

const RowAction = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    className="flex size-[28px] shrink-0 items-center justify-center rounded-[6px] text-gray-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300/70"
  >
    {children}
  </button>
);

const DeleteQuestion = ({ name, isBusy, onConfirm, onCancel }: { name: string; isBusy: boolean; onConfirm: () => void; onCancel: () => void }) => {
  const { t } = useLocale();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const questionId = useId();
  useEffect(() => { cancelRef.current?.focus({ preventScroll: true }); }, []);
  return (
    <div role="alertdialog" aria-labelledby={questionId} className="space-y-[8px] rounded-[8px] bg-black/25 p-[8px]">
      <p id={questionId} className="break-words text-[12px] leading-[17px] text-gray-200">{t('nodes.workflows.deleteQuestion', { name })}</p>
      <div className="flex justify-end gap-[6px]">
        <button ref={cancelRef} type="button" onClick={onCancel} className={QUIET_BUTTON}>{t('common.cancel')}</button>
        <button type="button" disabled={isBusy} onClick={onConfirm} className={DANGER_BUTTON}>{t('nodes.workflows.deleteConfirm')}</button>
      </div>
    </div>
  );
};

type Task = { kind: 'save'; nodeIds: readonly string[] } | { kind: 'rename' | 'delete'; templateId: string } | null;

type NodeTemplatesMenuProps = {
  anchor: PopoverAnchor;
  templates: NodeTemplates;
  savedNodeIds?: readonly string[];
  selectedNodeIds: readonly string[];
  onInsert: (templateId: string) => void;
  onAnnounce: (text: string) => void;
  onClose: (restoreFocus: boolean) => void;
};

export const NodeTemplatesMenu = ({ anchor, templates, savedNodeIds, selectedNodeIds, onInsert, onAnnounce, onClose }: NodeTemplatesMenuProps) => {
  const { t } = useLocale();
  const { status, templates: saved, setAsideFile } = useSyncExternalStore(templates.store.subscribe, templates.store.get);
  const [task, setTask] = useState<Task>(savedNodeIds ? { kind: 'save', nodeIds: savedNodeIds } : null);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<WorkflowProblem | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => { isOpen.current = false; };
  }, []);

  const focusContent = () => requestAnimationFrame(() => {
    if (isOpen.current) contentRef.current?.focus({ preventScroll: true });
  });
  useEffect(() => {
    if (!savedNodeIds) contentRef.current?.focus({ preventScroll: true });
  }, [savedNodeIds]);

  const endTask = () => {
    setTask(null);
    setProblem(null);
    focusContent();
  };

  const handleClose = (isEscape: boolean) => {
    if (isEscape && task) {
      endTask();
      return;
    }
    templates.acknowledgeSetAsideFile();
    onClose(isEscape);
  };

  const perform = async (change: () => ReturnType<NodeTemplates['remove']>, describe: (template: WorkflowTemplate) => string) => {
    setIsBusy(true);
    setProblem(null);
    const result = await change();
    if (result.ok) onAnnounce(describe(result.template));
    if (!isOpen.current) {
      if (result.ok === false) onAnnounce(describeWorkflowProblem(result.reason, t));
      return;
    }
    setIsBusy(false);
    if (result.ok === false) setProblem(result.reason);
    else endTask();
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const [file] = event.target.files ?? [];
    event.target.value = '';
    if (file) void perform(() => templates.importFile(file), template => t('nodes.workflows.imported', { name: templates.getShownName(template) }));
  };

  const rename = (template: WorkflowTemplate, name: string) => {
    if (name.trim() === templates.getShownName(template)) endTask();
    else void perform(() => templates.rename(template.id, name), renamed => t('nodes.workflows.renamed', { name: templates.getShownName(renamed) }));
  };

  const renderRow = (template: WorkflowTemplate) => {
    const name = templates.getShownName(template);
    const isSubject = task !== null && task.kind !== 'save' && task.templateId === template.id;
    if (isSubject && task.kind === 'rename') {
      return <NameForm initial={name} confirmLabel={t('common.rename')} isBusy={isBusy} onSubmit={next => rename(template, next)} onCancel={endTask} />;
    }
    if (isSubject) {
      return (
        <DeleteQuestion
          name={name}
          isBusy={isBusy}
          onCancel={endTask}
          onConfirm={() => void perform(() => templates.remove(template.id), () => t('nodes.workflows.deleted', { name }))}
        />
      );
    }
    return (
      <div className="flex items-center rounded-[7px] transition-colors hover:bg-white/5">
        <button
          type="button"
          aria-label={t('nodes.workflows.insert', { name })}
          onClick={() => {
            templates.acknowledgeSetAsideFile();
            onInsert(template.id);
          }}
          className="min-w-0 flex-1 rounded-[7px] px-[10px] py-[7px] text-left transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-300/70"
        >
          <span className="block truncate text-[13px] leading-[18px] text-gray-100" title={name}>{name}</span>
          <span className="block text-[11.5px] leading-[15px] text-gray-400">{t('nodes.workflows.nodeCount', { count: template.nodes.length })}</span>
        </button>
        <RowAction label={t('nodes.workflows.rename', { name })} onClick={() => setTask({ kind: 'rename', templateId: template.id })}><RenameIcon className="size-[11px]" aria-hidden="true" /></RowAction>
        <RowAction
          label={t('nodes.workflows.export', { name })}
          onClick={() => {
            const file = templates.exportFile(template.id);
            if (file !== null) onAnnounce(t('nodes.workflows.exported', { file }));
          }}
        >
          <DownloadIcon className="size-[11px]" aria-hidden="true" />
        </RowAction>
        <RowAction label={t('nodes.workflows.delete', { name })} onClick={() => setTask({ kind: 'delete', templateId: template.id })}><DeleteIcon className="size-[11px]" aria-hidden="true" /></RowAction>
      </div>
    );
  };

  return (
    <NodePopover anchor={anchor} label={t('nodes.workflows.title')} className="w-[312px]" onClose={handleClose}>
      <div ref={contentRef} tabIndex={-1} className="space-y-[6px] p-[4px] outline-none">
        <div className="flex items-center justify-between gap-[8px] pl-[6px]">
          <h2 className="text-[13px] font-semibold leading-[18px] text-gray-100">{t('nodes.workflows.title')}</h2>
          <button type="button" disabled={isBusy || status !== 'ready'} title={t('nodes.workflows.importHint')} onClick={() => fileRef.current?.click()} className={QUIET_BUTTON}>
            <UploadIcon className="size-[10px]" aria-hidden="true" />
            {t('nodes.workflows.import')}
          </button>
        </div>
        {setAsideFile && <p role="status" className="break-words rounded-[7px] bg-amber-400/10 px-[10px] py-[7px] text-[12px] leading-[16px] text-amber-200">{t('nodes.workflows.setAside', { file: setAsideFile })}</p>}
        {problem && <p role="alert" className="rounded-[7px] bg-red-500/15 px-[10px] py-[7px] text-[12px] leading-[16px] text-red-200">{describeWorkflowProblem(problem, t)}</p>}
        {task?.kind === 'save' && status !== 'loading' && (
          <NameForm
            initial={templates.suggestName()}
            hint={t('nodes.workflows.saveHint')}
            confirmLabel={t('nodes.workflows.saveConfirm')}
            isBusy={isBusy}
            onSubmit={name => void perform(() => templates.save(task.nodeIds, name), template => t('nodes.workflows.saved', { name: templates.getShownName(template) }))}
            onCancel={endTask}
          />
        )}
        {task?.kind !== 'save' && selectedNodeIds.length > 0 && status === 'ready' && (
          <button type="button" onClick={() => setTask({ kind: 'save', nodeIds: selectedNodeIds })} className={`${QUIET_BUTTON} w-full`}>{t('nodes.workflows.saveSelected')}</button>
        )}
        {status === 'loading' && <p className="px-[6px] py-[8px] text-[12px] text-gray-400">{t('nodes.workflows.loading')}</p>}
        {status === 'unreadable' && (
          <div className="space-y-[8px] px-[6px] py-[4px]">
            <p role="alert" className="text-[12px] leading-[17px] text-red-200">{t('nodes.workflows.unreadable')}</p>
            <button type="button" onClick={() => void templates.refresh()} className={QUIET_BUTTON}>{t('common.retry')}</button>
          </div>
        )}
        {status === 'ready' && saved.length === 0 && task === null && <p className="px-[6px] py-[6px] text-[12px] leading-[17px] text-gray-400">{t('nodes.workflows.empty')}</p>}
        {saved.length > 0 && (
          <ul aria-label={t('nodes.workflows.title')} className="max-h-[280px] space-y-[2px] overflow-y-auto overscroll-contain">
            {saved.map(template => <li key={template.id}>{renderRow(template)}</li>)}
          </ul>
        )}
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" tabIndex={-1} aria-hidden="true" onChange={handleFile} data-testid="workflow-file-input" />
      </div>
    </NodePopover>
  );
};
