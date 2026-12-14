import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, ShieldCheck } from 'lucide-react';
import {
  authenticateOwnerPortal,
  navigateToPublicRootSpa,
} from '../lib/authSecurity';
import { PlatformSettings, RegisteredAccount, StaffPermission } from '../types';
import { BrandLogo } from './BrandLogo';

interface AdminPortalAuthProps {
  settings: PlatformSettings;
  accounts?: RegisteredAccount[];
  onAuthenticatedOwner: (owner: {
    ownerId: string;
    ownerName: string;
    emailOrPhone: string;
    isOwner?: boolean;
    permission?: StaffPermission;
  }) => void;
}

export const AdminPortalAuth: React.FC<AdminPortalAuthProps> = ({
  settings,
  accounts,
  onAuthenticatedOwner,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsBusy(true);
    const res = await authenticateOwnerPortal({
      emailOrPhone: identifier,
      password,
      accounts,
    });
    setIsBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onAuthenticatedOwner({
      ownerId: res.ownerId,
      ownerName: res.ownerName,
      emailOrPhone: res.emailOrPhone,
      isOwner: res.isOwner,
      permission: res.permission,
    });
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[#0B1220] text-white flex flex-col justify-between px-3 sm:px-4 py-6 sm:py-8"
    >
      <div className="max-w-md w-full mx-auto my-auto space-y-5 min-w-0">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandLogo logoUrl={settings.brandLogoUrl} size="lg" theme="dark" />
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#B5F329] text-center flex-wrap justify-center">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>بوابة الإدارة الخاصة — وصول مقيّد للمالك والمشرفين المعتمدين</span>
          </div>
        </div>

        <div className="bg-white text-[#0B1220] rounded-2xl p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
          <form onSubmit={handleLoginSubmit} className="space-y-3.5">
              <div className="border-b border-slate-100 pb-3">
                <h1 className="text-lg font-black text-[#0B1220]">
                  تسجيل دخول الإدارة والمالك
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  أدخل بيانات المالك أو بريد Supabase Auth المصرح له بالصلاحيات الإدارية
                </p>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-800 mb-1">
                  البريد الإلكتروني أو الهاتف
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="البريد الإلكتروني أو رقم الهاتف"
                  dir="ltr"
                  autoComplete="username"
                  className="w-full h-11 px-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-right focus:bg-white focus:outline-none focus:border-[#0B1220]"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-800 mb-1">
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    autoComplete="current-password"
                    className="w-full h-11 pl-10 pr-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-right focus:bg-white focus:outline-none focus:border-[#0B1220]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="w-full h-12 rounded-2xl bg-[#B5F329] hover:bg-[#A6E22E] text-[#0B1220] font-black text-sm cursor-pointer flex items-center justify-center gap-2 transition-colors"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                <span>فتح لوحة الإدارة</span>
              </button>
            </form>

          <button
            type="button"
            onClick={() => {
              navigateToPublicRootSpa();
              window.dispatchEvent(new PopStateEvent('popstate'));
            }}
            className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-800 pt-1 cursor-pointer"
          >
            العودة إلى واجهة المستخدمين العامة
          </button>
        </div>
      </div>
    </div>
  );
};
