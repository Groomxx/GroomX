import { StyleSheet, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTheme } from "../ui/theme";

type RatingStarsProps = {
  rating: number;
  size?: number;
};

export function RatingStars({ rating, size = 16 }: RatingStarsProps) {
  const { colors } = useTheme();
  const safeRating = Math.max(0, Math.min(5, rating));
  const visibleRating = Math.round(safeRating * 2) / 2;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${safeRating.toFixed(1)} out of 5 stars`}
      style={styles.row}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const name =
          visibleRating >= star
            ? "star"
            : visibleRating >= star - 0.5
              ? "star-half-full"
              : "star-outline";
        const color = name === "star-outline" ? colors.muted : "#E5A900";

        return <MaterialCommunityIcons key={star} name={name} size={size} color={color} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
  },
});
