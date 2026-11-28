import { useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";
import { loginAccount, saveSignup, type SignedInCustomer } from "../data/account";

type AuthMode = "login" | "signup" | "forgot";

type AuthScreenProps = {
  categoryName: string;
  initialMode?: "login" | "signup";
  onBack: () => void;
  onPartnerPress: () => void;
  onSuccess: (customer: SignedInCustomer, token: string) => void;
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

export function AuthScreen({ categoryName, initialMode = "signup", onBack, onPartnerPress, onSuccess }: AuthScreenProps) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [firstName, setFirstName] = useState("");
  const [secondName, setSecondName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetContact, setResetContact] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [passwordGuide, setPasswordGuide] = useState(false);
  const [saving, setSaving] = useState(false);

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
    onSuccess(result.customer, result.token);
  }

  async function login() {
    const digits = phone.replace(/\D/g, "");
    const phoneFilled = phone.trim().length > 0;
    const emailFilled = email.trim().length > 0;
    const phoneOk = digits.length >= 10;
    const emailOk = emailPattern.test(email.trim());
    if (!phoneFilled && !emailFilled) {
      setError("Enter your mobile number or email.");
      return;
    }
    if (phoneFilled && !phoneOk) {
      setError("Enter a 10-digit mobile number.");
      return;
    }
    if (emailFilled && !emailOk) {
      setError("Enter a valid email.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setError("");
    setSaving(true);
    const result = await loginAccount({
      email: emailOk ? email.trim() : "",
      phone: phoneOk ? digits : "",
      password,
    });
    setSaving(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    onSuccess(result.customer, result.token);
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
          keyboardType="email-address"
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
      <Text style={[styles.title, { color: colors.text }]}>{signup ? "Create account" : "Log in"}</Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>
        {signup
          ? `Sign up to see ${categoryName} shops.`
          : `Log in to see ${categoryName} shops.`}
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
        <>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={inputStyle}
          />
          <View style={styles.orRow}>
            <View style={[styles.orLine, { backgroundColor: colors.line }]} />
            <Text style={[styles.orText, { color: colors.muted }]}>or</Text>
            <View style={[styles.orLine, { backgroundColor: colors.line }]} />
          </View>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Mobile number"
            placeholderTextColor={colors.muted}
            keyboardType="phone-pad"
            maxLength={10}
            style={inputStyle}
          />
        </>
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

      <Pressable
        onPress={() => {
          setMode(signup ? "login" : "signup");
          setError("");
          setNotice("");
        }}
        style={styles.switch}
      >
        <Text style={[styles.switchText, { color: colors.accent }]}>
          {signup ? "Already have an account? Log in" : "New here? Sign up"}
        </Text>
      </Pressable>
      <Pressable onPress={onPartnerPress} style={styles.partnerLink}>
        <Text style={[styles.partnerLinkText, { color: colors.accent }]}>
          Own a salon or barbershop? Partner with GroomX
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
  orRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: -2,
    marginBottom: 12,
  },
  orLine: {
    flex: 1,
    height: 1,
  },
  orText: {
    fontSize: 13,
    fontWeight: "600",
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
  partnerLink: {
    alignItems: "center",
    paddingVertical: 12,
    marginTop: 4,
  },
  partnerLinkText: {
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
});
