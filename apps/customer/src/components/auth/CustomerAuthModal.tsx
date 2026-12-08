import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { FiX } from 'react-icons/fi';
import type { IAuthUser } from '@thehomez/shared-types';
import type { ICustomerAuthContextContract } from './auth-ui.types.js';
import { useOptionalAuthContext } from './AuthUiContext.js';
import { CustomerAuthFlow } from './CustomerAuthFlow.js';
import './auth.css';

export interface CustomerAuthModalProps {
  /** Optional controlled open state; defaults to AuthContext.isAuthModalOpen when inside AuthProvider. */
  isOpen?: boolean;
  /** Optional controlled close handler; defaults to AuthContext.closeAuthModal when inside AuthProvider. */
  onClose?: () => void;
  onSuccess?: (user: IAuthUser | null) => void;
  auth?: ICustomerAuthContextContract | null;
  initialCountryCode?: string;
  initialPhone?: string;
}

/**
 * Accessible Customer Authentication Modal Dialog (`CustomerAuthModal`).
 *
 * Works both:
 * - Zero-prop connected inside `<AuthProvider>` (reads `isAuthModalOpen` / `closeAuthModal`)
 * - Controlled via explicit `isOpen` / `onClose` / `auth` props
 */
export const CustomerAuthModal: React.FC<CustomerAuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  auth,
  initialCountryCode,
  initialPhone,
}) => {
  const authContext = useOptionalAuthContext();
  const resolvedIsOpen = isOpen ?? authContext?.isAuthModalOpen ?? false;
  const resolvedOnClose = onClose ?? authContext?.closeAuthModal ?? (() => {});

  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = 'thz-customer-auth-modal-title';

  useEffect(() => {
    if (!resolvedIsOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        resolvedOnClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [resolvedIsOpen, resolvedOnClose]);

  if (!resolvedIsOpen) {
    return null;
  }

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      resolvedOnClose();
    }
  };

  return (
    <motion.div
      className="thz-auth-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      onClick={handleBackdropClick}
    >
      <motion.div
        className="thz-auth-modal-shell"
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <button
          type="button"
          className="thz-auth-modal-close"
          onClick={resolvedOnClose}
          aria-label="Close sign in dialog"
        >
          <FiX size={20} aria-hidden="true" />
        </button>

        <CustomerAuthFlow
          auth={auth}
          onSuccess={onSuccess}
          onClose={resolvedOnClose}
          titleId={titleId}
          initialCountryCode={initialCountryCode}
          initialPhone={initialPhone}
          showBrand
        />
      </motion.div>
    </motion.div>
  );
};
