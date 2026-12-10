import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Headphones,
  PhoneCall,
  ShieldCheck,
  X,
} from 'lucide-react';
import { WhatsAppIcon } from './AutoLogo';

// Replace with your real 12-digit support number (including 91 country code)
const SUPPORT_PHONE = '91XXXXXXXXXX';

interface SupportCareModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrivacyPolicy: () => void;
}

export const SupportCareModal: React.FC<SupportCareModalProps> = ({
  isOpen,
  onClose,
  onOpenPrivacyPolicy,
}) => {
  if (!isOpen) return null;

  const supportWhatsAppHref = `https://wa.me/${SUPPORT_PHONE}?text=${encodeURIComponent(
    'Namaste Local Auto Ride Support Care, mujhe apni ride ya app ke baare me madad chahiye.',
  )}`;

  const safetyTips = [
    'Ride mein baithne se pehle auto/toto ka number plate aur driver ka naam app se zaroor milayein.',
    'Yatra shuru karne se pehle driver se kiraya (local ya reserve) saaf-saaf confirm kar lein.',
    'Safar ke dauran apni Active Ride screen se WhatsApp par driver ki details parivar ko share karein.',
    'Ride se pehle kisi ko bhi online advance payment ya bank OTP kabhi na bhejein.',
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Support Care and Ride Safety"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FACC15] text-[#0F172A] flex items-center justify-center shrink-0 shadow-xs">
              <Headphones className="w-5 h-5 stroke-[2.4]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white truncate">
                Support Care &amp; Safety
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Local Auto Ride Helpdesk &amp; Emergency Support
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
                  Kisi bhi aapatkalin sthiti (emergency) mein turant 112 par police sahayata ke
                  liye call karein.
                </p>
              </div>
            </div>

            <a
              href="tel:112"
              className="w-full h-12 rounded-xl bg-red-600 hover:bg-red-500 active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <PhoneCall className="w-4 h-4 stroke-[2.4]" />
              <span>112 Police Emergency Call</span>
            </a>
          </div>

          {/* WhatsApp & Call Helpdesk */}
          <div className="rounded-2xl bg-[#F4F7FB] dark:bg-[#0D1322] border border-[#E2E8F0] dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                  Local Auto Ride Helpdesk
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Driver complaint, booking madad ya feedback ke liye sampark karein
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={`tel:+${SUPPORT_PHONE}`}
                className="h-11 rounded-xl bg-white hover:bg-blue-50 dark:bg-[#111827] dark:hover:bg-blue-950/40 active:scale-[0.98] border-[1.5px] border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all whitespace-nowrap"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span>Call Helpdesk</span>
              </a>

              <a
                href={supportWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shadow-xs"
              >
                <WhatsAppIcon className="w-4 h-4 text-white shrink-0" />
                <span>WhatsApp Support</span>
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
                onClick={() => {
                  onClose();
                  onOpenPrivacyPolicy();
                }}
                className="text-xs font-bold text-blue-600 dark:text-[#FACC15] hover:underline cursor-pointer"
              >
                Privacy &amp; Safety Policy Padhein →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
