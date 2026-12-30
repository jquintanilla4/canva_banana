import { useState } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import { writeClipboardText } from '../services/clipboardService';
import { formatDebugLogTimestamp, type PresentedDebugLogEntry } from '../utils/debugLogPresenter';

type CopyStatus = 'idle' | 'copying' | 'copied' | 'failed';

const DebugLogMediaFile = ({ file, index }: { file: PresentedDebugLogEntry['files'][number]; index: number }) => {
  const { t } = useLocale();
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const copyLink = async () => {
    setCopyStatus('copying');
    try {
      await writeClipboardText(file.url);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
      <span className="text-gray-400">{t(file.kind === 'image' ? 'debug.imageFile' : file.kind === 'audio' ? 'debug.audioFile' : 'debug.videoFile', { number: index + 1 })}</span>
      <span className="min-w-0 flex-1 basis-48 truncate text-gray-300" title={file.url}>{file.url}</span>
      <a href={file.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300 focus-visible:outline-2 focus-visible:outline-blue-400 rounded">
        {t('debug.openInBrowser')}
      </a>
      <button type="button" onClick={() => void copyLink()} disabled={copyStatus === 'copying'} className="text-gray-300 hover:text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-400 rounded">
        {t('debug.copyLink')}
      </button>
      {copyStatus === 'copied' && <span role="status" className="text-green-400">{t('debug.copied')}</span>}
      {copyStatus === 'failed' && <span role="status" className="text-red-400">{t('debug.copyLinkFailed')}</span>}
    </li>
  );
};

export const DebugLogMediaResult = ({ result }: { result: PresentedDebugLogEntry }) => {
  const { t } = useLocale();
  return (
    <article className="border-b border-gray-800 py-3 first:pt-0 last:border-b-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="break-all text-white">{result.entry.title}</span>
        <time className="text-gray-500">[{formatDebugLogTimestamp(result.entry.timestamp)}]</time>
      </div>
      {result.generationId && <p className="mt-1 break-all text-gray-400">{t('debug.generationId', { id: result.generationId })}</p>}
      <ul className="mt-1 divide-y divide-gray-900">
        {result.files.map((file, index) => <DebugLogMediaFile key={`${index}:${file.url}`} file={file} index={index} />)}
      </ul>
      <details className="mt-2 text-gray-400">
        <summary className="w-fit cursor-pointer rounded hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400">{t('debug.details')}</summary>
        <pre className="mt-2 whitespace-pre-wrap break-all border-l-2 border-gray-700 pl-2 text-gray-300">{result.json}</pre>
      </details>
    </article>
  );
};
