import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Headphones,
  Loader2,
  Mail,
  MessageSquareWarning,
  PhoneCall,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  buildSupportMailtoHref,
  DEFAULT_APP_SETTINGS,
  logAdminActivity,
  type AppSettings,
} from '../services/adminControlService';
import { submitUserComplaint } from '../services/complaintService';
import { sanitizeMobileNumber } from '../services/driverService';

type SupportView = 'main' | 'complaint';

interface SupportCareModalProps {
  isOpen: boolean;
  appSettings?: AppSettings;
  onClose: () => void;
  onOpenPrivacyPolicy: () => void;
}

export const SupportCareModal: React.FC<SupportCareModalProps> = ({
  isOpen,
  appSettings,
  onClose,
  onOpenPrivacyPolicy,
}) => {
  const [view, setView] = useState<SupportView>('main');
  const [fullName, setFullName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [complaintMessage, setComplaintMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const returnTimerRef = useRef<number | null>(null);

  const clearReturnTimer = () => {
    if (returnTimerRef.current !== null) {
      window.clearTimeout(returnTimerRef.current);
      returnTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      clearReturnTimer();
      setView('main');
      setFormError('');
      setFormSuccess('');
    }
    return () => {
      clearReturnTimer();
    };
  }, [isOpen]);

  useBackHandler('support-complaint-screen', isOpen && view === 'complaint', () => {
    clearReturnTimer();
    setFormError('');
    setView('main');
  });

  if (!isOpen) return null;

  const supportEmail = appSettings?.support_email || DEFAULT_APP_SETTINGS.support_email;
  const supportEmailMailto = buildSupportMailtoHref(
    supportEmail,
    'Local Auto Ride Support Query',
  );
  const emergencyNumber = appSettings?.emergency_number || DEFAULT_APP_SETTINGS.emergency_number;
  const helpdeskNote = appSettings?.helpdesk_note || DEFAULT_APP_SETTINGS.helpdesk_note;

  const safetyTips = [
    'Ride mein baithne se pehle auto/toto ka number plate aur driver ka naam app se zaroor milayein.',
    'Yatra shuru karne se pehle driver se kiraya (local ya reserve) saaf-saaf confirm kar lein.',
    'Safar ke dauran apni Active Ride screen se WhatsApp par driver ki details parivar ko share karein.',
    'Ride se pehle kisi ko bhi online advance payment ya bank OTP kabhi na bhejein.',
  ];

  const handleOpenComplaintScreen = () => {
    clearReturnTimer();
    setFormError('');
    setFormSuccess('');
    setView('complaint');
  };

  const handleBackToSupport = () => {
    clearReturnTimer();
    setFormError('');
    setView('main');
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const cleanName = fullName.trim();
    const cleanPhone = sanitizeMobileNumber(contactNumber);
    const cleanMessage = complaintMessage.trim();

    if (!cleanName) {
      setFormError('Please enter your Full Name before submitting your complaint.');
      return;
    }
    if (!cleanPhone) {
      setFormError('Please enter your 10-digit Contact Number.');
      return;
    }
    if (cleanPhone.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      setFormError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!cleanMessage) {
      setFormError('Please write your complaint or issue before submitting.');
      return;
    }

    setIsSubmitting(true);
    try {
      await submitUserComplaint({
        user_name: cleanName,
        contact_number: cleanPhone,
        complaint_message: cleanMessage,
      });
      void logAdminActivity({
        action_type: 'complaint_submitted',
        actor: `User: ${cleanName}`,
        title: `New Complaint Submitted by ${cleanName}`,
        details: `Phone: +91 ${cleanPhone} · "${cleanMessage.slice(0, 120)}"`,
      });
      setFullName('');
      setContactNumber('');
      setComplaintMessage('');
      setFormSuccess('Aapki complaint darj ho gayi hai. Hamari team jald sampark karegi.');
      clearReturnTimer();
      returnTimerRef.current = window.setTimeout(() => {
        setView('main');
      }, 1500);
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? err.message
          : 'Complaint submit karne mein samasya aayi. Kripya dubara koshish karein.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isComplaintView = view === 'complaint';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isComplaintView ? 'Complaint Box and Raise an Issue' : 'Support Care and Ride Safety'}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isComplaintView ? (
              <button
                type="button"
                onClick={handleBackToSupport}
                aria-label="Back to Support Care"
                className="w-9 h-9 rounded-xl bg-[#F4F7FB] hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#0F172A] dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4.5 h-4.5 stroke-[2.4]" />
              </button>
            ) : (
              <div className="w-10 h-10 rounded-2xl bg-[#FACC15] text-[#0F172A] flex items-center justify-center shrink-0 shadow-xs">
                <Headphones className="w-5 h-5 stroke-[2.4]" />
              </div>
            )}

            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white truncate">
                {isComplaintView ? 'Complaint Box / Raise an Issue' : 'Support Care & Safety'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isComplaintView
                  ? 'Share your ride or app issue with our team'
                  : 'Local Auto Ride Helpdesk & Emergency Support'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Support Care modal"
            className="w-9 h-9 rounded-full bg-[#F4F7FB] hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!isComplaintView ? (
            <>
              {/* Confirmation Banner after returning from Complaint Box */}
              {formSuccess && (
                <div
                  role="status"
                  className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{formSuccess}</span>
                </div>
              )}

              {/* 112 Police Emergency Call Card */}
              <div className="rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <AlertTriangle className="w-5 h-5 stroke-[2.3]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-red-900 dark:text-red-200">
                      Emergency Police Help (24×7)
                    </h3>
                    <p className="mt-0.5 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                      In any emergency, call {emergencyNumber} immediately for 24×7 police
                      assistance.
                    </p>
                  </div>
                </div>

                <a
                  href={`tel:${emergencyNumber}`}
                  className="w-full h-12 rounded-xl bg-red-600 hover:bg-red-500 active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <PhoneCall className="w-4 h-4 stroke-[2.4]" />
                  <span>{emergencyNumber} Police Emergency Call</span>
                </a>
              </div>

              {/* Local Auto Ride Helpdesk Card (2 Equal Side-by-Side Buttons) */}
              <div className="rounded-2xl bg-[#F4F7FB] dark:bg-[#0D1322] border border-[#E2E8F0] dark:border-slate-800 p-4 space-y-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                    Local Auto Ride Helpdesk
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{helpdeskNote}</p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleOpenComplaintScreen}
                    className="h-11 rounded-xl bg-white hover:bg-amber-50 dark:bg-[#111827] dark:hover:bg-[#FACC15]/10 active:scale-[0.98] border-[1.5px] border-amber-500 dark:border-[#FACC15] text-amber-800 dark:text-[#FACC15] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer shadow-2xs"
                  >
                    <MessageSquareWarning className="w-4 h-4 shrink-0" />
                    <span>Complaint</span>
                  </button>

                  <a
                    href={supportEmailMailto}
                    className="h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shadow-xs"
                  >
                    <Mail className="w-4 h-4 shrink-0" />
                    <span>Contact Mail</span>
                  </a>
                </div>
              </div>

              {/* Ride Safety Tips */}
              <div className="rounded-2xl bg-white dark:bg-[#0D1322] border border-[#E2E8F0] dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4.5 h-4.5 text-[#16A34A] dark:text-emerald-400 shrink-0" />
                  <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                    Ride Safety Tips
                  </h3>
                </div>

                <ul className="space-y-2.5">
                  {safetyTips.map((tip, index) => (
                    <li
                      key={index}
                      className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={onOpenPrivacyPolicy}
                    className="text-xs font-bold text-blue-600 dark:text-[#FACC15] hover:underline cursor-pointer"
                  >
                    View Privacy &amp; Safety Policy →
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Dedicated Complaint Box / Raise an Issue Screen */
            <form
              noValidate
              onSubmit={(e) => {
                void handleSubmitComplaint(e);
              }}
              className="space-y-4"
            >
              <div className="rounded-2xl bg-amber-50 dark:bg-[#FACC15]/10 border border-amber-200 dark:border-[#FACC15]/30 p-3.5 flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#0F172A] flex items-center justify-center shrink-0">
                  <MessageSquareWarning className="w-4.5 h-4.5 stroke-[2.3]" />
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Submit your complaint directly to the Local Auto Ride support team. We will review
                  and contact you shortly.
                </p>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {formSuccess && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-3.5 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{formSuccess}</span>
                </div>
              )}

              {/* Full Name */}
              <div>
                <label
                  htmlFor="complaint-full-name"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Full Name <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="complaint-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="Enter your full name"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 pl-10 pr-3.5 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>
              </div>

              {/* Contact Number */}
              <div>
                <label
                  htmlFor="complaint-contact-number"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Contact Number <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 dark:text-slate-400 select-none">
                    +91
                  </span>
                  <input
                    id="complaint-contact-number"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={contactNumber}
                    onChange={(e) => {
                      setContactNumber(sanitizeMobileNumber(e.target.value));
                      if (formError) setFormError('');
                    }}
                    placeholder="10-digit mobile number"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 pl-11 pr-3.5 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>
              </div>

              {/* Your Complaint / Message */}
              <div>
                <label
                  htmlFor="complaint-message"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Your Complaint / Message <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="complaint-message"
                  rows={4}
                  required
                  value={complaintMessage}
                  onChange={(e) => {
                    setComplaintMessage(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="Write your complaint, driver details, or issue here..."
                  className="w-full rounded-xl bg-[#F4F7FB] dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800 px-3.5 py-3 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15] resize-none"
                />
              </div>

              <div className="pt-1 space-y-2.5">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-12 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Submit Complaint</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleBackToSupport}
                  className="w-full h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Support Care</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
