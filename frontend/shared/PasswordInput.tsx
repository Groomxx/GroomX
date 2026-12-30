import { useState } from "react";
import {
  Pressable,
  TextInput,
  View,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

type PasswordInputProps = TextInputProps & {
  containerStyle?: StyleProp<ViewStyle>;
  iconColor: string;
  accessibilityLabel?: string;
};

export function PasswordInput({
  containerStyle,
  iconColor,
  accessibilityLabel,
  style,
  ...textInputProps
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <View style={[{ position: "relative" }, containerStyle]}>
      <TextInput
        {...textInputProps}
        accessibilityLabel={accessibilityLabel ?? textInputProps.placeholder ?? "Password"}
        secureTextEntry={!visible}
        style={[style, { paddingRight: 48 }]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? "Hide password" : "Show password"}
        hitSlop={8}
        onPress={() => setVisible((current) => !current)}
        style={{
          position: "absolute",
          right: 8,
          top: 0,
          bottom: 0,
          width: 40,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <MaterialCommunityIcons
          name={visible ? "eye-off" : "eye"}
          size={20}
          color={iconColor}
        />
      </Pressable>
    </View>
  );
}
