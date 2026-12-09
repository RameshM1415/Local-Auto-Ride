import React from 'react';
import { PhoneCall, ShieldCheck, X } from 'lucide-react';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300/70 dark:border-emerald-500/30 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Privacy Policy &amp; Safety Guidelines
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Local Auto Ride · Effective December 2026
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy policy"
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1.5">
              1. About Local Auto Ride
            </h3>
            <p>
              Local Auto Ride is a community transport directory Progressive Web App (PWA) designed
              for Indian towns and villages. It helps local passengers discover nearby E-Rickshaw
              (Toto) and Auto Rickshaw drivers and connect with them directly via phone call or
              WhatsApp without middlemen or commission fees.
            </p>
          </section>

          <section>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1.5">
              2. Information We Collect &amp; How It Is Used
            </h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-700 dark:text-slate-300">
              <li>
                <strong className="text-slate-900 dark:text-white">For Passengers:</strong> No login,
                account registration, contact list access, or background GPS location tracking is
                required to browse drivers or make calls.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">For Drivers:</strong> Drivers who
                voluntarily submit the "+ Apna Auto / Toto Jodein" form provide their Name, Mobile
                Number, Vehicle Type, Vehicle Registration Number, Stand/Route Area, and a Vehicle
                Photo. These details are reviewed by an administrator before being displayed
                publicly so passengers can contact them for rides.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">Offline Caching:</strong> Basic
                app assets are cached locally on your device via standard PWA service worker storage
                to load quickly on slow mobile networks.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1.5">
              3. Direct Driver-Passenger Calling &amp; WhatsApp
            </h3>
            <p>
              Tapping <strong className="text-slate-900 dark:text-white">"Call Now"</strong> opens
              your phone&apos;s native dialer (
              <code className="text-xs text-amber-700 dark:text-[#FACC15]">tel:</code>), and tapping{' '}
              <strong className="text-slate-900 dark:text-white">"WhatsApp"</strong> opens WhatsApp
              directly with a pre-filled ride inquiry message. Local Auto Ride does not intercept,
              record, or store your phone calls, WhatsApp chats, or fare payments. Standard carrier
              call/data rates apply, and fare terms are agreed directly between the passenger and
              driver.
            </p>
          </section>

          <section className="rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-4">
            <h3 className="text-sm font-bold text-amber-700 dark:text-[#FACC15] mb-2">
              4. Passenger &amp; Driver Safety Guidelines (Suraksha Niyam)
            </h3>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <li>
                Gaadi me baithne se pehle app par dikhe{' '}
                <strong className="text-slate-900 dark:text-white">Vehicle Number Plate</strong> aur
                driver ka naam zaroor milayein.
              </li>
              <li>
                Yatra shuru karne se pehle kiraya (fare) aur destination saaf tay kar lein.
              </li>
              <li>
                Raat ke samay ya akele safar karte waqt gaadi ka number apne parivaar ke kisi
                sadasya ke saath share karein.
              </li>
              <li>
                Kisi bhi emergency me turant national helpline{' '}
                <a
                  href="tel:112"
                  className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 underline"
                >
                  <PhoneCall className="w-3.5 h-3.5" /> 112
                </a>{' '}
                par call karein.
              </li>
            </ul>
          </section>

          <section>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1.5">
              5. Data Removal &amp; Listing Updates
            </h3>
            <p>
              Drivers may request immediate removal or editing of their mobile number, vehicle
              details, or vehicle photo at any time by contacting the local stand administrator. We
              do not sell, rent, or share driver or passenger data with third-party advertisers.
            </p>
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-bold text-sm transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
