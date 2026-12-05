import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { depositSummary } from "@/db/accounts";
import { useDbQuery } from "@/db/useDbQuery";
import { useLocale } from "@/i18n";
import { toExpression } from "@/lib/calc";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { openScreen } from "@/lib/nav";
import { useAmountsHidden } from "@/lib/settings";
import { makeStyles, usePalette } from "@/lib/theme";

import { Icon } from "./Icon";
import { Tap } from "./Tap";
import { Card } from "./ui";

const monthName = (month: string, loc: string) => {
  const [y, m] = month.split("-").map(Number);
  return formatDate(new Date(y, m - 1, 1), { month: "long" }, loc);
};
const percent = (hundredths: number) => toExpression(hundredths / 100);

/**
 * A deposit's interest (wave 11, docs/ACCOUNTS.md «Депозит»): ≈ what this month brings by Kaspi's rule — it moves
 * with every withdrawal, «what taking money out costs»; the last real accrual beside our count; the year; the rates.
 */
export function DepositCard({ accountId }: { accountId: number }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const hidden = useAmountsHidden();
  const d = useDbQuery(
    () => depositSummary(accountId),
    ["accounts", "transactions", "items"],
    accountId,
  );
  if (!d) return null;
  const money = (tiyn: number) => formatMoney(tiyn, { hidden });

  return (
    <Card style={s.card}>
      <Text style={s.label}>{t("deposit.title")}</Text>
      {d.forecast != null ? (
        <View>
          <Text style={s.forecast}>≈ {money(d.forecast)}</Text>
          <Text style={s.note}>
            {t("deposit.forecast", { month: monthName(d.month, loc) })}
          </Text>
        </View>
      ) : (
        <Tap
          highlight
          onPress={() =>
            openScreen({
              pathname: "/accounts/[id]",
              params: { id: String(accountId) },
            })
          }
          style={s.noRate}
        >
          <Text style={[s.line, { flex: 1 }]}>{t("deposit.noRate")}</Text>
          <Icon name="chevronRight" size={20} color={c.faint} />
        </Tap>
      )}
      {(d.last || d.year > 0 || d.rate != null) && <View style={s.divider} />}
      {d.last && (
        <Text style={s.line}>
          {t("deposit.last", {
            month: monthName(d.last.month, loc),
            sum: money(d.last.amount),
          })}
          {d.last.counted != null && (
            <Text
              style={s.muted}
            >{` · ${t("deposit.lastCounted", { sum: money(d.last.counted) })}`}</Text>
          )}
        </Text>
      )}
      {d.year > 0 && (
        <Text style={s.line}>
          {t("deposit.year", { year: d.month.slice(0, 4), sum: money(d.year) })}
        </Text>
      )}
      {d.rate != null && d.effective != null && (
        <Text style={s.muted}>
          {t("deposit.rates", {
            rate: percent(d.rate),
            effective: percent(d.effective),
          })}
        </Text>
      )}
    </Card>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    card: { gap: 6, marginBottom: 8 },
    label: { ...t.subhead, color: c.muted },
    forecast: { ...t.title, color: c.income, fontVariant: ["tabular-nums"] },
    note: { ...t.footnote, color: c.muted },
    noRate: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 6,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.border,
      marginVertical: 4,
    },
    line: { ...t.subhead, color: c.text, fontVariant: ["tabular-nums"] },
    muted: { ...t.footnote, color: c.muted, fontVariant: ["tabular-nums"] },
  }),
);
