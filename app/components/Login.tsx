import React, { useEffect, useState } from "react";
import zyrixDarkLogo from "../../public/zyrix_dark_logo.png";
import { encryptPayload, decryptPayload } from "../utils/crypto";
import { loginUser } from "../services/authService";
import { useAPI } from "../context/APIContext";
import { setServiceBaseUrl } from "../services/common.services";
import { fetchAppVersion } from "../utils/appVersion";

interface LoginFormData {
  email: string;
  password: string;
}

interface ValidationErrors {
  email?: string;
  password?: string;
}

interface LoginPayload {
  Email: string;
  Password: string;
  ProductCode: string;
  IsRaptorLogin: boolean;
  RaptorId: string;
}

interface LoginProps {
  onLoginSuccess?: () => void;
  onEngineStart?: () => Promise<void>;
}

const Login: React.FC<LoginProps> = ({ onLoginSuccess, onEngineStart }) => {
  const { setKitapServerUrl } = useAPI();
  const [formData, setFormData] = useState<LoginFormData>({
    email: "",
    password: "",
  });

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState<string>("");
  const [isValid, setIsValid] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [gifLoaded, setGifLoaded] = useState(false);
  const [appVersion, setAppVersion] = useState<string>("unknown");

  const validateEmail = (email: string): string | undefined => {
    if (!email.trim()) return "Email is required";
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) return "Please enter a valid email address";
    return undefined;
  };

  const validatePassword = (password: string): string | undefined => {
    if (!password) return "Password is required";
    if (password.length < 8) return "Password must be at least 8 characters";
    if (!/[A-Z]/.test(password)) return "Include at least one uppercase letter";
    if (!/[a-z]/.test(password)) return "Include at least one lowercase letter";
    if (!/\d/.test(password)) return "Include at least one number";
    return undefined;
  };

  const validateForm = (): boolean => {
    const newErrors: ValidationErrors = {};
    const emailError = validateEmail(formData.email);
    const passwordError = validatePassword(formData.password);
    if (emailError) newErrors.email = emailError;
    if (passwordError) newErrors.password = passwordError;
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  useEffect(() => {
    const emailError = validateEmail(formData.email);
    const passwordError = validatePassword(formData.password);
    setIsValid(!emailError && !passwordError);
  }, [formData]);

  useEffect(() => {
    const initAppVersion = async () => {
      const version = await fetchAppVersion();
      setAppVersion(version);
    };

    initAppVersion();
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof ValidationErrors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    if (loginError) setLoginError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    if (!validateForm()) return;
    setIsLoading(true);

    try {
      const trimmedEmail = formData.email.trim();
      const trimmedPassword = formData.password.trim();

      let raptorId = "";
      try {
        const uuidResult = await globalThis.electronAPI?.getMachineUUID();
        if (uuidResult?.success && uuidResult.uuid) {
          raptorId = uuidResult.uuid;
        } else {
          throw new Error("Failed to get machine UUID");
        }
      } catch (uuidError) {
        console.error("Error getting machine UUID:", uuidError);
        setLoginError("Failed to get machine identifier. Please try again.");
        setIsLoading(false);
        return;
      }

      const payload: LoginPayload = {
        Email: trimmedEmail,
        Password: trimmedPassword,
        ProductCode: "KiTAP",
        IsRaptorLogin: true,
        RaptorId: raptorId,
      };

      const encryptedPayload = encryptPayload(payload);
      const response = await loginUser(encryptedPayload);

      if (!response.success) {
        setLoginError(response.message || "Login failed. Please try again.");
        setIsLoading(false);
        return;
      }

      let decryptedResponse;
      try {
        if (typeof response.data === "string" && response.data) {
          decryptedResponse = decryptPayload(response.data);
        } else {
          decryptedResponse = response.data;
        }
      } catch (decryptError) {
        console.error("Decryption error:", decryptError);
        setLoginError("Failed to process server response.");
        setIsLoading(false);
        return;
      }
      console.log("Decrypted Response", decryptedResponse);

      if (decryptedResponse && !decryptedResponse.IsError) {
        await handleSuccessfulLogin(decryptedResponse);
      } else {
        setLoginError(
          decryptedResponse?.Message ||
            decryptedResponse?.message ||
            "Invalid credentials. Please try again.",
        );
      }
    } catch (error) {
      if (error instanceof Error) {
        setLoginError(error.message);
      } else {
        setLoginError("An unexpected error occurred. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSuccessfulLogin = async (userData: any) => {
    try {
      const responseObj = userData.ResponseObject || userData;

      // Set the kitap server URL in global API context and update service base URL
      if (responseObj?.KitapServerUrl) {
        setKitapServerUrl(responseObj.KitapServerUrl);

        // Extract base URL from kitap server URL and update service layer
        // e.g., "https://dev-kitap.zyrix.ai/klabs/kitap/server" -> "https://dev-kitap.zyrix.ai"
        try {
          const url = new URL(responseObj.KitapServerUrl);
          const baseUrl = `${url.protocol}//${url.host}`;
          setServiceBaseUrl(baseUrl);
          console.log("Base URL updated to:", baseUrl);
        } catch (error) {
          console.warn("Invalid KitapServerUrl format:", error);
        }
      }

      if (globalThis.electronAPI?.storeSession) {
        await globalThis.electronAPI.storeSession({
          userId: responseObj.UserId,
          email: formData.email.trim(),
          token: responseObj.Token,
          firstName: responseObj.FirstName,
          lastName: responseObj.LastName,
          roleName: responseObj.RoleName,
          roleId: responseObj.RoleId,
          organisationId: responseObj.OrganisationId,
          sessionId: responseObj.SessionId,
          loginExpiry: responseObj.LoginExpiry,
          kitapServerUrl: responseObj.KitapServerUrl,
          timestamp: new Date().toISOString(),
        });
      }

      if (
        globalThis?.electronAPI?.updateProperties &&
        responseObj?.KitapServerUrl &&
        responseObj?.Token
      ) {
        await globalThis?.electronAPI.updateProperties({
          KITAP_SERVER_BASE_URL: responseObj?.KitapServerUrl,
          RECORDER_TOKEN: responseObj.Token,
        });
      }

      if (onLoginSuccess) onLoginSuccess();
      if (onEngineStart) await onEngineStart();
    } catch (error) {
      console.error("Failed to store session", error);
      setLoginError("Login successful but failed to save session.");
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      {/* Left Column - Animated GIF Section (55%) */}
      <div className="hidden lg:flex flex-col relative w-[55%] bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 overflow-hidden">
        {/* Animated Background - shows gradient if GIF not available */}
        <div className="absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500">
            {/* Animated gradient overlay for visual interest */}
            <div className="absolute inset-0 opacity-30">
              <div className="absolute top-0 -left-4 w-72 h-72 bg-purple-300 rounded-full mix-blend-multiply filter blur-xl animate-blob" />
              <div className="absolute top-0 -right-4 w-72 h-72 bg-yellow-300 rounded-full mix-blend-multiply filter blur-xl animate-blob animation-delay-2000" />
              <div className="absolute -bottom-8 left-20 w-72 h-72 bg-pink-300 rounded-full mix-blend-multiply filter blur-xl animate-blob animation-delay-4000" />
            </div>
          </div>
          {/* Dark Gradient Overlay for readability */}
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900/70 via-slate-900/60 to-slate-900/80" />
        </div>

        {/* Overlay Content */}
        <div className="relative z-10 flex flex-col justify-center px-16 lg:px-20 py-16 h-full">
          <div className="space-y-8 animate-[fadeInUp_0.8s_ease-out]">
            {/* Logo/Brand */}
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center shadow-2xl shadow-indigo-500/50">
                <span className="text-white font-bold text-2xl">ATS</span>
              </div>
              <div>
                <h1 className="text-white text-3xl font-bold tracking-tight">
                  Agent Training Studio
                </h1>
                <p className="text-slate-300 text-sm mt-1">
                  Professional Edition
                </p>
              </div>
            </div>

            {/* Tagline */}
            <div className="space-y-4">
              <h2 className="text-white text-4xl font-bold leading-tight">
                Record, Replay &<br />
                Automate Web Actions
                <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 to-pink-300">
                  Effortlessly
                </span>
              </h2>
              <p className="text-slate-300 text-lg leading-relaxed max-w-md">
                Capture user interactions, generate Playwright tests, and
                streamline your automation workflow with AI-powered precision.
              </p>
            </div>

            {/* Feature Highlights */}
            <div className="space-y-4 pt-8">
              <div className="flex items-start gap-3">
                <div className="mt-1 h-6 w-6 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                  <svg
                    className="h-4 w-4 text-emerald-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-white font-semibold">
                    Smart Test Generation
                  </p>
                  <p className="text-slate-400 text-sm">
                    Auto-generate Playwright scripts from recorded actions
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="mt-1 h-6 w-6 rounded-lg bg-sky-500/20 flex items-center justify-center">
                  <svg
                    className="h-4 w-4 text-sky-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-white font-semibold">Visual Debugging</p>
                  <p className="text-slate-400 text-sm">
                    Step-by-step playback with screenshots and logs
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="mt-1 h-6 w-6 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <svg
                    className="h-4 w-4 text-purple-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-white font-semibold">
                    Enterprise Security
                  </p>
                  <p className="text-slate-400 text-sm">
                    End-to-end encryption and secure session management
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column - Login Form (45%) */}
      <div className="w-[45%] flex items-center justify-center px-8 py-12 lg:px-16">
        <div className="w-full max-w-md animate-[fadeInUp_0.6s_ease-out_0.2s_both]">
          {/* Login Card with Glassmorphism */}
          <div className="bg-white/90 dark:bg-slate-800/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-slate-200/50 dark:border-slate-700/50 p-8 lg:p-10">
            {/* Header with Zyrix Logo */}
            <div className="mb-8 flex flex-col items-center">
              <img
                src={zyrixDarkLogo}
                alt="Zyrix Logo"
                className="h-12 mb-4"
                style={{ maxWidth: 180 }}
                draggable="false"
              />
              <h2 className="text-3xl font-bold text-slate-900 dark:text-white">
                Welcome back
              </h2>
              <p className="text-slate-600 dark:text-slate-400 mt-2">
                Sign in to continue to your workspace
              </p>
            </div>

            {/* Login Form */}
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Email Field */}
              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2"
                >
                  Email address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <svg
                      className="h-5 w-5 text-slate-400 dark:text-slate-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.5}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                      />
                    </svg>
                  </div>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    disabled={isLoading}
                    className={`block w-full pl-10 pr-4 py-3 border ${
                      errors.email
                        ? "border-rose-500 focus:ring-rose-500/20 focus:border-rose-500"
                        : "border-slate-300 dark:border-slate-600 focus:ring-sky-500/20 focus:border-sky-500"
                    } rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-4 transition-all disabled:opacity-60 disabled:cursor-not-allowed`}
                    placeholder="you@company.com"
                    autoComplete="email"
                  />
                </div>
                {errors.email && (
                  <p className="mt-2 text-sm text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <svg
                      className="h-4 w-4"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                        clipRule="evenodd"
                      />
                    </svg>
                    {errors.email}
                  </p>
                )}
              </div>

              {/* Password Field */}
              <div>
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2"
                >
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <svg
                      className="h-5 w-5 text-slate-400 dark:text-slate-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.5}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                      />
                    </svg>
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    id="password"
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    disabled={isLoading}
                    className={`block w-full pl-10 pr-12 py-3 border ${
                      errors.password
                        ? "border-rose-500 focus:ring-rose-500/20 focus:border-rose-500"
                        : "border-slate-300 dark:border-slate-600 focus:ring-sky-500/20 focus:border-sky-500"
                    } rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-4 transition-all disabled:opacity-60 disabled:cursor-not-allowed`}
                    placeholder="••••••••"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? (
                      <svg
                        className="h-5 w-5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.5}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                        />
                      </svg>
                    ) : (
                      <svg
                        className="h-5 w-5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.5}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                        />
                      </svg>
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-2 text-sm text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <svg
                      className="h-4 w-4"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                        clipRule="evenodd"
                      />
                    </svg>
                    {errors.password}
                  </p>
                )}
              </div>

              {/* Error Message */}
              {loginError && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 animate-[shake_0.4s_ease-in-out]">
                  <div className="flex items-start gap-3">
                    <svg
                      className="h-5 w-5 text-rose-600 dark:text-rose-400 mt-0.5 flex-shrink-0"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <p className="text-sm text-rose-800 dark:text-rose-200 flex-1">
                      {loginError}
                    </p>
                  </div>
                </div>
              )}

              {/* Submit Button with Gradient */}
              <button
                type="submit"
                disabled={!isValid || isLoading}
                className={`w-full py-3.5 px-4 rounded-xl font-semibold text-white shadow-lg transition-all duration-200 flex items-center justify-center gap-2 ${
                  !isValid || isLoading
                    ? "bg-slate-400 dark:bg-slate-600 cursor-not-allowed"
                    : "bg-gradient-to-r from-sky-600 via-indigo-600 to-purple-600 hover:shadow-xl hover:shadow-sky-500/30 hover:-translate-y-0.5 active:translate-y-0"
                }`}
              >
                {isLoading ? (
                  <>
                    <svg
                      className="animate-spin h-5 w-5"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      />
                    </svg>
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign in</span>
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M17 8l4 4m0 0l-4 4m4-4H3"
                      />
                    </svg>
                  </>
                )}
              </button>
            </form>

            {/* Footer */}
            <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Secure connection</span>
                </div>
                <span>v{appVersion}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
