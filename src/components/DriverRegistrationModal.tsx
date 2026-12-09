import React, { useState } from 'react';
import { Camera, CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import {
  createDriver,
  formatVehicleNumber,
  sanitizeMobileNumber,
  uploadVehiclePhoto,
} from '../services/driverService';
import type { Driver, VehicleType } from '../types/driver';

interface DriverRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted: (driver: Driver) => void;
}

const SEATING_PRESETS: Record<VehicleType, string[]> = {
  'E-Rickshaw (Toto)': [
    '4 Seater • Reserve & Local',
    '4 Seater • Shared & Full Booking',
    '4 Seater • Daily Local Route',
  ],
  'Auto Rickshaw': [
    '3 Seater • Reserve & Local',
    '3 Seater • Local & Outstation Reserve',
    '3 Seater • 24x7 Hospital & Station',
  ],
};

export const DriverRegistrationModal: React.FC<DriverRegistrationModalProps> = ({
  isOpen,
  onClose,
  onSubmitted,
}) => {
  const [driverName, setDriverName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('E-Rickshaw (Toto)');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [standArea, setStandArea] = useState('');
  const [seatingInfo, setSeatingInfo] = useState('4 Seater • Reserve & Local');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  if (!isOpen) return null;

  const resetForm = () => {
    setDriverName('');
    setMobileNumber('');
    setVehicleType('E-Rickshaw (Toto)');
    setVehicleNumber('');
    setStandArea('');
    setSeatingInfo('4 Seater • Reserve & Local');
    setPhotoFile(null);
    setPhotoPreview('');
    setErrorMsg('');
    setSubmittedSuccess(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleVehicleTypeChange = (type: VehicleType) => {
    setVehicleType(type);
    setSeatingInfo(SEATING_PRESETS[type][0]);
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Kripya sirf photo file (JPG/PNG) chunein.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Photo 10MB se chhoti honi chahiye.');
      return;
    }
    setErrorMsg('');
    setPhotoFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPhotoPreview(objectUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanMobile = sanitizeMobileNumber(mobileNumber);
    if (driverName.trim().length < 2) {
      setErrorMsg('Kripya Driver ka sahi naam likhein.');
      return;
    }
    if (cleanMobile.length !== 10) {
      setErrorMsg('Kripya 10 digit ka sahi mobile number daalein.');
      return;
    }
    if (vehicleNumber.trim().length < 5) {
      setErrorMsg('Kripya gaadi ka sahi number daalein (jaise UP 55 AT 4521).');
      return;
    }
    if (standArea.trim().length < 3) {
      setErrorMsg('Kripya apna Stand, Area ya Route ka naam likhein.');
      return;
    }

    setIsSubmitting(true);
    try {
      let uploadedPhotoUrl = '';
      if (photoFile) {
        uploadedPhotoUrl = await uploadVehiclePhoto(photoFile);
      }

      const created = await createDriver(
        {
          driver_name: driverName.trim(),
          mobile_number: cleanMobile,
          vehicle_type: vehicleType,
          vehicle_number: formatVehicleNumber(vehicleNumber),
          stand_area: standArea.trim(),
          seating_info: seatingInfo.trim(),
          photo_url: uploadedPhotoUrl,
          is_available: true,
        },
        { isApproved: false },
      );

      onSubmitted(created);
      setSubmittedSuccess(true);
    } catch {
      setErrorMsg('Request bhejne me dikkat aayi. Kripya dubara koshish karein.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              + Apna Auto / Toto Jodein
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Free me apna Auto ya E-Rickshaw list karein aur direct sawari payein
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close registration modal"
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedSuccess ? (
          <div className="p-6 text-center">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300/70 dark:border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h3 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
              Registration Safal Raha!
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              Aapki request bhej di gayi hai! Admin verify karne ke baad aapka Auto/Toto app par live dikhne lagega.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="mt-6 w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-bold text-sm transition-colors cursor-pointer"
            >
              Thik Hai, Wapas Jaayein
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-sm text-red-700 dark:text-red-200"
              >
                {errorMsg}
              </div>
            )}

            {/* Vehicle Type Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Gaadi ka Prakar (Vehicle Type) *
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {(['E-Rickshaw (Toto)', 'Auto Rickshaw'] as VehicleType[]).map((type) => {
                  const active = vehicleType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => handleVehicleTypeChange(type)}
                      className={`h-12 rounded-xl text-sm font-bold border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#FACC15] text-[#090D16] border-[#FACC15]'
                          : 'bg-slate-50 dark:bg-[#090D16] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Driver Name */}
            <div>
              <label htmlFor="reg-driver-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Driver ka Naam (Driver Name) *
              </label>
              <input
                id="reg-driver-name"
                type="text"
                required
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Jaise: Ramesh Yadav"
                className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
              />
            </div>

            {/* Mobile Number & Vehicle Number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-mobile" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Mobile Number (10 Digit) *
                </label>
                <div className="flex items-center h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 focus-within:border-amber-500 dark:focus-within:border-[#FACC15] overflow-hidden">
                  <span className="px-3 text-sm font-semibold text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 select-none">
                    +91
                  </span>
                  <input
                    id="reg-mobile"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(sanitizeMobileNumber(e.target.value))}
                    placeholder="9839XXXXXX"
                    className="w-full h-full bg-transparent px-3 text-sm font-plate text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-vehicle-no" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Gaadi Number (Vehicle Plate) *
                </label>
                <input
                  id="reg-vehicle-no"
                  type="text"
                  required
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                  placeholder="UP 55 AT 4521"
                  className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm font-plate uppercase text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                />
              </div>
            </div>

            {/* Stand / Route Area */}
            <div>
              <label htmlFor="reg-stand" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Stand / Gaon / Route Area *
              </label>
              <input
                id="reg-stand"
                type="text"
                required
                value={standArea}
                onChange={(e) => setStandArea(e.target.value)}
                placeholder="Jaise: Railway Station Stand · Main Bazaar & Bus Stand"
                className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
              />
            </div>

            {/* Seating & Booking Info */}
            <div>
              <label htmlFor="reg-seating" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Seating aur Booking Jankari
              </label>
              <input
                id="reg-seating"
                type="text"
                value={seatingInfo}
                onChange={(e) => setSeatingInfo(e.target.value)}
                placeholder="4 Seater • Reserve & Local"
                className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SEATING_PRESETS[vehicleType].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSeatingInfo(preset)}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer ${
                      seatingInfo === preset
                        ? 'bg-amber-100 dark:bg-[#FACC15]/20 text-amber-800 dark:text-[#FACC15] border border-amber-300 dark:border-[#FACC15]/40 font-semibold'
                        : 'bg-slate-50 dark:bg-[#090D16] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Vehicle Photo Upload */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Auto / Toto ki Photo (Camera ya Gallery se)
              </label>
              <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] hover:border-amber-500 dark:hover:border-[#FACC15]/60 p-4 cursor-pointer transition-colors">
                {photoPreview ? (
                  <div className="w-full space-y-2.5">
                    <img
                      src={photoPreview}
                      alt="Vehicle preview"
                      className="w-full h-44 object-cover rounded-xl"
                    />
                    <div className="flex items-center justify-center gap-2 text-xs font-semibold text-amber-700 dark:text-[#FACC15]">
                      <Camera className="w-4 h-4" />
                      <span>Photo Badlein (Change Photo)</span>
                    </div>
                  </div>
                ) : (
                  <div className="py-3 flex flex-col items-center text-center">
                    <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] flex items-center justify-center mb-2">
                      <Upload className="w-5 h-5" />
                    </div>
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      Photo Chunein ya Camera Kholen
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Saaf photo upload karne se sawari jaldi bharosa karti hai
                    </span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Submit CTA */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Bheja Ja Raha Hai...</span>
                  </>
                ) : (
                  <span>Request Submit Karein</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
