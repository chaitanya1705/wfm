import React, { useState, useEffect } from 'react';
import { AlertCircle, Lock, User, Loader2, Mail, Building2, Eye, EyeOff, ChevronRight, Shield } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { login as apiLogin } from '../services/apiService';
import WorkForgeMark from './WorkForgeMark';
import logoUrl from '../logo.png';

interface LoginProps {
  onLogin: (userData: { id: number; username: string; display_name: string; role: string; email: string; department: string }) => void;
}

// Microsoft logo SVG
const MicrosoftLogo = () => (
  <svg width="18" height="18" viewBox="0 0 21 21" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="1" y="1" width="9" height="9" fill="#F25022"/>
    <rect x="11" y="1" width="9" height="9" fill="#7FBA00"/>
    <rect x="1" y="11" width="9" height="9" fill="#00A4EF"/>
    <rect x="11" y="11" width="9" height="9" fill="#FFB900"/>
  </svg>
);

const Login: React.FC<LoginProps> = ({ onLogin }) => {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');

  // Sign In state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Sign Up state
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupDept, setSignupDept] = useState('');
  const [signupMsg, setSignupMsg] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ssoToken = params.get('sso_token');
    const ssoError = params.get('sso_error');
    if (ssoToken) {
      localStorage.setItem('nexus_token', ssoToken);
      window.location.replace('/');
    }
    if (ssoError) {
      setError(`Microsoft SSO failed: ${ssoError.replace(/_/g, ' ')}`);
    }
  }, []);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username || !password) {
      setError('Please enter your username and password.');
      return;
    }
    setLoading(true);
    try {
      const user = await apiLogin(username, password);
      onLogin({
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        role: user.role,
        email: user.email,
        department: user.department,
      });
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signupName || !signupEmail) return;
    setLoading(true);
    try {
      const res = await fetch('/api/auth/signup-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: signupName, email: signupEmail, department: signupDept }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Submission failed');
      }
      setSignupMsg('Your access request has been submitted. An administrator will review and provision your account.');
    } catch (err: any) {
      setSignupMsg('');
      setError(err.message || 'Submission failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleEntraId = () => {
    window.location.href = '/api/auth/microsoft';
  };

  const handleSSO = () => {
    setError('Corporate SSO is not yet configured for this environment. Contact your IT administrator.');
  };

  return (
    <div className="min-h-screen w-full flex font-sans bg-[#f3f4f6]">

      {/* ── Left Panel ── */}
      <div className="hidden lg:flex lg:w-[44%] xl:w-[42%] flex-col justify-between bg-[#0f1c2e] text-white p-10 relative overflow-hidden">

        {/* subtle grid texture */}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '40px 40px' }}
        />

        {/* accent glow */}
        <div className="absolute -top-40 -left-40 w-[480px] h-[480px] bg-blue-600 rounded-full opacity-10 blur-[100px] pointer-events-none" />
        <div className="absolute -bottom-40 -right-20 w-[400px] h-[400px] bg-indigo-600 rounded-full opacity-10 blur-[100px] pointer-events-none" />

        {/* Logo */}
        <div className="relative z-10 flex items-center gap-4">
          <img
            src={logoUrl}
            alt="ITC Infotech"
            className="h-20 w-auto object-contain shrink-0 opacity-90"
          />
          <div className="border-l border-white/15 pl-4">
            <WorkForgeMark theme="dark" size={38} />
            <p className="text-[9px] text-white/35 font-semibold uppercase tracking-[0.25em] mt-1.5 font-sans">
              by ITC Infotech
            </p>
          </div>
        </div>

        {/* Center Copy */}
        <div className="relative z-10 space-y-7">
          <div>
            <p className="text-[11px] font-bold text-blue-400/80 uppercase tracking-widest mb-3">
              Workforce Intelligence Platform
            </p>
            <h1 className="text-[3.2rem] font-black leading-[1.12] tracking-tight mb-5">
              Smarter Staffing.<br />
              <span className="text-blue-400">Faster Fulfilment.</span><br />
              Better Margins.
            </h1>
            <p className="text-white/50 text-[13px] leading-relaxed max-w-sm font-medium">
              ITC Infotech's AI-native resource orchestration platform — turning demand signals into matched, deployment-ready talent in seconds, not days.
            </p>
          </div>

          {/* Feature bullets */}
          <ul className="space-y-2.5">
            {[
              { label: 'SO-to-talent matching',     color: 'bg-blue-500'   },
              { label: 'Grade-aware scoring across IS1–IS5 bands',      color: 'bg-indigo-500' },
              { label: 'Skill gap analysis with upskilling pathways',   color: 'bg-violet-500' },
              { label: 'Integrated with TalentX & SAP SuccessFactors',  color: 'bg-sky-500'    },
              { label: 'Full audit trail for every allocation decision', color: 'bg-slate-500'  },
            ].map((f) => (
              <li key={f.label} className="flex items-center space-x-3">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${f.color}`} />
                <span className="text-white/55 text-[12.5px] font-medium">{f.label}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Footer */}
        <div className="relative z-10 flex items-center space-x-2">
          <Shield className="w-3.5 h-3.5 text-white/25 shrink-0" />
          <p className="text-[10.5px] text-white/25 font-medium">
            © 2026 ITC Infotech Ltd. &nbsp;·&nbsp; Internal Use Only
          </p>
        </div>
      </div>

      {/* ── Right Panel ── */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-[420px]">

          {/* Mobile logo */}
          <div className="lg:hidden flex items-center mb-8">
            <WorkForgeMark theme="light" size={26} />
          </div>

          {/* Card */}
          <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-100 overflow-hidden">

            {/* Tabs */}
            <div className="flex border-b border-slate-100">
              {(['signin', 'signup'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => { setTab(t); setError(''); setSignupMsg(''); }}
                  className={`flex-1 py-3.5 text-sm font-semibold transition-colors relative ${
                    tab === t ? 'text-blue-600' : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  {t === 'signin' ? 'Sign In' : 'Sign Up'}
                  {tab === t && (
                    <motion.div
                      layoutId="tab-underline"
                      className="absolute bottom-0 left-4 right-4 h-0.5 bg-blue-600 rounded-full"
                    />
                  )}
                </button>
              ))}
            </div>

            <div className="p-7">

              <AnimatePresence mode="wait">
                {tab === 'signin' ? (
                  <motion.div
                    key="signin"
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 12 }}
                    transition={{ duration: 0.18 }}
                  >
                    <p className="text-slate-500 text-sm mb-6">Sign in to your WorkForge account.</p>

                    {/* SSO Buttons */}
                    <div className="space-y-2.5 mb-5">
                      <button
                        onClick={handleEntraId}
                        className="w-full flex items-center justify-center space-x-2.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors shadow-sm"
                      >
                        <MicrosoftLogo />
                        <span>Continue with Microsoft</span>
                      </button>
                      <button
                        onClick={handleSSO}
                        className="w-full flex items-center justify-center space-x-2.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors shadow-sm"
                      >
                        <Building2 className="w-4 h-4 text-slate-500" />
                        <span>Login with SSO</span>
                      </button>
                    </div>

                    {/* Divider */}
                    <div className="flex items-center space-x-3 mb-5">
                      <div className="flex-1 h-px bg-slate-100" />
                      <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider">or use credentials</span>
                      <div className="flex-1 h-px bg-slate-100" />
                    </div>

                    {/* Credential Form */}
                    <form onSubmit={handleSignIn} className="space-y-3.5">
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="Username"
                          autoComplete="username"
                          disabled={loading}
                          className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition disabled:opacity-50"
                        />
                      </div>

                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Password"
                          autoComplete="current-password"
                          disabled={loading}
                          className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition disabled:opacity-50"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                          tabIndex={-1}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <label className="flex items-center space-x-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(e) => setRememberMe(e.target.checked)}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-400"
                          />
                          <span className="text-slate-500 font-medium">Remember me</span>
                        </label>
                        <button type="button" className="text-blue-600 font-semibold hover:text-blue-700 transition">
                          Forgot password?
                        </button>
                      </div>

                      {error && (
                        <motion.div
                          initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                          className="flex items-start space-x-2 text-red-600 text-xs bg-red-50 p-2.5 rounded-lg border border-red-100 font-medium"
                        >
                          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                          <span>{error}</span>
                        </motion.div>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-2.5 mt-1 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-bold rounded-lg transition-colors shadow-sm flex items-center justify-center space-x-2 disabled:opacity-60"
                      >
                        {loading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <span>Sign In</span>
                            <ChevronRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </form>
                  </motion.div>
                ) : (
                  <motion.div
                    key="signup"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.18 }}
                  >
                    <p className="text-slate-500 text-sm mb-4">
                      Request access to WorkForge. Your administrator will be notified to provision your account.
                    </p>

                    {/* SSO Button */}
                    <div className="mb-4">
                      <button
                        onClick={handleEntraId}
                        className="w-full flex items-center justify-center space-x-2.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors shadow-sm"
                      >
                        <MicrosoftLogo />
                        <span>Continue with Microsoft</span>
                      </button>
                    </div>

                    {/* Divider */}
                    <div className="flex items-center space-x-3 mb-4">
                      <div className="flex-1 h-px bg-slate-100" />
                      <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider">or request manually</span>
                      <div className="flex-1 h-px bg-slate-100" />
                    </div>

                    {signupMsg ? (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
                        className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-800 font-medium text-center"
                      >
                        <div className="text-2xl mb-2">✓</div>
                        {signupMsg}
                      </motion.div>
                    ) : (
                      <form onSubmit={handleSignUp} className="space-y-3.5">
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={signupName}
                            onChange={(e) => setSignupName(e.target.value)}
                            placeholder="Full Name"
                            required
                            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition"
                          />
                        </div>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="email"
                            value={signupEmail}
                            onChange={(e) => setSignupEmail(e.target.value)}
                            placeholder="Corporate Email"
                            required
                            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition"
                          />
                        </div>
                        <div className="relative">
                          <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={signupDept}
                            onChange={(e) => setSignupDept(e.target.value)}
                            placeholder="Department (optional)"
                            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition"
                          />
                        </div>

                        <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
                          By requesting access you agree to the ITC Infotech acceptable use policy. Accounts are provisioned by administrators only.
                        </p>

                        {error && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                            className="flex items-start space-x-2 text-red-600 text-xs bg-red-50 p-2.5 rounded-lg border border-red-100 font-medium"
                          >
                            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                            <span>{error}</span>
                          </motion.div>
                        )}

                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-lg transition-colors shadow-sm flex items-center justify-center space-x-2 disabled:opacity-60"
                        >
                          {loading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <span>Submit Access Request</span>
                              <ChevronRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </form>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Footer */}
          <p className="mt-5 text-center text-[11px] text-slate-400 font-medium">
            © 2026 ITC Infotech Ltd. &nbsp;·&nbsp;
            <a href="#" className="hover:text-slate-600 transition">Privacy Policy</a>
            &nbsp;·&nbsp;
            <a href="#" className="hover:text-slate-600 transition">Terms of Use</a>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
