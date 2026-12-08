import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH, isFluxImageBoxLabel } from '../../services/flux3ImageConfig';
import type { FluxImageBoundingBox } from '../../types';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';

interface BoundingBoxEditorProps {
  region: FluxImageBoundingBox;
  existingLabels: readonly string[];
  style: CSSProperties;
  onSave: (region: FluxImageBoundingBox) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

export function BoundingBoxEditor({ region, existingLabels, style, onSave, onCancel, onDelete }: BoundingBoxEditorProps) {
  const { t } = useLocale();
  const [label, setLabel] = useState(region.label);
  const [description, setDescription] = useState(region.description);
  const [submitted, setSubmitted] = useState(false);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const cleanLabel = label.trim();
  const cleanDescription = description.trim();
  const descriptionError = !cleanDescription ? 'boundingBoxes.missingDescription'
    : Array.from(cleanDescription).length > FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH ? 'boundingBoxes.descriptionLength' : undefined;
  const labelError = !isFluxImageBoxLabel(cleanLabel) ? 'boundingBoxes.invalidLabel'
    : existingLabels.some(existing => existing.toLowerCase() === cleanLabel.toLowerCase()) ? 'boundingBoxes.duplicateLabel' : undefined;

  useEffect(() => {
    descriptionRef.current?.focus();
  }, []);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === 'Escape') onCancel();
    };
    form.addEventListener('keydown', handleKeyDown);
    return () => form.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <form
      {...CANVAS_INTERACTION_BOUNDARY_PROPS}
      ref={formRef}
      aria-labelledby={`${id}-heading`}
      className="absolute z-[106] flex flex-col gap-3 overflow-y-auto rounded-xl border border-neutral-700 bg-neutral-900 px-3.5 py-3 text-sm text-white shadow-xl"
      style={style}
      onSubmit={event => {
        event.preventDefault();
        setSubmitted(true);
        if (descriptionError) {
          descriptionRef.current?.focus();
        } else if (labelError) {
          labelRef.current?.focus();
        } else {
          onSave({ ...region, description: cleanDescription, label: cleanLabel });
        }
      }}
    >
      <h3 id={`${id}-heading`} className="font-medium">{t(onDelete ? 'boundingBoxes.edit' : 'boundingBoxes.add')}</h3>
      <label className="flex flex-col gap-1.5 text-xs text-neutral-300">
        {t('boundingBoxes.description')}
        <textarea
          ref={descriptionRef}
          value={description}
          rows={2}
          className="resize-none rounded-md border border-neutral-600 bg-neutral-800 px-2 py-1.5 text-sm text-white outline-none focus:border-sky-400"
          onChange={event => setDescription(event.target.value)}
          aria-invalid={submitted && Boolean(descriptionError)}
          aria-describedby={submitted && descriptionError ? `${id}-description-error` : undefined}
        />
        {submitted && descriptionError && (
          <span id={`${id}-description-error`} className="text-rose-300">
            {t(descriptionError, { count: FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH })}
          </span>
        )}
      </label>
      <label className="flex flex-col gap-1.5 text-xs text-neutral-300">
        {t('boundingBoxes.label')}
        <span className="flex items-center rounded-md border border-neutral-600 bg-neutral-800 px-2 focus-within:border-sky-400">
          <span aria-hidden="true" className="text-neutral-400">@</span>
          <input
            ref={labelRef}
            value={label}
            className="min-w-0 flex-1 bg-transparent py-1.5 pl-1 text-sm text-white outline-none"
            onChange={event => setLabel(event.target.value)}
            aria-invalid={submitted && Boolean(labelError)}
            aria-describedby={submitted && labelError ? `${id}-label-error` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
        </span>
        {submitted && labelError && (
          <span id={`${id}-label-error`} className="text-rose-300">{t(labelError)}</span>
        )}
      </label>
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
        {onDelete && (
          <button type="button" onClick={onDelete} className="mr-auto rounded-md px-1 py-1.5 text-rose-300 hover:text-rose-200">
            {t('boundingBoxes.delete')}
          </button>
        )}
        <button type="button" onClick={onCancel} className="rounded-md px-2 py-1.5 text-neutral-300 hover:bg-neutral-800">
          {t('common.cancel')}
        </button>
        <button type="submit" className="rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500">
          {t('boundingBoxes.save')}
        </button>
      </div>
    </form>
  );
}
