import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const InstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isDismissed, install, dismissBanner } =
    usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  useBackHandler(
    'pwa-install-guide',
    !isInstalled && !isDismissed && showGuideModal,
    () => setShowGuideModal(false),
  );

  if (isInstalled || isDismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <div className="bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800/90 transition-colors">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-300/70 dark:border-[#FACC15]/30 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                Phone Mein App Install Karein (Free)
              </p>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 truncate">
                1 tap me Home Screen par save karein — bina browser ke turant khulega
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.98] text-[#090D16] text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Install App
            </button>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Close install banner"
              className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {isIOS ? 'iPhone par App Install Karein' : 'Phone par App Install Karein'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close guide"
                className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#FACC15] text-[#090D16] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Safari browser ke neeche <strong className="text-slate-900 dark:text-white inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline" /></strong> button par tap karein.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#FACC15] text-[#090D16] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Neeche scroll karke <strong className="text-slate-900 dark:text-white">"Add to Home Screen"</strong> par tap karein aur <strong className="text-slate-900 dark:text-white">Add</strong> dabayein.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#FACC15] text-[#090D16] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Chrome browser ke upar right corner me <strong className="text-slate-900 dark:text-white">3 dots (⋮)</strong> menu par tap karein.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-[#FACC15] text-[#090D16] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    <strong className="text-slate-900 dark:text-white">"Install app"</strong> ya <strong className="text-slate-900 dark:text-white">"Add to Home screen"</strong> chunein.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-6 w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-bold text-sm transition-colors cursor-pointer"
            >
              Samajh Gaya
            </button>
          </div>
        </div>
      )}
    </>
  );
};
