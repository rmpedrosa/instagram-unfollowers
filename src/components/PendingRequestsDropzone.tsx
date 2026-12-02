import React, { useRef, useState } from 'react';
import { Language, t } from '../utils/i18n';
import { CancelRequest } from '../model/cancel-request';
import { parsePendingRequests } from '../utils/cancel-requests';
import { FileUploadIcon } from './icons/ActionIcons';

interface PendingRequestsDropzoneProps {
  lang: Language;
  // A parsed pending_follow_requests.json hands the requests up to the app.
  onLoadRequests?: (requests: readonly CancelRequest[]) => void;
}

// Pending Requests feature (upstream #302): drop or pick the pending_follow_requests.json from the
// Instagram export. Same parsing and checks as upstream; errors show in the card instead of alert().
export const PendingRequestsDropzone = ({ lang, onLoadRequests }: PendingRequestsDropzoneProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const processFile = (file: File) => {
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const requests = parsePendingRequests(ev.target?.result as string);
        if (requests.length === 0) {
          setError(t(lang, 'noPendingRequestsFound'));
          return;
        }
        setError(null);
        onLoadRequests?.(requests);
      } catch (err) {
        setError(t(lang, 'couldNotReadFile', err instanceof Error ? err.message : t(lang, 'unknownError')));
      }
    };
    reader.onerror = () => setError(t(lang, 'failedToReadFile'));
    reader.readAsText(file);
  };

  const isJsonFile = (file: File) =>
    file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = ''; // reset so re-picking the same file re-triggers onChange
    if (file) {
      if (!isJsonFile(file)) {
        setError(t(lang, 'selectJsonFile'));
        return;
      }
      processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      if (!isJsonFile(file)) {
        setError(t(lang, 'dropJsonFile'));
        return;
      }
      processFile(file);
    }
  };

  return (
    <div
      className={dragging ? 'cache-card drop-card is-dragging' : 'cache-card drop-card'}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragEnter={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={e => { e.preventDefault(); setDragging(false); }}
      onDrop={handleDrop}
    >
      <div className='cache-info'>
        <strong>{t(lang, 'crDropTitle')}</strong>
        <span>{t(lang, 'crDropHint')}</span>
        {error && <span className='inline-msg is-error' role='alert'>{error}</span>}
      </div>
      <button type='button' className='ws-btn' onClick={() => fileInputRef.current?.click()}>
        <FileUploadIcon />
        {t(lang, 'crChooseFile')}
      </button>
      <input
        ref={fileInputRef}
        type='file'
        accept='application/json,.json'
        hidden
        onChange={handleInput}
      />
    </div>
  );
};
