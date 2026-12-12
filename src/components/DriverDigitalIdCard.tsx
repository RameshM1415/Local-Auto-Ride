import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  CarFront,
  Check,
  Copy,
  Download,
  MapPin,
  Phone,
  QrCode,
  ShieldCheck,
  User,
  X,
  Zap,
} from 'lucide-react';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { useBackHandler } from '../hooks/useBackHandler';
import { fetchApplicationStatusByPhone } from '../services/driverApplicationService';
import { sanitizeMobileNumber } from '../services/driverService';
import type { Driver } from '../types/driver';
import { AutoLogo } from './AutoLogo';

interface DriverDigitalIdCardProps {
  driver: Driver;
}

export function getPermanentDriverId(mobileNumber: string): string {
  const cleanPhone = sanitizeMobileNumber(mobileNumber);
  const suffix = (cleanPhone.slice(-5) || '00000').padStart(5, '0');
  return `LAR-${suffix}`;
}

export function buildDriverVerificationUrl(
  driver: Pick<Driver, 'id' | 'mobile_number'>,
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://localautoride.in';
  const cleanPhone = sanitizeMobileNumber(driver.mobile_number);
  const identifier = driver.id || cleanPhone || driver.mobile_number;
  return `${origin}/?verify_driver=${encodeURIComponent(identifier)}`;
}

function getDriverInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadImageForCanvas(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  lines.push(current);

  if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }
  return lines;
}

export const DriverDigitalIdCard: React.FC<DriverDigitalIdCardProps> = ({ driver }) => {
  const directSelfPhoto = driver.self_photo || driver.self_photo_url || '';
  const [resolvedSelfPhoto, setResolvedSelfPhoto] = useState<string>(directSelfPhoto);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  const exportQrContainerRef = useRef<HTMLDivElement | null>(null);

  useBackHandler('driver-qr-modal', isQrModalOpen, () => setIsQrModalOpen(false));

  // Lookup approved/submitted driver_applications record so self_photo_url renders automatically
  useEffect(() => {
    let isCancelled = false;
    setPhotoFailed(false);

    if (directSelfPhoto) {
      setResolvedSelfPhoto(directSelfPhoto);
      return;
    }

    setResolvedSelfPhoto('');

    const loadSelfPhoto = async () => {
      try {
        const appRecord = await fetchApplicationStatusByPhone(driver.mobile_number);
        if (!isCancelled && appRecord?.self_photo_url) {
          setResolvedSelfPhoto(appRecord.self_photo_url);
        }
      } catch {
        // Graceful fallback to avatar badge
      }
    };

    void loadSelfPhoto();
    return () => {
      isCancelled = true;
    };
  }, [driver.id, driver.mobile_number, directSelfPhoto]);

  const cleanPhone = useMemo(
    () => sanitizeMobileNumber(driver.mobile_number),
    [driver.mobile_number],
  );
  const permanentDriverId = useMemo(
    () => getPermanentDriverId(driver.mobile_number),
    [driver.mobile_number],
  );
  const verificationUrl = useMemo(() => buildDriverVerificationUrl(driver), [driver]);
  const initials = useMemo(() => getDriverInitials(driver.driver_name), [driver.driver_name]);
  const isERickshaw = driver.vehicle_type === 'E-Rickshaw (Toto)';
  const showPortraitImage = Boolean(resolvedSelfPhoto) && !photoFailed;

  const handleCopyVerifyLink = async () => {
    try {
      await navigator.clipboard.writeText(verificationUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored in restricted clipboard environments
    }
  };

  const handleDownloadIdCard = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setDownloadSuccess(false);

    try {
      const width = 1200;
      const height = 740;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Outer rounded card clip
      drawRoundedRect(ctx, 16, 16, width - 32, height - 32, 36);
      ctx.save();
      ctx.clip();

      // Dark Navy Card Background
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#0F172A');
      bgGrad.addColorStop(0.55, '#162756');
      bgGrad.addColorStop(1, '#0B132B');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle ambient radial glows
      const greenGlow = ctx.createRadialGradient(width - 120, height - 100, 20, width - 120, height - 100, 320);
      greenGlow.addColorStop(0, 'rgba(22, 163, 74, 0.25)');
      greenGlow.addColorStop(1, 'rgba(22, 163, 74, 0)');
      ctx.fillStyle = greenGlow;
      ctx.fillRect(0, 0, width, height);

      // TOP YELLOW HEADER STRIP
      const headerGrad = ctx.createLinearGradient(0, 16, width, 136);
      headerGrad.addColorStop(0, '#FFD000');
      headerGrad.addColorStop(0.6, '#FACC15');
      headerGrad.addColorStop(1, '#F59E0B');
      ctx.fillStyle = headerGrad;
      ctx.fillRect(16, 16, width - 32, 118);

      // Brand Emblem Circle
      drawRoundedRect(ctx, 52, 40, 70, 70, 18);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.fillStyle = '#FFD000';
      ctx.font = '900 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LAR', 87, 77);

      // Header Title
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('LOCAL AUTO RIDE', 142, 74);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('VERIFIED DRIVER ID CARD', 142, 104);

      // Official Partner Pill on Header Right
      drawRoundedRect(ctx, width - 320, 48, 268, 54, 27);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.fillStyle = '#FFD000';
      ctx.font = '800 19px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓ OFFICIAL PARTNER', width - 186, 76);

      // LEFT PORTRAIT FRAME
      const px = 56;
      const py = 186;
      const pw = 236;
      const ph = 286;

      drawRoundedRect(ctx, px, py, pw, ph, 24);
      ctx.save();
      ctx.clip();

      const portraitImg = showPortraitImage ? await loadImageForCanvas(resolvedSelfPhoto) : null;
      if (portraitImg) {
        const scale = Math.max(pw / portraitImg.width, ph / portraitImg.height);
        const sw = portraitImg.width * scale;
        const sh = portraitImg.height * scale;
        const dx = px + (pw - sw) / 2;
        const dy = py;
        ctx.drawImage(portraitImg, dx, dy, sw, sh);
      } else {
        const avatarGrad = ctx.createLinearGradient(px, py, px, py + ph);
        avatarGrad.addColorStop(0, '#1E3A8A');
        avatarGrad.addColorStop(1, '#090D16');
        ctx.fillStyle = avatarGrad;
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = '#FFD000';
        ctx.font = '900 72px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials, px + pw / 2, py + ph / 2);
      }
      ctx.restore();

      // Portrait Yellow Border
      drawRoundedRect(ctx, px, py, pw, ph, 24);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#FFD000';
      ctx.stroke();

      // Overlapping Green VERIFIED Stamp
      drawRoundedRect(ctx, px + 36, py + ph - 22, pw - 72, 44, 22);
      ctx.fillStyle = '#16A34A';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#BBF7D0';
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓ VERIFIED', px + pw / 2, py + ph + 1);

      // MIDDLE DRIVER DETAILS
      const mx = 332;
      const maxDetailsWidth = 520;

      // Permanent Driver ID Pill
      drawRoundedRect(ctx, mx, 188, 250, 48, 24);
      ctx.fillStyle = 'rgba(7, 11, 23, 0.88)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255, 208, 0, 0.8)';
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
      ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('ID:', mx + 22, 213);
      ctx.fillStyle = '#FFD000';
      ctx.font = '900 24px "JetBrains Mono", monospace';
      ctx.fillText(permanentDriverId, mx + 62, 213);

      // Driver Name
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 44px "Plus Jakarta Sans", system-ui, sans-serif';
      const nameLines = wrapCanvasText(ctx, driver.driver_name, maxDetailsWidth, 2);
      nameLines.forEach((line, idx) => {
        ctx.fillText(line, mx, 294 + idx * 50);
      });

      const afterNameY = 294 + (nameLines.length - 1) * 50 + 18;
      // Accent bar
      const barGrad = ctx.createLinearGradient(mx, afterNameY, mx + 140, afterNameY);
      barGrad.addColorStop(0, '#FFD000');
      barGrad.addColorStop(0.6, '#34D399');
      barGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = barGrad;
      ctx.fillRect(mx, afterNameY, 140, 4);

      // Phone Number
      ctx.fillStyle = '#FEF3C7';
      ctx.font = '800 28px "JetBrains Mono", monospace';
      ctx.fillText(`+91 ${cleanPhone || driver.mobile_number}`, mx, afterNameY + 52);

      // Stand Area
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
      const standLines = wrapCanvasText(ctx, `Stand: ${driver.stand_area}`, maxDetailsWidth, 2);
      standLines.forEach((line, idx) => {
        ctx.fillText(line, mx, afterNameY + 98 + idx * 34);
      });

      // RIGHT SIDE: HIGH-CONTRAST OFFICIAL QR CODE BOX
      const qrBoxSize = 248;
      const qrX = width - 56 - qrBoxSize;
      const qrY = 190;

      drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#FFD000';
      ctx.stroke();

      const sourceQrCanvas = exportQrContainerRef.current?.querySelector('canvas');
      if (sourceQrCanvas) {
        ctx.drawImage(sourceQrCanvas, qrX + 16, qrY + 16, qrBoxSize - 32, qrBoxSize - 32);
      }

      // SCAN TO VERIFY Label under QR
      ctx.fillStyle = '#FFD000';
      ctx.font = '900 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('SCAN TO VERIFY', qrX + qrBoxSize / 2, qrY + qrBoxSize + 14);

      // BOTTOM VEHICLE STRIP
      const stripY = height - 134;
      ctx.fillStyle = 'rgba(7, 12, 27, 0.9)';
      ctx.fillRect(16, stripY, width - 32, 118);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(16, stripY, width - 32, 2);

      // Commercial IND Yellow Number Plate
      const plateX = 56;
      const plateY = stripY + 26;
      const plateW = 360;
      const plateH = 66;
      drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 14);
      ctx.fillStyle = '#FFD000';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      // Blue IND Band
      ctx.save();
      drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 14);
      ctx.clip();
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(plateX, plateY, 54, plateH);
      ctx.restore();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 16px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('IND', plateX + 27, plateY + plateH / 2);

      ctx.fillStyle = '#0F172A';
      ctx.font = '900 32px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(driver.vehicle_number, plateX + 54 + (plateW - 54) / 2, plateY + plateH / 2 + 1);

      // Vehicle Type Badge on Bottom Right
      const badgeW = 310;
      const badgeH = 62;
      const badgeX = width - 56 - badgeW;
      const badgeY = stripY + 28;
      drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 16);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.stroke();
      ctx.fillStyle = '#A7F3D0';
      ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(driver.vehicle_type, badgeX + badgeW / 2, badgeY + badgeH / 2);

      ctx.restore();

      // Outer Golden Border
      drawRoundedRect(ctx, 16, 16, width - 32, height - 32, 36);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255, 208, 0, 0.72)';
      ctx.stroke();

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `LocalAutoRide-ID-${permanentDriverId}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setDownloadSuccess(true);
      window.setTimeout(() => setDownloadSuccess(false), 2600);
    } catch {
      // Fallback: ignore canvas export error
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Off-screen high-res QR canvas used when exporting the printable PNG ID Card */}
      <div ref={exportQrContainerRef} className="hidden" aria-hidden="true">
        <QRCodeCanvas
          value={verificationUrl}
          size={260}
          bgColor="#FFFFFF"
          fgColor="#0F172A"
          level="H"
          marginSize={1}
        />
      </div>

      <section aria-label="Verified Digital Driver ID Card" className="relative group">
        {/* 3D Layered Ambient Drop Depth */}
        <div
          aria-hidden="true"
          className="absolute -inset-0.5 rounded-[18px] bg-gradient-to-br from-[#FFD000] via-[#16A34A]/70 to-[#1D4ED8] opacity-70 blur-[3px]"
        />

        {/* Main 3D Glossy Smart ID Card Shell */}
        <div className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#162756] to-[#0B132B] text-white shadow-2xl border border-[#FFD000]/55 border-b-4 border-b-[#070B17] ring-1 ring-inset ring-white/15">
          {/* Glossy 3D Diagonal Specular Light Sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-16 w-[140%] h-44 -rotate-12 bg-gradient-to-b from-white/18 via-white/6 to-transparent"
          />
          {/* Subtle Corner Radial Colour Accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -right-12 w-56 h-56 rounded-full bg-[#16A34A]/20 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-14 -left-12 w-44 h-44 rounded-full bg-[#FFD000]/12 blur-2xl"
          />

          {/* TOP HEADER STRIP: Vibrant Yellow Brand Banner + Official Partner Badge */}
          <div className="relative bg-gradient-to-r from-[#FFD000] via-[#FACC15] to-[#F59E0B] px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2 border-b-2 border-[#0F172A]/20 shadow-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#0F172A] p-0.5 shadow-md ring-1 ring-black/20 overflow-hidden shrink-0">
                <AutoLogo className="w-full h-full" />
              </div>
              <div className="min-w-0">
                <p className="text-[12px] sm:text-[13px] font-black tracking-wide text-[#0F172A] leading-none truncate">
                  LOCAL AUTO RIDE
                </p>
                <p className="text-[9.5px] sm:text-[10px] font-extrabold tracking-[0.12em] text-[#0F172A]/80 leading-tight mt-0.5 truncate">
                  VERIFIED DRIVER ID CARD
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1 rounded-full bg-[#0F172A] text-[#FFD000] border border-[#0F172A]/40 shadow-sm px-2.5 py-1 text-[9.5px] sm:text-[10px] font-extrabold tracking-wider whitespace-nowrap shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-[#FFD000] shrink-0" />
              <span>OFFICIAL PARTNER</span>
            </span>
          </div>

          {/* MIDDLE BODY: Left Portrait | Center Driver Details | Right Official Verification QR Code */}
          <div className="relative px-3 sm:px-4 pt-3.5 pb-3.5 flex items-start gap-2.5 sm:gap-3.5">
            {/* LEFT SIDE: Framed Driver Portrait + Holographic Verified Stamp */}
            <div className="relative shrink-0 pb-2.5">
              <div className="w-[78px] h-[96px] sm:w-[98px] sm:h-[118px] rounded-xl border-2 border-[#FFD000] shadow-lg shadow-black/40 overflow-hidden bg-gradient-to-br from-[#1E293B] via-[#1E3A8A] to-[#0F172A] relative ring-2 ring-[#FFD000]/25">
                {showPortraitImage ? (
                  <img
                    src={resolvedSelfPhoto}
                    alt={`${driver.driver_name} Verified Driver Portrait`}
                    referrerPolicy="no-referrer"
                    onError={() => setPhotoFailed(true)}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-gradient-to-b from-[#1E3A8A]/80 via-[#0F172A] to-[#090D16] text-center px-1.5">
                    <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#FFD000]/15 border border-[#FFD000]/45 flex items-center justify-center text-[#FFD000]">
                      <User className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <span className="text-[11px] sm:text-xs font-extrabold tracking-widest text-[#FFD000]">
                      {initials}
                    </span>
                  </div>
                )}

                {/* Subtle glossy corner glare on portrait frame */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/20"
                />
              </div>

              {/* Overlapping Green ✓ VERIFIED Holographic Stamp */}
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-[#15803D] via-[#16A34A] to-emerald-500 text-white border border-emerald-200/80 px-2 py-0.5 text-[9px] font-black tracking-wider shadow-lg shadow-emerald-950/60 whitespace-nowrap">
                <BadgeCheck className="w-3 h-3 text-white shrink-0 stroke-[2.6]" />
                <span>VERIFIED</span>
              </div>
            </div>

            {/* CENTER: Permanent ID Pill, Driver Name, Mobile & Stand */}
            <div className="flex-1 min-w-0 space-y-1.5 sm:space-y-2">
              {/* Permanent Driver ID Number Pill */}
              <div className="inline-flex items-center gap-1 rounded-full bg-[#070B17]/85 border border-[#FFD000]/75 px-2.5 py-0.5 shadow-inner max-w-full">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-amber-200/80 shrink-0">
                  ID:
                </span>
                <span className="font-plate text-[11px] sm:text-xs font-extrabold tracking-wider text-[#FFD000] tabular-nums truncate">
                  {permanentDriverId}
                </span>
              </div>

              {/* Driver Full Name */}
              <div className="min-w-0">
                <h3 className="text-[15px] sm:text-lg font-extrabold tracking-tight text-white leading-snug truncate">
                  {driver.driver_name}
                </h3>
                <div className="h-[2px] w-12 mt-0.5 rounded-full bg-gradient-to-r from-[#FFD000] via-emerald-400 to-transparent" />
              </div>

              {/* Registered Mobile & Stand Details */}
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-amber-100/95 min-w-0">
                  <span className="w-4.5 h-4.5 rounded-md bg-[#FFD000]/15 border border-[#FFD000]/30 text-[#FFD000] flex items-center justify-center shrink-0">
                    <Phone className="w-2.5 h-2.5" />
                  </span>
                  <span className="font-plate tabular-nums tracking-wide truncate">
                    +91 {cleanPhone || driver.mobile_number}
                  </span>
                </div>

                <div className="flex items-start gap-1.5 text-[11px] sm:text-xs text-slate-200 min-w-0">
                  <span className="w-4.5 h-4.5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                    <MapPin className="w-2.5 h-2.5" />
                  </span>
                  <span className="font-semibold leading-snug line-clamp-2">
                    {driver.stand_area}
                  </span>
                </div>
              </div>
            </div>

            {/* RIGHT SIDE: Scannable 68x68px Official Verification QR Code (Tap to Enlarge) */}
            <button
              type="button"
              onClick={() => setIsQrModalOpen(true)}
              aria-label="Enlarge Driver Verification QR Code"
              title="Tap to enlarge QR code for scanning"
              className="shrink-0 self-center flex flex-col items-center gap-1 group/qr cursor-pointer active:scale-[0.96] transition-transform focus:outline-none"
            >
              <div className="w-[68px] h-[68px] rounded-xl bg-white p-1.5 border-2 border-white ring-2 ring-[#FFD000]/75 shadow-lg shadow-black/40 flex items-center justify-center group-hover/qr:ring-[#FFD000] transition-all">
                <QRCodeSVG
                  value={verificationUrl}
                  size={54}
                  bgColor="#FFFFFF"
                  fgColor="#0F172A"
                  level="M"
                />
              </div>
              <span className="text-[7.5px] font-black tracking-[0.08em] text-[#FFD000] uppercase leading-none whitespace-nowrap">
                SCAN TO VERIFY
              </span>
            </button>
          </div>

          {/* BOTTOM VEHICLE STRIP: High-Contrast Indian Yellow Number Plate + Vehicle Type */}
          <div className="relative px-3.5 sm:px-4 py-2.5 bg-[#070C1B]/85 border-t border-white/10 flex items-center justify-between gap-2.5 flex-wrap">
            {/* Commercial IND Yellow Number Plate */}
            <div className="inline-flex items-stretch rounded-lg overflow-hidden border-2 border-[#0F172A] ring-1 ring-[#FFD000]/70 shadow-md bg-[#FFD000] shrink-0">
              <span className="bg-[#1D4ED8] text-white px-1.5 flex flex-col items-center justify-center text-[8px] font-black tracking-tighter leading-none select-none">
                <span>IND</span>
              </span>
              <span className="px-2.5 py-1 font-plate text-xs sm:text-sm font-black tracking-[0.08em] text-[#0F172A] tabular-nums leading-none">
                {driver.vehicle_number}
              </span>
            </div>

            {/* Vehicle Type Badge */}
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-emerald-200 whitespace-nowrap shrink-0">
              {isERickshaw ? (
                <Zap className="w-3.5 h-3.5 text-[#FFD000] shrink-0" />
              ) : (
                <CarFront className="w-3.5 h-3.5 text-[#FFD000] shrink-0" />
              )}
              <span>{driver.vehicle_type}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Action Bar Below Card: Download ID Card + Enlarge QR */}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          onClick={() => void handleDownloadIdCard()}
          disabled={isDownloading}
          className="h-11 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 dark:bg-[#FFD000] dark:hover:bg-yellow-300 text-white dark:text-[#0F172A] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all cursor-pointer disabled:opacity-70"
        >
          {downloadSuccess ? (
            <>
              <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-700 shrink-0 stroke-[2.6]" />
              <span>ID Card Saved!</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4 shrink-0" />
              <span>{isDownloading ? 'Saving ID Card...' : 'Download ID Card'}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsQrModalOpen(true)}
          className="h-11 px-3.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 text-[#0F172A] dark:text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
        >
          <QrCode className="w-4 h-4 text-blue-600 dark:text-[#FFD000] shrink-0" />
          <span>Show QR</span>
        </button>
      </div>

      {/* Enlarged "Scan Driver QR" Modal for Easy Scanning from Phone Screen */}
      {isQrModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scan-driver-qr-title"
          onClick={() => setIsQrModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-[#0F172A] via-[#162756] to-[#0F172A] px-5 py-4 flex items-center justify-between gap-3 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FFD000] text-[#0F172A] flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="scan-driver-qr-title" className="text-base font-extrabold leading-tight">
                    Scan Driver QR
                  </h3>
                  <p className="text-[11px] text-amber-200/90 font-semibold truncate">
                    Official Local Auto Ride Verification
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsQrModalOpen(false)}
                aria-label="Close Scan Driver QR modal"
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Enlarged High-Contrast QR Body */}
            <div className="p-6 flex flex-col items-center text-center space-y-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-3 py-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{permanentDriverId} · VERIFIED</span>
                </div>
                <p className="text-lg font-extrabold text-[#0F172A] dark:text-white leading-snug pt-0.5">
                  {driver.driver_name}
                </p>
                <p className="font-plate text-xs font-bold text-slate-500 dark:text-slate-400">
                  {driver.vehicle_number} · {driver.vehicle_type}
                </p>
              </div>

              {/* Crisp White Scannable QR Frame */}
              <div className="p-4 rounded-2xl bg-white border-2 border-slate-200 shadow-lg ring-4 ring-[#FFD000]/30">
                <QRCodeSVG
                  value={verificationUrl}
                  size={216}
                  bgColor="#FFFFFF"
                  fgColor="#0F172A"
                  level="H"
                />
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-[270px]">
                Scan with any phone camera or Google Lens to view the live verified driver profile
                and book directly.
              </p>

              {/* Bottom Actions */}
              <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopyVerifyLink()}
                  className="h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#0F172A] dark:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleDownloadIdCard()}
                  disabled={isDownloading}
                  className="h-11 rounded-xl bg-[#FFD000] hover:bg-yellow-300 text-[#0F172A] font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{downloadSuccess ? 'Saved!' : 'Save ID Card'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
