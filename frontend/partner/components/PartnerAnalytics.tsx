import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { getUserFacingError } from "../../shared/api";
import { useTheme, type AppColors } from "../../customer/src/ui/theme";
import {
  getPartnerAnalytics,
  type AnalyticsPreset,
  type PartnerAnalytics,
  type PartnerShop,
} from "../lib/partner-api";

type Props = {
  token: string;
  shops: PartnerShop[];
  onBack: () => void;
};

const presets: { value: AnalyticsPreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7", label: "Last 7 Days" },
  { value: "30", label: "Last 30 Days" },
  { value: "this_month", label: "This Month" },
  { value: "last_month", label: "Last Month" },
  { value: "this_year", label: "This Year" },
  { value: "custom", label: "Custom" },
];

function rupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function TrendChart({
  title,
  values,
  formatter,
  onTooltip,
}: {
  title: string;
  values: { label: string; value: number }[];
  formatter?: (value: number) => string;
  onTooltip: (text: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createAnalyticsStyles(colors), [colors]);
  const max = Math.max(1, ...values.map((item) => item.value));
  return (
    <View style={styles.chartCard}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {values.length === 0 ? (
        <Text style={styles.muted}>No data for this period.</Text>
      ) : (
        <View style={styles.chart}>
          {values.map((item) => (
            <Pressable
              key={item.label}
              onPress={() => onTooltip(`${item.label}: ${formatter ? formatter(item.value) : item.value}`)}
              style={styles.chartItem}
            >
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.bar,
                    { height: `${Math.max(4, (item.value / max) * 100)}%` },
                  ]}
                />
              </View>
              <Text numberOfLines={1} style={styles.chartLabel}>{item.label.slice(5)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function PartnerAnalyticsPanel({ token, shops, onBack }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createAnalyticsStyles(colors), [colors]);
  const [shopId, setShopId] = useState("");
  const [preset, setPreset] = useState<AnalyticsPreset>("30");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [analytics, setAnalytics] = useState<PartnerAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tooltip, setTooltip] = useState("");

  async function load(nextPreset = preset, nextShopId = shopId) {
    setLoading(true);
    setError("");
    setTooltip("");
    try {
      const result = await getPartnerAnalytics(token, {
        shopId: nextShopId || undefined,
        preset: nextPreset,
        dateFrom: nextPreset === "custom" ? dateFrom : undefined,
        dateTo: nextPreset === "custom" ? dateTo : undefined,
      });
      setAnalytics(result);
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not load business analytics. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    getPartnerAnalytics(token, { preset: "30" })
      .then((result) => {
        if (active) setAnalytics(result);
      })
      .catch((reason) => {
        if (active) setError(getUserFacingError(reason, "Could not load business analytics. Please try again."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {shops.length > 1 ? (
        <View style={styles.filterRow}>
          <Pressable
            onPress={() => { setShopId(""); void load(preset, ""); }}
            style={[styles.pill, !shopId && styles.pillActive]}
          >
            <Text style={[styles.pillText, !shopId && styles.pillTextActive]}>All shops</Text>
          </Pressable>
          {shops.map((shop) => (
            <Pressable
              key={shop.id}
              onPress={() => { setShopId(shop.id); void load(preset, shop.id); }}
              style={[styles.pill, shopId === shop.id && styles.pillActive]}
            >
              <Text style={[styles.pillText, shopId === shop.id && styles.pillTextActive]}>{shop.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.filterRow}>
        {presets.map((item) => (
          <Pressable
            key={item.value}
            onPress={() => {
              setPreset(item.value);
              if (item.value !== "custom") void load(item.value, shopId);
            }}
            style={[styles.pill, preset === item.value && styles.pillActive]}
          >
            <Text style={[styles.pillText, preset === item.value && styles.pillTextActive]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      {preset === "custom" ? (
        <View style={styles.filterRow}>
          <TextInput value={dateFrom} onChangeText={setDateFrom} placeholder="From YYYY-MM-DD" placeholderTextColor={colors.muted} style={styles.dateInput} />
          <TextInput value={dateTo} onChangeText={setDateTo} placeholder="To YYYY-MM-DD" placeholderTextColor={colors.muted} style={styles.dateInput} />
          <Pressable onPress={() => void load("custom", shopId)} style={styles.applyButton}>
            <Text style={styles.applyText}>Apply</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? <ActivityIndicator color={colors.accent} /> : null}
      {analytics ? (
        <>
          <Text style={styles.periodLabel}>
            {analytics.period.dateFrom} to {analytics.period.dateTo}
          </Text>

          <Text style={styles.sectionTitle}>Revenue overview</Text>
          <View style={styles.grid}>
            {[
              ["Selected period", rupees(analytics.revenue.selectedPaise)],
              ["Today", rupees(analytics.revenue.todayPaise)],
              ["Yesterday", rupees(analytics.revenue.yesterdayPaise)],
              ["Last 7 days", rupees(analytics.revenue.last7Paise)],
              ["Last 30 days", rupees(analytics.revenue.last30Paise)],
              ["This month", rupees(analytics.revenue.monthPaise)],
              ["This year", rupees(analytics.revenue.yearPaise)],
              ["Successful transactions", String(analytics.revenue.transactions)],
              ["Average transaction", rupees(analytics.revenue.averageTransactionPaise)],
              ["Previous period", rupees(analytics.revenue.previousPaise)],
              ["Change", analytics.revenue.changePercent === null ? "N/A" : `${analytics.revenue.changePercent.toFixed(1)}%`],
            ].map(([label, value]) => (
              <View key={label} style={styles.card}>
                <Text style={styles.cardValue}>{value}</Text>
                <Text style={styles.cardLabel}>{label}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.note}>{analytics.revenue.methodology}</Text>

          <Text style={styles.sectionTitle}>Customer footfall</Text>
          <View style={styles.grid}>
            {[
              ["Selected visits", analytics.footfall.selectedVisits],
              ["Unique customers", analytics.footfall.uniqueCustomers],
              ["Today", analytics.footfall.todayVisits],
              ["Yesterday", analytics.footfall.yesterdayVisits],
              ["Last 7 days", analytics.footfall.last7Visits],
              ["Last 30 days", analytics.footfall.last30Visits],
              ["This month", analytics.footfall.monthVisits],
              ["This year", analytics.footfall.yearVisits],
              ["Average daily", analytics.footfall.averageDailyVisits],
            ].map(([label, value]) => (
              <View key={String(label)} style={styles.card}>
                <Text style={styles.cardValue}>{value}</Text>
                <Text style={styles.cardLabel}>{label}</Text>
              </View>
            ))}
          </View>

          <TrendChart
            title="Revenue trend"
            values={analytics.revenue.trend.map((item) => ({ label: item.label, value: item.valuePaise }))}
            formatter={rupees}
            onTooltip={setTooltip}
          />
          <TrendChart
            title="Customer visit trend"
            values={analytics.footfall.trend.map((item) => ({ label: item.label, value: item.value }))}
            onTooltip={setTooltip}
          />
          {tooltip ? <Text style={styles.tooltip}>{tooltip}</Text> : null}

          <View style={styles.chartCard}>
            <Text style={styles.sectionTitle}>Peak hours</Text>
            <Text style={styles.note}>Busiest: {analytics.peakHours.busiest.label} ({analytics.peakHours.busiest.visits})</Text>
            <Text style={styles.note}>Least busy: {analytics.peakHours.least.label} ({analytics.peakHours.least.visits})</Text>
            {analytics.peakHours.slots.every((slot) => slot.visits === 0) ? (
              <Text style={styles.muted}>No checked-in customers in this period.</Text>
            ) : (
              analytics.peakHours.slots.map((slot) => (
                <Pressable
                  key={slot.label}
                  onPress={() => setTooltip(`${slot.label}: ${slot.visits} check-ins`)}
                  style={styles.slotRow}
                >
                  <Text style={styles.slotLabel}>{slot.label}</Text>
                  <View style={styles.slotTrack}>
                    <View
                      style={[
                        styles.slotBar,
                        {
                          flexGrow: slot.visits,
                          minWidth: slot.visits > 0 ? 8 : 0,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.slotValue}>{slot.visits}</Text>
                </Pressable>
              ))
            )}
            {tooltip ? <Text style={styles.tooltip}>{tooltip}</Text> : null}
          </View>

          <Text style={styles.sectionTitle}>Appointment performance</Text>
          <View style={styles.grid}>
            {[
              ["Completed", analytics.performance.completed],
              ["Cancelled", analytics.performance.cancelled],
              ["No-shows", analytics.performance.noShows],
              ["Completion rate", `${analytics.performance.completionRate.toFixed(1)}%`],
              ["No-show rate", `${analytics.performance.noShowRate.toFixed(1)}%`],
              ["Revenue per visit", rupees(analytics.performance.averageRevenuePerVisitPaise)],
            ].map(([label, value]) => (
              <View key={String(label)} style={styles.card}>
                <Text style={styles.cardValue}>{value}</Text>
                <Text style={styles.cardLabel}>{label}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      <Pressable onPress={onBack} style={styles.backButton}>
        <Text style={styles.backText}>Back to partner dashboard</Text>
      </Pressable>
    </ScrollView>
  );
}

function createAnalyticsStyles(colors: AppColors) {
  return StyleSheet.create({
  container: { gap: 12, paddingBottom: 24 },
  periodLabel: { color: colors.muted, fontSize: 13 },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 9 },
  pillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  pillText: { color: colors.text, fontSize: 13 },
  pillTextActive: { color: colors.accentText },
  dateInput: { backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 10, color: colors.text, flexGrow: 1, minWidth: 150, minHeight: 44, paddingHorizontal: 12 },
  applyButton: { backgroundColor: colors.accent, borderRadius: 10, justifyContent: "center", paddingHorizontal: 16 },
  applyText: { color: colors.accentText, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: 12, flexGrow: 1, minWidth: 145, padding: 12 },
  cardValue: { color: colors.accent, fontSize: 20, fontWeight: "800" },
  cardLabel: { color: colors.muted, fontSize: 13 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  chartCard: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 12 },
  chart: { height: 180, flexDirection: "row", alignItems: "flex-end", gap: 4 },
  chartItem: { flex: 1, height: "100%", justifyContent: "flex-end", alignItems: "center", gap: 4 },
  barTrack: { height: 140, width: "80%", justifyContent: "flex-end" },
  bar: { backgroundColor: colors.accent, borderRadius: 5, width: "100%" },
  chartLabel: { color: colors.muted, fontSize: 9, width: "100%", textAlign: "center" },
  tooltip: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  muted: { color: colors.muted, fontSize: 14 },
  slotRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  slotLabel: { color: colors.muted, fontSize: 12, width: 100 },
  slotTrack: { flex: 1, height: 10, backgroundColor: colors.surface, borderRadius: 999, overflow: "hidden", flexDirection: "row" },
  slotBar: { height: 10, backgroundColor: colors.accent, borderRadius: 999 },
  slotValue: { color: colors.text, fontSize: 12, width: 24, textAlign: "right" },
  error: { color: colors.mode === "dark" ? "#F28B82" : "#9B2C2C", fontSize: 14 },
  backButton: { backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 12, minHeight: 48, alignItems: "center", justifyContent: "center" },
  backText: { color: colors.accent, fontWeight: "700" },
  });
}
