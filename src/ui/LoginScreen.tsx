import React, { useRef, useState } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { formatLongDate, getGreetingIST, getTodayIST } from '../core/dateUtils.ts';
import { repos } from '../core/localStorageRepos.ts';
import type { Employee } from '../core/types.ts';
import { BrandLogo } from './components.tsx';

const fieldClass =
  'peer w-full h-[52px] pl-12 pr-4 text-[16px] text-[#1B1530] bg-white border border-[#D9D4E6] rounded-[12px] placeholder:text-[#746C8A] hover:border-[#B9AFD2] focus:outline-none focus:border-[#6D1ECC] focus:ring-4 focus:ring-[#6D1ECC]/12 aria-[invalid=true]:border-[#DC2626] portal-transition';
const iconClass = 'absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#746C8A] peer-focus:text-[#6D1ECC] pointer-events-none';

/** The three petals of the company mark, holding what the team works on: search, ads and social. */
function MarketingPetals({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 520 440" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#34E0A1" /><stop offset="1" stopColor="#12B886" /></linearGradient>
        <linearGradient id="pp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#B53BF0" /><stop offset="1" stopColor="#8412D8" /></linearGradient>
        <linearGradient id="pb" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5C8DFF" /><stop offset="1" stopColor="#2453EA" /></linearGradient>
      </defs>
      <g className="petal"><path d="M260 238C205 190 178 152 178 108a82 82 0 0 1 164 0c0 44-27 82-82 130Z" fill="url(#pg)" /></g>
      <g className="petal petal-2"><path d="M246 252c6 72-10 116-45 143A82 82 0 0 1 101 265c35-27 82-33 145-13Z" fill="url(#pp)" /></g>
      <g className="petal petal-3"><path d="M274 252c-6 72 10 116 45 143a82 82 0 0 0 100-130c-35-27-82-33-145-13Z" fill="url(#pb)" /></g>
      <g fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="253" cy="102" r="27" /><path d="m273 122 19 19" />
        <path d="M130 356v-24M156 356v-44M182 356v-66" />
        <rect x="334" y="296" width="68" height="52" rx="14" />
      </g>
      <path d="m360 309 20 13-20 13Z" fill="#fff" />
      <g fill="none" strokeWidth="10" strokeLinecap="round"><path d="M420 96v34M403 113h34" stroke="#34E0A1" /><path d="M84 168v22M73 179h22" stroke="#5C8DFF" /></g>
    </svg>
  );
}

export function LoginScreen({ onEnter }: { onEnter: (user: Employee) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [badField, setBadField] = useState<'email' | 'password' | 'both' | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const fail = (message: string, field: 'email' | 'password' | 'both') => {
    setError(message);
    setBadField(field);
    (field === 'email' ? emailRef : passwordRef).current?.focus();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return fail('Enter your work email address.', 'email');
    if (!password) return fail('Enter your password.', 'password');
    setError('');
    setBadField(null);
    setLoading(true);
    try {
      onEnter((await repos.auth.signIn(email, password)).user);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to sign in. Please try again.', 'both');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col lg:grid lg:grid-cols-[minmax(0,11fr)_minmax(0,10fr)] bg-white">
      <aside className="relative overflow-hidden bg-[#1F0A4E] text-white px-6 pt-8 pb-16 sm:px-10 lg:px-14 lg:py-12 lg:flex lg:flex-col lg:justify-between lg:min-h-dvh">
        <div className="relative z-10 flex items-center gap-3">
          <BrandLogo size={46} className="!rounded-[13px]" />
          <span>
            <span className="block text-[20px] lg:text-[22px] leading-tight font-semibold tracking-tight">Avanzar Health</span>
            <span className="block lg:hidden text-[13px] text-white/80">Healthcare marketing</span>
          </span>
        </div>
        <MarketingPetals className="absolute right-2 top-4 w-[78px] min-[375px]:right-3 min-[375px]:top-2 min-[375px]:w-[112px] lg:static lg:mx-auto lg:w-[min(30vw,380px)] lg:my-4" />
        <div className="relative hidden lg:block">
          <p className="max-w-[17ch] text-[38px] xl:text-[46px] leading-[1.1] font-semibold tracking-[-0.025em]">
            Digital marketing and growth for healthcare
          </p>
          <p className="mt-4 max-w-[46ch] text-[16px] leading-relaxed text-white/80">
            SEO, Google and Meta ads, social media, video and websites for hospitals, clinics and health startups.
          </p>
        </div>
      </aside>

      <main className="relative flex-1 -mt-8 lg:mt-0 rounded-t-[28px] lg:rounded-none bg-white flex flex-col px-6 pt-9 pb-6 sm:px-10 lg:p-14">
        <div className="w-full max-w-[400px] mx-auto lg:my-auto">
          <h1 className="text-[28px] lg:text-[32px] leading-tight font-semibold tracking-tight text-[#1B1530]">{getGreetingIST()}</h1>
          <p className="mt-1.5 text-[15px] text-[#5F5875]">{formatLongDate(getTodayIST())}. Sign in to your team account.</p>

          <form onSubmit={submit} noValidate className="mt-7 space-y-5">
            {error ? (
              <p id="signin-error" role="alert" className="flex items-start gap-2.5 px-4 py-3 rounded-[12px] bg-[#FEE2E2] text-[14px] text-[#991B1B]">
                <AlertCircle className="w-[18px] h-[18px] shrink-0 mt-px" aria-hidden="true" />
                {error}
              </p>
            ) : null}

            <div>
              <label htmlFor="signin-email" className="block mb-2 text-[14px] font-medium text-[#1B1530]">
                Work email
              </label>
              <div className="relative">
                <input
                  ref={emailRef}
                  id="signin-email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@avanzarhealth.com"
                  aria-invalid={badField === 'email' || badField === 'both'}
                  aria-describedby={error ? 'signin-error' : undefined}
                  className={fieldClass}
                />
                <Mail className={iconClass} aria-hidden="true" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="signin-password" className="text-[14px] font-medium text-[#1B1530]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowHelp((s) => !s)}
                  aria-expanded={showHelp}
                  className="-my-2 py-2 text-[14px] font-medium text-[#6D1ECC] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  ref={passwordRef}
                  id="signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  aria-invalid={badField === 'password' || badField === 'both'}
                  aria-describedby={error ? 'signin-error' : undefined}
                  className={`${fieldClass} !pr-14`}
                />
                <Lock className={iconClass} aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1 w-11 h-11 flex items-center justify-center rounded-[10px] text-[#5F5875] hover:text-[#6D1ECC] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {showHelp ? <p className="mt-2.5 text-[14px] text-[#5F5875]">Ask your manager for help with your password.</p> : null}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-[52px] flex items-center justify-center gap-2 rounded-[12px] bg-[#6D1ECC] text-white text-[16px] font-semibold hover:bg-[#5B18AD] active:bg-[#3C1B8A] disabled:opacity-80 shadow-[0_8px_20px_rgba(109,30,204,0.24)] portal-transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : null}
              {loading ? 'Signing in' : 'Sign in'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
