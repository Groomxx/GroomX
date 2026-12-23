import { useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";
import { loginAccount, saveSignup, type SignedInCustomer } from "../data/account";
import { getUserFacingError } from "../../../shared/api";
import { logInAdmin } from "../../../admin/lib/admin-api";
import { logInPartner, PARTNER_PENDING_ERROR } from "../../../partner/lib/partner-api";
import { normalizeIndianPhone } from "../../../shared/identity";
import { getSupabaseClient } from "../../../shared/supabase";
import { requestAccountPasswordReset } from "../data/password";
import { PasswordInput } from "../../../shared/PasswordInput";
import {
  beginGoogleSignIn,
  registerGoogleProfile,
  type GoogleProfile,
} from "../../../shared/googleAuth";

type AuthMode = "login" | "role" | "signup" | "forgot";

export type AuthSuccess =
  | { role: "customer"; customer: SignedInCustomer; token: string }
  | { role: "partner"; token: string }
  | { role: "admin"; token: string };

type AuthScreenProps = {
  categoryName: string;
  initialMode?: "login" | "signup";
  onBack: () => void;
  onPartnerSignup: () => void;
  onPartnerPending?: () => void;
  onSuccess: (result: AuthSuccess) => void | Promise<void>;
  googleRegistration?: GoogleProfile;
  initialNotice?: string;
  adminLoginOnly?: boolean;
  onAdminLogin?: () => void;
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

export function AuthScreen({
  categoryName,
  initialMode = "signup",
  onBack,
  onPartnerSignup,
  onPartnerPending,
  onSuccess,
  googleRegistration,
  initialNotice,
  adminLoginOnly = false,
  onAdminLogin,
}: AuthScreenProps) {
  const { colors } = useTheme();
  const googleNameParts = (googleRegistration?.name ?? "").trim().split(/\s+/);
  const [mode, setMode] = useState<AuthMode>(
    googleRegistration ? "signup" : initialMode === "signup" ? "role" : initialMode,
  );
  const [firstName, setFirstName] = useState(googleNameParts[0] ?? "");
  const [secondName, setSecondName] = useState("");
  const [lastName, setLastName] = useState(googleNameParts.slice(1).join(" "));
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(googleRegistration?.email ?? "");
  const [loginContact, setLoginContact] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetContact, setResetContact] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice ?? "");
  const [passwordGuide, setPasswordGuide] = useState(false);
  const [saving, setSaving] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function completeSignIn(result: AuthSuccess) {
    try {
      await onSuccess(result);
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not save your sign-in session. Please try again."));
    }
  }

  useEffect(() => {
    if (mode !== "forgot" && mode !== "role") {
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

  useEffect(() => {
    if (
      typeof window === "undefined"
      || typeof window.addEventListener !== "function"
      || typeof window.removeEventListener !== "function"
    ) {
      return;
    }
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && googleLoading) {
        setGoogleLoading(false);
        setNotice("Google Sign-In was cancelled. You can try again or use another login method.");
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [googleLoading]);

  async function submit() {
    const digits = normalizeIndianPhone(phone);
    if (firstName.trim().length < 2) {
      setError("Enter your first name.");
      return;
    }
    if (lastName.trim().length < 2) {
      setError("Enter your last name.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (!emailPattern.test(email.trim())) {
      setError("Enter a valid email.");
      return;
    }
    if (!googleRegistration) {
      const weak = passwordProblem(password, [firstName, secondName, lastName, email, digits]);
      if (weak) {
        setError(weak);
        return;
      }
      if (password !== confirmPassword) {
        setError("Password and confirm password must match.");
        return;
      }
    }
    setError("");
    setSaving(true);
    try {
      if (googleRegistration) {
        const result = await registerGoogleProfile(
          "customer",
          {
            firstName: firstName.trim(),
            secondName: secondName.trim(),
            lastName: lastName.trim(),
            phone: digits,
          },
        );
        if (result.role !== "customer") {
          throw new Error("The selected GroomX role could not be created.");
        }
        await completeSignIn({
          role: "customer",
          customer: result.customer,
          token: result.token,
        });
        return;
      }
      const result = await saveSignup({
        firstName: firstName.trim(),
        secondName: secondName.trim(),
        lastName: lastName.trim(),
        phone: digits,
        email: email.trim(),
        password,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      if ("emailVerificationRequired" in result) {
        setLoginContact(result.email);
        setNotice(`We sent a confirmation link to ${result.email}. Verify your email, then log in.`);
        setMode("login");
        return;
      }
      await completeSignIn({ role: "customer", customer: result.customer, token: result.token });
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not save your account. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  async function googleLogin() {
    setError("");
    setNotice("");
    setGoogleLoading(true);
    try {
      const result = await beginGoogleSignIn();
      if (result === "cancelled") {
        setNotice("Google Sign-In was cancelled. You can continue with another login method.");
      }
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not complete Google Sign-In. Please try again."));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function login() {
    const digits = normalizeIndianPhone(loginContact);
    const emailValue = loginContact.trim();
    const emailOk = emailPattern.test(emailValue);
    const phoneOk = /^[6-9]\d{9}$/.test(digits);
    if (adminLoginOnly) {
      if (!emailOk) {
        setError("Enter a valid admin email.");
        return;
      }
      if (!password) {
        setError("Enter your admin password.");
        return;
      }
      setError("");
      setSaving(true);
      try {
        const result = await logInAdmin({ email: emailValue, password });
        await completeSignIn({ role: "admin", token: result.token });
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not log in to the admin account.");
      } finally {
        setSaving(false);
      }
      return;
    }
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
        failures.push(getUserFacingError(reason, "Could not log in to the Partner account."));
      }

      if (emailOk) {
        try {
          const admin = await logInAdmin({ email: emailValue, password });
          matches.push({ role: "admin", token: admin.token });
        } catch (reason) {
          failures.push(reason instanceof Error ? reason.message : "Could not log in to the admin account.");
        }
      }

      if (failures.includes(PARTNER_PENDING_ERROR)) {
        onPartnerPending?.();
        return;
      }
      if (matches.length === 1) {
        await completeSignIn(matches[0]);
        return;
      }
      if (matches.length > 1) {
        await getSupabaseClient()?.auth.signOut();
        setError("These details match more than one GroomX account. Contact support to resolve the account conflict.");
        return;
      }
      const serviceFailure = failures.find((message) => !isCredentialError(message));
      setError(serviceFailure ?? "Those login details don't match a GroomX account.");
    } finally {
      setSaving(false);
    }
  }

  async function requestReset() {
    const emailValue = resetContact.trim().toLowerCase();
    if (!emailPattern.test(emailValue)) {
      setNotice("");
      setError("Enter the email address on your account.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await requestAccountPasswordReset(emailValue);
      setNotice("If an account exists for this email, password reset instructions will be sent.");
    } catch (reason) {
      setNotice("");
      setError(getUserFacingError(reason, "Could not send reset instructions. Please try again later."));
    } finally {
      setSaving(false);
    }
  }

  const signup = mode === "signup";
  const inputStyle = [styles.input, { backgroundColor: colors.card, color: colors.text }];

  if (mode === "forgot") {
    return (
      <Screen>
        <BackLink
          label={adminLoginOnly ? "Admin" : "Log in"}
          onPress={() => {
            setMode("login");
            setError("");
            setNotice("");
          }}
        />
        <Text style={[styles.title, { color: colors.text }]}>Forgot password</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          Enter the email address on your account. We&apos;ll send a secure link if an account matches.
        </Text>
        <TextInput
          value={resetContact}
          onChangeText={setResetContact}
          placeholder="Email"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          keyboardType="email-address"
          style={inputStyle}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={[styles.notice, { color: colors.muted }]}>{notice}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={() => void requestReset()}
          style={[styles.button, { backgroundColor: colors.accent }]}
        >
          <Text style={[styles.buttonText, { color: colors.accentText }]}>
            {saving ? "Sending..." : "Continue"}
          </Text>
        </Pressable>
      </Screen>
    );
  }

  if (mode === "role") {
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
        <Text style={[styles.title, { color: colors.text }]}>Join GroomX</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          First, choose how you want to use GroomX.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setMode("signup")}
          style={[styles.roleOption, { backgroundColor: colors.card, borderColor: colors.line }]}
        >
          <MaterialCommunityIcons name="account-outline" size={28} color={colors.accent} />
          <View style={styles.roleCopy}>
            <Text style={[styles.roleTitle, { color: colors.text }]}>I’m a customer</Text>
            <Text style={[styles.roleDescription, { color: colors.muted }]}>
              Find salons and book services.
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onPartnerSignup}
          style={[styles.roleOption, { backgroundColor: colors.card, borderColor: colors.line }]}
        >
          <MaterialCommunityIcons name="storefront-outline" size={28} color={colors.accent} />
          <View style={styles.roleCopy}>
            <Text style={[styles.roleTitle, { color: colors.text }]}>I’m a salon partner</Text>
            <Text style={[styles.roleDescription, { color: colors.muted }]}>
              Register your salon and reach customers.
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} />
        </Pressable>
      </Screen>
    );
  }

  return (
    <Screen>
      <BackLink
        label={googleRegistration ? "Account type" : signup ? "account type" : adminLoginOnly ? "Admin" : "GroomX"}
        onPress={googleRegistration ? onBack : signup ? () => setMode("role") : onBack}
      />
      <Text style={[styles.title, { color: colors.text }]}>
        {googleRegistration
          ? "Complete customer profile"
          : signup
            ? "Create account"
            : adminLoginOnly
              ? "Admin login"
              : "Welcome Back"}
      </Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>
        {googleRegistration
          ? "Add your phone number to finish setting up your customer account."
          : signup
          ? `Sign up to see ${categoryName} shops.`
          : adminLoginOnly
            ? "Sign in with your existing admin credentials."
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
            onChangeText={googleRegistration ? undefined : setEmail}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!googleRegistration}
            style={inputStyle}
          />
        </>
      ) : (
        <TextInput
          value={loginContact}
          onChangeText={setLoginContact}
          placeholder={adminLoginOnly ? "Admin email" : "Email or mobile number"}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          keyboardType="email-address"
          style={inputStyle}
        />
      )}

      {!googleRegistration ? (
        <>
          <PasswordInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor={colors.muted}
            iconColor={colors.muted}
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
        </>
      ) : null}

      {signup && !googleRegistration ? (
        <PasswordInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Confirm password"
          placeholderTextColor={colors.muted}
          iconColor={colors.muted}
          style={inputStyle}
        />
      ) : !signup && !adminLoginOnly ? (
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
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={[styles.notice, { color: colors.muted }]}>{notice}</Text> : null}

      <Pressable
        onPress={signup ? () => void submit() : () => void login()}
        disabled={saving}
        style={[styles.button, { backgroundColor: colors.accent, opacity: saving ? 0.7 : 1 }]}
      >
        <Text style={[styles.buttonText, { color: colors.accentText }]}>
          {saving ? (signup ? "Saving..." : "Checking...") : googleRegistration ? "Continue" : signup ? "Sign up" : "Log in"}
        </Text>
      </Pressable>

      {!googleRegistration && !adminLoginOnly ? <View style={styles.dividerRow}>
        <View style={[styles.divider, { backgroundColor: colors.line }]} />
        <Text style={[styles.dividerText, { color: colors.muted }]}>or</Text>
        <View style={[styles.divider, { backgroundColor: colors.line }]} />
      </View> : null}

      {!googleRegistration && !adminLoginOnly ? <Pressable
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
      </Pressable> : null}

      {!googleRegistration && !adminLoginOnly ? <Pressable
        onPress={() => {
          setMode(signup ? "login" : "role");
          setError("");
          setNotice("");
        }}
        style={styles.switch}
      >
        <Text style={[styles.switchText, { color: colors.accent }]}>
          {signup ? "Already have an account? Log in" : "New to GroomX? Create an account"}
        </Text>
      </Pressable> : null}
      {!googleRegistration && !adminLoginOnly && mode === "login" && onAdminLogin ? (
        <Pressable onPress={onAdminLogin} style={styles.switch}>
          <Text style={[styles.switchText, { color: colors.muted }]}>Admin login</Text>
        </Pressable>
      ) : null}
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
  roleOption: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
  },
  roleCopy: {
    flex: 1,
  },
  roleTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  roleDescription: {
    marginTop: 4,
    fontSize: 14,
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
