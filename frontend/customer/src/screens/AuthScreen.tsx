import { useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";
import { loginAccount, saveSignup, type SignedInCustomer } from "../data/account";
import { logInAdmin } from "../../../admin/lib/admin-api";
import { logInPartner } from "../../../partner/lib/partner-api";
import {
  getSupabaseClient,
  getSupabaseConfigurationError,
} from "../../../shared/supabase";
import { API_URL } from "../../../shared/api";

type AuthMode = "login" | "signup" | "forgot";

export type AuthSuccess =
  | { role: "customer"; customer: SignedInCustomer; token: string }
  | { role: "partner"; token: string }
  | { role: "admin"; token: string };

type AuthScreenProps = {
  categoryName: string;
  initialMode?: "login" | "signup";
  onBack: () => void;
  onSuccess: (result: AuthSuccess) => void | Promise<void>;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function passwordProblem(password: string, personal: string[]): string {
  if (password.length < 8) {
    return "Password needs at least 8 characters.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password needs a lowercase letter.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password needs an uppercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password needs a number.";
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "Password needs a symbol.";
  }
  const lower = password.toLowerCase();
  const used = personal.some((part) => {
    const value = part.trim().toLowerCase();
    return value.length >= 3 && lower.includes(value);
  });
  if (used) {
    return "Password must not include your name, email, or mobile number.";
  }
  return "";
}

function isCredentialError(message: string): boolean {
  const normalized = message.toLowerCase();
  return normalized.includes("not correct")
    || normalized.includes("no account matches")
    || normalized.includes("password does not match");
}

export function AuthScreen({ categoryName, initialMode = "signup", onBack, onSuccess }: AuthScreenProps) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [firstName, setFirstName] = useState("");
  const [secondName, setSecondName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [loginContact, setLoginContact] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetContact, setResetContact] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [passwordGuide, setPasswordGuide] = useState(false);
  const [saving, setSaving] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function completeSignIn(result: AuthSuccess) {
    try {
      await onSuccess(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the sign-in session.");
    }
  }

  useEffect(() => {
    if (mode !== "forgot") {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setMode("login");
      setError("");
      setNotice("");
      return true;
    });
    return () => subscription.remove();
  }, [mode]);

  async function submit() {
    const digits = phone.replace(/\D/g, "");
    if (firstName.trim().length < 2) {
      setError("Enter your first name.");
      return;
    }
    if (lastName.trim().length < 2) {
      setError("Enter your last name.");
      return;
    }
    if (digits.length < 10) {
      setError("Enter a 10-digit mobile number.");
      return;
    }
    if (!emailPattern.test(email.trim())) {
      setError("Enter a valid email.");
      return;
    }
    const weak = passwordProblem(password, [firstName, secondName, lastName, email, digits]);
    if (weak) {
      setError(weak);
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and confirm password must match.");
      return;
    }
    setError("");
    setSaving(true);
    const result = await saveSignup({
      firstName: firstName.trim(),
      secondName: secondName.trim(),
      lastName: lastName.trim(),
      phone: digits,
      email: email.trim(),
      password,
    });
    setSaving(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    await completeSignIn({ role: "customer", customer: result.customer, token: result.token });
  }

  async function googleLogin() {
    setError("");
    setNotice("");
    setGoogleLoading(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setError(
          `${getSupabaseConfigurationError()} Restart Expo after updating environment variables; production builds must include them at build time.`,
        );
        return;
      }

      const redirectTo = Linking.createURL("auth/callback");
      const result = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: { prompt: "select_account" },
        },
      });
      if (result.error) {
        setError(result.error.message || "Google Sign-In could not be started.");
        return;
      }
      if (!result.data.url) {
        setError("Google Sign-In did not return an authorization URL.");
        return;
      }

      const callback = await WebBrowser.openAuthSessionAsync(result.data.url, redirectTo);
      if (callback.type === "cancel" || callback.type === "dismiss") {
        setNotice("Google Sign-In was cancelled. You can continue with another login method.");
        return;
      }
      if (callback.type !== "success" || !callback.url) {
        setError("Google Sign-In could not be completed.");
        return;
      }

      const callbackUrl = new URL(callback.url);
      const code = callbackUrl.searchParams.get("code");
      const oauthError = callbackUrl.searchParams.get("error_description") ??
        callbackUrl.searchParams.get("error");
      if (oauthError) {
        setError(oauthError);
        return;
      }
      if (!code) {
        setError("Google Sign-In returned no authorization code.");
        return;
      }

      const exchanged = await supabase.auth.exchangeCodeForSession(code);
      if (exchanged.error || !exchanged.data.session) {
        setError(exchanged.error?.message || "Could not establish the Google session.");
        return;
      }

      const response = await fetch(`${API_URL.replace(/\/+$/, "")}/auth/google`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accessToken: exchanged.data.session.access_token }),
      });
      const payload = (await response.json()) as {
        error?: string;
        customer?: SignedInCustomer;
        token?: string;
      };
      if (!response.ok || !payload.customer || !payload.token) {
        setError(payload.error || "Google Sign-In could not be linked to a GroomX account.");
        return;
      }
      await completeSignIn({ role: "customer", customer: payload.customer, token: payload.token });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not complete Google Sign-In.");
    } finally {
      setGoogleLoading(false);
    }
  }

  async function login() {
    const digits = loginContact.replace(/\D/g, "");
    const emailValue = loginContact.trim();
    const emailOk = emailPattern.test(emailValue);
    const phoneOk = digits.length >= 10;
    if (!emailValue) {
      setError("Enter your mobile number or email.");
      return;
    }
    if (!emailOk && !phoneOk) {
      setError("Enter a valid email or 10-digit mobile number.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setError("");
    setSaving(true);
    const failures: string[] = [];
    const matches: AuthSuccess[] = [];
    try {
      const result = await loginAccount({
        email: emailOk ? emailValue : "",
        phone: phoneOk && !emailOk ? digits : "",
        password,
      });
      if ("error" in result) {
        failures.push(result.error);
      } else {
        matches.push({ role: "customer", customer: result.customer, token: result.token });
      }

      try {
        const partner = await logInPartner({
          email: emailOk ? emailValue : "",
          phone: phoneOk && !emailOk ? digits : "",
          password,
        });
        matches.push({ role: "partner", token: partner.token });
      } catch (reason) {
        failures.push(reason instanceof Error ? reason.message : "Could not log in to the partner account.");
      }

      if (emailOk) {
        try {
          const admin = await logInAdmin({ email: emailValue, password });
          matches.push({ role: "admin", token: admin.token });
        } catch (reason) {
          failures.push(reason instanceof Error ? reason.message : "Could not log in to the admin account.");
        }
      }

      if (matches.length === 1) {
        await completeSignIn(matches[0]);
        return;
      }
      if (matches.length > 1) {
        setError("These details match more than one GroomX account. Contact support to resolve the account conflict.");
        return;
      }
      const serviceFailure = failures.find((message) => !isCredentialError(message));
      setError(serviceFailure ?? "Those login details don't match a GroomX account.");
    } finally {
      setSaving(false);
    }
  }

  function requestReset() {
    const digits = resetContact.replace(/\D/g, "");
    const looksLikeEmail = emailPattern.test(resetContact.trim());
    if (digits.length < 10 && !looksLikeEmail) {
      setNotice("");
      setError("Enter the mobile number or email on the account.");
      return;
    }
    setError("");
    setNotice("Nothing was sent. Password reset waits until the server exists.");
  }

  const signup = mode === "signup";
  const inputStyle = [styles.input, { backgroundColor: colors.card, color: colors.text }];

  if (mode === "forgot") {
    return (
      <Screen>
        <BackLink
          label="Log in"
          onPress={() => {
            setMode("login");
            setError("");
            setNotice("");
          }}
        />
        <Text style={[styles.title, { color: colors.text }]}>Forgot password</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Enter the mobile number or email on the account. No reset message is sent yet.
        </Text>
        <TextInput
          value={resetContact}
          onChangeText={setResetContact}
          placeholder="Mobile or email"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          keyboardType="default"
          style={inputStyle}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={[styles.notice, { color: colors.muted }]}>{notice}</Text> : null}
        <Pressable onPress={requestReset} style={[styles.button, { backgroundColor: colors.accent }]}>
          <Text style={[styles.buttonText, { color: colors.accentText }]}>Continue</Text>
        </Pressable>
      </Screen>
    );
  }

  return (
    <Screen>
      <BackLink label="GroomX" onPress={onBack} />
      <Text style={[styles.title, { color: colors.text }]}>
        {signup ? "Create account" : "Welcome Back"}
      </Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>
        {signup
          ? `Sign up to see ${categoryName} shops.`
          : "Log in to continue to GroomX."}
      </Text>

      {signup ? (
        <>
          <TextInput
            value={firstName}
            onChangeText={setFirstName}
            placeholder="First name"
            placeholderTextColor={colors.muted}
            autoCapitalize="words"
            style={inputStyle}
          />
          <TextInput
            value={secondName}
            onChangeText={setSecondName}
            placeholder="Second name (optional)"
            placeholderTextColor={colors.muted}
            autoCapitalize="words"
            style={inputStyle}
          />
          <TextInput
            value={lastName}
            onChangeText={setLastName}
            placeholder="Last name"
            placeholderTextColor={colors.muted}
            autoCapitalize="words"
            style={inputStyle}
          />
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Mobile number"
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            maxLength={10}
            style={inputStyle}
          />
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={inputStyle}
          />
        </>
      ) : (
        <TextInput
          value={loginContact}
          onChangeText={setLoginContact}
          placeholder="Email or mobile number"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          keyboardType="email-address"
          style={inputStyle}
        />
      )}

      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="Password"
        placeholderTextColor={colors.muted}
        secureTextEntry
        onFocus={() => setPasswordGuide(true)}
        onBlur={() => setPasswordGuide(false)}
        style={inputStyle}
      />
      {passwordGuide ? (
        <View style={[styles.banner, { backgroundColor: colors.surface }]}>
          <Text style={[styles.bannerText, { color: colors.text }]}>
            {signup
              ? "8 or more characters, with uppercase, lowercase, a number, and a symbol. Not your name, email, or mobile."
              : "8 or more characters, with uppercase, lowercase, a number, and a symbol."}
          </Text>
        </View>
      ) : null}

      {signup ? (
        <TextInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Confirm password"
          placeholderTextColor={colors.muted}
          secureTextEntry
          style={inputStyle}
        />
      ) : (
        <Pressable
          onPress={() => {
            setMode("forgot");
            setError("");
            setNotice("");
          }}
          style={styles.switch}
        >
          <Text style={[styles.switchText, { color: colors.accent }]}>Forgot password?</Text>
        </Pressable>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        onPress={signup ? () => void submit() : () => void login()}
        disabled={saving}
        style={[styles.button, { backgroundColor: colors.accent, opacity: saving ? 0.7 : 1 }]}
      >
        <Text style={[styles.buttonText, { color: colors.accentText }]}>
          {saving ? (signup ? "Saving..." : "Checking...") : signup ? "Sign up" : "Log in"}
        </Text>
      </Pressable>

      <View style={styles.dividerRow}>
        <View style={[styles.divider, { backgroundColor: colors.line }]} />
        <Text style={[styles.dividerText, { color: colors.muted }]}>or</Text>
        <View style={[styles.divider, { backgroundColor: colors.line }]} />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => void googleLogin()}
        disabled={saving || googleLoading}
        style={[
          styles.googleButton,
          {
            backgroundColor: colors.card,
            borderColor: colors.line,
            opacity: saving || googleLoading ? 0.7 : 1,
          },
        ]}
      >
        <MaterialCommunityIcons name="google" size={22} color="#4285F4" />
        <Text style={[styles.googleButtonText, { color: colors.text }]}>
          {googleLoading ? "Connecting to Google..." : "Continue with Google"}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => {
          setMode(signup ? "login" : "signup");
          setError("");
          setNotice("");
        }}
        style={styles.switch}
      >
        <Text style={[styles.switchText, { color: colors.accent }]}>
          {signup ? "Already have an account? Log in" : "New to GroomX? Create an account"}
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 30,
    fontWeight: "700",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 22,
    fontSize: 16,
    lineHeight: 22,
  },
  input: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 12,
  },
  error: {
    color: "#9B2C2C",
    fontSize: 14,
    marginBottom: 12,
  },
  notice: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  banner: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: -4,
    marginBottom: 12,
  },
  bannerText: {
    fontSize: 14,
    lineHeight: 20,
  },
  button: {
    borderRadius: 14,
    minHeight: 52,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "700",
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  divider: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 13,
  },
  googleButton: {
    borderRadius: 14,
    borderWidth: 1,
    minHeight: 52,
    marginTop: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  googleButtonText: {
    fontSize: 16,
    fontWeight: "700",
  },
  switch: {
    marginTop: 8,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  switchText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
