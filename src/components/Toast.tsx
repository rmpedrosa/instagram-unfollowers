import React from 'react';

interface ToastProps {
    show?: boolean;
    message: string;
    closeLabel: string;
    onClose?: () => void;
}

// Progress and result messages. They are informative, so screen readers announce them
// politely instead of interrupting; errors that need action are shown inline where they happen.
export const Toast = ({ show = false, message, closeLabel, onClose }: ToastProps) => (
    <div className={`toast ${show ? 'show' : ''}`} role='status' aria-live='polite'>
        <p className='toast__message'>{message}</p>
        <button type='button' className='toast__close-button' onClick={onClose} aria-label={closeLabel} title={closeLabel}>
            <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M6 6l12 12M18 6L6 18' /></svg>
        </button>
    </div>
);
