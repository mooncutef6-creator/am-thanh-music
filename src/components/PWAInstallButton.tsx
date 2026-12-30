import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-amber-500 font-semibold text-zinc-950 transition-colors hover:bg-amber-400 active:scale-[0.98] ${
          compact ? 'h-10 px-3 text-xs' : 'h-11 px-4 text-sm'
        }`}
      >
        <Download className="h-4 w-4" />
        <span>Cài app</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-white/15 bg-white/[0.04] font-medium text-zinc-100 transition-colors hover:bg-white/[0.08] ${
          compact ? 'h-10 px-2.5 text-xs' : 'h-11 px-4 text-sm'
        }`}
      >
        {isIOS ? <Download className="h-4 w-4 text-amber-400" /> : <Smartphone className="h-4 w-4 text-amber-400" />}
        <span className="hidden sm:inline">{isIOS ? 'Cài lên iPhone' : 'Cài app / Xiaomi'}</span>
        <span className="sm:hidden">Cài</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#141419] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-zinc-100">
                {isIOS ? 'Cài Âm Thanh lên iPhone' : 'Cài đặt tối ưu cho Xiaomi / Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Đóng hướng dẫn"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-zinc-300">
                <li className="flex items-start gap-3">
                  <span className="font-mono text-amber-400">1.</span>
                  <span>
                    Nhấn biểu tượng <Share className="mx-0.5 inline h-4 w-4 text-zinc-100" />{' '}
                    <strong>Chia sẻ</strong> trên thanh dưới của Safari.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-amber-400">2.</span>
                  <span>
                    Cuộn xuống và chọn <strong>Thêm vào Màn hình chính</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-amber-400">3.</span>
                  <span>Mở ứng dụng từ màn hình chính để nghe mượt và điều khiển màn hình khóa.</span>
                </li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-zinc-300">
                <p className="text-xs text-zinc-400">
                  Trên <strong className="text-zinc-200">Xiaomi 17 Pro Max (HyperOS CN)</strong>, trình duyệt{' '}
                  <strong className="text-zinc-200">Chrome</strong> luôn bị YouTube tự dừng khi khóa màn hình / ấn Home.
                  Khuyên dùng <strong className="text-amber-400">Brave Browser</strong> (Cài đặt → Phương tiện → Bật{' '}
                  <strong className="text-zinc-200">Phát nền / Background play</strong>) để nghe xuyên màn hình khóa 100%!
                </p>
                <ol className="space-y-2.5 text-sm">
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-amber-400">1.</span>
                    <span>Bấm dấu <strong>⋮</strong> trên trình duyệt → chọn <strong>Cài đặt ứng dụng / Thêm vào màn hình chính</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-amber-400">2.</span>
                    <span>Vào <strong>Cài đặt → Ứng dụng → Quản lý ứng dụng</strong> → chọn Brave / Firefox / AmThanh.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-amber-400">3.</span>
                    <span>Bật <strong>Tự khởi chạy (自启动)</strong> và chọn <strong>Tiết kiệm pin → Không hạn chế (无限制)</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-amber-400">4.</span>
                    <span>Vuốt lên mở <strong>Đa nhiệm</strong>, nhấn giữ app và bấm biểu tượng <strong>Khóa 🔒</strong>.</span>
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 h-11 w-full rounded-xl bg-amber-500 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
};
